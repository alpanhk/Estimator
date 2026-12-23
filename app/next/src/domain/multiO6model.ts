// O6 MultiEkspor — model baca-saja pohon MultiRAB untuk keperluan ekspor.
//
// Batas pemilikan (ROADMAP O):
// - Pohon MultiRab adalah kontrak O1 (A1, domain/multiO.ts): tipe dan pembaca
//   (listSheets/areaOf/lockedO/validateMulti) diimpor langsung dari sana; tidak ada
//   cermin tipe atau stub O1 yang tersisa.
// - Semua angka memakai jalur KANONIS yang sudah ada: canonicalTotalsForRevision()
//   (DTO + computeCanonical yang sama dengan layar/Rust), bukan penjumlahan ganda.
// - Setiap sheet dihitung SEKALI. Tidak ada referensi siklik yang diikuti.
import { RES_MAP } from "@/data/master";
import { ahspByCode, compute } from "@/domain/compute";
import { canonicalTotalsForRevision, type CanonicalTotals } from "@/domain/catalogProject";
import type { Project } from "@/domain/types";
import { areaOf, listSheets, lockedO, validateMulti, type MultiNode, type MultiRab } from "./multiO";
import { bacaAlatSmkk, ringkasSmkk, type SmkkRingkas } from "./alatSmkk";
import { hasNonppnSource } from "./n3canonical";
import { effectiveRounding } from "./nextRequest";

// ===================== Kontrak O1 (A1, domain/multiO.ts) =====================
// O6 memakai tipe dan pembaca milik A1; tipe di bawah hanya alias agar pemanggil
// O6 tidak perlu tahu asal kontraknya. Tidak ada perilaku O1 yang di-stub.
export type MultiO6NodeKind = MultiNode["kind"];
export type MultiO6Node = MultiNode;
export type MultiO6Rab = MultiRab;
export type MultiO6Project = Project;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** multiRab yang bentuk luarnya sah, atau undefined (proyek tunggal). Bentuk rusak diabaikan, bukan ditebak. */
export function multiOf(p: Project): MultiO6Rab | undefined {
  const m = p.multiRab;
  if (!isRecord(m)) return undefined;
  if (m.version !== 1 || !Array.isArray(m.nodes) || !isRecord(m.sheets) || typeof m.activeId !== "string") return undefined;
  return m;
}

/** Proyek polos: buang multiRab hanya bila ada (identitas dipertahankan bila sudah polos). */
export function plainProject(p: Project): Project {
  if (!multiOf(p)) return p;
  const { multiRab: _drop, ...rest } = p;
  void _drop;
  return rest;
}

// ===================== Indeks pohon =====================
export interface MultiIndex {
  byId: Map<string, MultiO6Node>;
  children: Map<string | null, MultiO6Node[]>;
  parentOf: Map<string, string | null>;
  /** ID yang muncul lebih dari sekali (entri pertama dipakai, sisanya diabaikan). */
  duplicateIds: string[];
}

export function indexMulti(m: MultiO6Rab): MultiIndex {
  const byId = new Map<string, MultiO6Node>();
  const duplicateIds: string[] = [];
  for (const n of m.nodes) {
    if (!n || typeof n.id !== "string" || !n.id) continue;
    if (byId.has(n.id)) {
      duplicateIds.push(n.id);
      continue;
    }
    byId.set(n.id, n);
  }
  const children = new Map<string | null, MultiO6Node[]>();
  const parentOf = new Map<string, string | null>();
  for (const n of byId.values()) {
    // Induk tak dikenal / diri sendiri diperlakukan sebagai root (dicatat validasi).
    const pid = n.parentId && n.parentId !== n.id && byId.has(n.parentId) ? n.parentId : null;
    parentOf.set(n.id, pid);
    const arr = children.get(pid) ?? [];
    arr.push(n);
    children.set(pid, arr);
  }
  return { byId, children, parentOf, duplicateIds };
}

/** Rantai induk dari root ke node (tanpa node), aman terhadap siklus. */
export function ancestorsOf(index: MultiIndex, id: string): MultiO6Node[] {
  const out: MultiO6Node[] = [];
  const seen = new Set<string>([id]);
  let cur = index.parentOf.get(id) ?? null;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const n = index.byId.get(cur);
    if (!n) break;
    out.unshift(n);
    cur = index.parentOf.get(cur) ?? null;
  }
  return out;
}

/** True bila id nenek moyang (termasuk diri) ada pada rantai node. */
function chainHas(index: MultiIndex, id: string, pred: (n: MultiO6Node) => boolean): boolean {
  const seen = new Set<string>();
  let cur: string | null = id;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const n = index.byId.get(cur);
    if (n && pred(n)) return true;
    cur = index.parentOf.get(cur) ?? null;
  }
  return false;
}

/** Area kode wilayah empat digit terdekat (diri lalu induk). */
export function areaOfNode(index: MultiIndex, id: string): string {
  const seen = new Set<string>();
  let cur: string | null = id;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const n = index.byId.get(cur);
    if (n && typeof n.area === "string" && /^\d{4}$/.test(n.area.trim())) return n.area.trim();
    cur = index.parentOf.get(cur) ?? null;
  }
  return "";
}

/** Kunci warisan: node terkunci atau salah satu induknya terkunci. */
export function lockedOfNode(index: MultiIndex, id: string): boolean {
  return chainHas(index, id, (n) => n.locked === true);
}

/** Urutan pohon seluruh node (saudara mengikuti urutan array), aman terhadap siklus. */
export function treeOrder(m: MultiO6Rab): MultiO6Node[] {
  const index = indexMulti(m);
  const out: MultiO6Node[] = [];
  const seen = new Set<string>();
  const walk = (parentId: string | null) => {
    for (const n of index.children.get(parentId) ?? []) {
      if (seen.has(n.id)) continue;
      seen.add(n.id);
      out.push(n);
      walk(n.id);
    }
  };
  walk(null);
  return out;
}

// ===================== Sheet dan lingkup =====================
export interface SheetRef {
  /** null = sheet implisit proyek tunggal / sheet aktif tanpa node. */
  node: MultiO6Node | null;
  project: Project;
  /** Nenek moyang dari root ke induk langsung (tanpa node ini). */
  path: MultiO6Node[];
  gedung: MultiO6Node | null;
  lokasi: MultiO6Node | null;
  area: string;
  locked: boolean;
  title: string;
  active: boolean;
}

function nodeOfKind(index: MultiIndex, id: string, kind: MultiO6NodeKind): MultiO6Node | null {
  const seen = new Set<string>();
  let cur: string | null = id;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const n = index.byId.get(cur);
    if (n && n.kind === kind) return n;
    cur = index.parentOf.get(cur) ?? null;
  }
  return null;
}

function rootRef(p: Project): SheetRef {
  return { node: null, project: p, path: [], gedung: null, lokasi: null, area: "", locked: false, title: p.info?.name?.trim() || p.id, active: true };
}

function refOf(p: Project, m: MultiO6Rab, index: MultiIndex, stored: Project, node: MultiO6Node): SheetRef {
  // Sheet aktif: pakai objek root apa adanya agar memo/kanonis tetap ter-cache.
  const project = node.id === m.activeId ? p : plainProject(stored);
  return {
    node,
    project,
    path: ancestorsOf(index, node.id),
    gedung: nodeOfKind(index, node.id, "gedung"),
    lokasi: nodeOfKind(index, node.id, "lokasi"),
    area: areaOf(p, node.id), // warisan area milik A1
    locked: lockedO(p, node.id), // warisan kunci milik A1
    title: node.name?.trim() || project.info?.name?.trim() || node.id,
    active: node.id === m.activeId,
  };
}

/**
 * Sheet dalam urutan pohon. Proyek tanpa multiRab = satu sheet implisit.
 * Multi memakai listSheets() A1 (enumurasi resmi, urutan pohon); node tanpa
 * sheet tidak dikarang (validateMulti melaporkannya).
 */
export function listSheetRefs(p: Project): SheetRef[] {
  const m = multiOf(p);
  if (!m) return [rootRef(p)];
  const index = indexMulti(m);
  const out = listSheets(p).map((s) => refOf(p, m, index, s.project, s.node));
  // activeId menggantung (tidak ada di pohon): proyek aktif tetap harus ikut terekspor.
  if (!out.some((r) => r.project === p)) out.unshift(rootRef(p));
  return out;
}

export function sheetRefOf(p: Project, id: string | null): SheetRef | null {
  if (!id) return null;
  return listSheetRefs(p).find((r) => r.node?.id === id) ?? null;
}

export type ScopeLevel = "semua" | "lokasi" | "gedung" | "rab" | "disiplin";
export interface ScopeOption {
  id: string;
  level: ScopeLevel;
  name: string;
  label: string;
  count: number;
}

const scopeHas = (ref: SheetRef, nodeId: string): boolean =>
  ref.node?.id === nodeId || ref.path.some((n) => n.id === nodeId);

const disciplineKey = (s: string): string => s.trim().toLowerCase();

/**
 * Pilihan lingkup: semua, tiap lokasi/gedung/RAB, dan disiplin (nama RAB yang
 * dipakai berulang lintas gedung; nama tunggal tidak dijadikan disiplin palsu).
 */
export function scopeOptions(p: Project): ScopeOption[] {
  const refs = listSheetRefs(p);
  const out: ScopeOption[] = [{ id: "semua", level: "semua", name: "Semua", label: `Semua RAB (${refs.length})`, count: refs.length }];
  const m = multiOf(p);
  if (!m) return out;
  for (const n of treeOrder(m)) {
    const count = refs.filter((r) => scopeHas(r, n.id)).length;
    if (!count) continue;
    if (n.kind === "lokasi") out.push({ id: `lokasi:${n.id}`, level: "lokasi", name: n.name, label: `Lokasi: ${n.name} (${count} RAB)`, count });
    else if (n.kind === "gedung") out.push({ id: `gedung:${n.id}`, level: "gedung", name: n.name, label: `Gedung: ${n.name} (${count} RAB)`, count });
    else if (n.kind === "rab") out.push({ id: `rab:${n.id}`, level: "rab", name: n.name, label: `RAB: ${n.name} (1 RAB)`, count: 1 });
  }
  const groups = new Map<string, { name: string; count: number }>();
  for (const r of refs) {
    if (!r.node || r.node.kind !== "rab") continue;
    const k = disciplineKey(r.title);
    const g = groups.get(k) ?? { name: r.title, count: 0 };
    g.count += 1;
    groups.set(k, g);
  }
  for (const [k, g] of groups) {
    if (g.count < 2) continue; // satu RAB = lingkup RAB, bukan disiplin
    out.push({ id: `disiplin:${k}`, level: "disiplin", name: g.name, label: `Disiplin: ${g.name} (${g.count} RAB)`, count: g.count });
  }
  return out;
}

/** Sheet untuk satu lingkup; urutan pohon dipertahankan, tidak ada duplikat. */
export function sheetsForScope(p: Project, scopeId: string): SheetRef[] {
  const refs = listSheetRefs(p);
  const id = String(scopeId ?? "").trim() || "semua";
  const pick = (fn: (r: SheetRef) => boolean): SheetRef[] => {
    const out: SheetRef[] = [];
    const seen = new Set<string>();
    for (const r of refs) {
      if (!fn(r)) continue;
      const key = r.node?.id ?? "__root__";
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(r);
    }
    return out;
  };
  if (id === "semua") return refs;
  const cut = id.indexOf(":");
  const level = cut < 0 ? id : id.slice(0, cut);
  const target = cut < 0 ? "" : id.slice(cut + 1);
  if (level === "lokasi" || level === "gedung") return pick((r) => scopeHas(r, target));
  if (level === "rab") return pick((r) => r.node?.id === target);
  if (level === "disiplin") return pick((r) => !!r.node && r.node.kind === "rab" && disciplineKey(r.title) === disciplineKey(target));
  return [];
}

export interface ScopeSummary {
  sheets: number;
  counted: number;
  unavailable: number;
  gedung: number;
  lokasi: number;
  dasar: number;
  ppn: number;
  /**
   * Nama lama: Σ totalAkhir kanonis (sebelum pembulatan, sesudah PPN).
   * Sama dengan `basis` dan dengan `total` rekapO A4 — BUKAN total resmi
   * bila proyek memakai pembulatan. Jangan dipakai sebagai angka final.
   */
  total: number;
  /** Σ totalAkhir kanonis per sheet: dasar sebelum pembulatan (sesudah PPN). */
  basis: number;
  /** Σ pembulatan kanonis per sheet (bulat − totalAkhir per sheet). */
  pembulatan: number;
  /** Σ bulat kanonis per sheet: total resmi setelah pembulatan. */
  bulat: number;
  /** Alias tegas dari `bulat` untuk tampilan dan ekspor. */
  totalResmi: number;
  /** Σ RAP kanonis (componentDirect) per sheet — dasar langsung, tanpa markup/PPN/pembulatan. */
  rap: number;
}

/** Ringkasan satu lingkup: tiap sheet dijumlah TEPAT sekali. Pembulatan TIDAK dihitung ulang di sini. */
export function scopeSummary(refs: readonly SheetRef[]): ScopeSummary {
  let dasar = 0;
  let ppn = 0;
  let basis = 0;
  let pembulatan = 0;
  let bulat = 0;
  let counted = 0;
  let unavailable = 0;
  let rap = 0;
  const gedung = new Set<string>();
  const lokasi = new Set<string>();
  for (const ref of refs) {
    if (ref.gedung) gedung.add(ref.gedung.id);
    if (ref.lokasi) lokasi.add(ref.lokasi.id);
    const t = totalsOf(ref.project);
    if (!t) {
      unavailable += 1;
      continue;
    }
    counted += 1;
    dasar += t.summary.a;
    ppn += t.summary.pajak;
    basis += t.summary.totalAkhir;
    pembulatan += t.summary.pembulatan;
    bulat += t.summary.bulat;
    rap += t.summary.rap ?? 0;
  }
  return { sheets: refs.length, counted, unavailable, gedung: gedung.size, lokasi: lokasi.size, dasar, ppn, total: basis, basis, pembulatan, bulat, totalResmi: bulat, rap };
}

/** Total kanonis satu sheet (null = DTO tidak dapat dibangun/dihitung; jangan dikarang). */
export function totalsOf(p: Project): CanonicalTotals | null {
  return canonicalTotalsForRevision(p);
}

/**
 * Faktor alokasi markup per baris agar Σ(qty × harga × faktor) = subtotal kanonis
 * (kontrak laporan: markup proyek dialokasikan per baris, dihitung SEKALI).
 * smkk tidak ikut karena DTO proyek NEXT selalu mengirim smkk 0.
 */
export function allocationFactor(t: CanonicalTotals): number {
  const direct = t.summary.direct;
  if (!(direct > 0) || !isFinite(direct) || !isFinite(t.summary.a)) return 1;
  return t.summary.a / direct;
}

export interface ResourceRecapLine {
  key: string;
  code: string;
  name: string;
  unit: string;
  unitPrice: number;
  qty: number;
  amount: number;
  sheets: string[];
}

export interface AhspRecapLine {
  key: string;
  code: string;
  name: string;
  unit: string;
  price: number;
  qty: number;
  amount: number;
  sheets: string[];
  /** Jumlah harga berbeda untuk kode yang sama pada lingkup ini (1 = seragam). */
  priceGroups: number;
}

export interface RecapSkipped {
  sheet: string;
  reason: string;
}

export interface ResourceRecap {
  lines: ResourceRecapLine[];
  skipped: RecapSkipped[];
}

/**
 * Rekap kebutuhan sumber daya lintas sheet. Kunci = kode + satuan + harga satuan:
 * harga berbeda TIDAK PERNAH digabung menjadi satu baris.
 */
export function resourceRecap(refs: readonly SheetRef[]): ResourceRecap {
  const map = new Map<string, ResourceRecapLine>();
  const skipped: RecapSkipped[] = [];
  for (const ref of refs) {
    const t = totalsOf(ref.project);
    if (!t) {
      skipped.push({ sheet: ref.title, reason: "total kanonis tidak tersedia" });
      continue;
    }
    for (const n of t.needs) {
      const r = ref.project.customResources?.find((x) => x.id === n.code) ?? RES_MAP.get(n.code);
      const unit = r?.unit ?? "";
      const key = `${n.code}|${unit}|${n.unitPrice}`;
      const line = map.get(key) ?? {
        key,
        code: n.code,
        name: r?.name ?? n.code,
        unit,
        unitPrice: n.unitPrice,
        qty: 0,
        amount: 0,
        sheets: [],
      };
      line.qty += isFinite(n.qty) ? n.qty : 0;
      if (!line.sheets.includes(ref.title)) line.sheets.push(ref.title);
      map.set(key, line);
    }
  }
  const lines = [...map.values()].map((l) => ({ ...l, amount: l.qty * l.unitPrice }));
  lines.sort((a, b) => a.code.localeCompare(b.code) || a.unit.localeCompare(b.unit) || a.unitPrice - b.unitPrice);
  return { lines, skipped };
}

export interface AhspRecap {
  lines: AhspRecapLine[];
  skipped: RecapSkipped[];
}

/**
 * Dedup pemakaian AHSP lintas sheet. Satu baris = kode + satuan + harga satuan;
 * kode yang sama dengan harga berbeda tampil sebagai baris terpisah (tidak dicampur).
 * Harga di sini adalah harga dasar analisa (tanpa markup proyek).
 */
export function ahspRecap(refs: readonly SheetRef[]): AhspRecap {
  const map = new Map<string, AhspRecapLine>();
  const pricesByCode = new Map<string, Set<number>>();
  const skipped: RecapSkipped[] = [];
  for (const ref of refs) {
    const t = totalsOf(ref.project);
    if (!t) {
      skipped.push({ sheet: ref.title, reason: "total kanonis tidak tersedia" });
      continue;
    }
    const c = compute(ref.project);
    for (const row of c.rows) {
      if (row.type !== "item" || !row.ahsp) continue;
      const cr = t.byId.get(row.id);
      const qty = cr?.qty ?? row.volume;
      const price = cr?.hsp ?? row.price;
      const a = ahspByCode(ref.project, row.ahsp);
      const unit = a?.unit ?? row.unit;
      const name = a?.name ?? `(AHSP ${row.ahsp} tidak ditemukan)`;
      const key = `${row.ahsp}|${unit}|${price}`;
      const line = map.get(key) ?? { key, code: row.ahsp, name, unit, price, qty: 0, amount: 0, sheets: [], priceGroups: 1 };
      line.qty += isFinite(qty) ? qty : 0;
      if (!line.sheets.includes(ref.title)) line.sheets.push(ref.title);
      map.set(key, line);
      const setKey = `${row.ahsp}|${unit}`;
      const set = pricesByCode.get(setKey) ?? new Set<number>();
      set.add(price);
      pricesByCode.set(setKey, set);
    }
  }
  const lines = [...map.values()].map((l) => ({ ...l, amount: l.qty * l.price, priceGroups: pricesByCode.get(`${l.code}|${l.unit}`)?.size ?? 1 }));
  lines.sort((a, b) => a.code.localeCompare(b.code) || a.unit.localeCompare(b.unit) || a.price - b.price);
  return { lines, skipped };
}

export interface BuildingGroup {
  id: string;
  name: string;
  refs: SheetRef[];
}

/** Kelompok per gedung (untuk PDF terpisah). Tanpa gedung: per lokasi, lalu proyek. */
export function buildingGroups(p: Project, scopeId = "semua"): BuildingGroup[] {
  const refs = sheetsForScope(p, scopeId);
  const map = new Map<string, BuildingGroup>();
  for (const r of refs) {
    const id = r.gedung?.id ?? (r.lokasi ? `L:${r.lokasi.id}` : "ROOT");
    const name = r.gedung?.name ?? r.lokasi?.name ?? (r.node ? r.project.info.name : p.info.name) ?? "Proyek";
    const g = map.get(id) ?? { id, name: name.trim() || id, refs: [] };
    g.refs.push(r);
    map.set(id, g);
  }
  return [...map.values()];
}

// ===================== Validasi =====================
/**
 * Masalah struktur dari otoritas A1 (validateMulti). O6 tidak punya daftar
 * masalah kedua; ekspor hanya membaca hasilnya untuk peringatan.
 */
export function validateMultiRefs(p: Project): string[] {
  return validateMulti(p);
}

/**
 * Peringatan struktur yang hanya menyangkut rantai node lembar terpilih
 * (diri + leluhur). Pesan tentang node di luar lingkup tidak ikut dilaporkan
 * sebagai peringatan lingkup ini; pesan global tanpa id terpilih hanya
 * dipertahankan bila tidak ada node multi terpilih (proyek tunggal/root).
 * Peringatan BUKAN penahan: penahan ekspor ada di exportBlockers().
 */
export function scopedMultiWarnings(p: Project, refs: readonly SheetRef[]): string[] {
  const msgs = validateMultiRefs(p);
  if (!msgs.length) return msgs;
  const ids = new Set<string>();
  for (const ref of refs) {
    if (ref.node) ids.add(ref.node.id);
    for (const n of ref.path) ids.add(n.id);
    if (ref.gedung) ids.add(ref.gedung.id);
    if (ref.lokasi) ids.add(ref.lokasi.id);
  }
  return msgs.filter((msg) => {
    for (const id of ids) if (msg.includes(`"${id}"`)) return true;
    return ids.size === 0;
  });
}

export interface ExportBlocker {
  /** Judul lembar penahan (nama node RAB, atau judul sheet terpilih). */
  sheet: string;
  nodeId: string | null;
  reason: string;
}

const SUMMARY_FIELDS = ["a", "x", "dpp", "pajak", "totalAkhir", "pembulatan", "bulat", "ppnRate"] as const;

function summaryProblems(t: CanonicalTotals): string[] {
  const s = t.summary;
  const bad = SUMMARY_FIELDS.filter((f) => !Number.isFinite(s[f]));
  if (bad.length) return [`ringkasan kanonis tidak finite pada ${bad.join(", ")}`];
  const out: string[] = [];
  // Toleransi sen: selisih kanonis sejati persis nol; toleransi hanya untuk
  // pembulatan sen floating-point, bukan untuk menoleransi rumus yang rusak.
  const rel = (label: string, actual: number, expected: number): void => {
    const tol = Math.max(0.05, Math.abs(expected) * 1e-9, Math.abs(actual) * 1e-9);
    if (Math.abs(actual - expected) > tol) out.push(`${label} tidak konsisten: ${actual} != ${expected}`);
  };
  rel("DPP (Jumlah - NONPPN)", s.dpp, s.a - s.x);
  rel("totalAkhir (Jumlah + PPN)", s.totalAkhir, s.a + s.pajak);
  rel("bulat (totalAkhir + pembulatan)", s.bulat, s.totalAkhir + s.pembulatan);
  return out;
}

/** Id diri + leluhur node pada indeks pohon (aman siklus). */
function chainIds(index: MultiIndex, id: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  let cur: string | null = id;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    out.push(cur);
    cur = index.parentOf.get(cur) ?? null;
  }
  return out;
}

/** Id kelompok gedung sama dengan buildingGroups(): gedung, lalu `L:<lokasi>`, lalu ROOT. */
function groupIdOfNode(index: MultiIndex, node: MultiO6Node): string {
  const g = nodeOfKind(index, node.id, "gedung");
  if (g) return g.id;
  const l = nodeOfKind(index, node.id, "lokasi");
  return l ? `L:${l.id}` : "ROOT";
}

/**
 * Node RAB yang dimaksudkan oleh satu lingkup, dari pohon (bukan dari daftar
 * sheet yang berhasil dimuat). Node yang sheet-nya hilang tetap terhitung di
 * sini agar hilang-diam-diamnya terdeteksi sebagai penahan.
 */
function intendedRabNodes(p: Project, scopeId: string): MultiO6Node[] {
  const m = multiOf(p);
  if (!m) return [];
  const index = indexMulti(m);
  const ordered = treeOrder(m).filter((n) => n.kind === "rab");
  const seen = new Set(ordered.map((n) => n.id));
  const rabs = [...ordered];
  for (const n of index.byId.values()) {
    if (n.kind === "rab" && !seen.has(n.id)) {
      seen.add(n.id);
      rabs.push(n);
    }
  }
  const id = String(scopeId ?? "").trim() || "semua";
  if (id === "semua") return rabs;
  const cut = id.indexOf(":");
  const level = cut < 0 ? id : id.slice(0, cut);
  const target = cut < 0 ? "" : id.slice(cut + 1);
  if (level === "lokasi" || level === "gedung") return rabs.filter((n) => chainIds(index, n.id).includes(target));
  if (level === "rab") return rabs.filter((n) => n.id === target);
  if (level === "disiplin") return rabs.filter((n) => disciplineKey(n.name?.trim() || n.id) === disciplineKey(target));
  return [];
}

/**
 * Masalah PENAHAN ekspor, hanya untuk lembar dalam lingkup pilihan:
 * - total kanonis sheet terpilih tidak tersedia / tidak finite / tidak
 *   konsisten (bulat != totalAkhir + pembulatan, dst.);
 * - node RAB yang dimaksudkan lingkup tidak punya sheet di pohon (listSheets
 *   melewatkannya diam-diam) — inilah yang membuat ekspor parsial terlihat sah;
 * - node yang sama muncul lebih dari sekali dalam lingkup (risiko hitung ganda).
 *
 * Masalah hitung per baris (compute().issues, mis. kode AHSP hilang yang masih
 * bisa ditampilkan sebagai draf MASALAH) sengaja BUKAN penahan di sini —
 * perilaku draf itu adalah kontrak lama XLSX yang dipertahankan.
 * `onlyGroupId` membatasi node hilang ke satu kelompok gedung (PDF per gedung).
 */
export function exportBlockers(p: Project, refs: readonly SheetRef[], scopeId = "semua", onlyGroupId?: string): ExportBlocker[] {
  const out: ExportBlocker[] = [];
  for (const ref of refs) {
    const t = totalsOf(ref.project);
    if (!t) {
      out.push({
        sheet: ref.title,
        nodeId: ref.node?.id ?? null,
        reason: "total kanonis tidak tersedia — sheet tidak dapat dihitung kanonis dari snapshot proyeknya; ekspor dibatalkan agar tidak ada angka palsu",
      });
      continue;
    }
    for (const reason of summaryProblems(t)) out.push({ sheet: ref.title, nodeId: ref.node?.id ?? null, reason });
  }

  const counts = new Map<string, { ref: SheetRef; count: number }>();
  for (const ref of refs) {
    const key = ref.node?.id ?? "__root__";
    const hit = counts.get(key);
    if (hit) hit.count += 1;
    else counts.set(key, { ref, count: 1 });
  }
  for (const { ref, count } of counts.values()) {
    if (count > 1) {
      out.push({
        sheet: ref.title,
        nodeId: ref.node?.id ?? null,
        reason: `node yang sama muncul ${count} kali dalam lingkup pilihan — ekspor dibatalkan agar tidak dihitung/dicetak ganda`,
      });
    }
  }

  const m = multiOf(p);
  if (m) {
    const index = indexMulti(m);
    const refIds = new Set(refs.map((r) => r.node?.id).filter((x): x is string => !!x));
    const structural = validateMultiRefs(p);
    for (const node of intendedRabNodes(p, scopeId)) {
      if (refIds.has(node.id)) continue;
      if (onlyGroupId !== undefined && groupIdOfNode(index, node) !== onlyGroupId) continue;
      const vm = structural.find((msg) => msg.includes(`"${node.id}"`));
      out.push({
        sheet: node.name?.trim() || node.id,
        nodeId: node.id,
        reason: `node RAB "${node.id}" tidak punya sheet dalam pohon multi${vm ? ` (${vm})` : ""} — ekspor dibatalkan agar RAB dalam lingkup pilihan tidak hilang diam-diam`,
      });
    }
  }
  return out;
}

/** Lempar bila ada penahan; pesan menyebut lembar dan masalahnya. Tidak ada berkas parsial. */
export function assertExportable(p: Project, refs: readonly SheetRef[], scopeId = "semua", onlyGroupId?: string): void {
  const blockers = exportBlockers(p, refs, scopeId, onlyGroupId);
  if (!blockers.length) return;
  const detail = blockers.map((b) => `"${b.sheet}"${b.nodeId ? ` (${b.nodeId})` : " (root)"}: ${b.reason}`).join("; ");
  throw new Error(`Ekspor dibatalkan \u2014 ${blockers.length} masalah penahan pada lembar dalam lingkup pilihan: ${detail}`);
}

// ===================== Snapshot revisi laporan (M5.1) =====================
/**
 * Satu snapshot revisi tervalidasi untuk SELURUH laporan: cover, RAB, rekap,
 * backup volume, AHSP, HSD, material, tenaga, alat, RAP, K3 dan terbilang
 * membaca angka dari snapshot yang sama. Tiap sheet dihitung kanonis SEKALI
 * di sini (`totalsOf`); semua turunan di bawah memakai `totals` yang tersimpan
 * itu dan TIDAK memanggil ulang totalsOf/compute/summarize. `revisionId`
 * deterministik dari sidik jari kanonis tiap sheet + lingkup + tarif PPN
 * ternormalisasi per sheet + pembulatan efektif ternormalisasi per sheet +
 * klasifikasi NONPPN turunan source per item (boolean terurut ID item) per
 * sheet + roundComponents analisa lokal per sheet + material SMKK/K3 per sheet, sehingga
 * simpan-buka-ulang proyek yang sama menghasilkan id yang sama, dan perubahan
 * satu dimensi hanya mengubah sidik jari sheet terkait (dan total cakupan).
 * K3/SMKK tak lengkap menahan snapshot (blocker berlokasi, ready=false) atau
 * tercatat sebagai otherErrors bila di luar cakupan. Baris RAB snapshot
 * membawa amount teralokasi markup proyek agar Σ baris = dasar (A) sheet.
 */
export const REPORT_DOCUMENT_KEYS = [
  "cover", "rab", "rekap", "backup", "ahsp", "hsd", "material", "tenaga", "alat", "rap", "k3", "terbilang",
] as const;
export type ReportDocumentKey = (typeof REPORT_DOCUMENT_KEYS)[number];
export const REPORT_DOCUMENT_LABELS: Record<ReportDocumentKey, string> = {
  cover: "Cover", rab: "RAB", rekap: "Rekap", backup: "Backup Volume", ahsp: "AHSP", hsd: "HSD",
  material: "Material", tenaga: "Tenaga", alat: "Alat", rap: "RAP", k3: "K3 (SMKK)", terbilang: "Terbilang",
};

export interface ReportSnapshotSheetSummary {
  /** A — jumlah sebelum pajak. */ dasar: number;
  /** X — NONPPN. */ nonppn: number;
  dpp: number;
  ppn: number;
  /** Sebelum pembulatan (sesudah PPN). */ basis: number;
  pembulatan: number;
  /** Sesudah pembulatan: total resmi sheet ini. */ bulat: number;
  totalResmi: number;
  /** RAP kanonis (componentDirect) sheet ini. */ rap: number;
  direct: number;
  markupAmount: number;
}

export interface ReportSheetSnapshot {
  ref: SheetRef;
  nodeId: string | null;
  title: string;
  /** Lokasi pohon terbaca, mis. "Metro > Gedung A > Struktur". */
  location: string;
  gedung: string | null;
  lokasi: string | null;
  area: string;
  locked: boolean;
  active: boolean;
  /** Total kanonis sheet ini, dihitung SEKALI saat snapshot dibangun (null = tidak tersedia). */
  totals: CanonicalTotals | null;
  summary: ReportSnapshotSheetSummary | null;
  fingerprint: string | null;
  revision: number | null;
}

export interface ReportSnapshotError {
  sheet: string;
  nodeId: string | null;
  /** Lokasi pohon terbaca agar galat RAB lain dapat ditemukan tanpa menebak. */
  location: string;
  reason: string;
  inScope: boolean;
  /** Dokumen yang terdampak PADA snapshot ini (kosong bila galat di luar cakupan). */
  affectedDocuments: ReportDocumentKey[];
  /** Dokumen yang AKAN terdampak bila RAB ini masuk cakupan snapshot. */
  potentialDocuments: ReportDocumentKey[];
}

export interface ReportK3Sheet {
  sheet: string;
  nodeId: string | null;
  location: string;
  ringkas: SmkkRingkas;
}

export interface ValidatedReportSnapshot {
  /** Id revisi snapshot: "rev-<revisi maks sheet>-<hash sidik jari + lingkup>". */
  revisionId: string;
  scopeId: string;
  scopeLabel: string;
  project: { id: string; name: string; lokasi: string; tahun: number; pemilik: string; sumberHarga: string; acuan: string };
  sheets: ReportSheetSnapshot[];
  /** Ringkasan cakupan, dijumlah SATU KALI dari totals tersimpan tiap sheet. */
  summary: ScopeSummary;
  /** Penahan dalam cakupan (dari exportBlockers) dengan lokasi + dokumen terdampak. */
  blockers: ReportSnapshotError[];
  /** Galat pada RAB lain di luar cakupan snapshot ini, dengan lokasi + dokumen terdampak potensial. */
  otherErrors: ReportSnapshotError[];
  /** Siap final hanya bila tanpa penahan dan semua sheet cakupan terhitung. */
  ready: boolean;
  /** Total resmi terbilang snapshot; null bila snapshot ditahan/tidak lengkap (tidak mengarang). */
  terbilangAmount: number | null;
  k3: ReportK3Sheet[];
  /** Σ SMKK lengkap; null bila ada sheet berisi SMKK tak lengkap. 0 hanya bila tak ada data SMKK sama sekali di cakupan. */
  totalK3: number | null;
  k3AdaData: boolean;
}

function locationOfRef(ref: SheetRef): string {
  const parts = [...ref.path.map((n) => n.name?.trim() || n.id), ref.title];
  return parts.filter(Boolean).join(" > ");
}

function fnv1aHex(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(16).padStart(8, "0")}-${s.length}`;
}

function sheetSummaryOf(t: CanonicalTotals): ReportSnapshotSheetSummary {
  const s = t.summary;
  return {
    dasar: s.a, nonppn: s.x, dpp: s.dpp, ppn: s.pajak, basis: s.totalAkhir,
    pembulatan: s.pembulatan, bulat: s.bulat, totalResmi: s.bulat, rap: s.rap ?? 0,
    direct: s.direct, markupAmount: s.markupAmount,
  };
}

/**
 * Bangun snapshot revisi tervalidasi untuk satu lingkup. Validasi memakai
 * exportBlockers + summaryProblems pada totals yang sama; galat sheet di luar
 * lingkup dilaporkan terpisah (`otherErrors`) dengan lokasi pohonnya, tanpa
 * menahan snapshot lingkup ini — tetapi terlihat jelas dokumen mana yang akan
 * terdampak bila RAB tersebut dimasukkan ke cakupan.
 */
export function buildReportSnapshot(p: Project, scopeId = "semua"): ValidatedReportSnapshot {
  const id = String(scopeId ?? "").trim() || "semua";
  const refs = sheetsForScope(p, id);
  const scopeLabel = scopeOptions(p).find((o) => o.id === id)?.label ?? id;
  const sheets: ReportSheetSnapshot[] = refs.map((ref) => {
    const totals = totalsOf(ref.project);
    return {
      ref,
      nodeId: ref.node?.id ?? null,
      title: ref.title,
      location: locationOfRef(ref),
      gedung: ref.gedung?.name ?? null,
      lokasi: ref.lokasi?.name ?? null,
      area: ref.area,
      locked: ref.locked,
      active: ref.active,
      totals,
      summary: totals ? sheetSummaryOf(totals) : null,
      fingerprint: totals?.fingerprint ?? null,
      revision: totals?.revision ?? null,
    };
  });
  // Ringkasan cakupan dari totals tersimpan saja (tidak ada panggilan totalsOf kedua di sini).
  let dasar = 0, ppn = 0, basis = 0, pembulatan = 0, bulat = 0, rap = 0, counted = 0;
  const gedungSet = new Set<string>();
  const lokasiSet = new Set<string>();
  for (const s of sheets) {
    if (s.ref.gedung) gedungSet.add(s.ref.gedung.id);
    if (s.ref.lokasi) lokasiSet.add(s.ref.lokasi.id);
    if (!s.summary) continue;
    counted += 1;
    dasar += s.summary.dasar;
    ppn += s.summary.ppn;
    basis += s.summary.basis;
    pembulatan += s.summary.pembulatan;
    bulat += s.summary.bulat;
    rap += s.summary.rap;
  }
  const summary: ScopeSummary = {
    sheets: sheets.length, counted, unavailable: sheets.length - counted,
    gedung: gedungSet.size, lokasi: lokasiSet.size,
    dasar, ppn, total: basis, basis, pembulatan, bulat, totalResmi: bulat, rap,
  };
  const byNode = new Map(sheets.map((s) => [s.nodeId ?? "__root__", s]));
  const toError = (sheet: string, nodeId: string | null, reason: string, inScope: boolean): ReportSnapshotError => {
    const hit = byNode.get(nodeId ?? "__root__");
    return {
      sheet,
      nodeId,
      location: hit?.location ?? sheet,
      reason,
      inScope,
      affectedDocuments: inScope ? [...REPORT_DOCUMENT_KEYS] : [],
      potentialDocuments: [...REPORT_DOCUMENT_KEYS],
    };
  };
  const k3: ReportK3Sheet[] = sheets.map((s) => ({
    sheet: s.title,
    nodeId: s.nodeId,
    location: s.location,
    ringkas: ringkasSmkk(bacaAlatSmkk(s.ref.project).smkk),
  }));
  const k3AdaData = k3.some((x) => x.ringkas.adaData);
  const totalK3 = k3.every((x) => !x.ringkas.adaData || x.ringkas.lengkap)
    ? k3.reduce((sum, x) => sum + (x.ringkas.adaData ? x.ringkas.total : 0), 0)
    : null;
  const blockers = exportBlockers(p, refs, id).map((b) => toError(b.sheet, b.nodeId, b.reason, true));
  // K3/SMKK tak lengkap di dalam cakupan menahan snapshot yang sama seperti
  // galat total kanonis: ready=false dan terbilangAmount=null di bawah, dengan
  // lokasi pohon sheet penahan beserta seluruh dokumen snapshot yang terdampak.
  // Sheet tanpa data SMKK sama sekali (adaData=false) bukan galat di sini.
  for (const x of k3) {
    if (!x.ringkas.adaData || x.ringkas.lengkap) continue;
    blockers.push(toError(x.sheet, x.nodeId, `K3/SMKK tak lengkap: ${x.ringkas.issues.join("; ") || "baris SMKK belum lengkap"}`, true));
  }
  const inScopeKeys = new Set(sheets.map((s) => s.nodeId ?? "__root__"));
  const otherErrors: ReportSnapshotError[] = [];
  for (const ref of listSheetRefs(p)) {
    const key = ref.node?.id ?? "__root__";
    if (inScopeKeys.has(key)) continue;
    const t = totalsOf(ref.project);
    const reasons = !t
      ? ["total kanonis tidak tersedia — sheet tidak dapat dihitung kanonis dari snapshot proyeknya"]
      : summaryProblems(t);
    for (const reason of reasons) {
      otherErrors.push({
        sheet: ref.title,
        nodeId: ref.node?.id ?? null,
        location: locationOfRef(ref),
        reason,
        inScope: false,
        affectedDocuments: [],
        potentialDocuments: [...REPORT_DOCUMENT_KEYS],
      });
    }
    // K3/SMKK tak lengkap pada RAB lain di luar cakupan tercatat dengan cara
    // yang sama: lokasi pohon + dokumen potensial, tanpa menahan snapshot ini.
    const ringkasK3Luar = ringkasSmkk(bacaAlatSmkk(ref.project).smkk);
    if (ringkasK3Luar.adaData && !ringkasK3Luar.lengkap) {
      otherErrors.push({
        sheet: ref.title,
        nodeId: ref.node?.id ?? null,
        location: locationOfRef(ref),
        reason: `K3/SMKK tak lengkap: ${ringkasK3Luar.issues.join("; ") || "baris SMKK belum lengkap"}`,
        inScope: false,
        affectedDocuments: [],
        potentialDocuments: [...REPORT_DOCUMENT_KEYS],
      });
    }
  }
  const ready = blockers.length === 0 && summary.unavailable === 0 && summary.sheets > 0 && summary.counted === summary.sheets;
  const maxRevision = sheets.reduce((mx, s) => Math.max(mx, s.revision ?? 0), 0);
  // Sidik jari snapshot = sidik jari kanonis tiap sheet PLUS hal-hal yang
  // memang dipakai angka laporan tetapi tidak ada di projectFingerprint
  // kanonis: (a) tarif PPN ternormalisasi per sheet (info.ppn sheet itu,
  // lewat ppnRate kanonis bila totals tersedia) — perubahan PPN-saja harus
  // mengubah revisionId karena totalResmi/terbilang berubah; (b) material
  // SMKK/K3 ternormalisasi per sheet (baris bacaAlatSmkk + jumlah/total/
  // kelengkapan ringkasnya) — perubahan K3-saja harus mengubah revisionId;
  // (c) pembulatan efektif ternormalisasi per sheet (kelipatan + arah dari
  // DTO kanonis totals.request.project bila totals tersedia, selainnya
  // effectiveRounding(info sheet): omitted == default 1000/true, eksplisit
  // 0/false dipertahankan) — perubahan pembulatan-saja yang mengubah
  // totalResmi/terbilang harus mengubah revisionId; (d) klasifikasi NONPPN
  // turunan source per item sebagai boolean hasNonppnSource (satu-satunya
  // sumber klasifikasi kanonis untuk ppnExcluded/x/dpp) terurut ID item —
  // perubahan klasifikasi-saja harus mengubah revisionId, sedangkan teks
  // source lain di luar token tidak mengubahnya; (e) roundComponents
  // analisa lokal per sheet terurut kode (input makeAnalysisCalc yang tidak
  // ada di projectFingerprint customAhsp) — toggle-nya mengubah hsp/total
  // bila komponen berpecahan >2 desimal. Semuanya per sheet dalam cakupan,
  // bukan global proyek, sehingga perubahan pada satu RAB tidak mengubah
  // revisionId lingkup RAB/gedung lain.
  const ppnTernormalisasi = (v: unknown): number => {
    const n = typeof v === "number" && Number.isFinite(v) ? v : 0;
    return n === 0 ? 0 : n;
  };
  const materialSmkkSheet = (ringkas: SmkkRingkas): string =>
    JSON.stringify(ringkas.rows.map((r) => [
      r.baris.id, r.baris.kategori, r.baris.uraian, r.baris.satuan,
      r.baris.koefisien ?? null, r.baris.harga ?? null, r.jumlah,
    ]));
  const urutKode = (a: readonly [string, unknown], b: readonly [string, unknown]): number =>
    a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
  const pembulatanSheet = (s: ReportSheetSnapshot): string => {
    const eff = effectiveRounding(
      s.totals
        ? { rounding: s.totals.request.project.rounding, roundDown: s.totals.request.project.roundDown }
        : s.ref.project.info,
    );
    const multiple = typeof eff.multiple === "number" && Number.isFinite(eff.multiple)
      ? (eff.multiple === 0 ? 0 : eff.multiple)
      : String(eff.multiple);
    const roundDown = typeof eff.roundDown === "boolean" ? eff.roundDown : String(eff.roundDown);
    return `rounding=${multiple}:roundDown=${roundDown}`;
  };
  const nonppnSheet = (s: ReportSheetSnapshot): string => {
    const pairs: [string, boolean][] = s.totals
      ? s.totals.request.project.items
          .filter((it) => it.type === "item")
          .map((it) => [it.id, hasNonppnSource(it.source)] as [string, boolean])
      : (s.ref.project.items ?? [])
          .filter((it) => it.type === "item")
          .map((it) => [it.id, hasNonppnSource(it.source ?? "")] as [string, boolean]);
    pairs.sort(urutKode);
    return pairs.map(([idItem, nonppn]) => `${idItem}=${nonppn ? 1 : 0}`).join(",");
  };
  const roundComponentsSheet = (s: ReportSheetSnapshot): string => {
    const pairs: [string, boolean][] = s.totals
      ? s.totals.request.local.analyses.map((a) => [a.code, a.roundComponents] as [string, boolean])
      : (s.ref.project.customAhsp ?? []).map((a) => [a.code, a.roundComponents ?? false] as [string, boolean]);
    pairs.sort(urutKode);
    return pairs.map(([code, round]) => `${code}=${round ? 1 : 0}`).join(",");
  };
  const fingerprintMaterial = [
    `project:${p.id}`,
    `scope:${id}`,
    ...sheets.map((s, i) => {
      const ringkas = k3[i].ringkas;
      const ppnRate = ppnTernormalisasi(s.totals?.summary.ppnRate ?? s.ref.project.info?.ppn);
      return `${s.nodeId ?? "__root__"}:${s.revision ?? "-"}:${s.fingerprint ?? "unavailable"}:ppn=${ppnRate}:${pembulatanSheet(s)}:nonppn=${nonppnSheet(s)}:roundComps=${roundComponentsSheet(s)}:smkk=${materialSmkkSheet(ringkas)}:k3Total=${ringkas.total}:k3Lengkap=${ringkas.lengkap}:k3AdaData=${ringkas.adaData}`;
    }),
  ].join("|");
  return {
    revisionId: `rev-${maxRevision}-${fnv1aHex(fingerprintMaterial)}`,
    scopeId: id,
    scopeLabel,
    project: {
      id: p.id,
      name: p.info?.name ?? "",
      lokasi: p.info?.lokasi ?? "",
      tahun: p.info?.tahun ?? 0,
      pemilik: p.info?.pemilik ?? "",
      sumberHarga: p.info?.sumberHarga ?? "",
      acuan: p.info?.acuan ?? "",
    },
    sheets,
    summary,
    blockers,
    otherErrors,
    ready,
    terbilangAmount: ready ? summary.totalResmi : null,
    k3,
    totalK3,
    k3AdaData,
  };
}

// ---------- Angka per laporan dari snapshot (tanpa hitung ulang) ----------

export interface SnapshotResourceLine extends ResourceRecapLine {
  /** Jenis sumber daya: upah | bahan | alat | "" (tak dikenal). */
  kind: string;
}

/** Rekap sumber daya dari totals.needs tersimpan pada snapshot (bukan totalsOf ulang). */
export function resourceRecapFromSnapshot(snapshot: ValidatedReportSnapshot): { lines: SnapshotResourceLine[]; skipped: RecapSkipped[] } {
  const map = new Map<string, SnapshotResourceLine>();
  const skipped: RecapSkipped[] = [];
  for (const sheet of snapshot.sheets) {
    if (!sheet.totals) {
      skipped.push({ sheet: sheet.title, reason: "total kanonis tidak tersedia" });
      continue;
    }
    for (const n of sheet.totals.needs) {
      const r = sheet.ref.project.customResources?.find((x) => x.id === n.code) ?? RES_MAP.get(n.code);
      const unit = r?.unit ?? "";
      const kind = (r as { kind?: string } | undefined)?.kind ?? "";
      const key = `${n.code}|${unit}|${n.unitPrice}`;
      const line = map.get(key) ?? {
        key, code: n.code, name: r?.name ?? n.code, unit, kind, unitPrice: n.unitPrice, qty: 0, amount: 0, sheets: [],
      };
      line.qty += isFinite(n.qty) ? n.qty : 0;
      if (!line.sheets.includes(sheet.title)) line.sheets.push(sheet.title);
      map.set(key, line);
    }
  }
  const lines = [...map.values()].map((l) => ({ ...l, amount: l.qty * l.unitPrice }));
  lines.sort((a, b) => a.code.localeCompare(b.code) || a.unit.localeCompare(b.unit) || a.unitPrice - b.unitPrice);
  return { lines, skipped };
}

/**
 * Rekap AHSP dari snapshot: item DTO (totals.request) + qty/harga kanonis
 * tersimpan (totals.byId). Harga = hsp kanonis per item (dasar analisa, tanpa
 * markup proyek) — sumber yang sama dengan resourceRecapFromSnapshot.
 */
export function ahspRecapFromSnapshot(snapshot: ValidatedReportSnapshot): AhspRecap {
  const map = new Map<string, AhspRecapLine>();
  const pricesByCode = new Map<string, Set<number>>();
  const skipped: RecapSkipped[] = [];
  for (const sheet of snapshot.sheets) {
    if (!sheet.totals) {
      skipped.push({ sheet: sheet.title, reason: "total kanonis tidak tersedia" });
      continue;
    }
    for (const item of sheet.totals.request.project.items) {
      if (item.type !== "item" || !item.analysis) continue;
      const cr = sheet.totals.byId.get(item.id);
      if (!cr) continue;
      const a = ahspByCode(sheet.ref.project, item.analysis);
      const unit = a?.unit ?? item.unit;
      const name = a?.name ?? `(AHSP ${item.analysis} tidak ditemukan)`;
      const key = `${item.analysis}|${unit}|${cr.hsp}`;
      const line = map.get(key) ?? { key, code: item.analysis, name, unit, price: cr.hsp, qty: 0, amount: 0, sheets: [], priceGroups: 1 };
      line.qty += isFinite(cr.qty) ? cr.qty : 0;
      if (!line.sheets.includes(sheet.title)) line.sheets.push(sheet.title);
      map.set(key, line);
      const setKey = `${item.analysis}|${unit}`;
      const set = pricesByCode.get(setKey) ?? new Set<number>();
      set.add(cr.hsp);
      pricesByCode.set(setKey, set);
    }
  }
  const lines = [...map.values()].map((l) => ({ ...l, amount: l.qty * l.price, priceGroups: pricesByCode.get(`${l.code}|${l.unit}`)?.size ?? 1 }));
  lines.sort((a, b) => a.code.localeCompare(b.code) || a.unit.localeCompare(b.unit) || a.price - b.price);
  return { lines, skipped };
}

export interface ReportFigures {
  revisionId: string;
  scopeId: string;
  scopeLabel: string;
  ready: boolean;
  cover: {
    project: ValidatedReportSnapshot["project"];
    sheets: number; counted: number; unavailable: number;
    dasar: number; ppn: number; pembulatan: number; totalResmi: number;
    terbilangAmount: number | null;
  };
  rekap: ScopeSummary;
  /** Baris RAB per sheet dari DTO kanonis tersimpan + byId kanonis. */
  rabSheets: {
    sheet: string; nodeId: string | null; location: string;
    summary: ReportSnapshotSheetSummary | null;
    rows: {
      id: string; type: string; name: string; unit: string; analysis: string;
      qty: number | null;
      /** Harga satuan teralokasi markup proyek (kontrak allocationFactor): Σ amount baris item = dasar (A) sheet ini. */
      hsp: number | null;
      /** Jumlah teralokasi markup proyek; lihat hsp. */
      amount: number | null;
      /** Harga satuan pra-markup kanonis (hsp mentah totals.byId, sebelum alokasi markup proyek). */
      hspPraMarkup: number | null;
      /** Jumlah pra-markup kanonis (amount mentah totals.byId); subtotal pra-markup sheet = summary.direct. */
      amountPraMarkup: number | null;
      componentDirect: number | null;
      details: { qty: number; note: string; location: string }[];
    }[];
  }[];
  /** Backup volume: detail rincian per item dari DTO tersimpan. */
  backupRows: { sheet: string; location: string; itemId: string; itemName: string; qty: number; note: string; detailLocation: string }[];
  /** Rekap volume per satuan (qty kanonis item, dikelompokkan per satuan). */
  rekapVolume: { unit: string; qty: number }[];
  ahsp: AhspRecap;
  /** Semua baris HSD terpakai pada snapshot. */
  hsd: SnapshotResourceLine[];
  material: SnapshotResourceLine[];
  tenaga: SnapshotResourceLine[];
  alat: SnapshotResourceLine[];
  rapSheets: { sheet: string; nodeId: string | null; location: string; rap: number | null; direct: number | null; dasar: number | null; totalResmi: number | null }[];
  k3: {
    totalK3: number | null;
    adaData: boolean;
    perSheet: {
      sheet: string; nodeId: string | null; location: string;
      total: number; lengkap: boolean; adaData: boolean; issues: string[];
      rows: { kategori: string; uraian: string; satuan: string; koefisien?: number; harga?: number; jumlah: number | null }[];
    }[];
  };
  terbilang: { amount: number | null; totalResmi: number };
  blockers: ReportSnapshotError[];
  otherErrors: ReportSnapshotError[];
}

/**
 * Rincian angka per laporan dari SATU snapshot. Semua nilai disalin dari
 * totals tersimpan snapshot (ringkasan, byId, needs, request) — fungsi ini
 * tidak memanggil totalsOf/compute/summarize sama sekali.
 */
export function reportFigures(snapshot: ValidatedReportSnapshot): ReportFigures {
  const rabSheets = snapshot.sheets.map((s) => {
    // Amount baris RAB selaras dengan kontrak laporan lama (allocationFactor
    // di multiO6xlsx/multiO6pdf): markup proyek dialokasikan per baris agar
    // Σ amount baris item = dasar (A) kanonis sheet ini, BUKAN direct
    // pra-markup. Nilai pra-markup tetap disimpan eksplisit
    // (hspPraMarkup/amountPraMarkup; subtotalnya summary.direct) sehingga
    // footer dokumen 01 dapat memisahkan subtotal pra-markup, markup
    // teralokasi, dan dasar. Alokasi dihitung dari totals tersimpan saja:
    // teralokasi = pra + pra x (dasar - direct) / direct, setara
    // pra x allocationFactor(totals) pada jalur DTO smkk=0 ini.
    const direct = s.totals?.summary.direct ?? 0;
    const deltaAlokasi = (s.totals?.summary.a ?? 0) - direct;
    const teralokasi = (pra: number | null): number | null => {
      if (pra === null) return null;
      if (!(direct > 0) || !Number.isFinite(direct) || !Number.isFinite(deltaAlokasi)) return pra;
      return pra + (pra * deltaAlokasi) / direct;
    };
    return {
      sheet: s.title,
      nodeId: s.nodeId,
      location: s.location,
      summary: s.summary,
      rows: s.totals
        ? s.totals.request.project.items.map((item) => {
            const cr = s.totals!.byId.get(item.id);
            const hspPraMarkup = cr?.hsp ?? null;
            const amountPraMarkup = cr?.amount ?? null;
            return {
              id: item.id,
              type: item.type,
              name: item.name,
              unit: item.unit,
              analysis: item.analysis,
              qty: cr?.qty ?? null,
              hsp: teralokasi(hspPraMarkup),
              amount: teralokasi(amountPraMarkup),
              hspPraMarkup,
              amountPraMarkup,
              componentDirect: cr?.componentDirect ?? null,
              details: item.details.map((d) => ({ qty: d.qty, note: d.note, location: d.location })),
            };
          })
        : [],
    };
  });
  const backupRows = rabSheets.flatMap((s) =>
    s.rows.flatMap((r) =>
      r.details.map((d) => ({
        sheet: s.sheet, location: s.location, itemId: r.id, itemName: r.name,
        qty: d.qty, note: d.note, detailLocation: d.location,
      })),
    ),
  );
  const volByUnit = new Map<string, number>();
  for (const s of rabSheets) {
    for (const r of s.rows) {
      if (r.type !== "item" || r.qty === null) continue;
      const unit = r.unit || "(tanpa satuan)";
      volByUnit.set(unit, (volByUnit.get(unit) ?? 0) + r.qty);
    }
  }
  const resources = resourceRecapFromSnapshot(snapshot);
  const byKind = (kind: string) => resources.lines.filter((l) => l.kind === kind);
  return {
    revisionId: snapshot.revisionId,
    scopeId: snapshot.scopeId,
    scopeLabel: snapshot.scopeLabel,
    ready: snapshot.ready,
    cover: {
      project: snapshot.project,
      sheets: snapshot.summary.sheets,
      counted: snapshot.summary.counted,
      unavailable: snapshot.summary.unavailable,
      dasar: snapshot.summary.dasar,
      ppn: snapshot.summary.ppn,
      pembulatan: snapshot.summary.pembulatan,
      totalResmi: snapshot.summary.totalResmi,
      terbilangAmount: snapshot.terbilangAmount,
    },
    rekap: snapshot.summary,
    rabSheets,
    backupRows,
    rekapVolume: [...volByUnit.entries()].map(([unit, qty]) => ({ unit, qty })).sort((a, b) => a.unit.localeCompare(b.unit)),
    ahsp: ahspRecapFromSnapshot(snapshot),
    hsd: resources.lines,
    material: byKind("bahan"),
    tenaga: byKind("upah"),
    alat: byKind("alat"),
    rapSheets: snapshot.sheets.map((s) => ({
      sheet: s.title,
      nodeId: s.nodeId,
      location: s.location,
      rap: s.summary?.rap ?? null,
      direct: s.summary?.direct ?? null,
      dasar: s.summary?.dasar ?? null,
      totalResmi: s.summary?.totalResmi ?? null,
    })),
    k3: {
      totalK3: snapshot.totalK3,
      adaData: snapshot.k3AdaData,
      perSheet: snapshot.k3.map((x) => ({
        sheet: x.sheet,
        nodeId: x.nodeId,
        location: x.location,
        total: x.ringkas.total,
        lengkap: x.ringkas.lengkap,
        adaData: x.ringkas.adaData,
        issues: x.ringkas.issues,
        rows: x.ringkas.rows.map((r) => ({
          kategori: r.baris.kategori,
          uraian: r.baris.uraian,
          satuan: r.baris.satuan,
          ...(r.baris.koefisien !== undefined ? { koefisien: r.baris.koefisien } : {}),
          ...(r.baris.harga !== undefined ? { harga: r.baris.harga } : {}),
          jumlah: r.jumlah,
        })),
      })),
    },
    terbilang: { amount: snapshot.terbilangAmount, totalResmi: snapshot.summary.totalResmi },
    blockers: snapshot.blockers,
    otherErrors: snapshot.otherErrors,
  };
}
