// Builder murni ekspor browser/cetak (L96, penerapan usulan L42 T1–T5 + CSV).
// Tanpa DOM/React agar dapat diuji node langsung. Jalur xlsx desktop
// (adapters/xlsx.ts -> next_export_xlsx) TIDAK memakai berkas ini.
import { hasNonppnSource } from "@/domain/n3canonical";

/** Karakter yang dilarang XML 1.0 (kontrol C0 selain tab/LF/CR, FFFE/FFFF) dibuang sebelum escape. */
export const stripXmlInvalid = (s: unknown): string =>
  String(s ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "");

export const escapeXmlText = (v: unknown): string =>
  stripXmlInvalid(v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** Marker kolom Pajak ekspor: token persis `[NONPPN]` pada Item.source (kanonis K2),
 * bukan substring pada uraian. Token lama di uraian tetap pajak sampai dikonfirmasi pengguna. */
export const exportTaxMarker = (item: { source?: string | null }): "NONPPN" | "PPN" =>
  hasNonppnSource(item.source ?? "") ? "NONPPN" : "PPN";

export interface RabSummaryLike {
  a: number; x: number; dpp: number; ppnRate: number; pajak: number;
  totalAkhir: number; bulat: number; pembulatan: number;
}

/** Footer ringkasan 7 baris yang sama untuk XLS, CSV, dan cetak RAB (L42 T1). */
export function rabSummaryFooterRows(sum: RabSummaryLike): [string, number][] {
  return [
    ["Jumlah", sum.a],
    ["NONPPN", sum.x],
    ["DPP", sum.dpp],
    [`PPN ${sum.ppnRate}%`, sum.pajak],
    ["Total akhir", sum.totalAkhir],
    ["Dibulatkan", sum.bulat],
    ["Pembulatan", sum.pembulatan],
  ];
}

export interface SpreadsheetSheet {
  name: string;
  rows: (string | number)[][];
  widths?: number[];
  /** Indeks kolom yang diberi gaya WrapText (baris data). */
  wrapColumn?: number;
}

export function buildSpreadsheetMl(sheets: SpreadsheetSheet[]): string {
  const sheetXml = (s: SpreadsheetSheet) => {
    const cols = (s.widths ?? []).map((w) => `<Column ss:Width="${w}"/>`).join("");
    const rows = s.rows.map((r, i) =>
      `<Row>${r.map((v, ci) => {
        const style = i === 0 ? "h" : ci === s.wrapColumn ? "wrap" : "";
        return `<Cell${style ? ` ss:StyleID="${style}"` : ""}><Data ss:Type="${typeof v === "number" ? "Number" : "String"}">${escapeXmlText(v)}</Data></Cell>`;
      }).join("")}</Row>`).join("");
    return `<Worksheet ss:Name="${escapeXmlText(s.name).slice(0, 31)}"><Table>${cols}${rows}</Table>` +
      `<WorksheetOptions><PageSetup ss:PaperSize="9" ss:Orientation="Portrait"/>` +
      `<PageMargins ss:Top="0.5" ss:Bottom="0.5" ss:Left="0.4" ss:Right="0.4"/></WorksheetOptions></Worksheet>`;
  };
  return `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>` +
    `<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">` +
    `<Styles><Style ss:ID="h"><Font ss:Bold="1"/><Interior ss:Color="#DCE6F1" ss:Pattern="Solid"/></Style>` +
    `<Style ss:ID="wrap"><Alignment ss:Vertical="Top" ss:WrapText="1"/></Style></Styles>` +
    `${sheets.map(sheetXml).join("")}</Workbook>`;
}

export type RabCsvRow = [string, string, string, string, number | null, number | null, number];

/** Baris minimal untuk CSV RAB (Row compute() cukup). */
export interface RabCsvSourceRow {
  id: string;
  type: "group" | "item";
  no: string;
  path: string;
  name: string;
  ahsp: string;
  unit: string;
  volume: number;
  price: number;
  total: number;
}
export interface CanonRowValue {
  qty: number;
  hsp: number;
  amount: number;
}

/**
 * I-PF-04 (J): baris CSV RAB memakai basis kanonis yang SAMA dengan footer.
 * Markup proyek dialokasikan per baris (faktor yang sama dengan laporan Dokumen60,
 * contract.canonFactor) supaya Σ baris item = footer A; tanpa kanon memakai baris legacy
 * apa adanya (jujur, bukan mengarang).
 */
export function rabCsvRows(rows: readonly RabCsvSourceRow[], canonById: Map<string, CanonRowValue> | null, markupPct: number): RabCsvRow[] {
  const factor = 1 + (isFinite(markupPct) ? markupPct : 0) / 100;
  return rows.map((r) => {
    const cr = canonById?.get(r.id);
    const qty = r.type === "item" ? (cr?.qty ?? r.volume) : null;
    const hsp = r.type === "item" ? (cr?.hsp ?? r.price) * factor : null;
    const amount = (cr?.amount ?? r.total) * factor;
    return [r.type === "group" ? r.no : r.path, r.name, r.ahsp, r.unit, qty, hsp, amount];
  });
}

/** CSV RAB terkoreksi (L42 lanjutan): semua medan dikutip, angka String(number) lossless
 * (bukan fmt 2dp), footer summarize 7 baris. BOM + CRLF dipertahankan. */
export function buildRabCsv(rows: RabCsvRow[], sum: RabSummaryLike): string {
  const q = (v: string | number | null): string => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const line = (f: (string | number | null)[]) => f.map(q).join(";");
  const lines = [line(["No", "Uraian Pekerjaan", "Kode AHSP", "Satuan", "Volume", "Harga Satuan", "Jumlah Harga"])];
  for (const r of rows) lines.push(line([r[0], r[1], r[2], r[3], r[4], r[5], r[6]]));
  lines.push(line(["", "", "", "", "", "", ""]));
  for (const [label, v] of rabSummaryFooterRows(sum)) lines.push(line([label, "", "", "", "", "", v]));
  return "\ufeff" + lines.join("\r\n");
}

/** Ukuran kertas cetak Dokumen60 (dari parameter Laporan yang ada): A4/F4/A3/custom dalam mm + orientasi.
 *  F4/Folio mengikuti pakai 210x330 mm. Nilai tak sah/kustom di luar 50-1000mm jatuh ke A4 (tidak pernah mengarang ukuran lain). */
export interface PaperOpts {
  paper?: string; orient?: string; widthMm?: number; heightMm?: number;
  /** M5.3: margin eksplisit (mm). Tanpa medan ini perilaku lama persis (12mm/10mm). */
  marginLeftMm?: number; marginRightMm?: number; marginTopMm?: number; marginBottomMm?: number;
  /** M5.3: halaman berhadapan — margin dalam/luar bercermin pada halaman genap/kiri. */
  mirrorMargins?: boolean;
  /** M5.3: nomor halaman. Jalur CSS hanya bila true; jalur PDF default tetap true (perilaku lama). */
  showPageNumbers?: boolean;
  /** M5.3: skala cetak pengguna (%) 40..160 — dikonsumsi PdfLayout; jalur browser memakai font-size inline .paper. */
  scalePct?: number;
}

/** M5.3: preset margin perusahaan (sumber tunggal untuk pratinjau & jalur cetak/PDF). */
export interface PrintMarginsMm { left: number; right: number; top: number; bottom: number }
export const PRINT_MARGIN_PRESETS = {
  standar: { label: "Standar perusahaan (20/20/20/20 mm)", left: 20, right: 20, top: 20, bottom: 20, mirror: false },
  profesional: { label: "Profesional (kiri 30 mm)", left: 30, right: 20, top: 20, bottom: 20, mirror: false },
  jilid: { label: "Jilid buku (35/20/25/20 mm)", left: 35, right: 20, top: 25, bottom: 20, mirror: false },
  "buku-dua-sisi": { label: "Buku dua sisi / berhadapan (dalam 35, luar 20 mm)", left: 35, right: 20, top: 25, bottom: 20, mirror: true },
} as const;
export type PrintMarginPresetId = keyof typeof PRINT_MARGIN_PRESETS;
/** Margin preset; `facing` eksplisit (bila diberikan) mengalahkan cermin bawaan preset. Id asing jatuh ke standar. */
export function printMarginsForPreset(raw: unknown, facing?: boolean): PrintMarginsMm & { mirror: boolean; id: PrintMarginPresetId; label: string } {
  const id = (typeof raw === "string" && Object.prototype.hasOwnProperty.call(PRINT_MARGIN_PRESETS, raw) ? raw : "standar") as PrintMarginPresetId;
  const p = PRINT_MARGIN_PRESETS[id];
  return { id, label: p.label, left: p.left, right: p.right, top: p.top, bottom: p.bottom, mirror: facing ?? p.mirror };
}
/** Skala cetak pengguna (%) diklem 40..160; nilai tak sah jatuh ke 100. */
export function clampPrintScalePct(raw: unknown): number {
  const n = Number(raw);
  return Number.isFinite(n) ? Math.max(40, Math.min(160, Math.round(n))) : 100;
}
/** Margin efektif: medan eksplisit yang valid menang per sisi; sisanya default lama 12/10mm. */
export function printMarginsMm(o: PaperOpts = {}): PrintMarginsMm & { mirror: boolean } {
  const num = (v: number | undefined, fb: number): number => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 && n < 500 ? n : fb;
  };
  return {
    left: num(o.marginLeftMm, 10), right: num(o.marginRightMm, 10),
    top: num(o.marginTopMm, 12), bottom: num(o.marginBottomMm, 12),
    mirror: o.mirrorMargins ?? false,
  };
}
/** Dimensi kertas potret (mm) sebelum orientasi diterapkan. */
export function paperDimsMm(o: PaperOpts = {}): [number, number] {
  const base: Record<string, [number, number]> = { A4: [210, 297], F4: [210, 330], A3: [297, 420] };
  let [w, h] = base[String(o.paper ?? "A4").toUpperCase()] ?? base.A4;
  if (String(o.paper ?? "").toLowerCase() === "custom") {
    const cw = Number(o.widthMm), ch = Number(o.heightMm);
    if (isFinite(cw) && isFinite(ch) && cw >= 50 && cw <= 1000 && ch >= 50 && ch <= 1000) { w = cw; h = ch; }
  }
  return [w, h];
}
export function buildPrintCss(o: PaperOpts = {}): string {
  let [w, h] = paperDimsMm(o);
  if (String(o.orient ?? "").toLowerCase() === "landscape" && h > w) [w, h] = [h, w];
  // Tanpa opsi M5.3 baru: string lama persis (tes L96/Q7 bergantung padanya).
  const hasNewOpts = o.marginLeftMm !== undefined || o.marginRightMm !== undefined || o.marginTopMm !== undefined ||
    o.marginBottomMm !== undefined || o.mirrorMargins === true || o.showPageNumbers === true;
  if (!hasNewOpts) return `@page{size:${w}mm ${h}mm;margin:12mm 10mm}`;
  const m = printMarginsMm(o);
  const pageNums = o.showPageNumbers ? `@bottom-center{content:"Halaman " counter(page) " / " counter(pages);font-size:9px}` : "";
  const main = `@page{size:${w}mm ${h}mm;margin:${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;${pageNums}}`;
  const facing = m.mirror
    ? `@page :left{margin:${m.top}mm ${m.left}mm ${m.bottom}mm ${m.right}mm}@page :right{margin:${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm}`
    : "";
  return main + facing;
}

/** I-PF-11 (J): bila isi lebih lebar dari area cetak potret, pilih lanskap otomatis
 *  dan beri pemberitahuan (bukan memotong kolom diam-diam). Pilihan pengguna lanskap dihormati. */
export function choosePrintOrientation(contentWidthPx: number, o: PaperOpts = {}): { orient: "portrait" | "landscape"; notice: string } {
  const requested = String(o.orient ?? "").toLowerCase() === "landscape" ? "landscape" : "portrait";
  const [pw, ph] = paperDimsMm(o);
  const mm = printMarginsMm(o);
  const printableMm = Math.max(20, (requested === "landscape" ? Math.max(pw, ph) : Math.min(pw, ph)) - (mm.left + mm.right));
  const printablePx = (printableMm * 96) / 25.4;
  if (requested === "portrait" && isFinite(contentWidthPx) && contentWidthPx > printablePx + 1) {
    return { orient: "landscape", notice: `Laporan lebih lebar dari area cetak potret (${Math.round(contentWidthPx)} px > ${Math.round(printablePx)} px) — dicetak lanskap otomatis agar kolom tidak terpotong.` };
  }
  return { orient: requested, notice: "" };
}

/** I-PF-06 (J): footer dokumen final netral; label data contoh hanya untuk proyek contoh. */
export const reportFooterText = (sample: boolean): string => `Titik Rancang Estimator NEXT${sample ? " · data contoh" : ""}`;

/** CSS jendela cetak (L42 T5): @page A4/A3, thead/tfoot berulang, baris tak terbelah,
 * wrap sel, warna latar dipertahankan. M5.3: kop kini blok mandiri halaman pertama
 * (panels/laporan.tsx); yang berulang tiap halaman hanya kepala tabel di thead. */
export const PRINT_CSS = `@page{size:A4 portrait;margin:12mm 10mm}@page a3{size:A3 landscape;margin:12mm}body{font:11px 'Segoe UI',Arial,sans-serif;color:#111;margin:0}table{border-collapse:collapse;width:100%}thead{display:table-header-group}tfoot{display:table-footer-group}tr,.blk{break-inside:avoid}th,td{border:1px solid #999;padding:3px 6px;vertical-align:top}td{overflow-wrap:anywhere}th{background:#eee}.num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}h1{font-size:15px;margin:0}h2{font-size:12px;margin:2px 0 10px;font-weight:400}.g0 td{font-weight:700;background:#f3f3f3}.g1 td{font-weight:600}.kop{display:flex;justify-content:space-between;border-bottom:2px solid #111;padding-bottom:8px;margin-bottom:10px}.koprow td{border:none;padding-left:0;padding-right:0}.meta{font-size:10px;color:#444}.paper{box-shadow:none!important;margin:0!important;width:auto!important;padding:0!important}tfoot td{font-weight:700}.sim{font-size:9px;color:#666;margin-top:10px}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}`;
