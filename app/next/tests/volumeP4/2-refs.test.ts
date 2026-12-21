// Uji A4 (P4) — nilai referensi berantai, siklus, target hilang, satuan, lintas sheet,
// dampak (affectedBy), hapus aman (planDeleteRefs) dan pratinjau (refPreview).
// Jalankan dari app/next: node tests/run-report-group.mjs tests/volumeP4/2-refs.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Project, ProjectInfo, WorkItem } from "@/domain/types";
import {
  affectedBy,
  buildRefGraph,
  detachRefsToManual,
  planDeleteRefs,
  refIssues,
  refKey,
  refPreview,
  resolveRefValue,
} from "@/domain/volumeP4";

const info = (name = "Proyek Referensi"): ProjectInfo => ({
  name, lokasi: "Lampung", tahun: 2026, pemilik: "", sumberHarga: "", acuan: "",
  overhead: 0, profit: 0, ppn: 11, durasi: 7, minggu: 0, luas: 0, lantai: 1,
});
const proj = (items: WorkItem[] = [], extra: Partial<Project> = {}): Project =>
  ({ id: "P-REF", info: info(), items, notes: {}, sched: {}, prog: {}, act: {}, hasModel: false, ...extra });
const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

/** Dinding 10×3,5 − pintu − jendela = 25,82; plesteran 2 sisi 51,64; acian & cat mengikuti plesteran. */
function pDasar(extraItems: WorkItem[] = []): Project {
  return proj([
    {
      id: "WI-1", level: 0, type: "item", name: "Dinding", unit: "m²",
      vol: [
        { id: "VR-1", ket: "Dinding bersih", kind: "pl", n: 1, p: 10, l: 3.5 },
        { id: "VR-2", ket: "Dikurangi pintu", kind: "pl", n: -2, p: 0.9, l: 2.1 },
        { id: "VR-3", ket: "Dikurangi jendela", kind: "pl", n: -3, p: 1.5, l: 1.2 },
      ],
    },
    {
      id: "WI-2", level: 0, type: "item", name: "Plesteran & cat", unit: "m²",
      vol: [
        { id: "VR-PLESTER", ket: "Plesteran 2 sisi", kind: "n", n: 1, ref: { kind: "item", id: "WI-1", factor: 2 } },
        { id: "VR-ACIAN", ket: "Acian", kind: "n", n: 1, ref: { kind: "row", id: "VR-PLESTER", itemId: "WI-2" } },
        { id: "VR-CAT", ket: "Cat", kind: "n", n: 1, ref: { kind: "row", id: "VR-PLESTER", itemId: "WI-2" } },
        { id: "VR-USE", ket: "Pemakai dinding", kind: "n", n: 3, ref: { kind: "row", id: "VR-1", factor: 2 } },
      ],
    },
    ...extraItems,
  ]);
}

test("nilai berantai: dinding 25,82 → plesteran 2 sisi 51,64 → acian & cat", () => {
  const p = pDasar();
  const g = buildRefGraph(p);
  const sid = p.id;
  const dinding = resolveRefValue(p, g, { sheetId: sid, itemId: "WI-1" });
  close(dinding.value, 25.82);
  assert.deepEqual(dinding.issues, []);

  const plester = resolveRefValue(p, g, { sheetId: sid, itemId: "WI-2", rowId: "VR-PLESTER" });
  close(plester.value, 51.64);
  assert.equal(plester.chain[0], refKey(sid, "row", "VR-PLESTER"));
  assert.ok(plester.chain.includes(refKey(sid, "item", "WI-1")));

  const acian = resolveRefValue(p, g, { sheetId: sid, itemId: "WI-2", rowId: "VR-ACIAN" });
  close(acian.value, 51.64);
  assert.ok(acian.chain.indexOf(refKey(sid, "row", "VR-PLESTER")) > 0);
  const cat = resolveRefValue(p, g, { sheetId: sid, itemId: "WI-2", rowId: "VR-CAT" });
  close(cat.value, 51.64);

  // Faktor & tanda dipertahankan; dimensi manual baris tidak ditimpa.
  const use = resolveRefValue(p, g, { sheetId: sid, itemId: "WI-2", rowId: "VR-USE" });
  close(use.value, 70);
});

test("faktor dan operasi kurang: nilai target × faktor × tanda", () => {
  const p = proj([
    { id: "WI-A", level: 0, type: "item", name: "A", unit: "m²", vol: [{ id: "R-A", ket: "dasar", kind: "n", n: 8 }] },
    {
      id: "WI-B", level: 0, type: "item", name: "B", unit: "m²",
      vol: [{ id: "R-B", ket: "kurang", kind: "n", n: 99, ref: { kind: "row", id: "R-A", factor: 1.5, op: "kurang" } }],
    },
  ]);
  const g = buildRefGraph(p);
  const r = resolveRefValue(p, g, { sheetId: p.id, itemId: "WI-B", rowId: "R-B" });
  close(r.value, -12);
  assert.deepEqual(r.issues, []);
});

test("siklus: dideteksi graph dan resolver; nilai tidak dianggap nol", () => {
  const p = proj([
    {
      id: "WI-C", level: 0, type: "item", name: "Siklus", unit: "m²",
      vol: [
        { id: "R-A", ket: "A", kind: "n", n: 1, ref: { kind: "row", id: "R-B" } },
        { id: "R-B", ket: "B", kind: "n", n: 1, ref: { kind: "row", id: "R-A" } },
      ],
    },
  ]);
  const g = buildRefGraph(p);
  const issues = refIssues(p, g);
  assert.ok(issues.some((i) => i.code === "VOL-REF-CYCLE"), JSON.stringify(issues));
  const r = resolveRefValue(p, g, { sheetId: p.id, itemId: "WI-C", rowId: "R-A" });
  assert.ok(Number.isNaN(r.value));
  assert.ok(r.issues.some((i) => i.code === "VOL-REF-CYCLE"));
  assert.deepEqual(affectedBy(g, [refKey(p.id, "row", "R-A")]), [refKey(p.id, "row", "R-B")]);
});

test("target hilang/lintas proyek: issue eksplisit, nilai manual dipakai (bukan 0)", () => {
  const p = proj([
    {
      id: "WI-M", level: 0, type: "item", name: "Hilang", unit: "m²",
      vol: [
        { id: "R-M", ket: "manual", kind: "n", n: 7, ref: { kind: "row", id: "VR-TIDAK-ADA" } },
        { id: "R-S", ket: "lintas", kind: "n", n: 2, ref: { kind: "row", id: "VR-1", sheetId: "SHT-LAIN" } },
      ],
    },
  ]);
  const g = buildRefGraph(p);
  const issues = refIssues(p, g);
  assert.ok(issues.some((i) => i.code === "VOL-REF-TARGET" && /VR-TIDAK-ADA/.test(i.msg)));
  assert.ok(issues.some((i) => i.code === "VOL-REF-TARGET" && /SHT-LAIN/.test(i.msg)));
  const r = resolveRefValue(p, g, { sheetId: p.id, itemId: "WI-M", rowId: "R-M" });
  assert.equal(r.value, 7);
  assert.ok(r.issues.some((i) => i.code === "VOL-REF-TARGET"));
});

test("satuan target berbeda dilaporkan tanpa menebak konversi", () => {
  const p = proj([
    { id: "WI-1", level: 0, type: "item", name: "Luas", unit: "m²", vol: [{ id: "R-1", ket: "x", kind: "n", n: 2 }] },
    { id: "WI-2", level: 0, type: "item", name: "Beton", unit: "m³", vol: [{ id: "R-2", ket: "y", kind: "n", n: 1, ref: { kind: "item", id: "WI-1" } }] },
  ]);
  const issues = refIssues(p);
  assert.ok(issues.some((i) => i.code === "VOL-REF-UNIT"), JSON.stringify(issues));
});

test("refIds sel ambigu dilaporkan; nilai cache dipertahankan", () => {
  const p = proj([
    { id: "DUP", level: 0, type: "item", name: "Pekerjaan DUP", unit: "m²" },
    {
      id: "WI-A", level: 0, type: "item", name: "Tabel", unit: "m²",
      vol: [{ id: "DUP", ket: "Baris DUP", kind: "n", n: 2 }],
      volTables: [{
        id: "VT-A", name: "T", schema: 1,
        columns: [{ id: "VC-REF", name: "Ref", type: "reference" }],
        rows: [{ id: "VTR-A", cells: { "VC-REF": { value: 9, refIds: ["DUP"] } } }],
        outputColumnId: "VC-REF",
      }],
      activeVolTableId: "VT-A",
    },
  ]);
  const issues = refIssues(p);
  assert.ok(issues.some((i) => i.code === "VOL-REF" && /ambigu/.test(i.msg)), JSON.stringify(issues));
  const g = buildRefGraph(p);
  const r = resolveRefValue(p, g, { sheetId: p.id, itemId: "WI-A", rowId: "VTR-A", tableId: "VT-A", columnId: "VC-REF" });
  assert.equal(r.value, 9);
  assert.ok(r.issues.some((i) => i.code === "VOL-REF" && /ambigu/.test(i.msg)));
});

test("referensi lintas RAB memakai sheetId eksplisit dan tetap dalam satu proyek", () => {
  const sheetB = proj([
    { id: "WI-B", level: 0, type: "item", name: "Sheet B", unit: "m²", vol: [{ id: "VR-B", ket: "nilai B", kind: "n", n: 4 }] },
  ]);
  const p: Project = {
    ...proj([
      { id: "WI-A", level: 0, type: "item", name: "Sheet A", unit: "m²", vol: [{ id: "VR-A", ket: "ambil B", kind: "n", n: 1, ref: { kind: "row", id: "VR-B", sheetId: "SHT-B" } }] },
    ]),
    multiRab: {
      version: 1,
      activeId: "SHT-A",
      nodes: [
        { id: "SHT-A", parentId: null, kind: "rab", name: "A" },
        { id: "SHT-B", parentId: null, kind: "rab", name: "B" },
      ],
      sheets: { "SHT-B": sheetB },
    },
  };
  const g = buildRefGraph(p);
  const r = resolveRefValue(p, g, { sheetId: "SHT-A", itemId: "WI-A", rowId: "VR-A" });
  close(r.value, 4);
  assert.ok(r.chain.includes(refKey("SHT-B", "row", "VR-B")));
  assert.ok(!refIssues(p, g).some((i) => i.code === "VOL-REF-TARGET"));
});

test("affectedBy: dependen langsung dan berantai, urutan BFS deterministik", () => {
  const p = pDasar();
  const g = buildRefGraph(p);
  const sid = p.id;
  const dariPlester = affectedBy(g, [refKey(sid, "row", "VR-PLESTER")]);
  assert.deepEqual(dariPlester, [refKey(sid, "row", "VR-ACIAN"), refKey(sid, "row", "VR-CAT")]);
  const dariDinding = affectedBy(g, [refKey(sid, "row", "VR-1")]);
  assert.ok(dariDinding.includes(refKey(sid, "row", "VR-USE")));
});

test("planDeleteRefs: blokir bila masih dirujuk, termasuk lewat perluasan item/sheet", () => {
  const p = pDasar();
  const b1 = planDeleteRefs(p, ["VR-1"]);
  assert.equal(b1.allowed, false);
  assert.ok(b1.blocked.some((b) => b.id === "VR-1" && b.by.length > 0));
  assert.equal(planDeleteRefs(p, ["VR-3"]).allowed, true);
  const bItem = planDeleteRefs(p, ["WI-1"]);
  assert.equal(bItem.allowed, false);
  // Seluruh sheet: referensi internal ikut terhapus, jadi aman.
  assert.equal(planDeleteRefs(p, [p.id]).allowed, true);
});

test("refPreview: sebelum vs sesudah pelepasan target per baris terdampak", () => {
  const p = pDasar();
  const prevRow = refPreview(p, "VR-1");
  const use = prevRow.find((r) => r.rowId === "VR-USE");
  assert.ok(use, JSON.stringify(prevRow));
  close(use.before, 70);
  close(use.after, 3);
  close(use.delta, -67);

  const prevItem = refPreview(p, "WI-1");
  const plester = prevItem.find((r) => r.rowId === "VR-PLESTER");
  assert.ok(plester, JSON.stringify(prevItem));
  close(plester.before, 51.64);
  close(plester.after, 1);
  close(plester.delta, -50.64);
  const acian = prevItem.find((r) => r.rowId === "VR-ACIAN");
  assert.ok(acian);
  close(acian.before, 51.64);
  close(acian.after, 1);
});

test("putus ke manual: ref dihapus, nilai manual dipertahankan, kolom terkunci menolak", () => {
  const p = pDasar();
  const res = detachRefsToManual(p, ["VR-1"]);
  assert.equal(res.blocked.length, 0);
  assert.ok(res.detached.some((e) => e.rowId === "VR-USE" && e.kind === "row"));
  const use = res.project.items.find((i) => i.id === "WI-2")?.vol?.find((r) => r.id === "VR-USE");
  assert.equal(use?.ref, undefined);
  assert.equal(use?.n, 3);
  // Masukan utuh.
  assert.ok(p.items.find((i) => i.id === "WI-2")?.vol?.find((r) => r.id === "VR-USE")?.ref);

  // Sel referensi: hanya refIds target yang dibuang.
  const pCell = proj([
    { id: "WI-1", level: 0, type: "item", name: "Sumber", unit: "m²", vol: [{ id: "VR-1", ket: "a", kind: "n", n: 1 }, { id: "VR-2", ket: "b", kind: "n", n: 2 }] },
    {
      id: "WI-T", level: 0, type: "item", name: "Tabel", unit: "m²",
      volTables: [{
        id: "VT-T", name: "T", schema: 1,
        columns: [{ id: "VC-R", name: "Ref", type: "reference" }],
        rows: [{ id: "VTR-T", cells: { "VC-R": { value: 3, refIds: ["VR-1", "VR-2"] } } }],
        outputColumnId: "VC-R",
      }],
      activeVolTableId: "VT-T",
    },
  ]);
  const resCell = detachRefsToManual(pCell, ["VR-1"]);
  assert.deepEqual(resCell.project.items.find((i) => i.id === "WI-T")?.volTables?.[0].rows[0].cells["VC-R"].refIds, ["VR-2"]);
  assert.equal(resCell.project.items.find((i) => i.id === "WI-T")?.volTables?.[0].rows[0].cells["VC-R"].value, 3);

  // Kolom terkunci: ditolak tanpa force; dengan force eksplisit boleh.
  const pLock = proj([{
    id: "WI-L", level: 0, type: "item", name: "Kunci", unit: "m²",
    vol: [{ id: "VR-1", ket: "x", kind: "n", n: 2 }],
    volTables: [{
      id: "VT-L", name: "T", schema: 1,
      columns: [{ id: "VC-L", name: "Ref", type: "reference", ref: { kind: "row", id: "VR-1" }, locked: true }],
      rows: [{ id: "VTR-L", cells: {} }],
    }],
    activeVolTableId: "VT-L",
  }]);
  const blocked = detachRefsToManual(pLock, ["VR-1"]);
  assert.equal(blocked.blocked.length, 1);
  assert.equal(blocked.project, pLock);
  const forced = detachRefsToManual(pLock, ["VR-1"], { force: true });
  assert.equal(forced.blocked.length, 0);
  assert.equal(forced.project.items[0].volTables?.[0].columns[0].ref, undefined);
});
