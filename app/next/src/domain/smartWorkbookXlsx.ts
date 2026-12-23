// SMART SINGLE-WORKBOOK EXCEL (.XLSX) ADAPTER — S5 di atas engine app.
//
// Paritas S5 (ORDERS-S56 baris S5): engine TIDAK diganti. OPUS
// `smartWorkbookXlsx.ts` memakai projectModel/totalsFor yang tidak ada di
// app, sedangkan engine app `multiO6xlsx.buildMultiXlsx` sudah membuktikan
// kontrak yang sama dari satu sumber kanonis (buildReportSnapshot):
//   - tiga mode full-formula / compact-formula / values-only,
//   - rumus antarsheet HSD -> AHSP RINCIAN -> harga rincian -> RAB -> REKAP
//     -> COVER + terbilang hidup, BACKUP VOLUME -> volume rincian,
//   - pemilihan jenis sheet, pengurutan, ganti nama, preset bernama.
// Berkas ini hanya menyediakan API OPUS yang dipakai studio/uji penerimaan
// (`buildSmartSingleWorkbookXlsx`, `verifySmartWorkbookIntegrity`,
// `resolveRequiredSheets`, `WORKBOOK_SHEET_CATALOG`) sebagai adaptor tipis
// di atas buildMultiXlsx, dengan pemetaan nama jenis OPUS -> engine app.
//
// Deviasi tercatat (tidak diam-diam):
// - INFO/REKAP_GEDUNG: engine app tidak punya sheet tersendiri; INFO menyatu
//   di COVER, rekap per gedung adalah dokumen cetak studio (bukan sheet XLSX).
//   Pilihan itu dipetakan ke COVER/REKAP dan dicatat di staticNotes hasil.
// - KEB_BAHAN/KEB_UPAH/KEB_ALAT -> satu sheet SUMBER DAYA engine (pemecahan
//   bahan/tenaga/alat ada di dokumen cetak keb-* studio dari snapshot sama).
// - ANALISA_KUSTOM -> AHSP+AHSP RINCIAN engine (analisa kustom proyek ikut
//   tercakup di sana; harga langsung manual tetap nilai di rincian RAB).
// - RAP/SMKK_K3/JADWAL/KURVA_S/CASH_FLOW: tidak dibuat sebagai sheet XLSX
//   oleh engine app (RAP/K3 = dokumen cetak studio; jadwal/kurva-S/cash-flow
//   milik lane S4). Bila dipilih, tidak ada sheet dibuatkan dan
//   staticNotes menyebutkannya — bukan sheet kosong palsu.
// - Filter OPUS buildingIds[]/rabSheetIds[] (jamak) -> lingkup tunggal app
//   (scopeOptions: semua/lokasi/gedung/rab/disiplin). Lebih dari satu id
//   ditolak beralasan; studio memakai satu lingkup pilihan.
import { fmt, rp, terbilang } from "@/core/format";
import {
  buildMultiXlsx,
  MULTI_SHEET_KINDS,
  type MultiExportMode,
  type MultiSheetKind,
} from "./multiO6xlsx";
import { buildingGroups, buildReportSnapshot, reportFigures } from "./multiO6model";
import { defaultPageSetup, type DocumentPageSetup, type PrintableDocModel, type PrintableRowItem } from "./printLayout";
import type { Project } from "./types";

export type SmartExportMode = MultiExportMode;

export type WorkbookSheetKind =
  | "COVER"
  | "REKAP_PROYEK"
  | "REKAP_GEDUNG"
  | "RAB_ALL"
  | "BACKUP_VOL"
  | "AHSP"
  | "HSD"
  | "KEB_BAHAN"
  | "MASALAH";

/** Jenis yang diterima adaptor: katalog OPUS + nama engine app + jenis OPUS
 *  tanpa padanan sheet engine (dicatat di staticNotes, bukan dibuatkan). */
export type WorkbookSheetKindInput =
  | WorkbookSheetKind
  | MultiSheetKind
  | "INFO"
  | "KEB_UPAH"
  | "KEB_ALAT"
  | "ANALISA_KUSTOM"
  | "RAP"
  | "SMKK_K3"
  | "JADWAL"
  | "KURVA_S"
  | "CASH_FLOW";

export const WORKBOOK_SHEET_CATALOG: { id: WorkbookSheetKind; defaultName: string; desc: string; deps: WorkbookSheetKind[] }[] = [
  { id: "COVER", defaultName: "COVER", desc: "Sampul: total resmi berformula dari REKAP + terbilang hidup", deps: ["REKAP_PROYEK"] },
  { id: "REKAP_PROYEK", defaultName: "REKAP", desc: "Rekap tiap RAB (formula ke rincian) + total resmi & terbilang", deps: ["RAB_ALL"] },
  { id: "REKAP_GEDUNG", defaultName: "REKAP", desc: "Rekap per gedung — di XLSX menyatu di REKAP (dokumen cetak terpisah di studio)", deps: ["RAB_ALL"] },
  { id: "RAB_ALL", defaultName: "RAB", desc: "Satu sheet rincian per RAB (volume × harga berformula, footer resmi)", deps: ["AHSP", "BACKUP_VOL"] },
  { id: "BACKUP_VOL", defaultName: "BACKUP VOLUME", desc: "Rincian kuantitas hidup (PJG/LBR/TINGGI/JML/KOEF) bila cocok volume kanonis", deps: [] },
  { id: "AHSP", defaultName: "AHSP RINCIAN", desc: "Komponen AHSP per RAB (koefisien hidup × HSD) + rekap AHSP dedup", deps: ["HSD"] },
  { id: "HSD", defaultName: "HSD", desc: "Harga satuan dasar sumber daya (input hidup)", deps: [] },
  { id: "KEB_BAHAN", defaultName: "SUMBER DAYA", desc: "Kebutuhan bahan/tenaga/alat lintas RAB (satu sheet engine app)", deps: ["HSD"] },
  { id: "MASALAH", defaultName: "MASALAH", desc: "Galat/peringatan data per baris (draf tetap dibuat, tidak disembunyikan)", deps: [] },
];

/** Pemetaan jenis OPUS/alias -> jenis engine app (kosong = tanpa sheet, dicatat). */
const KIND_MAP: Record<string, MultiSheetKind[]> = {
  COVER: ["COVER"],
  INFO: ["COVER"],
  REKAP_PROYEK: ["REKAP"],
  REKAP: ["REKAP"],
  REKAP_GEDUNG: ["REKAP"],
  RAB_ALL: ["RAB"],
  RAB: ["RAB"],
  BACKUP_VOL: ["BACKUP_VOL"],
  AHSP: ["AHSP_DETAIL", "AHSP"],
  AHSP_DETAIL: ["AHSP_DETAIL"],
  HSD: ["HSD"],
  KEB_BAHAN: ["SUMBER_DAYA"],
  KEB_UPAH: ["SUMBER_DAYA"],
  KEB_ALAT: ["SUMBER_DAYA"],
  SUMBER_DAYA: ["SUMBER_DAYA"],
  ANALISA_KUSTOM: ["AHSP"],
  MASALAH: ["MASALAH"],
  RAP: [],
  SMKK_K3: [],
  JADWAL: [],
  KURVA_S: [],
  CASH_FLOW: [],
};

const UNMAPPED_NOTES: Record<string, string> = {
  INFO: "INFO menyatu di COVER pada engine app (tidak ada sheet INFO tersendiri)",
  REKAP_GEDUNG: "REKAP_GEDUNG menyatu di REKAP pada XLSX engine app; rekap per gedung tersedia sebagai dokumen cetak studio",
  KEB_UPAH: "KEB_UPAH tergabung di sheet SUMBER DAYA (engine app tidak memecah per jenis di XLSX)",
  KEB_ALAT: "KEB_ALAT tergabung di sheet SUMBER DAYA (engine app tidak memecah per jenis di XLSX)",
  ANALISA_KUSTOM: "ANALISA_KUSTOM tercakup di AHSP/AHSP RINCIAN engine app",
  RAP: "RAP tidak diekspor sebagai sheet XLSX engine app (dokumen RAP ada di studio/laporan dari snapshot sama)",
  SMKK_K3: "SMKK_K3 tidak diekspor sebagai sheet XLSX engine app (dokumen K3 ada di studio/laporan dari snapshot sama)",
  JADWAL: "JADWAL tidak diekspor sebagai sheet XLSX engine app (jadwal/kurva-S milik lane S4)",
  KURVA_S: "KURVA_S tidak diekspor sebagai sheet XLSX engine app (jadwal/kurva-S milik lane S4)",
  CASH_FLOW: "CASH_FLOW tidak diekspor sebagai sheet XLSX engine app (arus kas milik lane S4)",
};

const ALIAS_TO_CATALOG: Record<string, WorkbookSheetKind> = {
  REKAP: "REKAP_PROYEK",
  RAB: "RAB_ALL",
  RAB_ALL: "RAB_ALL",
  AHSP_DETAIL: "AHSP",
  SUMBER_DAYA: "KEB_BAHAN",
  INFO: "COVER",
};

function catalogIdOf(raw: string): WorkbookSheetKind | null {
  if (WORKBOOK_SHEET_CATALOG.some((c) => c.id === raw)) return raw as WorkbookSheetKind;
  return ALIAS_TO_CATALOG[raw] ?? null;
}

/** Kumpulkan dependensi rekursif untuk mode compact-formula supaya nol referensi rusak (pola OPUS). */
export function resolveRequiredSheets(selected: readonly WorkbookSheetKindInput[], mode: SmartExportMode): {
  visible: Set<WorkbookSheetKind>;
  hidden: Set<WorkbookSheetKind>;
} {
  const vis = new Set<WorkbookSheetKind>();
  const wanted = selected.length ? selected : WORKBOOK_SHEET_CATALOG.map((x) => x.id);
  for (const raw of wanted) {
    const id = catalogIdOf(String(raw));
    if (id) vis.add(id);
  }
  if (!vis.size) for (const c of WORKBOOK_SHEET_CATALOG) vis.add(c.id);
  if (mode === "values-only") return { visible: vis, hidden: new Set() };
  const depMap = new Map(WORKBOOK_SHEET_CATALOG.map((x) => [x.id, x.deps]));
  const allNeeded = new Set<WorkbookSheetKind>(vis);
  const queue = [...vis];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const d of depMap.get(cur) ?? []) {
      if (!allNeeded.has(d)) {
        allNeeded.add(d);
        queue.push(d);
      }
    }
  }
  if (mode === "full-formula") return { visible: allNeeded, hidden: new Set() };
  // compact-formula: yang tidak dipilih pengguna tetapi dibutuhkan rumus menjadi hidden!
  const hid = new Set<WorkbookSheetKind>();
  for (const k of allNeeded) {
    if (!vis.has(k)) hid.add(k);
  }
  return { visible: vis, hidden: hid };
}

export interface SmartWorkbookConfig {
  mode?: SmartExportMode;
  selectedKinds?: WorkbookSheetKindInput[];
  /** Urutan tampilan jenis sheet (kosong = urutan standar engine). */
  sheetOrder?: WorkbookSheetKindInput[];
  /** Penggantian nama tampilan sheet per jenis OPUS, nama engine, atau "RAB:<nodeId>". */
  sheetRenames?: Record<string, string>;
  /** Filter tunggal OPUS (lihat deviasi): satu gedung / satu RAB. */
  buildingIds?: string[];
  rabSheetIds?: string[];
  /** Lingkup app langsung (semua/lokasi:<id>/gedung:<id>/rab:<id>/disiplin:<nama>); menang atas filter OPUS. */
  scopeId?: string;
  /** Pengaturan halaman cetak & penjilidan yang ditanamkan ke setiap worksheet. */
  pageSetup?: Partial<DocumentPageSetup>;
}

export interface SmartWorkbookResult {
  bytes: Uint8Array;
  fileName: string;
  sheetNames: string[];
  visibleSheets: string[];
  hiddenSheets: string[];
  formulaCount: number;
  mode: SmartExportMode;
  scopeId: string;
  revisionId: string | null;
  warnings: string[];
  /** Sel yang terpaksa berupa nilai statis / deviasi adaptor; ditampilkan ke pengguna, tidak disembunyikan. */
  staticNotes: string[];
  summaryTotals: {
    subtotalBeforeTax: number;
    nonPpnTotal: number;
    dpp: number;
    ppn: number;
    totalWithTax: number;
    roundedContract: number;
    terbilang: string;
  };
}

const titleCaseWords = (s: string): string => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

function expandKinds(inputs: readonly WorkbookSheetKindInput[], notes: string[]): MultiSheetKind[] {
  const out = new Set<MultiSheetKind>();
  const noted = new Set<string>();
  for (const raw of inputs) {
    const key = String(raw);
    const mapped = KIND_MAP[key];
    if (!mapped) throw new Error(`Jenis sheet ekspor tidak dikenal: "${key}".`);
    if (!mapped.length && UNMAPPED_NOTES[key] && !noted.has(key)) {
      noted.add(key);
      notes.push(UNMAPPED_NOTES[key]);
    }
    for (const m of mapped) out.add(m);
  }
  return MULTI_SHEET_KINDS.filter((k) => out.has(k));
}

function mapRenames(renames: Record<string, string> | undefined, notes: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(renames ?? {})) {
    const mapped = KIND_MAP[key];
    if (!mapped) {
      // Kunci "RAB:<nodeId>" diteruskan apa adanya ke engine.
      if (key.startsWith("RAB:")) { out[key] = value; continue; }
      throw new Error(`Ganti nama sheet tidak dikenal: "${key}".`);
    }
    if (!mapped.length && UNMAPPED_NOTES[key]) notes.push(`${UNMAPPED_NOTES[key]} — ganti nama untuk jenis itu tidak berlaku`);
    for (const m of mapped) out[m] = value;
  }
  return out;
}

function mapOrder(order: WorkbookSheetKindInput[] | undefined): string[] {
  const out: string[] = [];
  for (const raw of order ?? []) {
    const key = String(raw);
    const mapped = KIND_MAP[key];
    if (!mapped) {
      if (key.startsWith("RAB:")) { out.push(key); continue; }
      throw new Error(`Urutan sheet tidak dikenal: "${key}".`);
    }
    for (const m of mapped) if (!out.includes(m)) out.push(m);
  }
  return out;
}

/** Baca semua bagian ZIP stored (dipakai verify + hitung rumus). */
function unzipStored(bytes: Uint8Array): Map<string, string> {
  const dec = new TextDecoder("utf-8");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const xmlFiles = new Map<string, string>();
  let off = 0;
  while (off + 30 <= bytes.length && view.getUint32(off, true) === 0x04034b50) {
    const size = view.getUint32(off + 18, true);
    const nLen = view.getUint16(off + 26, true);
    const xLen = view.getUint16(off + 28, true);
    const path = dec.decode(bytes.subarray(off + 30, off + 30 + nLen));
    const start = off + 30 + nLen + xLen;
    xmlFiles.set(path, dec.decode(bytes.subarray(start, start + size)));
    off = start + size;
  }
  return xmlFiles;
}

/** Bangun satu buku kerja Excel dari proyek/lingkup app via engine multiO6xlsx (API adaptor OPUS). */
export function buildSmartSingleWorkbookXlsx(p: Project, config: SmartWorkbookConfig = {}): SmartWorkbookResult {
  const mode: SmartExportMode = config.mode ?? "full-formula";
  if (mode !== "full-formula" && mode !== "compact-formula" && mode !== "values-only") {
    throw new Error(`Mode ekspor tidak dikenal: "${mode}".`);
  }
  let scopeId = String(config.scopeId ?? "").trim();
  if (!scopeId) {
    const buildings = config.buildingIds ?? [];
    const rabs = config.rabSheetIds ?? [];
    if (buildings.length > 1 || rabs.length > 1 || (buildings.length === 1 && rabs.length === 1)) {
      throw new Error("Adaptor S5 mendukung satu lingkup app (semua/lokasi/gedung/rab/disiplin); filter OPUS jamak tidak dapat direduksi tanpa mengubah cakupan diam-diam — pilih satu gedung/RAB atau scopeId.");
    }
    scopeId = rabs.length === 1 ? `rab:${rabs[0]}` : buildings.length === 1 ? `gedung:${buildings[0]}` : "semua";
  }
  const notes: string[] = [];
  const selected = config.selectedKinds?.length
    ? expandKinds(config.selectedKinds, notes)
    : [...MULTI_SHEET_KINDS];
  // Catatan deviasi untuk jenis terpilih yang menyatu/tergabung (hanya sekali per jenis).
  for (const raw of config.selectedKinds ?? []) {
    const key = String(raw);
    const mapped = KIND_MAP[key];
    if (mapped?.length && UNMAPPED_NOTES[key] && !notes.includes(UNMAPPED_NOTES[key])) notes.push(UNMAPPED_NOTES[key]);
  }
  const res = buildMultiXlsx(p, scopeId, {
    mode,
    selectedKinds: selected,
    sheetOrder: mapOrder(config.sheetOrder),
    sheetRenames: mapRenames(config.sheetRenames, notes),
    ...(config.pageSetup ? { pageSetup: config.pageSetup } : {}),
  });
  let formulaCount = 0;
  for (const [path, xml] of unzipStored(res.bytes)) {
    if (!path.startsWith("xl/worksheets/sheet")) continue;
    formulaCount += (xml.match(/<f>/g) ?? []).length;
  }
  return {
    bytes: res.bytes,
    fileName: res.fileName,
    sheetNames: res.sheetNames,
    visibleSheets: res.visibleSheets,
    hiddenSheets: res.hiddenSheets,
    formulaCount,
    mode,
    scopeId,
    revisionId: res.revisionId,
    warnings: res.warnings,
    staticNotes: [...notes, ...res.staticNotes],
    summaryTotals: {
      subtotalBeforeTax: res.grand.dasar,
      nonPpnTotal: res.grand.nonppn,
      dpp: res.grand.dpp,
      ppn: res.grand.ppn,
      totalWithTax: res.grand.basis,
      roundedContract: res.grand.totalResmi,
      terbilang: titleCaseWords(terbilang(res.grand.totalResmi)),
    },
  };
}

/** Pemeriksa integritas buku kerja .xlsx untuk pengujian penerimaan otomatis (TEST 12 & TEST 13). */
export function verifySmartWorkbookIntegrity(bytes: Uint8Array): {
  validZip: boolean;
  sheetNames: string[];
  hiddenSheetNames: string[];
  formulaCells: number;
  brokenSheetRefs: string[];
  externalWorkbookRefs: string[];
  errorLiterals: string[];
} {
  const xmlFiles = unzipStored(bytes);
  const wbXml = xmlFiles.get("xl/workbook.xml") ?? "";
  const sheetNames: string[] = [];
  const hiddenSheetNames: string[] = [];
  const shRe = /<sheet\b([^>]*)\/>/g;
  let m: RegExpExecArray | null;
  while ((m = shRe.exec(wbXml)) !== null) {
    const nm = /\bname="([^"]+)"/.exec(m[1])?.[1]?.replace(/&amp;/g, "&").replace(/&quot;/g, '"') ?? "";
    if (nm) {
      sheetNames.push(nm);
      if (/\bstate="hidden"/.test(m[1])) hiddenSheetNames.push(nm);
    }
  }
  const knownSet = new Set(sheetNames);

  let formulaCells = 0;
  const brokenSheetRefs: string[] = [];
  const externalWorkbookRefs: string[] = [];
  const errorLiterals: string[] = [];

  for (const [path, xml] of xmlFiles.entries()) {
    if (!path.startsWith("xl/worksheets/sheet")) continue;
    const fRe = /<f>([\s\S]*?)<\/f>/g;
    let fm: RegExpExecArray | null;
    while ((fm = fRe.exec(xml)) !== null) {
      formulaCells++;
      const fTxt = fm[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"');
      if (/\[[^\]]+\]/.test(fTxt)) externalWorkbookRefs.push(fTxt);
      if (/#REF!|#NAME\?|#VALUE!|#N\/A/.test(fTxt)) errorLiterals.push(fTxt);
      const refRe = /'((?:[^']|'')+)'!/g;
      let rm: RegExpExecArray | null;
      while ((rm = refRe.exec(fTxt)) !== null) {
        const targetSheet = rm[1].replace(/''/g, "'");
        if (!knownSet.has(targetSheet)) brokenSheetRefs.push(`${targetSheet} dalam ${fTxt}`);
      }
    }
  }

  return {
    validZip: xmlFiles.has("xl/workbook.xml") && sheetNames.length > 0,
    sheetNames,
    hiddenSheetNames,
    formulaCells,
    brokenSheetRefs,
    externalWorkbookRefs,
    errorLiterals,
  };
}

// ===================== Model dokumen cetak (S5, dari snapshot app) =====================
// Dipakai studio (panels/SmartExportPrintStudio.tsx mengekspor-ulang dari
// sini, seperti SONNET) dan dapat diuji runtime tanpa React. Angka tidak
// dihitung ulang: semua dari reportFigures(buildReportSnapshot) yang sama
// dengan layar/XLSX. Dokumen jadwal/cash-flow tidak ada di sini (lane S4).
export const PRINT_DOCS = [
  ["rekap-proyek", "Rekapitulasi Proyek"], ["rekap-gedung", "Rekapitulasi per Gedung"], ["rab", "RAB"], ["backup-vol", "Backup Volume"], ["ahsp", "Analisa Harga Satuan (AHSP)"], ["hsd", "Harga Satuan Dasar (HSD)"],
  ["keb-bahan", "Kebutuhan Bahan"], ["keb-upah", "Kebutuhan Tenaga"], ["keb-alat", "Kebutuhan Alat"], ["rap", "Rencana Anggaran Pelaksanaan (RAP)"], ["smkk", "Biaya SMKK / K3"],
] as const;
export type PrintDocId = (typeof PRINT_DOCS)[number][0];

/** Pengaturan halaman efektif studio. App tidak punya printSettings pada
 *  skema Project, jadi studio memakai defaultPageSetup sebagai draf sesi. */
export function setupFor(_p: Project, _doc: PrintDocId): DocumentPageSetup {
  return defaultPageSetup();
}

const col = (label: string, widthWeight: number, align: "left" | "right" | "center" = "left") => ({ label, widthWeight, align });

/** Model dokumen cetak dari SATU snapshot revisi app (angka sama dengan
 *  layar/XLSX; tidak menghitung ulang totals). */
export function buildPrintableDocModel(p: Project, docId: PrintDocId, scope: string = "semua"): PrintableDocModel {
  const snapshot = buildReportSnapshot(p, scope);
  const fig = reportFigures(snapshot);
  const title = PRINT_DOCS.find((d) => d[0] === docId)![1];
  const multi = snapshot.sheets.length > 1;
  const scopeName = scope === "semua" ? "" : snapshot.scopeLabel;
  const totalNonppn = snapshot.sheets.reduce((s, x) => s + (x.summary?.nonppn ?? 0), 0);
  const totalDpp = snapshot.sheets.reduce((s, x) => s + (x.summary?.dpp ?? 0), 0);
  const money = {
    summaryRows: [
      { label: "Jumlah sebelum PPN", value: `Rp ${rp(fig.cover.dasar)}` },
      ...(totalNonppn > 0
        ? [
            { label: "Bagian tidak kena PPN", value: `Rp ${rp(totalNonppn)}` },
            { label: "Dasar pengenaan pajak", value: `Rp ${rp(totalDpp)}` },
          ]
        : []),
      { label: "PPN", value: `Rp ${rp(fig.cover.ppn)}` },
      { label: "Jumlah termasuk PPN", value: `Rp ${rp(fig.rekap.basis)}` },
      { label: "Dibulatkan", value: `Rp ${rp(fig.cover.totalResmi)}`, bold: true },
    ],
    terbilangText: fig.terbilang.amount !== null ? terbilang(fig.terbilang.amount) : undefined,
  };
  const base: Omit<PrintableDocModel, "columns" | "rows"> = {
    docId,
    docTitle: scopeName && multi ? `${title} — ${scopeName}` : title,
    projectName: p.info.name,
    projectMetaLines: [
      `Lokasi: ${p.info.lokasi || "–"}`,
      `Tahun anggaran: ${p.info.tahun}`,
      `Sumber harga: ${p.info.sumberHarga || "–"}`,
      ...(p.info.pemilik ? [`Pemilik: ${p.info.pemilik}`] : []),
      ...(p.sample ? ["DATA CONTOH — harga simulasi"] : []),
      `Revisi snapshot: ${fig.revisionId}`,
    ],
    signatureBlocks: [
      { role: "Menyetujui,", name: p.info.pemilik || "(............................)", title: "Pengguna Jasa" },
      { role: "Disusun oleh,", name: "(............................)", title: "Quantity Surveyor" },
    ],
  };
  const rows: PrintableRowItem[] = [];
  // Kunci per nodeId (judul RAB bisa sama di gedung berbeda, mis. dua
  // "Struktur") — judul saja akan menimpa ringkasan sheet lain.
  const bySheet = new Map(fig.rabSheets.map((s) => [s.nodeId ?? s.sheet, s]));
  const sheetOf = (ref: { node?: { id: string } | null; title: string }) => bySheet.get(ref.node?.id ?? ref.title);
  const pctOf = (v: number) => (fig.cover.dasar > 0 ? `${fmt((v / fig.cover.dasar) * 100, 2)}%` : "–");

  switch (docId) {
    case "rab": {
      for (const s of fig.rabSheets) {
        if (multi) rows.push({ id: `h-${s.nodeId ?? s.sheet}`, isGroupHeading: true, cells: ["", `${s.location}`.toUpperCase(), "", "", "", "", ""] });
        let seq = 0;
        for (const r of s.rows) {
          const g = r.type === "group";
          seq += 1;
          rows.push({
            id: `${s.nodeId ?? s.sheet}/${r.id}`,
            isGroupHeading: g,
            cells: [
              String(seq),
              r.name,
              g ? "" : r.analysis || "Langsung",
              g ? "" : r.unit,
              g || r.qty === null ? "" : fmt(r.qty, 2),
              g || r.hsp === null ? "" : fmt(r.hsp, 2),
              r.amount === null ? "" : fmt(r.amount, 2),
            ],
          });
        }
        if (multi && s.summary) rows.push({ id: `s-${s.nodeId ?? s.sheet}`, isSubtotal: true, cells: ["", `Jumlah ${s.sheet}`, "", "", "", "", fmt(s.summary.dasar, 2)] });
      }
      return { ...base, ...money, rows, columns: [col("No", 8), col("Uraian Pekerjaan", 40), col("Kode AHSP", 11), col("Sat", 6, "center"), col("Volume", 11, "right"), col("Harga Satuan (Rp)", 15, "right"), col("Jumlah Harga (Rp)", 17, "right")] };
    }
    case "rekap-proyek":
    case "rekap-gedung": {
      const groups = buildingGroups(p, scope);
      let i = 0;
      for (const g of groups) {
        i++;
        const gDasar = g.refs.reduce((sum, ref) => sum + (sheetOf(ref)?.summary?.dasar ?? 0), 0);
        const gItems = g.refs.reduce((sum, ref) => sum + (sheetOf(ref)?.rows.filter((r) => r.type === "item").length ?? 0), 0);
        rows.push({ id: `g${i}`, bold: true, isGroupHeading: docId === "rekap-proyek" && multi, cells: [String(i), g.name, String(gItems), fmt(gDasar, 2), pctOf(gDasar)] });
        if (docId === "rekap-proyek" && multi) {
          g.refs.forEach((ref, j) => {
            const s = sheetOf(ref);
            rows.push({ id: `${i}.${j + 1}-${ref.node?.id ?? ref.title}`, cells: [`${i}.${j + 1}`, ref.title, String(s?.rows.filter((r) => r.type === "item").length ?? 0), fmt(s?.summary?.dasar ?? 0, 2), pctOf(s?.summary?.dasar ?? 0)] });
          });
        }
      }
      return { ...base, ...money, rows, columns: [col("No", 7), col(docId === "rekap-gedung" ? "Gedung / Zona" : "Uraian", 52), col("Item", 8, "right"), col("Jumlah Harga (Rp)", 22, "right"), col("Bobot", 11, "right")] };
    }
    case "backup-vol": {
      let lastKey = "";
      for (const b of fig.backupRows) {
        const key = `${b.sheet}/${b.itemId}`;
        if (key !== lastKey) {
          lastKey = key;
          rows.push({ id: key, bold: true, keepTogetherGroup: key, cells: [b.itemName, "", ""] });
        }
        rows.push({ id: `${key}/${b.note}/${b.detailLocation}`, keepTogetherGroup: key, cells: [`– ${b.note || b.detailLocation || "Rincian"}`, b.detailLocation && b.note && b.detailLocation !== b.note ? b.detailLocation : "", fmt(b.qty, 2)] });
      }
      return { ...base, rows, columns: [col("Uraian / Rincian", 60), col("Lokasi rincian", 28), col("Kuantitas", 16, "right")] };
    }
    case "ahsp": {
      for (const l of fig.ahsp.lines) {
        rows.push({ id: l.key, cells: [l.code, l.name, l.unit, fmt(l.price, 2), fmt(l.qty, 2), fmt(l.amount, 2), l.priceGroups > 1 ? "harga berbeda — tidak digabung" : ""] });
      }
      return { ...base, rows, columns: [col("Kode", 12), col("Uraian", 42), col("Sat", 7, "center"), col("Harga (Rp)", 15, "right"), col("Volume", 12, "right"), col("Jumlah (Rp)", 16, "right"), col("Catatan", 22)] };
    }
    case "hsd": {
      let n = 0;
      const kinds: [string, string][] = [["upah", "TENAGA KERJA"], ["bahan", "BAHAN"], ["alat", "PERALATAN"], ["", "LAINNYA"]];
      for (const [kind, label] of kinds) {
        const lines = fig.hsd.filter((l) => l.kind === kind);
        if (!lines.length) continue;
        rows.push({ id: `k-${kind || "lain"}`, isGroupHeading: true, cells: ["", "", label, "", "", ""] });
        for (const l of lines) rows.push({ id: `${l.key}-${n}`, cells: [String(++n), l.code, l.name, l.unit, fmt(l.unitPrice, 2), kind === "upah" ? "Upah" : kind === "bahan" ? "Bahan" : kind === "alat" ? "Alat" : "—"] });
      }
      return { ...base, rows, columns: [col("No", 6), col("Kode", 12), col("Uraian", 48), col("Sat", 8, "center"), col("Harga (Rp)", 16, "right"), col("Jenis", 11)] };
    }
    case "keb-bahan":
    case "keb-upah":
    case "keb-alat": {
      const lines = docId === "keb-bahan" ? fig.material : docId === "keb-upah" ? fig.tenaga : fig.alat;
      let tot = 0;
      const sorted = [...lines].sort((a, b) => b.amount - a.amount);
      sorted.forEach((l, i) => { tot += l.amount; rows.push({ id: l.key, cells: [String(i + 1), l.code, l.name, l.unit, fmt(l.qty, 2), fmt(l.unitPrice, 2), fmt(l.amount, 2)] }); });
      return { ...base, rows, summaryRows: [{ label: "Jumlah (biaya langsung)", value: `Rp ${rp(tot)}`, bold: true }], columns: [col("No", 6), col("Kode", 11), col("Uraian", 40), col("Sat", 7, "center"), col("Jumlah", 13, "right"), col("Harga (Rp)", 14, "right"), col("Biaya (Rp)", 16, "right")] };
    }
    case "rap": {
      fig.rapSheets.forEach((s, i) => rows.push({ id: `${s.nodeId ?? s.sheet}-${i}`, cells: [String(i + 1), s.location, fmt(s.dasar ?? 0, 2), fmt(s.rap ?? 0, 2), fmt((s.dasar ?? 0) - (s.rap ?? 0), 2)] }));
      return { ...base, rows, columns: [col("No", 6), col("RAB", 44), col("Nilai RAB sebelum PPN (Rp)", 22, "right"), col("RAP / biaya langsung (Rp)", 24, "right"), col("Selisih (Rp)", 20, "right")] };
    }
    case "smkk": {
      for (const sh of fig.k3.perSheet) {
        if (multi) rows.push({ id: `h-${sh.nodeId ?? sh.sheet}`, isGroupHeading: true, cells: [`${sh.location}`, "", "", "", "", ""] });
        for (const r of sh.rows) rows.push({ id: `${sh.nodeId ?? sh.sheet}/${r.kategori}/${r.uraian}`, cells: [r.kategori, r.uraian, r.satuan, r.koefisien !== undefined ? fmt(r.koefisien, 2) : "", r.harga !== undefined ? fmt(r.harga, 2) : "", r.jumlah === null ? "" : fmt(r.jumlah, 2)] });
      }
      return {
        ...base, rows,
        summaryRows: fig.k3.adaData ? [{ label: "Total biaya SMKK/K3", value: fig.k3.totalK3 === null ? "belum lengkap" : `Rp ${rp(fig.k3.totalK3)}`, bold: true }] : [{ label: "Total biaya SMKK/K3", value: "Rp 0" }],
        columns: [col("Kategori", 16), col("Uraian", 44), col("Sat", 8, "center"), col("Koefisien", 12, "right"), col("Harga (Rp)", 16, "right"), col("Jumlah (Rp)", 16, "right")],
      };
    }
    default:
      return { ...base, ...money, rows, columns: [col("Uraian", 80), col("Nilai", 20, "right")] };
  }
}
