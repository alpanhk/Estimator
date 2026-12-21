import { tableFormulaContextA12 } from "./volumeA12";
// P9 (A9) — PEMERIKSAAN DATA & AUDIT PERUBAHAN.
// Kontrak: P/agen/1/api.md bagian 7.7 (aturan ROADMAP P6).
//
// Prinsip:
// - MURNI: tanpa React/store, tidak mengubah masukan, tanpa efek samping, tanpa eval.
// - KOSONG ≠ NOL: nilai yang tidak ada / tidak dapat dihitung dilaporkan `NaN`
//   ("tidak diketahui"), tidak pernah 0. Panel menampilkannya sebagai "—".
//   Total yang tidak lengkap TIDAK diterbitkan (NaN), bukan jumlah sebagian.
// - SATU SUMBER: bentuk data divalidasi A1 (`volumeP1`), volume baris dihitung
//   mesin A3 (`volumeP3`), relasi dibaca graf A4 (`volumeP4`). Modul ini TIDAK
//   menyalin rumus; ia memeriksa, merangkum dan menautkan.
// - TANPA KODE DARI DATA: rumus/referensi hanya dibaca sebagai teks.
// - Kolom TERSEMBUNYIKAN tetap diperiksa. Menyembunyikan kolom tidak boleh
//   menyembunyikan masalah; hasil validasi harus sama saat kolom ditampilkan
//   lagi. Kolom yang DIHAPUS permanen diperiksa lewat `columnDeleteImpact`.
import type { LogEntry, Project, VolumeCell, VolumeColumn, VolumeTableRow, WorkItem } from "./types";
import {
  VOLUME_ISSUE_CODES,
  VOLUME_SCHEMA,
  activeVolumeTable,
  hasVolumeData,
  sheetViews,
  tableOutputColumn,
  validateVolumeProject,
  type VolumeIssue,
} from "./volumeP1";
import { MULTI_SCHEMA } from "./multiO";
import { computeVolumeRows, evaluateTableCell, type FormulaContext } from "./volumeP3";
import { buildRefGraph, createRefResolver, refIssues, refKey, resolveRefValue } from "./volumeP4";

// ---------- batas & kategori ----------

/** Skema berkas tunggal lama (sinkron dengan `SCHEMA` di `state/project.ts`, 6). */
export const VOLUME_COMPAT_SCHEMA_LEGACY = 6;

/** Batas sel yang dievaluasi ulang saat inspeksi; sisanya DILAPORKAN, bukan dilewati diam-diam. */
export const VOLUME_INSPECT_MAX_CELLS = 200_000;

/** Kode peringatan yang menahan final: total bisa salah bila diterbitkan. */
export const VOLUME_BLOCKING_WARN_CODES: readonly string[] = [
  VOLUME_ISSUE_CODES.REF,
  VOLUME_ISSUE_CODES.REF_TARGET,
  VOLUME_ISSUE_CODES.REF_CYCLE,
  VOLUME_ISSUE_CODES.REF_UNIT,
  VOLUME_ISSUE_CODES.UNIT,
  VOLUME_ISSUE_CODES.CELL,
  VOLUME_ISSUE_CODES.ROW_DUP,
  VOLUME_ISSUE_CODES.TABLE_ACTIVE,
  VOLUME_ISSUE_CODES.TABLE_OUTPUT,
  VOLUME_ISSUE_CODES.TABLE_DOUBLE,
];

export const VOLUME_AUDIT_CATEGORIES = [
  "bentuk",
  "identitas",
  "tabel",
  "referensi",
  "siklus",
  "satuan",
  "sel",
  "kedaluwarsa",
  "konflik",
  "templat",
] as const;
export type VolumeAuditCategory = (typeof VOLUME_AUDIT_CATEGORIES)[number];

export const VOLUME_AUDIT_CATEGORY_LABEL: Record<VolumeAuditCategory, string> = {
  bentuk: "Bentuk data",
  identitas: "Identitas/ID",
  tabel: "Tabel & keluaran",
  referensi: "Referensi",
  siklus: "Siklus",
  satuan: "Satuan",
  sel: "Sel",
  kedaluwarsa: "Nilai kedaluwarsa",
  konflik: "Konflik",
  templat: "Templat",
};

// ---------- util kecil ----------

const SEP = "\u0000";
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Normalisasi satuan tampilan untuk PERBANDINGAN saja: "M²" → "m2", "m^3" → "m3". */
function normUnit(u: string | undefined): string {
  return (u ?? "")
    .trim()
    .toLowerCase()
    .replace(/²/g, "2")
    .replace(/³/g, "3")
    .replace(/\^2$/, "2")
    .replace(/\^3$/, "3");
}

interface P9Sheet {
  sheetId: string;
  name: string;
  project: Project;
}

/** Semua sheet (aktif + nonaktif) tanpa menghitung sheet aktif dua kali. */
function p9Sheets(p: Project): P9Sheet[] {
  return sheetViews(p).map((v) => ({ sheetId: v.sheetId, name: v.name, project: v.project }));
}

const cellHasContent = (c: VolumeCell | undefined): boolean =>
  !!c && (c.raw !== undefined || c.value !== undefined || (c.refIds?.length ?? 0) > 0);

const rowHasContent = (r: VolumeTableRow): boolean => Object.values(r.cells).some(cellHasContent);

function mkIssue(
  sev: VolumeIssue["sev"],
  code: string,
  msg: string,
  where?: { sheetId?: string; itemId?: string; rowId?: string },
): VolumeIssue {
  const out: VolumeIssue = { sev, code, msg };
  if (where?.sheetId) out.sheetId = where.sheetId;
  if (where?.itemId) out.itemId = where.itemId;
  if (where?.rowId) out.rowId = where.rowId;
  return out;
}

function issueKey(i: VolumeIssue): string {
  return [i.sev, i.code, i.msg, i.sheetId ?? "", i.itemId ?? "", i.rowId ?? ""].join(SEP);
}

function dedupeIssues(list: VolumeIssue[]): VolumeIssue[] {
  const seen = new Set<string>();
  const out: VolumeIssue[] = [];
  for (const i of list) {
    const k = issueKey(i);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(i);
  }
  return out;
}

// ---------- inspeksi sel (P3) termasuk kolom tersembunyi ----------

const EVALUABLE_COLUMN_TYPES = new Set<VolumeColumn["type"]>(["number", "percent", "unit", "formula"]);

/**
 * Pesan galat yang MUNGKIN berarti konteks P9 tidak lengkap (bukan rumus salah).
 * Hanya dicatat info bila ekspresinya memang tidak dapat diverifikasi lokal
 * (memuat rujukan sheet `!` atau terstruktur `[...]`); selebihnya tetap galat.
 */
const UNVERIFIABLE_MSG = /parameter ".*" tidak dikenal|tidak ditemukan|tidak punya kolom/;

/** Rumus lintas sheet/tabel terstruktur tidak dapat diverifikasi dengan konteks lokal. */
const locallyVerifiable = (raw: string): boolean => !raw.includes("!") && !raw.includes("[");

function outputCellValue(col: VolumeColumn, cell: VolumeCell | undefined, ctx: FormulaContext): number {
  if (!cell) return Number.NaN;
  if (typeof cell.raw === "string" && cell.raw.trim() !== "") {
    const res = evaluateTableCell(cell, col, ctx);
    return isNum(res.value) ? res.value : Number.NaN;
  }
  return isNum(cell.value) ? cell.value : Number.NaN;
}

/**
 * Masalah per sel semua tabel semua sheet:
 * status galat/kedaluwarsa, nilai non-hingga, satuan sel ≠ satuan kolom, pilihan
 * tak dikenal, galat rumus (P3), nilai cache ≠ hasil hitung, dan baris berisi yang
 * keluaran aktifnya kosong (total tidak lengkap). Kolom tersembunyi TETAP diperiksa.
 */
export function cellIssues(p: Project): VolumeIssue[] {
  const out: VolumeIssue[] = [];
  let evaluated = 0;
  let limitReported = false;
  // Dibangun malas: satu indeks/graf untuk semua sel referensi, bukan per sel.
  let refResolver: ReturnType<typeof createRefResolver> | undefined;
  for (const sh of p9Sheets(p)) {
    for (const it of sh.project.items) {
      for (const t of it.volTables ?? []) {
        const outCol = t.outputColumnId ? t.columns.find((c) => c.id === t.outputColumnId) : undefined;
        for (const [ri, row] of t.rows.entries()) {
          const ctx = tableFormulaContextA12(t, ri);
          const where = { sheetId: sh.sheetId, itemId: it.id, rowId: row.id };
          const berisi = rowHasContent(row);
          for (const [columnId, cell] of Object.entries(row.cells)) {
            const col = t.columns.find((c) => c.id === columnId);
            if (!col) continue; // sel menunjuk kolom tak dikenal → dilaporkan P1 lewat validasi tabel
            if (cell.status === "stale")
              out.push(mkIssue("warn", VOLUME_ISSUE_CODES.CELL, `Nilai kedaluwarsa pada sel "${row.id}/${columnId}": status sel menandai nilai lama`, where));
            else if (cell.status === "error")
              out.push(mkIssue("warn", VOLUME_ISSUE_CODES.CELL, `Sel "${row.id}/${columnId}" berstatus galat${cell.msg ? `: ${cell.msg}` : ""}`, where));
            if (typeof cell.value === "number" && !Number.isFinite(cell.value))
              out.push(mkIssue("warn", VOLUME_ISSUE_CODES.CELL, `Sel "${row.id}/${columnId}" bernilai bukan angka berhingga (bukan 0)`, where));
            if (cell.unit && col.unit && normUnit(cell.unit) !== normUnit(col.unit))
              out.push(
                mkIssue(
                  "warn",
                  VOLUME_ISSUE_CODES.UNIT,
                  `Satuan sel "${row.id}/${columnId}" ("${cell.unit}") berbeda dari satuan kolom "${col.name}" ("${col.unit}")`,
                  where,
                ),
              );
            if (col.type === "choice" && typeof cell.value === "string" && col.options && !col.options.includes(cell.value))
              out.push(mkIssue("warn", VOLUME_ISSUE_CODES.CELL, `Konflik pada sel "${row.id}/${columnId}": pilihan "${cell.value}" tidak ada di daftar kolom`, where));

            // Nilai kolom referensi adalah turunan graf P4. Cache tersimpan yang
            // berbeda (atau masih angka saat target tak terselesaikan) adalah nilai
            // kedaluwarsa: jangan tampil sebagai hasil sekarang, tahan final.
            if (col.type === "reference" && (col.ref || (cell.refIds?.length ?? 0) > 0)) {
              refResolver ??= createRefResolver(p);
              const ref = refResolver.resolve({ sheetId: sh.sheetId, itemId: it.id, rowId: row.id, tableId: t.id, columnId });
              if (isNum(ref.value)) {
                if (isNum(cell.value) && cell.value !== ref.value)
                  out.push(mkIssue("warn", VOLUME_ISSUE_CODES.CELL, `Nilai kedaluwarsa pada sel "${row.id}/${columnId}": tersimpan ${cell.value} ≠ referensi ${ref.value}`, where));
              } else if (isNum(cell.value)) {
                out.push(mkIssue("warn", VOLUME_ISSUE_CODES.CELL, `Nilai kedaluwarsa pada sel "${row.id}/${columnId}": tersimpan ${cell.value} padahal referensi tidak terselesaikan`, where));
              }
            }

            const canEval = EVALUABLE_COLUMN_TYPES.has(col.type) && typeof cell.raw === "string" && cell.raw.trim() !== "";
            if (!canEval) continue;
            if (evaluated >= VOLUME_INSPECT_MAX_CELLS) {
              if (!limitReported) {
                limitReported = true;
                out.push(
                  mkIssue("info", VOLUME_ISSUE_CODES.CELL, `Pemeriksaan rumus sel dibatasi ${VOLUME_INSPECT_MAX_CELLS} sel; sel berikutnya tidak diverifikasi di sesi ini`),
                );
              }
              continue;
            }
            evaluated++;
            const res = evaluateTableCell(cell, col, ctx);
            if (res.status === "error") {
              const msg = res.msg ?? "rumus tidak dapat dihitung";
              // Galat pada rumus yang dapat diverifikasi lokal adalah cacat nyata
              // (mis. parameter diganti nama/dihapus) → tahan final. Hanya rumus
              // terstruktur/lintas sheet yang konteks lokalnya memang tidak lengkap
              // yang dicatat sebagai info, bukan "sah".
              if (UNVERIFIABLE_MSG.test(msg) && !locallyVerifiable(cell.raw ?? ""))
                out.push(mkIssue("info", VOLUME_ISSUE_CODES.CELL, `Sel "${row.id}/${columnId}" tidak dapat diverifikasi: ${msg}`, where));
              else out.push(mkIssue("warn", VOLUME_ISSUE_CODES.CELL, `Sel "${row.id}/${columnId}" galat rumus: ${msg}`, where));
            } else if (res.status === "warn" && res.msg) {
              out.push(mkIssue("warn", VOLUME_ISSUE_CODES.UNIT, `Sel "${row.id}/${columnId}": ${res.msg}`, where));
            } else if (isNum(res.value) && isNum(cell.value) && res.value !== cell.value && locallyVerifiable(cell.raw ?? "")) {
              out.push(
                mkIssue(
                  "warn",
                  VOLUME_ISSUE_CODES.CELL,
                  `Nilai kedaluwarsa pada sel "${row.id}/${columnId}": tersimpan ${cell.value} ≠ hasil hitung ${res.value}`,
                  where,
                ),
              );
            }
          }
          if (outCol && berisi) {
            const v = outputCellValue(outCol, row.cells[outCol.id], ctx);
            if (!isNum(v))
              out.push(
                mkIssue(
                  "warn",
                  VOLUME_ISSUE_CODES.TABLE_OUTPUT,
                  `Baris "${row.id}" berisi tetapi kolom keluaran "${outCol.id}" tanpa angka — total tidak boleh dianggap 0`,
                  where,
                ),
              );
          }
        }
        if (outCol?.unit && it.unit && normUnit(outCol.unit) !== normUnit(it.unit))
          out.push(
            mkIssue(
              "warn",
              VOLUME_ISSUE_CODES.UNIT,
              `Satuan kolom keluaran "${outCol.id}" ("${outCol.unit}") berbeda dari satuan pekerjaan "${it.unit}"`,
              { sheetId: sh.sheetId, itemId: it.id },
            ),
          );
      }
    }
  }
  return out;
}

/** ID baris tabel yang dipakai lebih dari sekali dalam satu sheet (legacy murni sudah dilaporkan P1). */
export function identityIssues(p: Project): VolumeIssue[] {
  const out: VolumeIssue[] = [];
  for (const sh of p9Sheets(p)) {
    const owners = new Map<string, string[]>();
    const push = (id: string, owner: string) => {
      const cur = owners.get(id);
      if (cur) {
        if (!cur.includes(owner)) cur.push(owner);
      } else owners.set(id, [owner]);
    };
    for (const it of sh.project.items) {
      for (const r of it.vol ?? []) push(r.id, `${it.id}/rincian`);
      for (const t of it.volTables ?? []) for (const r of t.rows) push(r.id, `${it.id}/${t.id}`);
    }
    for (const [rid, list] of owners) {
      if (list.length < 2) continue;
      if (!list.some((x) => !x.endsWith("/rincian"))) continue; // duplikat rincian lama → P1
      out.push(
        mkIssue("warn", VOLUME_ISSUE_CODES.ROW_DUP, `ID rincian "${rid}" dipakai ${list.length}× (${list.join(", ")}) di sheet "${sh.name}" — referensi dapat salah sasaran`, {
          sheetId: sh.sheetId,
          rowId: rid,
        }),
      );
    }
  }
  return out;
}

// ---------- kategorisasi ----------

/** Kode yang dikelompokkan sebagai masalah identitas / tabel (dibandingkan sebagai teks). */
const IDENTITY_CODES: readonly string[] = [
  VOLUME_ISSUE_CODES.ITEM_ID,
  VOLUME_ISSUE_CODES.ROW_ID,
  VOLUME_ISSUE_CODES.ROW_DUP,
  VOLUME_ISSUE_CODES.TABLE_ID,
  VOLUME_ISSUE_CODES.COLUMN_ID,
];
const TABLE_CODES: readonly string[] = [
  VOLUME_ISSUE_CODES.TABLE,
  VOLUME_ISSUE_CODES.TABLE_ACTIVE,
  VOLUME_ISSUE_CODES.TABLE_OUTPUT,
  VOLUME_ISSUE_CODES.COLUMN_PARAM,
];

export interface CategorizedVolumeIssue extends VolumeIssue {
  category: VolumeAuditCategory;
}

/** Kategori tampilan satu masalah (tidak mengubah kode/tingkatnya). */
export function categorizeIssue(i: VolumeIssue): VolumeAuditCategory {
  const c = i.code;
  if (c === VOLUME_ISSUE_CODES.REF_CYCLE) return "siklus";
  if (c === VOLUME_ISSUE_CODES.REF || c === VOLUME_ISSUE_CODES.REF_TARGET) return "referensi";
  if (c === VOLUME_ISSUE_CODES.REF_UNIT || c === VOLUME_ISSUE_CODES.UNIT) return "satuan";
  if (c === VOLUME_ISSUE_CODES.CELL) {
    if (/^Nilai kedaluwarsa/.test(i.msg)) return "kedaluwarsa";
    if (/^Konflik/.test(i.msg)) return "konflik";
    return "sel";
  }
  if (IDENTITY_CODES.includes(c)) return "identitas";
  if (TABLE_CODES.includes(c)) return "tabel";
  if (c === VOLUME_ISSUE_CODES.TABLE_DOUBLE) return "konflik";
  if (c === VOLUME_ISSUE_CODES.TEMPLATE || c === VOLUME_ISSUE_CODES.TEMPLATE_UNKNOWN) return "templat";
  return "bentuk";
}

export function categorizeIssues(issues: VolumeIssue[]): CategorizedVolumeIssue[] {
  return issues.map((i) => ({ ...i, category: categorizeIssue(i) }));
}

export interface VolumeIssueGroup {
  category: VolumeAuditCategory;
  title: string;
  issues: VolumeIssue[];
}

/** Kelompokkan masalah per kategori dengan urutan tetap (kategori kosong dibuang). */
export function groupIssues(issues: VolumeIssue[]): VolumeIssueGroup[] {
  const tagged = categorizeIssues(issues);
  return VOLUME_AUDIT_CATEGORIES.map((category) => ({
    category,
    title: VOLUME_AUDIT_CATEGORY_LABEL[category],
    issues: tagged.filter((i) => i.category === category),
  })).filter((g) => g.issues.length > 0);
}

// ---------- inspeksi menyeluruh ----------

export interface VolumeInspection {
  issues: VolumeIssue[];
  byCategory: Record<VolumeAuditCategory, VolumeIssue[]>;
}

/**
 * Seluruh masalah data volume satu proyek (semua sheet):
 * bentuk (P1) + referensi/siklus/satuan (P4) + sel/kedaluwarsa/konflik/keluaran (P9)
 * + identitas. Tanpa duplikat, kategori tetap.
 */
export function inspectVolume(p: Project): VolumeInspection {
  const issues = dedupeIssues([...validateVolumeProject(p), ...refIssues(p), ...cellIssues(p), ...identityIssues(p)]);
  const byCategory = Object.fromEntries(VOLUME_AUDIT_CATEGORIES.map((c) => [c, [] as VolumeIssue[]])) as Record<VolumeAuditCategory, VolumeIssue[]>;
  for (const i of issues) byCategory[categorizeIssue(i)].push(i);
  return { issues, byCategory };
}

// ---------- validasi final ----------

export interface FinalValidation {
  errors: VolumeIssue[];
  warnings: VolumeIssue[];
  blocked: boolean;
  reasons: string[];
}

const REASON_LABEL: Record<string, string> = {
  [VOLUME_ISSUE_CODES.REF]: "referensi tidak sah/ambigu",
  [VOLUME_ISSUE_CODES.REF_TARGET]: "referensi putus/target hilang",
  [VOLUME_ISSUE_CODES.REF_CYCLE]: "siklus referensi",
  [VOLUME_ISSUE_CODES.REF_UNIT]: "satuan referensi tidak konsisten",
  [VOLUME_ISSUE_CODES.UNIT]: "satuan tidak konsisten",
  [VOLUME_ISSUE_CODES.CELL]: "sel bermasalah/kedaluwarsa",
  [VOLUME_ISSUE_CODES.ROW_DUP]: "ID rincian ganda",
  [VOLUME_ISSUE_CODES.TABLE_ACTIVE]: "tabel aktif ambigu",
  [VOLUME_ISSUE_CODES.TABLE_OUTPUT]: "keluaran tabel tidak lengkap",
  [VOLUME_ISSUE_CODES.TABLE_DOUBLE]: "potensi hitung ganda",
};

function reasonList(list: VolumeIssue[]): string[] {
  // Satu lokasi dihitung sekali per kode: P1 dan P4 boleh melaporkan masalah yang
  // sama dengan pesan berbeda, tetapi ringkasan alasan tidak boleh menggelembung.
  const byCode = new Map<string, Set<string>>();
  for (const i of list) {
    const loc = [i.sheetId ?? "", i.itemId ?? "", i.rowId ?? ""].join(SEP);
    const set = byCode.get(i.code) ?? new Set<string>();
    set.add(loc);
    byCode.set(i.code, set);
  }
  return [...byCode.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([code, locs]) => `${locs.size} ${REASON_LABEL[code] ?? `masalah ${code}`}`);
}

/**
 * Validasi sebelum final/ekspor: draf SELALU boleh disimpan, tetapi data tidak sah
 * atau referensi putus menahan final (`blocked: true`) dengan alasan eksplisit.
 */
export function validateFinal(p: Project): FinalValidation {
  const { issues } = inspectVolume(p);
  const errors = issues.filter((i) => i.sev === "error");
  const warnings = issues.filter((i) => i.sev === "warn");
  const blockingWarn = warnings.filter((w) => VOLUME_BLOCKING_WARN_CODES.includes(w.code));
  return {
    errors,
    warnings,
    blocked: errors.length > 0 || blockingWarn.length > 0,
    reasons: reasonList([...errors, ...blockingWarn]),
  };
}

// ---------- penghalang ekspor berlingkup ----------

/**
 * Satu penghalang final dengan lokasinya. `where` selalu menyebut RAB (sheet),
 * lalu pekerjaan dan baris/sel bila masalah membawanya — supaya pengguna tidak
 * hanya melihat "0 galat" lokal yang tidak berlingkup lalu bingung saat ekspor
 * ditahan masalah di RAB lain.
 */
export interface VolumeBlocker {
  issue: VolumeIssue;
  category: VolumeAuditCategory;
  sheetId: string;
  sheetName: string;
  itemId?: string;
  itemName?: string;
  tableId?: string;
  rowId?: string;
  columnId?: string;
  /** Lokasi ringkas siap tampil: RAB / pekerjaan / baris / sel. */
  where: string;
  /** Alasan apa adanya dari pemeriksa. */
  reason: string;
}

/** Pemilik baris/sel untuk satu masalah; hanya dari sheet yang sama. */
function cellOwnerOf(sheet: Project, itemId: string | undefined, rowId: string | undefined, msg: string): { tableId?: string; columnId?: string } {
  if (!rowId) return {};
  const items = itemId ? sheet.items.filter((x) => x.id === itemId) : sheet.items;
  for (const it of items) {
    for (const t of it.volTables ?? []) {
      if (!t.rows.some((r) => r.id === rowId)) continue;
      const columnId = t.columns.find((c) => msg.includes(`${rowId}/${c.id}`))?.id;
      return { tableId: t.id, ...(columnId ? { columnId } : {}) };
    }
  }
  return {};
}

/**
 * Daftar penghalang ekspor final volume (semua sheet/RAB), lengkap dengan lokasi.
 * `validation` boleh diberikan pemanggil yang sudah menghitung `validateFinal`
 * agar pemeriksaan berat tidak dijalankan dua kali. Urutan mengikuti pemeriksa.
 */
export function exportBlockers(p: Project, validation?: FinalValidation): VolumeBlocker[] {
  const v = validation ?? validateFinal(p);
  if (!v.blocked) return [];
  const sheets = new Map(p9Sheets(p).map((s) => [s.sheetId, s]));
  const out: VolumeBlocker[] = [];
  const seen = new Set<string>();
  const list = [...v.errors, ...v.warnings.filter((w) => VOLUME_BLOCKING_WARN_CODES.includes(w.code))];
  for (const i of list) {
    const sheetId = i.sheetId ?? p.multiRab?.activeId ?? p.id;
    const sh = sheets.get(sheetId);
    const item = i.itemId ? (sh?.project.items.find((x) => x.id === i.itemId) ?? [...sheets.values()].flatMap((s) => s.project.items).find((x) => x.id === i.itemId)) : undefined;
    const owner = sh && i.rowId ? cellOwnerOf(sh.project, i.itemId, i.rowId, i.msg) : {};
    const where = [
      `RAB "${sh?.name ?? sheetId}"`,
      item ? `${item.name} (${item.id})` : i.itemId ? `pekerjaan ${i.itemId}` : "",
      i.rowId ? `baris ${i.rowId}` : "",
      owner.columnId ? `sel ${owner.columnId}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const sig = [i.code, i.msg, sheetId, i.itemId ?? "", i.rowId ?? ""].join(SEP);
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push({
      issue: i,
      category: categorizeIssue(i),
      sheetId,
      sheetName: sh?.name ?? sheetId,
      ...(i.itemId ? { itemId: i.itemId } : {}),
      ...(item ? { itemName: item.name } : {}),
      ...owner,
      ...(i.rowId ? { rowId: i.rowId } : {}),
      where,
      reason: i.msg,
    });
  }
  return out;
}

/** Satu baris teks penghalang: RAB, item, baris/sel, kode dan alasan. */
export function formatVolumeBlocker(b: VolumeBlocker): string {
  return `${b.where} · ${b.issue.code}: ${b.reason}`;
}

// ---------- rekonsiliasi: detail vs RAB ----------

/**
 * Nilai detail satu pekerjaan menurut aturan anti hitung ganda P1:
 * keluaran tabel aktif (dihitung A3) → rincian lama (A3) → qty.
 * `NaN` bila tidak ada nilai atau total tidak lengkap (ada baris berisi tanpa angka).
 */
export function itemDetailValue(it: WorkItem): number {
  const t = activeVolumeTable(it);
  const oc = t ? tableOutputColumn(t) : undefined;
  if (t && oc) {
    if (!t.rows.length) return Number.NaN;
    let sum = 0;
    let any = false;
    for (const [ri, row] of t.rows.entries()) {
      if (!rowHasContent(row)) continue; // baris kosong = placeholder, bukan 0
      const v = outputCellValue(oc, row.cells[oc.id], tableFormulaContextA12(t, ri));
      if (!isNum(v)) return Number.NaN; // total sebagian tidak boleh diterbitkan
      sum += v;
      any = true;
    }
    return any ? sum : Number.NaN;
  }
  if (it.vol && it.vol.length) {
    const r = computeVolumeRows(it.vol, { itemUnit: it.unit });
    if (r.issues.some((i) => i.sev === "error")) return Number.NaN;
    return r.net;
  }
  return isNum(it.qty) ? it.qty : Number.NaN;
}

/**
 * Nilai volume yang sekarang dipakai RAB untuk pekerjaan ini (jalur lama
 * `compute.itemVolume`): rincian lama bila ada, selain itu qty.
 * `NaN` bila qty kosong — sengaja TIDAK meniru fallback 0 lama.
 */
export function itemRabValue(it: WorkItem): number {
  if (it.vol && it.vol.length) {
    const r = computeVolumeRows(it.vol, { itemUnit: it.unit });
    if (r.issues.some((i) => i.sev === "error")) return Number.NaN;
    return r.net;
  }
  return isNum(it.qty) ? it.qty : Number.NaN;
}

export interface DetailVsRabRow {
  itemId: string;
  detail: number;
  rab: number;
  delta: number;
}

/** Ada masukan volume (rincian/tabel/qty) meskipun nilainya belum dapat dihitung. */
function itemHasVolumeInput(it: WorkItem): boolean {
  return (it.vol?.length ?? 0) > 0 || (it.volTables?.length ?? 0) > 0 || it.qty !== undefined;
}

/**
 * Selisih detail vs RAB per pekerjaan (semua sheet, urutan sheetViews).
 * ID pekerjaan boleh sama antar sheet (lingkup terpisah) → baris dapat berulang;
 * panel memakai `detailVsRabDetailed` untuk konteks sheet/nama/satuan.
 * Pekerjaan tanpa masukan volume dilewati; pekerjaan bermasalah TETAP muncul
 * dengan `NaN` (tidak tersembunyi, tidak dianggap 0).
 */
export function detailVsRab(p: Project): DetailVsRabRow[] {
  const out: DetailVsRabRow[] = [];
  for (const sh of p9Sheets(p)) {
    for (const it of sh.project.items) {
      if (it.type === "group" || !itemHasVolumeInput(it)) continue;
      const detail = itemDetailValue(it);
      const rab = itemRabValue(it);
      out.push({ itemId: it.id, detail, rab, delta: isNum(detail) && isNum(rab) ? detail - rab : Number.NaN });
    }
  }
  return out;
}

export interface DetailVsRabDetailedRow extends DetailVsRabRow {
  sheetId: string;
  sheetName: string;
  itemName: string;
  unit: string;
}

/** Versi konteks untuk panel: sama dengan `detailVsRab` + sheet/nama/satuan. */
export function detailVsRabDetailed(p: Project): DetailVsRabDetailedRow[] {
  const out: DetailVsRabDetailedRow[] = [];
  for (const sh of p9Sheets(p)) {
    for (const it of sh.project.items) {
      if (it.type === "group" || !itemHasVolumeInput(it)) continue;
      const detail = itemDetailValue(it);
      const rab = itemRabValue(it);
      out.push({
        sheetId: sh.sheetId,
        sheetName: sh.name,
        itemId: it.id,
        itemName: it.name,
        unit: it.unit ?? "",
        detail,
        rab,
        delta: isNum(detail) && isNum(rab) ? detail - rab : Number.NaN,
      });
    }
  }
  return out;
}

export interface VolumeRekapRow {
  unit: string;
  items: number;
  /** Jumlah pekerjaan dengan nilai tidak lengkap (NaN) pada kelompok ini. */
  incomplete: number;
  detail: number;
  rab: number;
  delta: number;
}

/**
 * Rekap per satuan pekerjaan. Bila ada pekerjaan tidak lengkap, total kelompok
 * TIDAK diterbitkan (NaN) agar tidak menjadi total salah; `incomplete` menjelaskan.
 * Satuan berbeda tidak pernah dijumlahkan bersama.
 */
export function rekapVolumeByUnit(p: Project): VolumeRekapRow[] {
  const groups = new Map<string, { items: number; incomplete: number; detail: number; rab: number }>();
  for (const row of detailVsRabDetailed(p)) {
    const unit = row.unit.trim();
    const g = groups.get(unit) ?? { items: 0, incomplete: 0, detail: 0, rab: 0 };
    g.items++;
    if (!isNum(row.detail) || !isNum(row.rab)) g.incomplete++;
    if (isNum(row.detail)) g.detail += row.detail;
    if (isNum(row.rab)) g.rab += row.rab;
    groups.set(unit, g);
  }
  return [...groups.entries()].map(([unit, g]) => ({
    unit,
    items: g.items,
    incomplete: g.incomplete,
    detail: g.incomplete ? Number.NaN : g.detail,
    rab: g.incomplete ? Number.NaN : g.rab,
    delta: g.incomplete ? Number.NaN : g.detail - g.rab,
  }));
}

function findItemAcrossSheets(p: Project, itemId: string): WorkItem | undefined {
  for (const sh of p9Sheets(p)) {
    const it = sh.project.items.find((x) => x.id === itemId);
    if (it) return it;
  }
  return undefined;
}

// ---------- jejak relasi ----------

export interface RowTrace {
  sheetId: string;
  itemId: string;
  /** Key node berurutan: pekerjaan → baris → target referensi (pra-urutan, siklus dipotong). */
  chain: string[];
}

/**
 * Jejak relasi satu rincian (baris lama atau baris tabel) di seluruh sheet.
 * ID ganda → pemilik pertama (urut sheet, item, rincian lama lalu tabel), sama
 * seperti `volumeIdentityOf` P1; duplikatnya sudah dilaporkan sebagai masalah.
 * `chain` berisi key node P4 (pakai `refLabel` untuk label manusia).
 */
export function traceRow(p: Project, rowId: string): RowTrace | null {
  if (typeof rowId !== "string" || !rowId) return null;
  const g = buildRefGraph(p);
  for (const sh of p9Sheets(p)) {
    for (const it of sh.project.items) {
      const legacy = (it.vol ?? []).some((r) => r.id === rowId);
      const tableRow = (it.volTables ?? []).some((t) => t.rows.some((r) => r.id === rowId));
      if (!legacy && !tableRow) continue;
      const rowKey = refKey(sh.sheetId, "row", rowId);
      const head = [refKey(sh.sheetId, "item", it.id), rowKey];
      const resolved = resolveRefValue(p, g, { sheetId: sh.sheetId, itemId: it.id, rowId });
      const chain = [...head];
      for (const k of resolved.chain) if (!chain.includes(k)) chain.push(k);
      return { sheetId: sh.sheetId, itemId: it.id, chain };
    }
  }
  return null;
}

// ---------- kompatibilitas ----------

/**
 * Ringkasan kompatibilitas berkas: skema yang AKAN ditulis (aturan yang sama
 * dengan `serializeProjectPayload`: 8 bila ada data P, 7 bila multi, 6 tunggal),
 * apakah multi, apakah ada data P, dan masalah bentuk dari validasi P1.
 */
export function compatReport(p: Project): { schema: number; multi: boolean; volumeData: boolean; issues: VolumeIssue[] } {
  const multi = !!p.multiRab;
  const volumeData = hasVolumeData(p);
  return {
    schema: volumeData ? VOLUME_SCHEMA : multi ? MULTI_SCHEMA : VOLUME_COMPAT_SCHEMA_LEGACY,
    multi,
    volumeData,
    issues: validateVolumeProject(p),
  };
}

// ---------- audit perubahan ----------

export interface VolumeAuditEntry {
  id: string;
  at: number;
  label: string;
  sheetId?: string;
  itemId?: string;
  rowIds: string[];
  before: number;
  after: number;
  delta: number;
  impact: string[];
}

/**
 * LogEntry dengan medan audit opsional (ditambahkan pemanggil tanpa mengubah
 * `types.ts` milik A1). LogEntry polos tetap sah: medan yang tidak ada menjadi
 * `NaN`/[] — TIDAK pernah 0, karena "tidak diketahui" bukan nol.
 */
export interface VolumeAuditLogEntry extends LogEntry {
  sheetId?: string;
  rowIds?: string[];
  before?: number;
  after?: number;
  impact?: string[];
}

/**
 * Ubah riwayat log menjadi entri audit tanpa mengubah masukan.
 * `before/after/delta` = NaN bila log tidak membawa angka (LogEntry standar hanya
 * t, pid, label, itemId); panel menampilkannya "—". Dampak/rowIds diisi bila ada.
 */
export function auditEntries(log: LogEntry[]): VolumeAuditEntry[] {
  const list = Array.isArray(log) ? log : [];
  return list.map((raw, i) => {
    const e = raw as VolumeAuditLogEntry;
    const before = isNum(e.before) ? e.before : Number.NaN;
    const after = isNum(e.after) ? e.after : Number.NaN;
    const entry: VolumeAuditEntry = {
      id: `LOG-${i}-${typeof e.t === "number" ? e.t : 0}`,
      at: typeof e.t === "number" ? e.t : 0,
      label: typeof e.label === "string" ? e.label : "",
      rowIds: Array.isArray(e.rowIds) ? [...e.rowIds] : [],
      before,
      after,
      delta: isNum(before) && isNum(after) ? after - before : Number.NaN,
      impact: Array.isArray(e.impact) ? [...e.impact] : [],
    };
    if (typeof e.sheetId === "string" && e.sheetId) entry.sheetId = e.sheetId;
    if (typeof e.itemId === "string" && e.itemId) entry.itemId = e.itemId;
    return entry;
  });
}

export interface VolumeDiffEntry {
  sheetId: string;
  itemId: string;
  rowIds: string[];
  before: number;
  after: number;
  delta: number;
}

function itemSnapshotMap(p: Project): Map<string, { sheetId: string; item: WorkItem }> {
  const m = new Map<string, { sheetId: string; item: WorkItem }>();
  for (const sh of p9Sheets(p)) for (const it of sh.project.items) m.set(`${sh.sheetId}${SEP}${it.id}`, { sheetId: sh.sheetId, item: it });
  return m;
}

function rowSnapshotOf(it: WorkItem): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of it.vol ?? []) m.set(`rincian:${r.id}`, JSON.stringify(r));
  for (const t of it.volTables ?? []) for (const r of t.rows) m.set(`tabel:${t.id}:${r.id}`, JSON.stringify(r));
  return m;
}

/**
 * Selisih volume antara dua snapshot proyek (mis. pasangan undo `Snap`):
 * nilai detail sebelum/sesudah per pekerjaan dan ID baris yang berubah/baru/hilang.
 * `NaN` bila salah satu sisi tidak punya nilai; tidak ada baris yang dianggap 0.
 */
export function diffProjectVolumes(before: Project, after: Project): VolumeDiffEntry[] {
  const a = itemSnapshotMap(before);
  const b = itemSnapshotMap(after);
  const keys = [...new Set([...a.keys(), ...b.keys()])];
  const out: VolumeDiffEntry[] = [];
  for (const key of keys) {
    const old = a.get(key);
    const cur = b.get(key);
    const sheetId = (cur ?? old)?.sheetId ?? "";
    const itemId = (cur ?? old)?.item.id ?? "";
    const rowsBefore = old ? rowSnapshotOf(old.item) : new Map<string, string>();
    const rowsAfter = cur ? rowSnapshotOf(cur.item) : new Map<string, string>();
    const rowIds = new Set<string>();
    for (const k of new Set([...rowsBefore.keys(), ...rowsAfter.keys()])) {
      if (rowsBefore.get(k) !== rowsAfter.get(k)) rowIds.add(k.slice(k.lastIndexOf(":") + 1));
    }
    const columnsBefore = JSON.stringify((old?.item.volTables ?? []).map((t) => t.columns));
    const columnsAfter = JSON.stringify((cur?.item.volTables ?? []).map((t) => t.columns));
    if (columnsBefore !== columnsAfter) for (const t of [...(old?.item.volTables ?? []), ...(cur?.item.volTables ?? [])]) for (const r of t.rows) rowIds.add(r.id);
    const beforeValue = old ? itemDetailValue(old.item) : Number.NaN;
    const afterValue = cur ? itemDetailValue(cur.item) : Number.NaN;
    const valueChanged = beforeValue !== afterValue && !(Number.isNaN(beforeValue) && Number.isNaN(afterValue));
    if (!rowIds.size && !valueChanged) continue;
    out.push({
      sheetId,
      itemId,
      rowIds: [...rowIds],
      before: beforeValue,
      after: afterValue,
      delta: isNum(beforeValue) && isNum(afterValue) ? afterValue - beforeValue : Number.NaN,
    });
  }
  return out;
}

// ---------- hapus kolom permanen ----------

export interface ColumnDeleteDependent {
  sheetId: string;
  itemId: string;
  tableId: string;
  rowId: string;
  columnId: string;
  via: "id" | "nama-terstruktur";
}

export interface ColumnDeleteImpact {
  allowed: boolean;
  reasons: string[];
  isOutput: boolean;
  /** Baris pada kolom ini yang berisi data (akan hilang permanen). */
  cellsWithData: number;
  dependents: ColumnDeleteDependent[];
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Dampak menghapus satu kolom secara PERMANEN (berbeda dari menyembunyikan):
 * keluaran aktif dan sel lain yang merujuk ID/nama kolom ini dihitung.
 * `allowed: false` berarti hapus harus diblokir sampai rujukan dipetakan ulang.
 */
export function columnDeleteImpact(p: Project, itemId: string, tableId: string, columnId: string): ColumnDeleteImpact {
  const owner = findItemAcrossSheets(p, itemId);
  const table = owner?.volTables?.find((t) => t.id === tableId);
  const column = table?.columns.find((c) => c.id === columnId);
  if (!owner || !table || !column) {
    return { allowed: true, reasons: ["kolom tidak ditemukan (tidak ada yang dihapus)"], isOutput: false, cellsWithData: 0, dependents: [] };
  }
  const isOutput = table.outputColumnId === columnId;
  const cellsWithData = table.rows.filter((r) => cellHasContent(r.cells[columnId])).length;
  const dependents: ColumnDeleteDependent[] = [];
  const idRe = new RegExp(`(?<![A-Za-z0-9_])${escapeRe(column.id)}(?![A-Za-z0-9_])`);
  const structuredRe = new RegExp(`\\[[^\\]]*${escapeRe(column.name)}[^\\]]*\\]`);
  for (const sh of p9Sheets(p)) {
    for (const it of sh.project.items) {
      for (const t of it.volTables ?? []) {
        for (const row of t.rows) {
          for (const [cid, cell] of Object.entries(row.cells)) {
            if (cid === columnId) continue; // sel kolom itu ikut terhapus
            const raw = typeof cell.raw === "string" ? cell.raw : "";
            if (!raw) continue;
            const via = idRe.test(raw) ? "id" : structuredRe.test(raw) ? "nama-terstruktur" : null;
            if (via) dependents.push({ sheetId: sh.sheetId, itemId: it.id, tableId: t.id, rowId: row.id, columnId: cid, via });
          }
        }
      }
    }
  }
  const reasons: string[] = [];
  if (isOutput) reasons.push(`kolom "${columnId}" adalah keluaran aktif tabel "${tableId}" — pilih keluaran lain sebelum menghapus`);
  const uniqueDeps = new Set(dependents.map((d) => `${d.sheetId}${SEP}${d.itemId}${SEP}${d.tableId}${SEP}${d.rowId}${SEP}${d.columnId}`));
  if (dependents.length) reasons.push(`${dependents.length} sel (${uniqueDeps.size} sel unik) merujuk kolom ini dan harus dipetakan ulang`);
  if (cellsWithData) reasons.push(`${cellsWithData} baris berisi data pada kolom ini akan hilang permanen`);
  return { allowed: !isOutput && dependents.length === 0, reasons, isOutput, cellsWithData, dependents };
}
