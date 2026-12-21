// Uji O6 XLSX offline: ZIP sah, multi-sheet, formula rekap antar sheet, hyperlink,
// rekap sumber daya, dedup AHSP tanpa mencampur harga, dan buka-ulang bagian XML.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ahspRecap, resourceRecap, sheetsForScope, totalsOf } from "@/domain/multiO6model";
import { buildMultiXlsx, safeSheetName } from "@/domain/multiO6xlsx";
import type { Project } from "@/domain/types";
import { AHSP_CODE, AHSP_RES, multiFixture } from "./6-fixture";

/** Baca ZIP stored yang ditulis emitter (local header berisi ukuran; tanpa data descriptor). */
function unzipStored(bytes: Uint8Array): Map<string, string> {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder();
  const out = new Map<string, string>();
  let off = 0;
  while (off + 30 <= bytes.length && dv.getUint32(off, true) === 0x04034b50) {
    const size = dv.getUint32(off + 18, true);
    const nameLen = dv.getUint16(off + 26, true);
    const extraLen = dv.getUint16(off + 28, true);
    const name = dec.decode(bytes.subarray(off + 30, off + 30 + nameLen));
    const start = off + 30 + nameLen + extraLen;
    out.set(name, dec.decode(bytes.subarray(start, start + size)));
    off = start + size;
  }
  return out;
}

const unescapeXml = (s: string): string =>
  s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

function workbookNames(wb: string): string[] {
  return [...wb.matchAll(/<sheet name="([^"]*)"/g)].map((m) => unescapeXml(m[1]));
}

function sheetXmlOf(files: Map<string, string>, name: string): string {
  const names = workbookNames(files.get("xl/workbook.xml") ?? "");
  const idx = names.indexOf(name);
  assert.ok(idx >= 0, `sheet ${name} ada di workbook`);
  const xml = files.get(`xl/worksheets/sheet${idx + 1}.xml`);
  assert.ok(xml, `bagian worksheet ${idx + 1} ada`);
  return xml;
}

test("O6-X01 XLSX sah: ZIP PK, bagian wajib, relasi lengkap, nama unik <=31 aman", () => {
  const res = buildMultiXlsx(multiFixture(), "semua");
  assert.equal(res.bytes[0], 0x50);
  assert.equal(res.bytes[1], 0x4b);
  const files = unzipStored(res.bytes);
  for (const part of ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml"]) {
    assert.ok(files.has(part), `bagian wajib ${part}`);
  }
  const names = workbookNames(files.get("xl/workbook.xml") ?? "");
  assert.deepEqual(names, res.sheetNames);
  assert.equal(names[0], "REKAP");
  for (const fixed of ["SUMBER DAYA", "AHSP", "MASALAH"]) assert.ok(names.includes(fixed), fixed);
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, names.length, "nama unik tanpa beda huruf besar");
  for (const n of names) {
    assert.ok(n.length >= 1 && n.length <= 31, `panjang nama ${n}`);
    assert.ok(!/[\[\]:*?/\\]/.test(n), `karakter terlarang pada ${n}`);
    assert.ok(!n.startsWith("'") && !n.endsWith("'"), `kutip tepi pada ${n}`);
  }
  const rels = files.get("xl/_rels/workbook.xml.rels") ?? "";
  const targets = [...rels.matchAll(/Target="([^"]+)"/g)].map((m) => unescapeXml(m[1]));
  for (const t of targets) assert.ok(files.has(`xl/${t}`), `target relasi ${t} ada`);
  const ct = files.get("[Content_Types].xml") ?? "";
  assert.equal((ct.match(/spreadsheetml\.worksheet\+xml/g) ?? []).length, names.length);
  assert.ok(files.get("xl/workbook.xml")?.includes("fullCalcOnLoad=\"1\""), "Excel diminta menghitung ulang");
});

test("O6-X02 rekap antar sheet: formula menunjuk sheet rincian, cache = total kanonis, total dijumlah sekali", () => {
  const p = multiFixture();
  const refs = sheetsForScope(p, "semua");
  const res = buildMultiXlsx(p, "semua");
  const files = unzipStored(res.bytes);
  const rekap = sheetXmlOf(files, "REKAP");
  const perSheet = [...rekap.matchAll(/<c r="D(\d+)"[^>]*><f>'([^']+)'!\$G\$(\d+)<\/f><v>([^<]+)<\/v><\/c>/g)];
  assert.equal(perSheet.length, refs.length);
  refs.forEach((ref, i) => {
    const t = totalsOf(ref.project);
    assert.ok(t);
    assert.ok(res.detailSheetNames.includes(perSheet[i][2]), "formula menunjuk sheet rincian yang benar");
    assert.ok(Math.abs(Number(perSheet[i][4]) - t.summary.a) < 1e-6, "nilai cache = Jumlah kanonis sheet");
    // sel G di sheet rincian pada baris yang dirujuk memang footer Jumlah
    const detail = sheetXmlOf(files, perSheet[i][2]);
    const row = perSheet[i][3];
    assert.match(detail, new RegExp(`<c r="G${row}"[^>]*><f>SUM\\(`));
  });
  const grand = [...rekap.matchAll(/<c r="D(\d+)"[^>]*><f>SUM\(D(\d+):D(\d+)\)<\/f><v>([^<]+)<\/v><\/c>/g)];
  assert.equal(grand.length, 1);
  const expected = refs.reduce((s, r) => s + (totalsOf(r.project)?.summary.a ?? 0), 0);
  assert.ok(Math.abs(Number(grand[0][4]) - expected) < 1e-6, "total tidak dihitung dua kali");
});

test("O6-X03 rincian: baris volume*harga berformula, subtotal kelompok SUM, footer cocok rekap", () => {
  const res = buildMultiXlsx(multiFixture(), "semua");
  const files = unzipStored(res.bytes);
  const detailName = res.detailSheetNames[0];
  const xml = sheetXmlOf(files, detailName);
  assert.match(xml, /<f>E\d+\*F\d+<\/f><v>[^<]+<\/v>/, "formula baris item");
  assert.match(xml, /<f>SUM\(G\d+[,:G\d]*\)<\/f><v>[^<]+<\/v>/, "subtotal kelompok");
  assert.ok(xml.includes("Jumlah"), "footer Jumlah ada");
  assert.ok(xml.includes("PPN"), "footer PPN ada");
  // tautan dua arah rekap <-> rincian
  const rekap = sheetXmlOf(files, "REKAP");
  assert.ok(rekap.includes(`location="'${detailName}'!A1"`), "rekap menaut ke rincian");
  assert.ok(xml.includes(`location="'REKAP'!A1"`), "rincian menaut balik ke rekap");
  // semua formula punya nilai cache (tidak ada sel formula kosong)
  const formulas = [...xml.matchAll(/<c r="[A-Z]+\d+"[^>]*><f>([^<]*)<\/f>(<v>[^<]*<\/v>)?<\/c>/g)];
  assert.ok(formulas.length > 0);
  for (const f of formulas) assert.ok(f[2], `formula ${f[1]} punya nilai cache`);
});

test("O6-X04 nama sheet dibersihkan, dipotong 31, unik tanpa beda huruf besar", () => {
  const used = new Set<string>();
  const raw = "Laporan [A]: *Uji*/\\ ?";
  const a = safeSheetName(raw, used);
  assert.ok(a.length >= 1 && a.length <= 31);
  assert.ok(!/[\[\]:*?/\\]/.test(a));
  const b = safeSheetName(raw, used);
  assert.notEqual(a.toLowerCase(), b.toLowerCase());
  assert.notEqual(safeSheetName("history", used).toLowerCase(), "history");
  assert.equal(safeSheetName("x".repeat(80), used).length, 31);
  assert.equal(safeSheetName("", used).length >= 1, true);
});

test("O6-X05 lingkup memilih sheet yang diekspor; lingkup kosong ditolak beralasan", () => {
  const a = buildMultiXlsx(multiFixture(), "gedung:G1");
  assert.equal(a.detailSheetNames.length, 3);
  const b = buildMultiXlsx(multiFixture(), "rab:R2");
  assert.equal(b.detailSheetNames.length, 1);
  assert.throws(() => buildMultiXlsx(multiFixture(), "tidak-ada"), /Tidak ada RAB/);
});

test("O6-X06 rekap sumber daya & dedup AHSP tidak mencampur harga", () => {
  const p = multiFixture();
  const refs = sheetsForScope(p, "semua");
  const res = buildMultiXlsx(p, "semua");
  const files = unzipStored(res.bytes);
  const ahspXml = sheetXmlOf(files, "AHSP");
  const ahspLines = ahspRecap(refs).lines;
  const ahspT01 = ahspLines.filter((l) => l.code === AHSP_CODE);
  assert.equal(ahspT01.length, 2);
  assert.equal((ahspXml.match(new RegExp(`<t>${AHSP_CODE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</t>`, "g")) ?? []).length, ahspT01.length);
  assert.ok(ahspXml.includes("harga berbeda"), "catatan harga beda tampil");

  const resXml = sheetXmlOf(files, "SUMBER DAYA");
  const resLines = resourceRecap(refs).lines;
  const resT01 = resLines.filter((l) => l.code === AHSP_RES);
  assert.ok(resT01.length >= 2, "harga sumber daya berbeda dipisah");
  assert.equal((resXml.match(new RegExp(`<t>${AHSP_RES.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</t>`, "g")) ?? []).length, resT01.length);
});

test("O6-X08 nama RAB aneh/panjang/ganda tetap aman dan formula menunjuk nama nyata", () => {
  const kecil = (id: string, name: string): Project =>
    ({
      id,
      info: { name, lokasi: "", tahun: 2026, pemilik: "", sumberHarga: "", acuan: "", overhead: 0, profit: 0, ppn: 11, durasi: 1, minggu: 0, luas: 0, lantai: 1 },
      items: [{ id: `${id}-G`, level: 0, type: "group", name: "Bab" }, { id: `${id}-I`, level: 1, type: "item", name: "Item", unit: "m3", qty: 1, price: 1000 }],
      notes: {},
      sched: {},
      prog: {},
      act: {},
      hasModel: false,
    });
  const panjang = "RAB MEP & Plumbing [Utama] : Lantai 2 / Zona A yang sangat panjang sekali";
  const root = kecil("P-ROOT", "Proyek Nama Aneh");
  const p: Project = {
    ...root,
    multiRab: {
      version: 1,
      activeId: "R1",
      nodes: [
        { id: "R1", parentId: null, kind: "rab", name: panjang },
        { id: "R2", parentId: null, kind: "rab", name: panjang },
        { id: "R3", parentId: null, kind: "rab", name: "RAB MEP & Plumbing [Utama] : Lantai 2 / Zona A yang sangat panjang sekali" },
      ],
      sheets: { R2: kecil("P-2", "Dua"), R3: kecil("P-3", "Tiga") },
    },
  };
  const res = buildMultiXlsx(p, "semua");
  const files = unzipStored(res.bytes);
  const names = workbookNames(files.get("xl/workbook.xml") ?? "");
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, names.length);
  for (const n of names) assert.ok(n.length <= 31 && !/[\[\]:*?/\\]/.test(n), n);
  const rekap = sheetXmlOf(files, "REKAP");
  const refs = [...rekap.matchAll(/<f>'([^']+)'!\$G\$\d+<\/f>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
  assert.equal(refs.length, 3);
  for (const r of refs) assert.ok(names.includes(r), `formula menunjuk sheet nyata: ${r}`);
  assert.equal(res.detailSheetNames.length, 3);
});

test("O6-X07 masalah rincian dicatat jujur di lembar MASALAH, bukan disembunyikan", () => {
  const res = buildMultiXlsx(multiFixture(), "semua");
  const files = unzipStored(res.bytes);
  const xml = sheetXmlOf(files, "MASALAH");
  assert.ok(res.problemCount > 0, "fixture memang punya masalah data");
  assert.ok(xml.includes("ZZZ.99"), "kode AHSP yang hilang tercatat");
  assert.ok(xml.includes("D-I2"), "baris bermasalah tercatat");
  assert.ok(res.sheetNames.includes("MASALAH"));
});
