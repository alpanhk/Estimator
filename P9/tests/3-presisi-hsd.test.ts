// Uji regresi P9-3 - presisi angka dan perubahan HSD.
// - Presisi penuh internal; pembulatan hanya tampilan.
// - Ambiguitas desimal ditolak, bukan ditebak.
// - Perubahan HSD (harga satuan dasar) mengubah biaya, TIDAK mengubah volume manual/tabel.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compute } from "@/domain/compute";
import { switchSheet } from "@/domain/multiO";
import type { Project, VolumeTable } from "@/domain/types";
import { applyUniversal, previewUniversal, type UniversalEntry } from "@/domain/universalHsd";
import { cellDisplay, evaluateTable, setColumnDecimals } from "@/domain/volumeP2";
import { evaluateFormula, parseNumberText } from "@/domain/volumeP3";
import { buildVolumeDoc } from "@/domain/volumeP7";
import { cellIssues } from "@/domain/volumeP9";
import { multiTwoBuildings, proj, SHEET_A, SHEET_B } from "../support/fixture";
import { close, round } from "../support/num";
import { mulDec } from "../support/target";

const num = (r: ReturnType<typeof evaluateFormula>): number => {
  assert.equal(r.ok, true, r.ok ? "" : r.error);
  return (r as { ok: true; value: number }).value;
};

// ---------- presisi ----------

test("presisi: 1.293,991 x 72.745 (ribuan) = 94.131.375,295 (target desimal eksak BigInt)", () => {
  const target = mulDec("1293.991", "72745");
  assert.equal(target, "94131375.295");
  const got = num(evaluateFormula("=1.293,991*72.745", { decimalComma: true }));
  close(got, Number(target), 1e-6, "hasil mesin vs target eksak");
});

test("presisi: desimal koma dwi-arti ditolak di mode otomatis, tegas di mode eksplisit", () => {
  const auto = parseNumberText("1,234");
  assert.equal(auto.ok, false);
  assert.match(auto.error ?? "", /ambigu/);
  assert.equal(parseNumberText("1,234", true).value, 1.234);
  assert.equal(parseNumberText("1,234", false).value, 1234);
  assert.equal(num(evaluateFormula("=1,234", { decimalComma: true })), 1.234);
});

test("presisi: mode titik memperlakukan koma sebagai pemisah argumen (pesan galat kurang jelas)", () => {
  const r = evaluateFormula("=1,234", { decimalComma: false });
  assert.equal(r.ok, false);
  // Catatan bukti: pesan "angka \"\" tidak lengkap" tidak menjelaskan bahwa koma
  // bukan desimal pada mode titik; parseNumberText("1,234", false) = 1234.
  assert.match((r as { error: string }).error, /tidak lengkap/);
  assert.equal(parseNumberText("1,234", false).value, 1234);
});

test("presisi: mode koma menolak titik desimal tunggal (0.5 harus 0,5)", () => {
  const r = evaluateFormula("=0.5", { decimalComma: true });
  assert.equal(r.ok, false);
  assert.match((r as { error: string }).error, /titik tidak sah/);
  assert.equal(num(evaluateFormula("=0,5", { decimalComma: true })), 0.5);
});

test("presisi: f64 apa adanya (0,1+0,2) tanpa pembulatan dini; tampilan boleh dibulatkan", () => {
  const v = num(evaluateFormula("=0,1+0,2", { decimalComma: true }));
  assert.equal(v, 0.1 + 0.2, "nilai internal harus f64 apa adanya");
  assert.equal(v === 0.3, false, "bukti bahwa tidak ada pembulatan dini");
  assert.equal(round(v, 2), 0.3);
});

test("presisi: ubah desimal tampilan tidak mengubah nilai tersimpan", () => {
  const t: VolumeTable = {
    id: "VT-P",
    name: "Presisi",
    schema: 1,
    columns: [
      { id: "C-P", name: "P", type: "number" },
      { id: "C-L", name: "L", type: "number" },
      { id: "C-OUT", name: "O", type: "formula", dec: 6, role: "output" },
    ],
    rows: [{ id: "R1", cells: { "C-P": { raw: "10,123456789", value: 10.123456789 }, "C-L": { raw: "3", value: 3 }, "C-OUT": { raw: "=C-P*C-L" } } }],
    outputColumnId: "C-OUT",
  };
  const before = evaluateTable(t);
  const full = before.rows[0].cells["C-OUT"].value as number;
  close(full, 30.370370367, 1e-9, "presisi penuh");
  const two = setColumnDecimals(t, "C-OUT", 2);
  const after = evaluateTable(two);
  assert.equal(after.rows[0].cells["C-OUT"].value, full, "nilai tersimpan tidak boleh berubah oleh presisi tampilan");
  assert.equal(cellDisplay(after.rows[0].cells["C-OUT"], two.columns.find((c) => c.id === "C-OUT")!), "30,37");
});

// ---------- HSD ----------

const REF: UniversalEntry[] = [
  { code: "U.01", kind: "upah", name: "Pekerja", unit: "OH", legacyId: "L01", ref: "UJI-SE47|bidang:C.3|kode:U.01|hal:1" },
  { code: "U.03", kind: "bahan", name: "Semen Portland", unit: "kg", legacyId: "M01", ref: "UJI-SE47|bidang:C.3|kode:U.03|hal:2" },
];
const AT = "2026-12-19T00:00:00.000Z";
const hsdRow = (over: Record<string, unknown> = {}) => ({
  code: "U.01",
  kind: "upah",
  name: "Pekerja",
  unit: "OH",
  value: 200000,
  sourceId: "tenaga:3939",
  note: "simulasi",
  ...over,
});
const hsdDoc = (rows: unknown[]) => JSON.stringify({ format: "TR-HSD/1", area: "3374", period: "2026", rows });

function hsdProject(): Project {
  const p = multiTwoBuildings();
  const ia1 = p.items.find((x) => x.id === "IA-1")!;
  ia1.ahsp = "T.01";
  const ia3 = p.items.find((x) => x.id === "IA-3")!;
  ia3.ahsp = "T.01";
  return p;
}

const volumeOf = (p: Project, sheetId: string): [string, number][] =>
  compute(switchSheet(p, sheetId))
    .rows.filter((r) => r.type === "item")
    .map((r) => [r.id, r.volume]);

test("BUKTI: konteks rumus P9 berbeda dari P2/A12 (mode desimal dan parameter bernama)", () => {
  // "0.5" ditolak evaluateTable (mode koma), tetapi diterima cellIssues (mode otomatis).
  const t: VolumeTable = {
    id: "VT-K",
    name: "Konteks",
    schema: 1,
    columns: [
      { id: "K-P", name: "Panjang", type: "number" },
      { id: "K-OUT", name: "O", type: "formula", role: "output" },
    ],
    rows: [{ id: "KR1", cells: { "K-P": { raw: "4", value: 4 }, "K-OUT": { raw: "=0.5*K-P", value: 2 } } }],
    outputColumnId: "K-OUT",
  };
  const ev = evaluateTable(t);
  assert.equal(ev.rows[0].cells["K-OUT"].value, null, "P2 menolak 0.5 pada mode koma desimal");
  const sp = proj([{ id: "KI", level: 0, type: "item", name: "Konteks", unit: "m²", volTables: [t], activeVolTableId: "VT-K" }]);
  const issues = cellIssues(sp);
  assert.ok(!issues.some((i) => /galat rumus/.test(i.msg)), `P9 tidak melihat galat yang P2 laporkan: ${JSON.stringify(issues)}`);
});

test("HSD: harga berubah, volume manual dan tabel TIDAK berubah", () => {
  const p = hsdProject();
  const beforeA = volumeOf(p, SHEET_A);
  const beforeB = volumeOf(p, SHEET_B);
  const beforeCost = compute(switchSheet(p, SHEET_A)).byId.get("IA-1")!;
  const pv = previewUniversal(p, hsdDoc([hsdRow()]), { refs: REF, at: AT });
  assert.deepEqual(pv.errors, [], JSON.stringify(pv.errors));
  const before = pv.totalBefore ?? 0;
  const after = pv.totalAfter ?? 0;
  assert.ok(after > before, `total HSD harus naik: ${before} -> ${after}`);
  const p2 = applyUniversal(p, hsdDoc([hsdRow()]), { refs: REF, at: AT });
  assert.notEqual(p2, p);
  assert.equal(p2.priceOv?.L01, 200000);
  assert.equal(p2.revision, 1);
  assert.deepEqual(volumeOf(p2, SHEET_A), beforeA, "volume sheet A tidak boleh berubah oleh HSD");
  assert.deepEqual(volumeOf(p2, SHEET_B), beforeB, "volume sheet B tidak boleh berubah oleh HSD");
  const afterCost = compute(switchSheet(p2, SHEET_A)).byId.get("IA-1")!;
  assert.equal(afterCost.volume, beforeCost.volume);
  assert.notEqual(afterCost.price, beforeCost.price, "harga satuan harus berubah");
  assert.notEqual(afterCost.total, beforeCost.total, "biaya harus berubah");
});

test("HSD: dokumen 08 sebelum/sesudah identik volumenya", () => {
  const p = hsdProject();
  const p2 = applyUniversal(p, hsdDoc([hsdRow()]), { refs: REF, at: AT });
  const sum = (x: Project) =>
    buildVolumeDoc(x, { scope: { sheetIds: [SHEET_A, SHEET_B] } }).groups.map((g) => [g.sheetId, g.itemId, g.total]);
  assert.deepEqual(sum(p2), sum(p));
});

test("HSD: proyek asal tidak termutasi oleh preview maupun apply", () => {
  const p = hsdProject();
  const snap = JSON.stringify(p);
  previewUniversal(p, hsdDoc([hsdRow()]), { refs: REF, at: AT });
  assert.equal(JSON.stringify(p), snap, "preview tidak boleh memutasi");
  applyUniversal(p, hsdDoc([hsdRow()]), { refs: REF, at: AT });
  assert.equal(JSON.stringify(p), snap, "apply mengembalikan proyek baru");
});
