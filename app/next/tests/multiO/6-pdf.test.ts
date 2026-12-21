// Uji O6 PDF offline: daftar isi, bookmark, footer, pagination tanpa halaman kosong,
// dan PDF terpisah per gedung. PDF dibaca ulang secara struktural (bukan hanya header).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildBuildingPdfs, buildMultiPdf } from "@/panels/multiO6pdf";
import { projectOf, multiFixture, sheetA } from "./6-fixture";

const asText = (bytes: Uint8Array): string => Buffer.from(bytes).toString("latin1");

function pages(text: string): number {
  return (text.match(/\/Type \/Page\b/g) ?? []).length;
}

function streams(text: string): string[] {
  return [...text.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => m[1]);
}

function tjStrings(stream: string): string[] {
  return [...stream.matchAll(/\(((?:\\.|[^)])*)\) Tj/g)].map((m) => m[1].replace(/\\([()\\])/g, "$1"));
}

test("O6-P01 PDF gabungan: halaman terhitung, footer, semua halaman berisi (tanpa halaman kosong)", () => {
  const res = buildMultiPdf(multiFixture(), "semua");
  const text = asText(res.bytes);
  assert.ok(text.startsWith("%PDF-1.4"));
  assert.equal(pages(text), res.pageCount);
  assert.ok(res.pageCount >= 3, `TOC + isi minimal 3 halaman, ada ${res.pageCount}`);
  const ss = streams(text);
  assert.equal(ss.length, res.pageCount, "satu content stream per halaman");
  for (const [i, s] of ss.entries()) {
    assert.ok(s.trim().length > 0, `stream halaman ${i + 1} tidak kosong`);
    assert.ok(tjStrings(s).length >= 3, `halaman ${i + 1} berisi teks isi + footer, bukan halaman kosong`);
  }
  assert.ok(text.includes(`Halaman 1 / ${res.pageCount}`));
  assert.ok(text.includes(`Halaman ${res.pageCount} / ${res.pageCount}`));
});

test("O6-P02 daftar isi dan bookmark: nomor halaman TOC = halaman bookmark sebenarnya", () => {
  const res = buildMultiPdf(multiFixture(), "semua");
  const text = asText(res.bytes);
  assert.ok(text.includes("/Outlines"));
  assert.match(text, /\/Type \/Outlines/);
  assert.ok(res.tocPages >= 1);
  for (const b of res.bookmarks) assert.ok(text.includes(`/Title (${b.title})`), `judul bookmark ${b.title}`);
  const toc = tjStrings(streams(text)[0]);
  assert.equal(toc[0], "Daftar Isi");
  const pairs = toc.slice(1, 1 + res.bookmarks.length * 2);
  res.bookmarks.forEach((b, i) => {
    assert.equal(pairs[i * 2], b.title);
    assert.equal(Number(pairs[i * 2 + 1]), b.page, `TOC ${b.title} menunjuk halaman ${b.page}`);
  });
  const pageNumbers = res.bookmarks.map((b) => b.page);
  assert.deepEqual(pageNumbers, [...pageNumbers].sort((a, b) => a - b), "bookmark urut naik");
});

test("O6-P03 PDF terpisah per gedung: hanya isi gedung itu, nama berkas aman", () => {
  const all = buildBuildingPdfs(multiFixture(), "semua");
  assert.deepEqual(all.map((b) => b.name), ["Gedung Gedung Simulasi A", "Gedung Serbaguna"]);
  assert.deepEqual(all.map((b) => b.sheetCount), [3, 1]);
  const first = asText(all[0].bytes);
  assert.ok(first.startsWith("%PDF-1.4"));
  assert.ok(!first.includes("/Title (Gedung Serbaguna)"), "PDF gedung A tidak memuat bookmark gedung B");
  assert.ok(all[1].bytes[0] === 0x25);
  for (const b of all) {
    assert.ok(b.fileName.endsWith(".pdf"));
    assert.ok(!/[\\/:*?"<>|]/.test(b.fileName), `nama berkas aman: ${b.fileName}`);
    assert.equal(pages(asText(b.bytes)), b.pageCount);
  }
});

test("O6-P04 proyek tunggal pendek = tepat satu halaman (tanpa halaman ekor kosong)", () => {
  const res = buildMultiPdf(sheetA(), "semua");
  assert.equal(res.bookmarks.length, 1);
  assert.equal(res.tocPages, 0, "satu bagian tidak perlu halaman daftar isi");
  assert.equal(res.pageCount, 1);
  const text = asText(res.bytes);
  assert.equal(pages(text), 1);
  assert.ok(!text.includes("/Type /Outlines") || text.includes("/Count 1"));
});

test("O6-P05 tabel panjang: header diulang tiap halaman, halaman tetap berisi, TOC stabil", () => {
  const rows = Array.from({ length: 200 }, (_, i) => ({
    id: `L-${i}`,
    level: 1,
    type: "item" as const,
    name: `Pekerjaan panjang ${i + 1}`,
    unit: "m3",
    qty: 1,
    price: 1000 + i,
  }));
  const big = projectOf("P-PANJANG", "Proyek Panjang", [{ id: "G", level: 0, type: "group", name: "Bab Panjang" }, ...rows]);
  // Dua RAB agar daftar isi ikut diuji pada tabel panjang.
  const wrapped = {
    ...big,
    multiRab: {
      version: 1 as const,
      activeId: "R1",
      nodes: [
        { id: "R1", parentId: null, kind: "rab" as const, name: "RAB Besar" },
        { id: "R2", parentId: null, kind: "rab" as const, name: "RAB Kecil" },
      ],
      sheets: { R2: sheetA() },
    },
  };
  const res = buildMultiPdf(wrapped, "semua");
  assert.ok(res.pageCount > 3);
  const text = asText(res.bytes);
  const allTj = streams(text).flatMap(tjStrings);
  const headerCount = allTj.filter((s) => s === "Uraian").length;
  assert.ok(headerCount >= 2, "header tabel diulang pada halaman lanjutan");
  for (const s of streams(text)) assert.ok(tjStrings(s).length >= 3);
  const toc = tjStrings(streams(text)[0]);
  assert.equal(toc[0], "Daftar Isi");
  const pairs = toc.slice(1, 1 + res.bookmarks.length * 2);
  res.bookmarks.forEach((b, i) => {
    assert.equal(pairs[i * 2], b.title);
    assert.equal(Number(pairs[i * 2 + 1]), b.page);
  });
});
