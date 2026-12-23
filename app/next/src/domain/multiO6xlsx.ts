// O6 MultiEkspor — emitter .xlsx offline (OOXML ZIP stored, tanpa dependensi baru).
//
// Satu buku kerja untuk satu lingkup (M5.2, diadaptasi dari OPUS
// smartWorkbookXlsx ke sumber kanonis multiO6model — BUKAN salinan OPUS:
// OPUS memakai projectModel/totalsFor yang tidak ada di app, sedangkan di sini
// semua angka dari totalsOf/computeCanonical yang sama dengan layar):
//   REKAP        ringkasan tiap RAB + formula antar-sheet ke baris Jumlah di rincian
//   COVER        sampul: total resmi berformula dari REKAP + terbilang HIDUP
//                (rumus Excel murni, helper triad tersembunyi — ubah HSD/volume
//                di Excel memperbarui terbilang tanpa makro) + revisi snapshot
//   <rincian>    satu sheet per RAB (baris volume × harga berformula, subtotal kelompok SUM)
//   BACKUP VOL   rincian kuantitas per item bila jumlah rincian = volume kanonis:
//                kolom PJG/LBR/TINGGI (+LUAS/ISI/JML/KOEF) adalah input hidup
//                pola OPUS volRowGeometry dan Kuantitas = LUAS/ISI×JML×KOEF
//                berumus, lalu totalnya menjadi volume rincian RAB
//   HSD          harga satuan dasar sumber daya (input hidup) — ubah harga di
//                sini mengalir ke AHSP RINCIAN -> harga rincian -> rekap -> cover
//   AHSP RINCIAN komponen per (RAB, kode AHSP): koefisien (input hidup) ×
//                harga HSD berformula; totalnya menjadi dasar harga rincian
//                (dikalikan rasio eksplisit terhadap harga kanonis, pola OPUS,
//                agar cache tetap sama persis dengan total kanonis saat ekspor)
//   SUMBER DAYA  kebutuhan sumber daya lintas RAB; harga dari HSD berformula
//   AHSP         dedup kode AHSP; kode berharga beda tampil terpisah (tidak dicampur)
//   MASALAH      galat/peringatan data yang ditemukan saat ekspor (tidak disembunyikan)
//
// Mode (SmartExportMode OPUS):
//   "full-formula"    : sheet terpilih + dependensinya tampil, semua rumus hidup.
//   "compact-formula" : hanya sheet terpilih yang tampil; dependensi yang
//                       dibutuhkan rumus disertakan sebagai sheet hidden
//                       (state="hidden", nol #REF! karena rantai tetap utuh).
//   "values-only"     : hanya sheet terpilih, berisi nilai cache saja — tanpa
//                       rumus, tanpa sheet pendukung, tanpa baris
//                       revisi/fingerprint, tanpa hyperlink (data sensitif
//                       pendukung tidak ikut keluar).
// Preset dipertahankan: tanpa konfigurasi, perilaku lama (semua lembar tampil,
// REKAP pertama, rumus hidup) tetap berlaku; preset bernama tersedia di
// MULTI_WORKBOOK_PRESETS. Pengguna dapat memilih jenis sheet, mengganti nama
// (per jenis atau per RAB "RAB:<nodeId>"), dan mengurutkannya (sheetOrder).
//
// Semua angka uang dari jalur kanonis (multiO6model.totalsOf -> computeCanonical
// via snapshot buildReportSnapshot); tidak ada total paralel. Nama sheet
// dibersihkan, dipotong 31, dan unik tanpa membedakan huruf besar/kecil.
// Nilai cache ditulis bersama formula agar berkas tetap benar dibaca tanpa
// hitung ulang; Excel diminta menghitung ulang saat dibuka (fullCalcOnLoad).
import { terbilang } from "@/core/format";
import { ahspCalc, compute, ohpPct } from "@/domain/compute";
import { crc32 } from "@/domain/reports/xlsxEmit";
import type { CanonicalTotals } from "@/domain/catalogProject";
import type { Project, VolRow } from "@/domain/types";
import { effectiveRounding } from "./nextRequest";
import {
  ahspRecap,
  allocationFactor,
  assertExportable,
  buildReportSnapshot,
  resourceRecap,
  scopedMultiWarnings,
  sheetsForScope,
  type SheetRef,
} from "./multiO6model";
import { resolvePaperDimensionsMm, type DocumentPageSetup } from "./printLayout";

// ===================== util XML / sel =====================
const esc = (s: unknown): string =>
  String(s ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const colLetter = (idx: number): string => {
  let s = "";
  let n = idx + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

const numText = (n: number): string => (isFinite(n) ? String(n) : "0");
const fmtNum = (n: number): string => (isFinite(n) ? String(n) : "0");

export type MultiExportMode = "full-formula" | "compact-formula" | "values-only";
export type MultiSheetKind =
  | "COVER"
  | "REKAP"
  | "RAB"
  | "BACKUP_VOL"
  | "HSD"
  | "AHSP_DETAIL"
  | "SUMBER_DAYA"
  | "AHSP"
  | "MASALAH";

export const MULTI_SHEET_KINDS: MultiSheetKind[] = [
  "COVER", "REKAP", "RAB", "BACKUP_VOL", "HSD", "AHSP_DETAIL", "SUMBER_DAYA", "AHSP", "MASALAH",
];

const DEPS: Record<MultiSheetKind, MultiSheetKind[]> = {
  COVER: ["REKAP"],
  REKAP: ["RAB"],
  RAB: ["AHSP_DETAIL", "BACKUP_VOL"],
  BACKUP_VOL: [],
  HSD: [],
  AHSP_DETAIL: ["HSD"],
  SUMBER_DAYA: ["HSD"],
  AHSP: ["AHSP_DETAIL"],
  MASALAH: [],
};

export interface MultiWorkbookConfig {
  mode?: MultiExportMode;
  /** Preset bernama (MULTI_WORKBOOK_PRESETS); mode/selectedKinds eksplisit menang. */
  preset?: string;
  selectedKinds?: MultiSheetKind[];
  /** Kunci jenis atau "RAB:<nodeId>"; yang tidak disebut mempertahankan urutan standar. */
  sheetOrder?: string[];
  sheetRenames?: Record<string, string>;
  /**
   * S5: pengaturan halaman studio (printLayout) yang ditanamkan ke
   * <pageSetup>/<pageMargins> tiap worksheet. Tanpa medan ini perilaku lama
   * persis (paperSize 9/A4, margin 0.35/0.5in). Orientasi per-sheet pembangun
   * (lembar lebar = lanskap) tetap menang untuk sheet bersangkutan; orientasi
   * setup hanya melengkapi sheet potret bawaan.
   */
  pageSetup?: Partial<DocumentPageSetup>;
}

/** Hasil resolusi pageSetup untuk satu lembar OOXML (digunakan internal). */
export interface MultiPageXml {
  paperSize: number;
  orient: "portrait" | "landscape";
  left: string;
  right: string;
  top: string;
  bottom: string;
}

export function multiPageXmlOf(setup?: Partial<DocumentPageSetup>): MultiPageXml | undefined {
  if (!setup) return undefined;
  const dims = resolvePaperDimensionsMm(setup);
  const mmToIn = (mm: number) => (Math.round((mm / 25.4) * 100) / 100).toString();
  const leftMm = (setup.marginLeftMm ?? 20) + (setup.bindingSide === "left" ? setup.gutterMm ?? 0 : 0);
  const rightMm = (setup.marginRightMm ?? 20) + (setup.bindingSide === "right" ? setup.gutterMm ?? 0 : 0);
  const topMm = (setup.marginTopMm ?? 20) + (setup.bindingSide === "top" ? setup.gutterMm ?? 0 : 0);
  return {
    paperSize: dims.spec.excelPaperCode,
    orient: setup.orient === "landscape" ? "landscape" : "portrait",
    left: mmToIn(leftMm),
    right: mmToIn(rightMm),
    top: mmToIn(topMm),
    bottom: mmToIn(setup.marginBottomMm ?? 20),
  };
}

export const MULTI_WORKBOOK_PRESETS: Record<string, { mode: MultiExportMode; selectedKinds: MultiSheetKind[] }> = {
  standar: { mode: "full-formula", selectedKinds: [...MULTI_SHEET_KINDS] },
  lengkap: { mode: "full-formula", selectedKinds: [...MULTI_SHEET_KINDS] },
  ringkas: { mode: "compact-formula", selectedKinds: ["COVER", "REKAP", "RAB"] },
  nilai: { mode: "values-only", selectedKinds: ["COVER", "REKAP", "RAB", "SUMBER_DAYA", "AHSP"] },
};

/** Selesaikan pilihan sheet per mode (pola OPUS resolveRequiredSheets). */
export function resolveMultiWorkbookPlan(
  selected: readonly MultiSheetKind[],
  mode: MultiExportMode,
  available: ReadonlySet<MultiSheetKind>,
): { visible: Set<MultiSheetKind>; hidden: Set<MultiSheetKind> } {
  const vis = new Set(selected.filter((k) => available.has(k)));
  if (mode === "values-only") return { visible: vis, hidden: new Set() };
  const allNeeded = new Set<MultiSheetKind>(vis);
  const queue = [...vis];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const d of DEPS[cur] ?? []) {
      if (available.has(d) && !allNeeded.has(d)) {
        allNeeded.add(d);
        queue.push(d);
      }
    }
  }
  if (mode === "full-formula") return { visible: allNeeded, hidden: new Set() };
  const hid = new Set<MultiSheetKind>();
  for (const k of allNeeded) if (!vis.has(k)) hid.add(k);
  return { visible: vis, hidden: hid };
}

interface FVal {
  f: string;
  v: number | string;
  str?: boolean;
}
type Val = string | number | null | FVal;
const isF = (v: Val): v is FVal => typeof v === "object" && v !== null;
interface Styled {
  value: Val;
  style?: number;
}
const isStyled = (v: Val | Styled): v is Styled => typeof v === "object" && v !== null && "value" in v;

// Gaya cellXfs (indeks harus cocok dengan STYLES di bawah).
const S_DEFAULT = 0;
const S_HEAD = 1;
const S_MONEY = 2;
const S_PCT = 3;
const S_TITLE = 4;
const S_SUB = 5;
const S_GROUP = 6;
const S_LINK = 7;
const S_TOTAL_LABEL = 8;
const S_TOTAL_MONEY = 9;
const S_WRAP = 10;

type CellMode = MultiExportMode;

function cellXml(ref: string, val: Val, style = S_DEFAULT, mode: CellMode = "full-formula"): string {
  const s = style ? ` s="${style}"` : "";
  if (val === null || val === "") return `<c r="${ref}"${s}/>`;
  if (isF(val)) {
    if (mode === "values-only") {
      if (typeof val.v === "number") return `<c r="${ref}"${s}><v>${numText(val.v)}</v></c>`;
      const space = /^\s|\s$/.test(val.v) ? ' xml:space="preserve"' : "";
      return `<c r="${ref}" t="inlineStr"${s}><is><t${space}>${esc(val.v)}</t></is></c>`;
    }
    if (val.str || typeof val.v === "string") {
      return `<c r="${ref}" t="str"${s}><f>${esc(val.f)}</f><v>${esc(val.v)}</v></c>`;
    }
    return `<c r="${ref}"${s}><f>${esc(val.f)}</f><v>${numText(val.v)}</v></c>`;
  }
  if (typeof val === "number") return `<c r="${ref}"${s}><v>${numText(val)}</v></c>`;
  const space = /^\s|\s$/.test(val) ? ' xml:space="preserve"' : "";
  return `<c r="${ref}" t="inlineStr"${s}><is><t${space}>${esc(val)}</t></is></c>`;
}

interface Link {
  ref: string;
  location: string;
  display: string;
}

/** Penulis baris satu sheet: referensi sel selalu cocok dengan nomor baris nyata. */
class SheetRows {
  rows: string[] = [];
  links: Link[] = [];
  r = 0;
  constructor(public mode: CellMode = "full-formula") {}
  add(cells: (Val | Styled)[], opts?: { hidden?: boolean }): number {
    this.r += 1;
    const row = this.r;
    const xml = cells
      .map((c, i) => {
        const st = isStyled(c) ? c : { value: c };
        return cellXml(`${colLetter(i)}${row}`, st.value, st.style ?? S_DEFAULT, this.mode);
      })
      .join("");
    this.rows.push(`<row r="${row}"${opts?.hidden ? ' hidden="1"' : ""}>${xml}</row>`);
    return row;
  }
  link(ref: string, location: string, display: string): void {
    if (this.mode === "values-only") return;
    this.links.push({ ref, location, display });
  }
}

const TH = (s: string): Styled => ({ value: s, style: S_HEAD });
const TT = (s: string, style = S_DEFAULT): Styled => ({ value: s, style });
const TN = (n: number, style = S_MONEY): Styled => ({ value: n, style });
const TF = (f: string, v: number, style = S_MONEY): Styled => ({ value: { f, v }, style });
const TFS = (f: string, v: string, style = S_DEFAULT): Styled => ({ value: { f, v, str: true }, style });

// ---- kebijakan pembulatan kanonis -> rumus selisih Excel ----
// Satu sumber kebijakan: effectiveRounding (nextRequest) — kelipatan
// info.rounding ?? 1000, arah info.roundDown ?? true; rounding=0 berarti tanpa
// pembulatan. Kelipatan tidak sah (negatif/non-finite) mempertahankan perilaku
// historis compute.summarize: floor ke kelipatan 1000. Rumus selisih di bawah
// mereplikasi persis: turun = INT(basis/m)*m-basis (Math.floor), terdekat =
// ROUND(basis/m,0)*m-basis (setengah menjauhi nol, seperti summarize).
interface RoundingPolicy {
  multiple: number;
  roundDown: boolean;
}
function roundingPolicyOf(p: Project): RoundingPolicy {
  const eff = effectiveRounding(p.info);
  return Number.isFinite(eff.multiple) && eff.multiple >= 0
    ? { multiple: eff.multiple, roundDown: eff.roundDown }
    : { multiple: 1000, roundDown: true };
}
function roundingDiffFormula(basisRef: string, policy: RoundingPolicy): string {
  if (policy.multiple === 0) return `0*${basisRef}`;
  const m = fmtNum(policy.multiple);
  return policy.roundDown
    ? `INT(${basisRef}/${m})*${m}-${basisRef}`
    : `ROUND(${basisRef}/${m},0)*${m}-${basisRef}`;
}

function worksheetXml(body: SheetRows, widths: number[], maxCol: number, landscape: boolean, freezeRows = 0, page?: MultiPageXml): string {
  const cols = widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join("");
  const links = body.links.length
    ? `<hyperlinks>${body.links.map((l) => `<hyperlink ref="${l.ref}" location="${esc(l.location)}" display="${esc(l.display)}"/>`).join("")}</hyperlinks>`
    : "";
  const pane = freezeRows
    ? `<pane ySplit="${freezeRows}" topLeftCell="A${freezeRows + 1}" activePane="bottomLeft" state="frozen"/>`
    : "";
  const isLand = page ? page.orient === "landscape" || landscape : landscape;
  const margins = page
    ? `<pageMargins left="${page.left}" right="${page.right}" top="${page.top}" bottom="${page.bottom}" header="0.3" footer="0.3"/>`
    : `<pageMargins left="0.35" right="0.35" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${colLetter(Math.max(0, maxCol - 1))}${Math.max(1, body.r)}"/><sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${body.rows.join("")}</sheetData>${links}${margins}<pageSetup paperSize="${page?.paperSize ?? 9}" orientation="${isLand ? "landscape" : "portrait"}" fitToWidth="1" fitToHeight="0"/></worksheet>`;
}

// ===================== nama sheet aman =====================
const EXCEL_BAD = /[\[\]:*?/\\]/g;
/**
 * Nama sheet Excel: tanpa [ ] : * ? / \, tanpa kutip di tepi, maks 31 karakter,
 * unik tanpa membedakan huruf besar/kecil. "History" dihindari (nama cadangan Excel).
 */
export function safeSheetName(raw: string, used: Set<string>): string {
  let base = String(raw ?? "")
    .replace(EXCEL_BAD, " ")
    .replace(/'/g, "\u2019")
    .replace(/[\u0000-\u001F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[’']+|[’']+$/g, "")
    .trim();
  if (!base) base = "Sheet";
  if (/^history$/i.test(base)) base = "Riwayat";
  base = base.slice(0, 31);
  let name = base;
  let i = 2;
  while (used.has(name.toLowerCase())) {
    const suffix = ` (${i})`;
    name = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    i += 1;
  }
  used.add(name.toLowerCase());
  return name;
}

// ===================== konteks buku kerja =====================
interface AhspDetailTotal {
  sheetName: string;
  row: number;
  total: number;
}
interface HsdRowRef {
  sheetName: string;
  row: number;
}
interface WorkbookCtx {
  mode: MultiExportMode;
  page?: MultiPageXml;
  staticNotes: string[];
  ahspDetailTotals: Map<string, AhspDetailTotal>; // `${refKey}::${code}`
  hsdRows: HsdRowRef[]; // sejajar resourceRecap lines
  hsdSheetName: string | null;
  ahspDetailSheetName: string | null;
  backupSheetName: string | null;
  backupTotalByItem: Map<string, { row: number; qty: number }>; // `${refKey}::${itemId}`
  rekapName: string | null;
}

const refKeyOf = (ref: SheetRef): string => ref.node?.id ?? "__root__";
const quoteSheet = (name: string): string => name.replace(/'/g, "''");
const sheetRefA1 = (name: string, col: string, row: number): string => `'${quoteSheet(name)}'!${col}${row}`;

// ===================== HSD (input hidup) =====================
function buildHsdSheet(refs: SheetRef[], hsdName: string, lines: ReturnType<typeof resourceRecap>["lines"], mode: MultiExportMode, page?: MultiPageXml): string {
  const rows = new SheetRows(mode);
  rows.add([TT("DAFTAR HARGA SATUAN DASAR (HSD)", S_TITLE)]);
  rows.add([TT("Ubah Harga Satuan (kolom D) — AHSP RINCIAN, rincian RAB, rekap dan cover menghitung ulang otomatis.", S_WRAP)]);
  rows.add([]);
  rows.add([TH("Kode"), TH("Sumber Daya"), TH("Satuan"), TH("Harga Satuan"), TH("Dipakai (RAB)")]);
  for (const l of lines) {
    rows.add([l.code, l.name, l.unit, TN(l.unitPrice), l.sheets.join("; ")]);
  }
  void refs;
  void hsdName;
  return worksheetXml(rows, [14, 36, 10, 18, 40], 5, true, 0, page);
}

function findHsdRow(ctx: WorkbookCtx, lines: ReturnType<typeof resourceRecap>["lines"], code: string, unit: string, price: number): HsdRowRef | null {
  let best: HsdRowRef | null = null;
  let bestDiff = Infinity;
  lines.forEach((l, i) => {
    if (l.code !== code) return;
    if (unit && l.unit && l.unit !== unit) return;
    const diff = Math.abs(l.unitPrice - price);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = ctx.hsdRows[i] ?? null;
    }
  });
  const tol = Math.max(1e-6, Math.abs(price) * 1e-9);
  return best && bestDiff <= tol ? best : null;
}

// ===================== AHSP RINCIAN (koefisien hidup) =====================
interface AhspDetailBuilt {
  xml: string;
  totals: Map<string, AhspDetailTotal>;
}

function buildAhspDetailSheet(
  refs: SheetRef[],
  totals: CanonicalTotals[],
  detailSheetName: string,
  hsdSheetName: string | null,
  lines: ReturnType<typeof resourceRecap>["lines"],
  ctx: WorkbookCtx,
  mode: MultiExportMode,
): AhspDetailBuilt | null {
  const rows = new SheetRows(mode);
  rows.add([TT("AHSP RINCIAN — KOMPONEN PER RAB", S_TITLE)]);
  rows.add([TT("Koefisien (kolom D) dan harga HSD adalah input hidup: ubah koefisien atau harga HSD, total AHSP dan harga rincian RAB menghitung ulang. Harga rincian kanonis dipertahankan lewat rasio eksplisit pada sel harga rincian.", S_WRAP)]);
  rows.add([]);
  rows.add([TH("Kode AHSP / Komponen"), TH("Uraian"), TH("Satuan"), TH("Koefisien"), TH("Harga Satuan (HSD)"), TH("Jumlah")]);
  const totalsMap = new Map<string, AhspDetailTotal>();
  let any = false;
  refs.forEach((ref, ri) => {
    void totals[ri];
    const codes: string[] = [];
    for (const row of compute(ref.project).rows) {
      if (row.type === "item" && row.ahsp && !codes.includes(row.ahsp)) codes.push(row.ahsp);
    }
    for (const code of codes) {
      const calc = ahspCalc(code, ohpPct(ref.project), ref.project.priceOv, ref.project);
      if (!calc || !calc.lines.length) {
        ctx.staticNotes.push(`${ref.title} · ${code}: rincian komponen AHSP tidak tersedia — harga rincian tetap nilai kanonis`);
        continue;
      }
      any = true;
      rows.add([TT(code, S_GROUP), TT(`${ref.title} — ${calc.a.name} (per ${calc.a.unit})`, S_GROUP), TT(calc.a.unit, S_GROUP), null, null, null]);
      const firstComp = rows.r + 1;
      for (const ln of calc.lines) {
        const rNum = rows.r + 1;
        const hsd = hsdSheetName ? findHsdRow(ctx, lines, ln.r.id, ln.r.unit, ln.effPrice) : null;
        let priceVal: Val;
        if (hsd) {
          priceVal = { f: sheetRefA1(hsd.sheetName, "D", hsd.row), v: ln.effPrice };
        } else {
          priceVal = ln.effPrice;
          ctx.staticNotes.push(`${ref.title} · ${code} · ${ln.r.id}: harga komponen tidak ditemukan di HSD — diekspor sebagai nilai ${ln.effPrice}`);
        }
        rows.add([
          ln.r.id,
          ln.r.name,
          ln.r.unit,
          { value: ln.coef, style: S_MONEY },
          { value: priceVal, style: S_MONEY },
          TF(`D${rNum}*E${rNum}`, ln.amount),
        ]);
      }
      const lastComp = rows.r;
      const directRow = rows.add([null, TT("Jumlah biaya langsung"), null, null, null, TF(`SUM(F${firstComp}:F${lastComp})`, calc.direct, S_TOTAL_MONEY)]);
      const pct = ohpPct(ref.project);
      const totalRow = rows.add([
        TT(code, S_TOTAL_LABEL),
        TT(`Harga satuan pekerjaan — ${calc.a.name} (markup ${pct}%)`, S_TOTAL_LABEL),
        TT(calc.a.unit, S_TOTAL_LABEL),
        null,
        null,
        pct !== 0 ? TF(`F${directRow}*(1+${fmtNum(pct)}/100)`, calc.total, S_TOTAL_MONEY) : TF(`F${directRow}`, calc.total, S_TOTAL_MONEY),
      ]);
      rows.add([]);
      totalsMap.set(`${refKeyOf(ref)}::${code}`, { sheetName: detailSheetName, row: totalRow, total: calc.total });
    }
  });
  if (!any) return null;
  return { xml: worksheetXml(rows, [16, 44, 10, 13, 18, 20], 6, true, 0, ctx.page), totals: totalsMap };
}

// ===================== BACKUP VOLUME =====================
interface BackupBuilt {
  xml: string;
  totals: Map<string, { row: number; qty: number }>;
}

interface VolGeometry {
  pjg: number | null;
  lbr: Val;
  tinggi: number | null;
  luasFormula: string;
  luasCache: number;
  jml: number;
  koef: number;
}

/**
 * Geometri satu VolRow -> kolom BACKUP VOLUME, mengikuti pola OPUS
 * volRowGeometry (smartWorkbookXlsx.ts:282-297, dipakai :519-549): dimensi
 * dikonversi ke meter (mm/1000, cm/100) seperti volume.ts, LUAS/ISI adalah
 * besaran per unit elemen, dan Kuantitas = LUAS/ISI × JML × KOEF.
 * Null bila baris ber-referensi, dimensi wajibnya kosong, atau hasil
 * geometri lokal tidak sama dengan qty kanonis rincian — pemanggil lalu
 * menulis kuantitas statis apa adanya, tidak mengarang dimensi.
 */
function volGeometry(v: VolRow, rn: number, qty: number): VolGeometry | null {
  if (v.ref || v.src === "bim" || !isFinite(v.n)) return null;
  const u = v.unit === "mm" ? 1000 : v.unit === "cm" ? 100 : 1;
  const m = (x?: number): number | null => (typeof x === "number" && isFinite(x) ? x / u : null);
  const p = m(v.p), l = m(v.l), t = m(v.t), l2 = m(v.l2);
  const E = `E${rn}`, L = `F${rn}`, T = `G${rn}`;
  let luasFormula: string;
  let luas: number | null;
  let lbr: Val = l;
  let koef = 1;
  switch (v.kind) {
    case "n":
      luasFormula = "1"; luas = 1;
      break;
    case "p":
      if (p === null) return null;
      luasFormula = E; luas = p;
      break;
    case "pl":
      if (p === null || l === null) return null;
      luasFormula = `${E}*${L}`; luas = p * l;
      break;
    case "plt":
      if (p === null || l === null || t === null) return null;
      luasFormula = `${E}*${L}*${T}`; luas = p * l * t;
      break;
    case "trap": {
      if (p === null || l === null || l2 === null || t === null) return null;
      const avg = (l + l2) / 2;
      lbr = { f: `(${fmtNum(l)}+${fmtNum(l2)})/2`, v: avg };
      luasFormula = `${E}*${L}*${T}`; luas = p * avg * t;
      break;
    }
    case "keliling":
      if (p === null || l === null || t === null) return null;
      luasFormula = `2*(${L}+${T})*${E}`; luas = 2 * (l + t) * p;
      break;
    case "sisi2":
      if (p === null || t === null) return null;
      luasFormula = `2*${T}*${E}`; luas = 2 * t * p;
      break;
    case "balok3":
      if (p === null || l === null || t === null) return null;
      luasFormula = `(${L}+2*${T})*${E}`; luas = (l + 2 * t) * p;
      break;
    case "faktor": {
      if (p === null || l === null || t === null || typeof v.k !== "number" || !isFinite(v.k)) return null;
      koef = v.k;
      luasFormula = `${E}*${L}*${T}`; luas = p * l * t;
      break;
    }
    default:
      return null;
  }
  if (luas === null || !isFinite(luas)) return null;
  const isi = luas * v.n * koef;
  if (!isFinite(isi) || Math.abs(isi - qty) > Math.max(1e-6, Math.abs(qty) * 1e-9)) return null;
  return {
    pjg: v.kind === "n" ? null : p,
    lbr: ["pl", "plt", "trap", "keliling", "balok3", "faktor"].includes(v.kind) ? lbr : null,
    tinggi: ["plt", "trap", "keliling", "sisi2", "balok3", "faktor"].includes(v.kind) ? t : null,
    luasFormula,
    luasCache: luas,
    jml: v.n,
    koef,
  };
}

function buildBackupSheet(refs: SheetRef[], totals: CanonicalTotals[], mode: MultiExportMode, page?: MultiPageXml): BackupBuilt | null {
  const rows = new SheetRows(mode);
  rows.add([TT("BACKUP DATA VOLUME", S_TITLE)]);
  rows.add([TT("Ubah dimensi PJG / LBR / TINGGI, JML, dan KOEF (dalam meter) — LUAS/ISI, Kuantitas, volume rincian RAB, dan jumlah harga menghitung ulang. Baris ber-referensi atau tanpa dimensi sumber ditampilkan sebagai kuantitas statis apa adanya.", S_WRAP)]);
  rows.add([]);
  rows.add([TH("No"), TH("RAB"), TH("Uraian"), TH("Keterangan"), TH("PJG"), TH("LBR"), TH("TINGGI"), TH("LUAS/ISI"), TH("JML"), TH("KOEF"), TH("Kuantitas"), TH("Satuan")]);
  const totalsMap = new Map<string, { row: number; qty: number }>();
  let any = false;
  refs.forEach((ref, ri) => {
    const t = totals[ri];
    const c = compute(ref.project);
    for (const item of t.request.project.items) {
      if (item.type !== "item" || !item.details.length) continue;
      const cr = t.byId.get(item.id);
      const row = c.byId.get(item.id);
      const qty = cr?.qty ?? row?.volume ?? 0;
      const sum = item.details.reduce((s, d) => s + (isFinite(d.qty) ? d.qty : 0), 0);
      if (Math.abs(sum - qty) > Math.max(1e-9, Math.abs(qty) * 1e-9)) continue;
      any = true;
      const original = ref.project.items.find((it) => it.id === item.id);
      const first = rows.r + 1;
      item.details.forEach((d, di) => {
        const rn = rows.r + 1;
        // Passthrough minimal dimensi: DTO kanonis (NextComputeDetail hanya
        // qty/location/note) membuang p/l/t saat snapshot, tetapi catatan
        // nextRequest mengkodekan baris asal sebagai
        // `next-vol:<id>:<kind>:<ket>` — dimensi dibaca dari VolRow asli
        // proyek yang sama (ref.project), tanpa mengubah DTO beku Rust.
        const vr = original?.vol?.find((r) => `next-vol:${r.id}:${r.kind}:${r.ket}` === d.note);
        const geom = vr ? volGeometry(vr, rn, d.qty) : null;
        const ketBase = vr?.ket || d.note.replace(/^next-vol:[^:]+:[^:]+:/, "");
        const ket = [ketBase, d.location].filter(Boolean).join(" · ") + (geom ? "" : " · kuantitas statis (referensi/tanpa dimensi sumber)");
        if (geom) {
          rows.add([
            di + 1, ref.title, item.name, ket,
            geom.pjg, geom.lbr, geom.tinggi,
            TF(geom.luasFormula, geom.luasCache),
            geom.jml, geom.koef,
            TF(`H${rn}*I${rn}*J${rn}`, d.qty),
            item.unit,
          ]);
        } else {
          rows.add([di + 1, ref.title, item.name, ket, null, null, null, null, null, null, TN(d.qty), item.unit]);
        }
      });
      const last = rows.r;
      const totalRow = rows.add([
        TT(row?.path ?? "", S_TOTAL_LABEL),
        TT(ref.title, S_TOTAL_LABEL),
        TT(`Total volume — ${item.name}`, S_TOTAL_LABEL),
        item.details.length > 1 ? `${item.details.length} rincian` : "rincian",
        null, null, null, null, null, null,
        TF(`SUM(K${first}:K${last})`, qty, S_TOTAL_MONEY),
        TT(item.unit, S_TOTAL_LABEL),
      ]);
      totalsMap.set(`${refKeyOf(ref)}::${item.id}`, { row: totalRow, qty });
    }
  });
  if (!any) return null;
  return { xml: worksheetXml(rows, [7, 24, 38, 30, 10, 10, 11, 12, 9, 9, 14, 10], 12, true, 0, page), totals: totalsMap };
}

// ===================== rincian per RAB =====================
interface DetailBuilt {
  name: string;
  xml: string;
  footerRow: number;
  total: number;
}

const INDENT = "   ";

function detailBase(ref: SheetRef): string {
  const scope = ref.gedung?.name ?? ref.lokasi?.name ?? "";
  return [scope, ref.title].filter(Boolean).join(" - ") || ref.project.info.name || "RAB";
}

function breadcrumb(ref: SheetRef): string {
  if (!ref.node) return ref.project.info.name || "RAB tunggal";
  return [...ref.path.map((n) => n.name), ref.title].filter(Boolean).join(" / ");
}

function buildDetail(ref: SheetRef, t: CanonicalTotals, name: string, ctx: WorkbookCtx): DetailBuilt {
  const p = ref.project;
  const c = compute(p);
  const factor = allocationFactor(t);
  const rows = new SheetRows(ctx.mode);

  rows.add([TT(`RAB \u2014 ${ref.title}`, S_TITLE)]);
  if (ctx.rekapName) {
    rows.add([TT(`\u2190 Kembali ke ${ctx.rekapName}`, S_LINK)]);
    rows.link("A2", `'${quoteSheet(ctx.rekapName)}'!A1`, ctx.rekapName);
  } else {
    rows.add([TT(breadcrumb(ref), S_SUB)]);
  }
  rows.add([TT(breadcrumb(ref), S_SUB)]);
  rows.add([TT(`Lokasi: ${ref.lokasi?.name ?? p.info.lokasi ?? "\u2014"} \u00b7 Area: ${ref.area || "\u2014"} \u00b7 ${ref.locked ? "TERKUNCI" : ref.active ? "sheet aktif" : "sheet nonaktif"}`)]);
  rows.add([TT(`Sumber harga: ${p.info.sumberHarga || "\u2014"} \u00b7 Acuan: ${p.info.acuan || "\u2014"} \u00b7 PPN: ${t.summary.ppnRate}%`)]);
  rows.add([]);
  const headRow = rows.add([TH("No"), TH("Uraian"), TH("Kode AHSP"), TH("Satuan"), TH("Volume"), TH("Harga Satuan"), TH("Jumlah")]);

  // Nomor baris data diketahui sebelum menulis agar formula kelompok menunjuk anak yang benar.
  const firstData = headRow + 1;
  const rowNo = new Map<string, number>();
  c.rows.forEach((r, i) => rowNo.set(r.id, firstData + i));
  const children = new Map<string, string[]>();
  const top: string[] = [];
  for (const r of c.rows) {
    if (r.parent) {
      const arr = children.get(r.parent) ?? [];
      arr.push(r.id);
      children.set(r.parent, arr);
    } else top.push(r.id);
  }
  const amountOf = (id: string): number => {
    const r = c.byId.get(id);
    if (!r) return 0;
    if (r.type === "item") {
      const cr = t.byId.get(id);
      return (cr?.qty ?? r.volume) * ((cr?.hsp ?? r.price) * factor);
    }
    return (children.get(id) ?? []).reduce((s, kid) => s + amountOf(kid), 0);
  };

  for (const r of c.rows) {
    if (r.type === "group") {
      const kids = (children.get(r.id) ?? []).map((id) => `G${rowNo.get(id)}`);
      const amount = (children.get(r.id) ?? []).reduce((s, kid) => s + amountOf(kid), 0);
      const val: Val = kids.length ? { f: `SUM(${kids.join(",")})`, v: amount } : 0;
      const gval: Val = ctx.mode === "values-only" && isF(val) ? val.v : val;
      rows.add([r.no, TT(`${INDENT.repeat(Math.max(0, r.level))}${r.name || "(tanpa uraian)"}`, S_GROUP), null, null, null, null, { value: gval, style: S_MONEY }]);
    } else {
      const cr = t.byId.get(r.id);
      const qty = cr?.qty ?? r.volume;
      const price = (cr?.hsp ?? r.price) * factor;
      const row = rowNo.get(r.id)!;
      // Volume: formula ke BACKUP VOLUME bila rincian adalah sumber kanonisnya.
      const backup = ctx.backupSheetName ? ctx.backupTotalByItem.get(`${refKeyOf(ref)}::${r.id}`) : undefined;
      const volVal: Val = backup
        ? { f: sheetRefA1(ctx.backupSheetName!, "K", backup.row), v: qty }
        : qty;
      // Harga: formula ke total AHSP RINCIAN (× rasio kanonis bila perlu).
      let priceVal: Val = price;
      if (r.ahsp && ctx.ahspDetailSheetName) {
        const det = ctx.ahspDetailTotals.get(`${refKeyOf(ref)}::${r.ahsp}`);
        if (det && det.total > 0 && isFinite(price)) {
          const ratio = price / det.total;
          const base = sheetRefA1(det.sheetName, "F", det.row);
          priceVal = { f: Math.abs(ratio - 1) > 1e-9 ? `${base}*${fmtNum(ratio)}` : base, v: price };
        }
      }
      rows.add([
        r.path,
        `${INDENT.repeat(Math.max(0, r.level))}${r.name || "(tanpa uraian)"}`,
        r.ahsp,
        r.unit,
        { value: volVal, style: S_MONEY },
        { value: priceVal, style: S_MONEY },
        { value: { f: `E${row}*F${row}`, v: qty * price }, style: S_MONEY },
      ]);
    }
  }

  rows.add([]);
  const jumlahRow = rows.add([
    null, null, null, null, null, TT("Jumlah", S_TOTAL_LABEL),
    top.length ? TF(`SUM(${top.map((id) => `G${rowNo.get(id)}`).join(",")})`, t.summary.a, S_TOTAL_MONEY) : TN(0, S_TOTAL_MONEY),
  ]);
  const xRow = rows.add([null, null, null, null, null, TT("NONPPN (kanonis)", S_TOTAL_LABEL), TN(t.summary.x)]);
  const dppRow = rows.add([null, null, null, null, null, TT("DPP", S_TOTAL_LABEL), TF(`G${jumlahRow}-G${xRow}`, t.summary.dpp)]);
  const ppnRow = rows.add([null, null, null, null, null, TT(`PPN ${t.summary.ppnRate}%`, S_TOTAL_LABEL), TF(`G${dppRow}*${t.summary.ppnRate}/100`, t.summary.pajak)]);
  const basisRow = rows.add([null, null, null, null, null, TT("Total sebelum pembulatan", S_TOTAL_LABEL), TF(`G${jumlahRow}+G${ppnRow}`, t.summary.totalAkhir, S_TOTAL_MONEY)]);
  const roundRow = rows.add([null, null, null, null, null, TT("Pembulatan (selisih)", S_TOTAL_LABEL), TF(roundingDiffFormula(`G${basisRow}`, roundingPolicyOf(ref.project)), t.summary.pembulatan)]);
  const resmiRow = rows.add([null, null, null, null, null, TT("Total resmi setelah pembulatan (Dibulatkan)", S_TOTAL_LABEL), TF(`G${basisRow}+G${roundRow}`, t.summary.bulat, S_TOTAL_MONEY)]);
  if (ctx.mode === "values-only") {
    rows.add([null, TT(`Terbilang: ${terbilang(t.summary.bulat)}`, S_WRAP)]);
  } else {
    // Terbilang hidup: helper triad yang sama dengan COVER, menunjuk total
    // resmi terbulatkan sheet ini sendiri (G resmiRow), huruf kecil seperti
    // teks asal agar cache lama tetap terbaca sama.
    const firstHelper = rows.r + 2;
    const helperRefs = TERBILANG_SCALES.map((_, i) => firstHelper + i);
    rows.add([
      null,
      TFS(`"Terbilang: "&${terbilangCoreFormula(`G${resmiRow}`, helperRefs, false)}`, `Terbilang: ${terbilang(t.summary.bulat)}`, S_WRAP),
    ]);
    appendTerbilangHelpers(rows, `G${resmiRow}`, t.summary.bulat, firstHelper, false);
  }

  return { name, xml: worksheetXml(rows, [10, 46, 12, 8, 12, 16, 18], 7, false, headRow, ctx.page), footerRow: jumlahRow, total: t.summary.a };
}

// ===================== REKAP =====================
function buildRekap(
  p: Project,
  refs: SheetRef[],
  details: DetailBuilt[],
  totals: CanonicalTotals[],
  problemCount: number,
  includeLinks: boolean,
  mode: MultiExportMode,
  page?: MultiPageXml,
): { xml: string; grandRow: number; grand: { dasar: number; ppn: number; basis: number; pembulatan: number; total: number; totalResmi: number } } {
  const rows = new SheetRows(mode);
  rows.add([TT("REKAP MULTI RAB", S_TITLE)]);
  rows.add([TT(`${p.info.name || p.id} \u00b7 ${refs.length} RAB \u00b7 ${problemCount ? `DRAF: ${problemCount} masalah data` : "tanpa masalah data"}`)]);
  const lokasi = [...new Set(refs.map((r) => r.lokasi?.name).filter((x): x is string => !!x))];
  const gedung = [...new Set(refs.map((r) => r.gedung?.name).filter((x): x is string => !!x))];
  rows.add([TT(`Lokasi (${lokasi.length}): ${lokasi.join(", ") || "\u2014"} \u00b7 Gedung (${gedung.length}): ${gedung.join(", ") || "\u2014"}`)]);
  rows.add([]);
  rows.add([TH("No"), TH("Lingkup"), TH("RAB"), TH("Jumlah"), TH("NONPPN"), TH("DPP"), TH("PPN %"), TH("PPN"), TH("Sebelum pembulatan"), TH("Pembulatan"), TH("Total resmi"), TH("Rincian")]);
  const firstData = rows.r + 1;
  refs.forEach((ref, i) => {
    const t = totals[i];
    const d = details[i];
    const r = firstData + i;
    rows.add([
      i + 1,
      ref.path.map((n) => n.name).join(" / ") || (ref.node ? "\u2014" : "Proyek tunggal"),
      ref.title,
      TF(`'${quoteSheet(d.name)}'!$G$${d.footerRow}`, t.summary.a),
      TN(t.summary.x),
      TF(`D${r}-E${r}`, t.summary.dpp),
      TN(t.summary.ppnRate / 100, S_PCT),
      TF(`F${r}*G${r}`, t.summary.pajak),
      TF(`D${r}+H${r}`, t.summary.totalAkhir),
      TF(roundingDiffFormula(`I${r}`, roundingPolicyOf(ref.project)), t.summary.pembulatan),
      TF(`I${r}+J${r}`, t.summary.bulat),
      TT("Buka", S_LINK),
    ]);
    if (includeLinks) rows.link(`L${r}`, `'${quoteSheet(d.name)}'!A1`, d.name);
  });
  const lastData = firstData + refs.length - 1;
  const grandDasar = totals.reduce((s, t) => s + t.summary.a, 0);
  const grandPpn = totals.reduce((s, t) => s + t.summary.pajak, 0);
  const grandBasis = totals.reduce((s, t) => s + t.summary.totalAkhir, 0);
  const grandPembulatan = totals.reduce((s, t) => s + t.summary.pembulatan, 0);
  const grandTotal = totals.reduce((s, t) => s + t.summary.bulat, 0);
  const grandRow = rows.add([
    null,
    TT("TOTAL RESMI (tiap RAB dijumlah sekali)", S_TOTAL_LABEL),
    null,
    TF(`SUM(D${firstData}:D${lastData})`, grandDasar, S_TOTAL_MONEY),
    TF(`SUM(E${firstData}:E${lastData})`, totals.reduce((s, t) => s + t.summary.x, 0)),
    TF(`SUM(F${firstData}:F${lastData})`, totals.reduce((s, t) => s + t.summary.dpp, 0)),
    null,
    TF(`SUM(H${firstData}:H${lastData})`, grandPpn),
    TF(`SUM(I${firstData}:I${lastData})`, grandBasis),
    TF(`SUM(J${firstData}:J${lastData})`, grandPembulatan),
    TF(`SUM(K${firstData}:K${lastData})`, grandTotal, S_TOTAL_MONEY),
    null,
  ]);
  rows.add([]);
  if (mode === "values-only") {
    rows.add([TT(`Terbilang total resmi: ${terbilang(grandTotal)}`, S_WRAP)]);
  } else {
    // Terbilang hidup: helper triad yang sama dengan COVER, menunjuk TOTAL
    // RESMI rekap ini sendiri (K grandRow), huruf kecil seperti teks asal.
    const firstHelper = rows.r + 2;
    const helperRefs = TERBILANG_SCALES.map((_, i) => firstHelper + i);
    rows.add([
      TFS(`"Terbilang total resmi: "&${terbilangCoreFormula(`K${grandRow}`, helperRefs, false)}`, `Terbilang total resmi: ${terbilang(grandTotal)}`, S_WRAP),
    ]);
    appendTerbilangHelpers(rows, `K${grandRow}`, grandTotal, firstHelper, false);
  }
  rows.add([TT("Angka per RAB dari mesin kanonis (computeCanonical); baris TOTAL menjumlah tiap sheet sekali. NONPPN adalah nilai pra-markup kanonis, DPP = Jumlah \u2212 NONPPN. Sebelum pembulatan = Jumlah + PPN; Pembulatan dihitung rumus Excel dari kebijakan pembulatan proyek (effectiveRounding) atas Sebelum pembulatan; Total resmi = Sebelum pembulatan + Pembulatan (tidak ada pembulatan per baris).", S_WRAP)]);
  return { xml: worksheetXml(rows, [5, 40, 22, 15, 13, 15, 7, 14, 17, 13, 17, 13], 12, true, 0, page), grandRow, grand: { dasar: grandDasar, ppn: grandPpn, basis: grandBasis, pembulatan: grandPembulatan, total: grandTotal, totalResmi: grandTotal } };
}

// ===================== COVER + TERBILANG HIDUP =====================
const titleCaseWords = (s: string): string => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

function excel3DigitWordsFormula(ref: string, title = true): string {
  const w = (s: string): string => (title ? s : s.toLowerCase());
  const quoted = (words: readonly string[]): string => words.map((x) => `"${w(x)}"`).join(",");
  const R = `INT((${ref})/100)`;
  const P = `INT(MOD(${ref},100)/10)`;
  const S = `MOD(${ref},10)`;
  const satuan = ["Satu ", "Dua ", "Tiga ", "Empat ", "Lima ", "Enam ", "Tujuh ", "Delapan ", "Sembilan "] as const;
  const ratusan = `IF(${R}=0,"",IF(${R}=1,"${w("Seratus ")}",CHOOSE(${R},${quoted(satuan)})&"${w("Ratus ")}"))`;
  const puluhanSatuan = `IF(${P}=1,CHOOSE(${S}+1,${quoted(["Sepuluh ", "Sebelas ", "Dua Belas ", "Tiga Belas ", "Empat Belas ", "Lima Belas ", "Enam Belas ", "Tujuh Belas ", "Delapan Belas ", "Sembilan Belas "])}),IF(${P}>1,CHOOSE(${P}-1,${quoted(["Dua Puluh ", "Tiga Puluh ", "Empat Puluh ", "Lima Puluh ", "Enam Puluh ", "Tujuh Puluh ", "Delapan Puluh ", "Sembilan Puluh "])}),"")&IF(${S}>0,CHOOSE(${S},${quoted(satuan)}),""))`;
  return `(${ratusan}&${puluhanSatuan})`;
}

const TERBILANG_SCALES: readonly (readonly [string, number, number])[] = [
  ["Triliun", 1e12, 0],
  ["Miliar", 1e9, 3],
  ["Juta", 1e6, 6],
  ["Ribu", 1e3, 9],
  ["", 1, 12],
];

/** Inti rumus terbilang atas sel total `totalRef`, membaca 5 helper triad `helperRefs`.
 *  Penjepit MAX(ROUND(total,0),0) meniru persis terbilang aplikasi
 *  (core/format: Math.max(0, Math.round(n))) — tanpa itu total negatif
 *  menghasilkan kata sampah di Excel (MOD triad negatif) sementara
 *  aplikasi/cache membaca "nol rupiah". M5.4. */
function terbilangCoreFormula(totalRef: string, helperRefs: readonly number[], title = true): string {
  const zero = title ? "Nol Rupiah" : "nol rupiah";
  const suffix = title ? " Rupiah" : " rupiah";
  return `IF(MAX(ROUND(${totalRef},0),0)=0,"${zero}",TRIM(${helperRefs.map((r) => `B${r}`).join("&")})&"${suffix}")`;
}

/**
 * Lima baris helper triad tersembunyi yang sama persis dengan COVER (pola OPUS):
 * kolom A = nilai triad dari sel total, kolom B = kata triad × skala.
 * `title=false` menghasilkan kata huruf kecil (teks lama rincian/REKAP) dari
 * generator yang sama — bukan fungsi LOWER dan cache-nya tetap cocok rumus.
 */
function appendTerbilangHelpers(rows: SheetRows, totalRef: string, totalValue: number, firstHelper: number, title = true): void {
  const padded = String(Math.max(0, Math.round(totalValue))).padStart(15, "0");
  const triadCache = (at: number, div: number): string => {
    const v = Number(padded.slice(at, at + 3));
    if (!v) return "";
    if (v === 1 && div === 1e3) return title ? "Seribu " : "seribu ";
    const words = title
      ? titleCaseWords(terbilang(v)).replace(/ Rupiah$/, "")
      : terbilang(v).replace(/ rupiah$/, "");
    const unit = TERBILANG_SCALES.find((s) => s[1] === div)?.[0] ?? "";
    const unitTxt = unit ? `${title ? unit : unit.toLowerCase()} ` : "";
    return `${words} ${unitTxt}`;
  };
  TERBILANG_SCALES.forEach(([unit0, div, at], i) => {
    const unit = title ? unit0 : unit0.toLowerCase();
    const rn = firstHelper + i;
    const words = `${excel3DigitWordsFormula(`A${rn}`, title)}&"${unit ? `${unit} ` : ""}"`;
    rows.add([
      TF(`MOD(INT(MAX(ROUND(${totalRef},0),0)/${div}),1000)`, Number(padded.slice(at, at + 3))),
      TFS(`IF(A${rn}=0,"",${div === 1e3 ? `IF(A${rn}=1,"${title ? "Seribu " : "seribu "}",${words})` : words})`, triadCache(at, div)),
    ], { hidden: true });
  });
}

interface CoverInfo {
  revisionId: string | null;
  scopeLabel: string;
  sheetRevs: { title: string; revision: number | null; fingerprint: string | null }[];
  mode: MultiExportMode;
  rekapName: string | null;
  rekapGrandRow: number | null;
  rabCount: number;
  problemCount: number;
  grand: { dasar: number; ppn: number; basis: number; pembulatan: number; total: number; totalResmi: number };
}

function buildCover(p: Project, info: CoverInfo, staticNotes: string[], page?: MultiPageXml): string {
  const rows = new SheetRows(info.mode);
  const live = info.mode !== "values-only";
  rows.add([TT("COVER — RENCANA ANGGARAN BIAYA", S_TITLE)]);
  rows.add([TT(p.info.name || p.id, S_TITLE)]);
  rows.add([TT(`Lokasi: ${p.info.lokasi || "\u2014"} \u00b7 Tahun: ${p.info.tahun || "\u2014"} \u00b7 Pemilik: ${p.info.pemilik || "\u2014"}`)]);
  rows.add([TT(`Sumber harga: ${p.info.sumberHarga || "\u2014"} \u00b7 Acuan: ${p.info.acuan || "\u2014"}`)]);
  rows.add([TT(`Lingkup snapshot: ${info.scopeLabel} \u00b7 ${info.rabCount} RAB \u00b7 ${info.problemCount ? `DRAF: ${info.problemCount} masalah data` : "tanpa masalah data"}`)]);
  if (live && info.revisionId) {
    rows.add([TT(`Revisi snapshot: ${info.revisionId}`)]);
    for (const s of info.sheetRevs) {
      rows.add([TT(`Sidik jari ${s.title}`), TT(`rev ${s.revision ?? "\u2014"} \u00b7 ${s.fingerprint ?? "tidak tersedia"}`)]);
    }
  }
  rows.add([]);
  const rekapCell = (col: string) =>
    info.rekapName && info.rekapGrandRow != null ? sheetRefA1(info.rekapName, col, info.rekapGrandRow) : null;
  const dasarRef = rekapCell("D");
  const ppnRef = rekapCell("H");
  const basisRef = rekapCell("I");
  const pembRef = rekapCell("J");
  const totalRef = rekapCell("K");
  rows.add([TT("Jumlah sebelum pajak (dasar)", S_TOTAL_LABEL), dasarRef && live ? TF(dasarRef, info.grand.dasar, S_TOTAL_MONEY) : TN(info.grand.dasar, S_TOTAL_MONEY)]);
  rows.add([TT("PPN", S_TOTAL_LABEL), ppnRef && live ? TF(ppnRef, info.grand.ppn, S_TOTAL_MONEY) : TN(info.grand.ppn, S_TOTAL_MONEY)]);
  rows.add([TT("Total sebelum pembulatan", S_TOTAL_LABEL), basisRef && live ? TF(basisRef, info.grand.basis, S_TOTAL_MONEY) : TN(info.grand.basis, S_TOTAL_MONEY)]);
  rows.add([TT("Pembulatan", S_TOTAL_LABEL), pembRef && live ? TF(pembRef, info.grand.pembulatan, S_TOTAL_MONEY) : TN(info.grand.pembulatan, S_TOTAL_MONEY)]);
  const totalRow = rows.add([
    TT("TOTAL RESMI", S_TOTAL_LABEL),
    totalRef && live ? TF(totalRef, info.grand.totalResmi, S_TOTAL_MONEY) : TN(info.grand.totalResmi, S_TOTAL_MONEY),
  ]);
  // Terbilang hidup: helper triad tersembunyi (pola OPUS, tanpa makro).
  const terbilangCache = titleCaseWords(terbilang(info.grand.totalResmi));
  if (live && totalRef) {
    // Baris terbilang ditulis lebih dulu; helper sesudahnya (referensi maju sah di Excel).
    // Helper yang sama dipakai rincian dan REKAP (appendTerbilangHelpers).
    const firstHelper = rows.r + 2;
    const helperRefs = TERBILANG_SCALES.map((_, i) => firstHelper + i);
    rows.add([
      TT("Terbilang", S_TOTAL_LABEL),
      TFS(terbilangCoreFormula(`B${totalRow}`, helperRefs, true), terbilangCache, S_WRAP),
    ]);
    appendTerbilangHelpers(rows, `B${totalRow}`, info.grand.totalResmi, firstHelper, true);
  } else {
    if (live && !totalRef) staticNotes.push("COVER tanpa sheet REKAP: total dan terbilang cover adalah nilai statis kanonis (ekspor parsial)");
    rows.add([TT("Terbilang", S_TOTAL_LABEL), TT(terbilangCache, S_WRAP)]);
  }
  rows.add([TT("Ubah volume, koefisien (AHSP RINCIAN), atau harga HSD di buku kerja ini — RAB, rekap, total dan terbilang cover menghitung ulang. Mode nilai saja tidak memiliki rantai hidup ini.", S_WRAP)]);
  return worksheetXml(rows, [34, 72], 2, false, 0, page);
}

// ===================== SUMBER DAYA =====================
function buildResourceSheet(
  lines: ReturnType<typeof resourceRecap>["lines"],
  skipped: ReturnType<typeof resourceRecap>["skipped"],
  ctx: WorkbookCtx,
  mode: MultiExportMode,
): string {
  const recap = { lines, skipped };
  const rows = new SheetRows(mode);
  rows.add([TT("REKAP SUMBER DAYA", S_TITLE)]);
  rows.add([TT("Kebutuhan = \u03a3 volume pekerjaan \u00d7 koefisien AHSP (kanonis). Harga satuan terhubung ke sheet HSD; harga berbeda TIDAK digabung; tiap harga punya baris sendiri.", S_WRAP)]);
  rows.add([]);
  rows.add([TH("Kode"), TH("Sumber daya"), TH("Satuan"), TH("Harga Satuan"), TH("Kebutuhan"), TH("Jumlah"), TH("Dipakai (RAB)")]);
  const first = rows.r + 1;
  lines.forEach((l, i) => {
    const r = rows.r + 1;
    const hsd = ctx.hsdSheetName ? ctx.hsdRows[i] : undefined;
    const priceVal: Val = hsd && mode !== "values-only" ? { f: sheetRefA1(hsd.sheetName, "D", hsd.row), v: l.unitPrice } : l.unitPrice;
    rows.add([l.code, l.name, l.unit, { value: priceVal, style: S_MONEY }, TN(l.qty), TF(`D${r}*E${r}`, l.amount), l.sheets.join("; ")]);
  });
  const last = rows.r;
  if (recap.lines.length) rows.add([null, TT("TOTAL", S_TOTAL_LABEL), null, null, null, TF(`SUM(F${first}:F${last})`, recap.lines.reduce((s, l) => s + l.amount, 0), S_TOTAL_MONEY), null]);
  for (const s of recap.skipped) rows.add([null, TT(`Sheet dilewati: ${s.sheet} \u2014 ${s.reason}`)]);
  return worksheetXml(rows, [12, 34, 8, 14, 14, 16, 40], 7, true, 0, ctx.page);
}

// ===================== AHSP =====================
function buildAhspSheet(
  refs: SheetRef[],
  ctx: WorkbookCtx,
  mode: MultiExportMode,
): string {
  const recap = ahspRecap(refs);
  const rows = new SheetRows(mode);
  rows.add([TT("REKAP AHSP \u2014 DEDUP TANPA MENCAMPUR HARGA", S_TITLE)]);
  rows.add([TT("Satu baris = kode + satuan + harga satuan. Kode berharga berbeda tampil terpisah dan diberi catatan. Harga satuan terhubung ke AHSP RINCIAN bila tersedia.", S_WRAP)]);
  rows.add([]);
  rows.add([TH("Kode"), TH("Nama AHSP"), TH("Satuan"), TH("Harga Satuan"), TH("Volume"), TH("Jumlah"), TH("Kelompok Harga"), TH("Dipakai (RAB)"), TH("Catatan")]);
  const first = rows.r + 1;
  for (const l of recap.lines) {
    const r = rows.r + 1;
    let priceVal: Val = l.price;
    if (ctx.ahspDetailSheetName && mode !== "values-only") {
      for (const title of l.sheets) {
        const ref = refs.find((x) => x.title === title);
        if (!ref) continue;
        const det = ctx.ahspDetailTotals.get(`${refKeyOf(ref)}::${l.code}`);
        if (det && det.total > 0) {
          const ratio = l.price / det.total;
          const base = sheetRefA1(det.sheetName, "F", det.row);
          priceVal = { f: Math.abs(ratio - 1) > 1e-9 ? `${base}*${fmtNum(ratio)}` : base, v: l.price };
          break;
        }
      }
    }
    rows.add([
      l.code,
      l.name,
      l.unit,
      { value: priceVal, style: S_MONEY },
      TN(l.qty),
      TF(`D${r}*E${r}`, l.amount),
      l.priceGroups,
      l.sheets.join("; "),
      l.priceGroups > 1 ? "harga berbeda antar sheet \u2014 tidak digabung" : "",
    ]);
  }
  const last = rows.r;
  if (recap.lines.length) rows.add([null, TT("TOTAL", S_TOTAL_LABEL), null, null, null, TF(`SUM(F${first}:F${last})`, recap.lines.reduce((s, l) => s + l.amount, 0), S_TOTAL_MONEY)]);
  for (const s of recap.skipped) rows.add([null, TT(`Sheet dilewati: ${s.sheet} \u2014 ${s.reason}`)]);
  return worksheetXml(rows, [10, 34, 8, 14, 12, 16, 8, 40, 34], 9, true, 0, ctx.page);
}

// ===================== MASALAH =====================
interface ProblemRow {
  sheet: string;
  id: string;
  sev: string;
  msg: string;
}

function problemsOf(refs: SheetRef[]): ProblemRow[] {
  const out: ProblemRow[] = [];
  const seen = new Set<string>();
  for (const ref of refs) {
    for (const i of compute(ref.project).issues) {
      const key = `${ref.title}|${i.id}|${i.sev}|${i.msg}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ sheet: ref.title, id: i.id, sev: i.sev, msg: i.msg });
    }
  }
  return out;
}

function buildProblemSheet(problems: ProblemRow[], mode: MultiExportMode, page?: MultiPageXml): string {
  const rows = new SheetRows(mode);
  rows.add([TT("MASALAH DATA", S_TITLE)]);
  rows.add([TT("Galat/peringatan hitung per baris dicatat di sini; ekspor tetap dibuat sebagai DRAF untuk masalah itu. Masalah penahan (RAB hilang dari pohon / total kanonis tidak tersedia) membatalkan ekspor sebelum berkas dibuat.", S_WRAP)]);
  rows.add([]);
  rows.add([TH("RAB"), TH("Baris"), TH("Tingkat"), TH("Pesan")]);
  if (!problems.length) rows.add([null, null, null, TT("Tidak ada masalah data yang dilaporkan.", S_WRAP)]);
  for (const x of problems) rows.add([x.sheet, x.id, x.sev, TT(x.msg, S_WRAP)]);
  return worksheetXml(rows, [26, 16, 10, 90], 4, true, 0, page);
}

// ===================== perakitan buku kerja =====================
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><u/><sz val="11"/><color rgb="FF0563C1"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCE6F1"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border/><border><left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="11"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="4" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

interface ZipEntry {
  name: string;
  data: Uint8Array;
}

function zipStored(entries: ZipEntry[]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const push = (b: Uint8Array) => {
    chunks.push(b);
    offset += b.length;
  };
  for (const e of entries) {
    const nameB = enc.encode(e.name);
    const crc = crc32(e.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8
    local.setUint16(8, 0, true); // stored
    local.setUint32(14, crc, true);
    local.setUint32(18, e.data.length, true);
    local.setUint32(22, e.data.length, true);
    local.setUint16(26, nameB.length, true);
    const start = offset;
    push(new Uint8Array(local.buffer));
    push(nameB);
    push(e.data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, e.data.length, true);
    cen.setUint32(24, e.data.length, true);
    cen.setUint16(28, nameB.length, true);
    cen.setUint32(42, start, true);
    central.push(new Uint8Array(cen.buffer), nameB);
  }
  const centralStart = offset;
  let centralSize = 0;
  for (const b of central) {
    push(b);
    centralSize += b.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, centralStart, true);
  push(new Uint8Array(end.buffer));
  const out = new Uint8Array(offset);
  let o = 0;
  for (const b of chunks) {
    out.set(b, o);
    o += b.length;
  }
  return out;
}

export interface MultiXlsxResult {
  bytes: Uint8Array<ArrayBuffer>;
  fileName: string;
  sheetNames: string[];
  detailSheetNames: string[];
  warnings: string[];
  /** total/totalResmi = Σ bulat kanonis (total resmi); basis = Σ totalAkhir; pembulatan = Σ selisih.
   *  nonppn/dpp (S5): Σ x / Σ dpp kanonis dari totals yang sama (tanpa hitung ulang). */
  grand: { dasar: number; ppn: number; basis: number; pembulatan: number; total: number; totalResmi: number; nonppn: number; dpp: number };
  problemCount: number;
  mode: MultiExportMode;
  preset: string | null;
  visibleSheets: string[];
  hiddenSheets: string[];
  /** Id revisi snapshot M5.1 yang diteruskan ke COVER (null pada mode nilai saja). */
  revisionId: string | null;
  /** Revisi + sidik jari kanonis per RAB dari snapshot (passthrough M5.1). */
  sheetRevisions: { nodeId: string | null; title: string; revision: number | null; fingerprint: string | null }[];
  /** Sel yang terpaksa statis pada mode berformula; ditampilkan, tidak disembunyikan. */
  staticNotes: string[];
}

const fileSafe = (s: string): string => String(s || "Proyek").replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ").trim() || "Proyek";

const DEFAULT_NAMES: Record<MultiSheetKind, string> = {
  COVER: "COVER",
  REKAP: "REKAP",
  RAB: "RAB",
  BACKUP_VOL: "BACKUP VOLUME",
  HSD: "HSD",
  AHSP_DETAIL: "AHSP RINCIAN",
  SUMBER_DAYA: "SUMBER DAYA",
  AHSP: "AHSP",
  MASALAH: "MASALAH",
};

/**
 * Bangun buku kerja .xlsx untuk satu lingkup. Melempar Error beralasan −
 * sebelum berkas apa pun dibuat − bila lingkup kosong, ada node RAB dalam
 * lingkup yang sheet-nya hilang, ada RAB terpilih yang tidak dapat
 * dihitung kanonis / ringkasannya tidak konsisten, atau konfigurasi sheet
 * (preset/jenis/urutan/ganti nama) tidak dikenal. Lembar di luar lingkup
 * tidak menahan dan tidak ikut dilaporkan.
 */
export function buildMultiXlsx(p: Project, scopeId = "semua", config: MultiWorkbookConfig = {}): MultiXlsxResult {
  const refs = sheetsForScope(p, scopeId);
  // assertExportable lebih dulu: bila satu-satunya RAB dalam lingkup hilang
  // dari pohon, refs kosong — penahannya harus menyebut lembar itu (intended
  // node), bukan berhenti pada pesan lingkup kosong yang generik.
  assertExportable(p, refs, scopeId);
  if (!refs.length) throw new Error(`Tidak ada RAB dalam lingkup "${scopeId || "semua"}" \u2014 ekspor dibatalkan.`);
  // Snapshot revisi M5.1: SATU sumber totals + revisionId + fingerprint/revision
  // per sheet diteruskan ke COVER dan hasil (sebelumnya rev+fingerprint kanonis
  // terbuang pada jalur ekspor multi).
  const snapshot = buildReportSnapshot(p, scopeId);
  const totals: CanonicalTotals[] = snapshot.sheets.map((s, i) => {
    const t = s.totals;
    if (!t) throw new Error(`RAB "${refs[i].title}" tidak dapat dihitung kanonis (data tidak lengkap) \u2014 ekspor dibatalkan agar tidak ada angka palsu.`);
    return t;
  });
  const warnings = scopedMultiWarnings(p, refs);

  // ---- resolusi konfigurasi (preset dipertahankan; eksplisit menang) ----
  let presetName: string | null = null;
  let mode: MultiExportMode = "full-formula";
  let selected: MultiSheetKind[] = [...MULTI_SHEET_KINDS];
  if (config.preset !== undefined) {
    const preset = MULTI_WORKBOOK_PRESETS[config.preset];
    if (!preset) throw new Error(`Preset ekspor tidak dikenal: "${config.preset}" \u2014 pilihan: ${Object.keys(MULTI_WORKBOOK_PRESETS).join(", ")}.`);
    presetName = config.preset;
    mode = preset.mode;
    selected = [...preset.selectedKinds];
  }
  if (config.mode !== undefined) {
    if (config.mode !== "full-formula" && config.mode !== "compact-formula" && config.mode !== "values-only") {
      throw new Error(`Mode ekspor tidak dikenal: "${config.mode}".`);
    }
    mode = config.mode;
  }
  if (config.selectedKinds !== undefined) {
    const bad = config.selectedKinds.filter((k) => !MULTI_SHEET_KINDS.includes(k));
    if (bad.length) throw new Error(`Jenis sheet ekspor tidak dikenal: ${bad.join(", ")} \u2014 pilihan: ${MULTI_SHEET_KINDS.join(", ")}.`);
    selected = [...config.selectedKinds];
  }

  // ---- keberadaan data pendukung (sebelum alokasi nama) ----
  const pageXml = multiPageXmlOf(config.pageSetup);
  const resourceLines = resourceRecap(refs).lines;
  const resourceSkipped = resourceRecap(refs).skipped;
  const backupProbe = buildBackupSheet(refs, totals, mode, pageXml);
  const hasBackup = backupProbe !== null;
  // AHSP_DETAIL dibangun sesudah HSD; keberadaannya diketahui dari probe calc.
  const hasAhspDetail = refs.some((ref) =>
    compute(ref.project).rows.some((r) => r.type === "item" && !!r.ahsp && !!ahspCalc(r.ahsp, ohpPct(ref.project), ref.project.priceOv, ref.project)?.lines.length),
  );
  const available = new Set<MultiSheetKind>(["COVER", "REKAP", "RAB", "SUMBER_DAYA", "AHSP", "MASALAH"]);
  if (resourceLines.length) available.add("HSD");
  if (hasAhspDetail) available.add("AHSP_DETAIL");
  if (hasBackup) available.add("BACKUP_VOL");
  const plan = resolveMultiWorkbookPlan(selected, mode, available);
  const includedKind = (k: MultiSheetKind) => plan.visible.has(k) || plan.hidden.has(k);

  // ---- validasi urutan & ganti nama ----
  const detailKeys = refs.map((ref) => `RAB:${refKeyOf(ref)}`);
  const validKeys = new Set<string>([...MULTI_SHEET_KINDS, ...detailKeys]);
  for (const key of config.sheetOrder ?? []) {
    if (!validKeys.has(key)) throw new Error(`Urutan sheet tidak dikenal: "${key}" \u2014 gunakan jenis sheet (${MULTI_SHEET_KINDS.join(", ")}) atau RAB:<nodeId>.`);
  }
  for (const key of Object.keys(config.sheetRenames ?? {})) {
    if (!validKeys.has(key)) throw new Error(`Ganti nama sheet tidak dikenal: "${key}" \u2014 gunakan jenis sheet (${MULTI_SHEET_KINDS.join(", ")}) atau RAB:<nodeId>.`);
  }

  // ---- alokasi nama (urutan tetap; ganti nama pengguna = nama dasar) ----
  const used = new Set<string>();
  const alloc = (key: string, raw: string) => safeSheetName(config.sheetRenames?.[key] ?? raw, used);
  const coverName = includedKind("COVER") ? alloc("COVER", DEFAULT_NAMES.COVER) : null;
  const rekapName = includedKind("REKAP") ? alloc("REKAP", DEFAULT_NAMES.REKAP) : null;
  const detailNames = refs.map((ref, i) => alloc(detailKeys[i], detailBase(ref)));
  const backupName = hasBackup && includedKind("BACKUP_VOL") ? alloc("BACKUP_VOL", DEFAULT_NAMES.BACKUP_VOL) : null;
  const hsdName = resourceLines.length && includedKind("HSD") ? alloc("HSD", DEFAULT_NAMES.HSD) : null;
  const ahspDetailName = hasAhspDetail && includedKind("AHSP_DETAIL") ? alloc("AHSP_DETAIL", DEFAULT_NAMES.AHSP_DETAIL) : null;
  const resName = includedKind("SUMBER_DAYA") ? alloc("SUMBER_DAYA", DEFAULT_NAMES.SUMBER_DAYA) : null;
  const ahspName = includedKind("AHSP") ? alloc("AHSP", DEFAULT_NAMES.AHSP) : null;
  const masalahName = includedKind("MASALAH") ? alloc("MASALAH", DEFAULT_NAMES.MASALAH) : null;

  const staticNotes: string[] = [];
  const ctx: WorkbookCtx = {
    mode,
    page: pageXml,
    staticNotes,
    ahspDetailTotals: new Map(),
    hsdRows: resourceLines.map((_, i) => ({ sheetName: hsdName ?? "", row: 5 + i })),
    hsdSheetName: hsdName,
    ahspDetailSheetName: ahspDetailName,
    backupSheetName: backupName,
    backupTotalByItem: backupProbe?.totals ?? new Map(),
    rekapName,
  };

  // ---- bangun isi sheet ----
  const problems = problemsOf(refs);
  const hsdXml = hsdName ? buildHsdSheet(refs, hsdName, resourceLines, mode, pageXml) : null;
  let ahspDetailXml: string | null = null;
  if (ahspDetailName) {
    const built = buildAhspDetailSheet(refs, totals, ahspDetailName, hsdName, resourceLines, ctx, mode);
    if (built) {
      ahspDetailXml = built.xml;
      ctx.ahspDetailTotals = built.totals;
    }
  }
  const backupXml = backupName ? backupProbe?.xml ?? null : null;
  const details: DetailBuilt[] = refs.map((ref, i) => buildDetail(ref, totals[i], detailNames[i], ctx));
  const rekap = rekapName ? buildRekap(p, refs, details, totals, problems.length, mode !== "values-only", mode, pageXml) : null;
  const grand = rekap
    ? rekap.grand
    : {
        dasar: totals.reduce((s, t) => s + t.summary.a, 0),
        ppn: totals.reduce((s, t) => s + t.summary.pajak, 0),
        basis: totals.reduce((s, t) => s + t.summary.totalAkhir, 0),
        pembulatan: totals.reduce((s, t) => s + t.summary.pembulatan, 0),
        total: totals.reduce((s, t) => s + t.summary.bulat, 0),
        totalResmi: totals.reduce((s, t) => s + t.summary.bulat, 0),
      };
  const coverXml = coverName
    ? buildCover(
        p,
        {
          revisionId: mode === "values-only" ? null : snapshot.revisionId,
          scopeLabel: snapshot.scopeLabel,
          sheetRevs: snapshot.sheets.map((s) => ({ title: s.title, revision: s.revision, fingerprint: s.fingerprint })),
          mode,
          rekapName,
          rekapGrandRow: rekap?.grandRow ?? null,
          rabCount: refs.length,
          problemCount: problems.length,
          grand,
        },
        staticNotes,
        pageXml,
      )
    : null;
  const resXml = resName ? buildResourceSheet(resourceLines, resourceSkipped, ctx, mode) : null;
  const ahspXml = ahspName ? buildAhspSheet(refs, ctx, mode) : null;
  const masalahXml = masalahName ? buildProblemSheet(problems, mode, pageXml) : null;

  // ---- perakitan akhir mengikuti urutan standar / sheetOrder pengguna ----
  interface Entry {
    key: string;
    kind: MultiSheetKind;
    name: string;
    xml: string;
    hidden: boolean;
    defIdx: number;
  }
  const entries: Entry[] = [];
  const push = (key: string, kind: MultiSheetKind, name: string | null, xml: string | null) => {
    if (!name || !xml) return;
    entries.push({ key, kind, name, xml, hidden: plan.hidden.has(kind), defIdx: entries.length });
  };
  // Urutan standar dipertahankan: REKAP pertama (preset lama), lalu COVER, rincian, pendukung.
  push("REKAP", "REKAP", rekapName, rekap?.xml ?? null);
  push("COVER", "COVER", coverName, coverXml);
  refs.forEach((_, i) => push(detailKeys[i], "RAB", details[i]?.name ?? null, details[i]?.xml ?? null));
  push("BACKUP_VOL", "BACKUP_VOL", backupName, backupXml);
  push("HSD", "HSD", hsdName, hsdXml);
  push("AHSP_DETAIL", "AHSP_DETAIL", ahspDetailName, ahspDetailXml);
  push("SUMBER_DAYA", "SUMBER_DAYA", resName, resXml);
  push("AHSP", "AHSP", ahspName, ahspXml);
  push("MASALAH", "MASALAH", masalahName, masalahXml);
  if (!entries.length) throw new Error("Tidak ada sheet yang dipilih untuk diekspor \u2014 ekspor dibatalkan.");
  const orderRank = (e: Entry): number => {
    const ord = config.sheetOrder ?? [];
    const dk = ord.indexOf(e.key);
    if (dk >= 0) return dk;
    const kk = ord.indexOf(e.kind);
    return kk >= 0 ? 1000 + kk : 100000;
  };
  const ordered = [...entries].sort((a, b) => {
    if (a.hidden !== b.hidden) return a.hidden ? 1 : -1;
    const ra = orderRank(a);
    const rb = orderRank(b);
    if (ra !== rb) return ra - rb;
    return a.defIdx - b.defIdx;
  });
  if (ordered.every((e) => e.hidden) && ordered.length) ordered[0].hidden = false;

  const names = ordered.map((e) => e.name);
  const enc = new TextEncoder();
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${ordered.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${ordered.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${ordered.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${ordered.map((e, i) => `<sheet name="${esc(e.name)}" sheetId="${i + 1}"${e.hidden ? ' state="hidden"' : ""} r:id="rId${i + 1}"/>`).join("")}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`;

  const bytes = zipStored([
    { name: "[Content_Types].xml", data: enc.encode(contentTypes) },
    { name: "_rels/.rels", data: enc.encode(rels) },
    { name: "xl/workbook.xml", data: enc.encode(workbook) },
    { name: "xl/_rels/workbook.xml.rels", data: enc.encode(wbRels) },
    { name: "xl/styles.xml", data: enc.encode(STYLES) },
    ...ordered.map((e, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: enc.encode(e.xml) })),
  ]);

  return {
    bytes,
    fileName: `${fileSafe(p.info.name)} - Multi RAB.xlsx`,
    sheetNames: names,
    detailSheetNames: details.map((d) => d.name),
    warnings,
    grand: { ...grand, nonppn: totals.reduce((s, t) => s + t.summary.x, 0), dpp: totals.reduce((s, t) => s + t.summary.dpp, 0) },
    problemCount: problems.length,
    mode,
    preset: presetName,
    visibleSheets: ordered.filter((e) => !e.hidden).map((e) => e.name),
    hiddenSheets: ordered.filter((e) => e.hidden).map((e) => e.name),
    revisionId: mode === "values-only" ? null : snapshot.revisionId,
    sheetRevisions: snapshot.sheets.map((s) => ({ nodeId: s.nodeId, title: s.title, revision: s.revision, fingerprint: s.fingerprint })),
    staticNotes,
  };
}
