"use client";
// ============================================================================
// PORT S3 — UI LEMBAR VOLUME (VolumeWorksheetDoc), panel di atas engine S2.
// Sumber TERPILIH (satu implementasi): SONNET 5.6 demo.
//   Zip: C:\Users\REIN\Downloads\estimator-2027-software-development SONNET 5.6.zip
//   Entry zip: src/panels/VolumeWorksheetDoc.tsx
//   Ekstraksi kerja: reference/SONNET56/src/panels/VolumeWorksheetDoc.tsx
//   SHA-256 sumber: FEAC8933DC46059ABCD9D0A3EB02D48CC2CBC722DC5AF7457A356C65DE8CFE97 (67.618 byte)
// Tujuan: app/next/src/panels/VolumeWorksheetDoc.tsx
// Pembanding yang TIDAK dipilih (dicatat sesuai mandat S3):
// - OPUS 5.6 src/panels/VolumeWorksheetDoc.tsx — SHA-256 7E7E643155169E5C47B8F383D759F66ED37854E5C6607B957B912ED077BE6973 (64.781 byte):
//   bergantung pada domain/volumeSheet.ts (evalVolumeFormula/patchDetail/volumeGrid/dimParamKey/...; SHA-256 03294335F85A9D49381D3ADD705EBB3AD6E977D202792D7452B59B49241B454E)
//   dan helper state asOneUndo — keduanya TIDAK ada di target dan domain/state berada di luar
//   lingkup berkas S3 (panel saja), sehingga versi OPUS tidak dapat dikompilasi tanpa berkas di luar
//   lingkup. SONNET dipakai karena engine S2 target (domain/excelFormulaEngine.ts, port SONNET S2)
//   menyediakan ekspor identik yang dipakai panel ini, dan VolumePanel (estimasi) target sudah
//   menanam VolumeTable P2 untuk pengeditan sel tabel.
// - SONNET _upstream/app/next/src/panels/VolumeWorksheetDoc.tsx — SHA-256 B0A1AB43DF526FB76C79EE5EC1C66EDD871D9F7DEC568ADE1679C77F9ADC2CC4 (65.178 byte):
//   penomoran baris lembar memakai counter atas baris TAMPIL (bergeser saat grup dilipat/disaring,
//   alamat rumus ikut bergeser) dan tidak menyimpan rumus per dimensi. Versi demo yang dipilih
//   memakai alamat kanonis stabil (canonicalVolumeRows) — lihat adaptasi A3 di bawah.
// Adaptasi tercatat (deviasi dari byte-identik sumber; di luar daftar ini isi mengikuti sumber):
// A1. Tipe VolumeParamDef & VolumeWorksheetPrefs didefinisikan LOKAL di berkas ini dengan bentuk
//     sama persis domain/types.ts sumber, karena types.ts target (di luar lingkup) belum memuatnya;
//     akses proyek lewat ProjectX (cast lokal). Integrator: promosikan tipe ini ke types.ts dan
//     tambahkan volSheetPrefs pada whitelist parseProjectRecord (state/project.ts), sebab impor
//     berkas saat ini MEMBUANG medan akar tak dikenal: preferensi kolom/parameter tidak bertahan
//     buka-ulang berkas, sedangkan nilai sel kanonis (WorkItem.qty/qtyExpr/vol/volTables) bertahan
//     persis — nilai akhir sama. Simpan sesi (localStorage) membawa medan ini apa adanya.
// A2. VolRow.expr belum ada pada model target: dipakai tipe lokal VolRowX (VolRow & { expr? });
//     penulisan lewat cast ke setVolRows. Sama seperti A1, impor berkas saat ini membuang expr
//     (nilai dimensi numeriknya tetap tersimpan), sampai integrator menambahkannya ke whitelist.
// A3. canonicalVolumeRows + DimKey di-inline lokal dengan algoritma identik volumeRecalc.ts sumber
//     (SHA-256 4CCD694717BB010BBF2A568B4D8B05C65D35AD2F7B95D7AD0D957D09C255DFD5), karena berkas domain
//     itu tidak ada di target dan berada di luar lingkup panel S3.
// A4. WorkItem.qtyError tidak ada pada model target — galat rumus hanya dari state lokal panel.
// A5. commitCellValue membaca ulang proyek hidup lewat getProject() (gagasan baca-live yang juga
//     dipakai versi OPUS): tempel/isi multi-sel ke pekerjaan yang sama tidak menimpa dimensi yang
//     baru saja ditulis dari snapshot render. Konteks evaluasi lintas-sel tetap snapshot render
//     (keterbatasan tercatat; edit sel tunggal selalu membaca render terbaru).
// A6. Embed editor tabel di bawah memakai panelId panel ini sendiri (bukan literal "doc.volume")
//     agar konteks pekerjaan VolumePanel target mengikuti panel S3.
// A7. Ikon Eye/EyeOff dari sumber yang tidak terpakai dibuang dari daftar impor.
// Registrasi panel ke registry/shell adalah tugas integrator (di luar lingkup S3).
// ============================================================================
// EXCEL-LIKE VOLUME WORKSHEET (Requirement 4) — mencerminkan hierarki RAB secara otomatis lewat ID permanen WorkItem.
// Tiga metode hitung dengan SATU sumber volume efektif tunggal:
//   A. Input Langsung (mis. Pembersihan Lahan = 450 m²) — tanpa baris rincian yang tidak perlu.
//   B. Rumus Kustom Excel (mis. =12*5, =(12*4)-(2*3), =PJG*LBR*TINGGI*JML, =ROUND((PJG*LBR)-BUKAAN;2), =SUM(...), =IF(...)).
//   C. Rincian Perhitungan Bertingkat (Expandable/Collapsible tepat di bawah pekerjaan terkait).
// Kolom bawaan: NO | URAIAN PEKERJAAN | KET | PJG | LBR | TINGGI | LUAS/ISI | JML | KOEFISIEN | ISI | VOLUME | SAT

import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import {
  ArrowLeft, ArrowRight, Calculator, ChevronDown, ChevronRight, Columns3, FileSpreadsheet, Layers, Plus, RotateCcw, Search, SlidersHorizontal, Trash2, TriangleAlert,
} from "lucide-react";
import { cls } from "@/core/cls";
import { fmt } from "@/core/format";
import { itemVolume, type Row } from "@/domain/compute";
import {
  evaluateExcelFormula,
  getFormulaAutocomplete,
  indexToCol,
  parseSmartNumber,
  shiftFormulaReferences,
  type SpreadsheetEvalContext,
} from "@/domain/excelFormulaEngine";
import { listSheets } from "@/domain/multiO";
import type { Project, VolKind, VolRow, WorkItem } from "@/domain/types";
import { volRowValue } from "@/domain/volume";
import { openDialog, openMenu, toast, type MenuItem } from "@/state/app";
import { openPanel } from "@/state/layout";
import { getProject, mutate, redo, setVolRows, undo, updateItem, useComputed, useProject } from "@/state/project";
import { selectItem, usePUi, useSel } from "@/state/ui";
import { VolumePanel } from "./estimasi";
import { MultiSheetBar } from "./MultiWorkspace";
import type { PanelProps } from "./common";

// --- Adaptasi A1/A2/A3: tipe lokal (model target belum memuat medan ini; lihat catatan port di atas) ---
/** Definisi parameter bernama kustom lembar volume (bentuk identik types.ts sumber SONNET). */
export interface VolumeParamDef {
  id: string;
  key: string;
  label: string;
  unit: string;
  defaultValue?: number;
}

/** Preferensi kolom & parameter lembar volume (bentuk identik types.ts sumber SONNET). */
export interface VolumeWorksheetPrefs {
  visibleCols?: string[];
  colOrder?: string[];
  colWidths?: Record<string, number>;
  colLabels?: Record<string, string>;
  colUnits?: Record<string, string>;
  customParams?: VolumeParamDef[];
  namedValues?: Record<string, number>;
}

/** Proyek dengan medan prefs lembar volume (A1). */
type ProjectX = Project & { volSheetPrefs?: VolumeWorksheetPrefs };

const prefsOf = (proj: Project): VolumeWorksheetPrefs => (proj as ProjectX).volSheetPrefs ?? {};

export type DimKey = "p" | "l" | "t" | "n" | "k";

/** Baris rincian dengan rumus asli per dimensi (A2; model target menyimpan nilai numeriknya). */
export type VolRowX = VolRow & { expr?: Partial<Record<DimKey, string>> };

const exprOf = (v: VolRow): Partial<Record<DimKey, string>> | undefined => (v as VolRowX).expr;

/**
 * Alamat kanonis lembar: tiap pekerjaan/bab satu baris, disusul baris rinciannya — stabil terhadap
 * lipatan/filter. Algoritma identik canonicalVolumeRows pada volumeRecalc.ts sumber (A3).
 */
function canonicalVolumeRows(items: readonly WorkItem[]): { key: string }[] {
  const out: { key: string }[] = [];
  for (const item of items) {
    out.push({ key: item.id });
    for (const vrow of item.type === "item" ? (item.vol ?? []) : []) out.push({ key: `${item.id}|${vrow.id}` });
  }
  return out;
}

export interface VolColSpec {
  id: string;
  logicalIdx: number;
  defaultLabel: string;
  defaultUnit?: string;
  defaultWidth: number;
  num?: boolean;
  editable: boolean;
  customParamKey?: string;
}

export const DEFAULT_VOL_COLS: VolColSpec[] = [
  { id: "no", logicalIdx: 0, defaultLabel: "NO", defaultWidth: 54, editable: false },
  { id: "name", logicalIdx: 1, defaultLabel: "URAIAN PEKERJAAN", defaultWidth: 250, editable: true },
  { id: "ket", logicalIdx: 2, defaultLabel: "KET", defaultWidth: 140, editable: true },
  { id: "pjg", logicalIdx: 3, defaultLabel: "PJG", defaultUnit: "m", defaultWidth: 62, num: true, editable: true },
  { id: "lbr", logicalIdx: 4, defaultLabel: "LBR", defaultUnit: "m", defaultWidth: 62, num: true, editable: true },
  { id: "tinggi", logicalIdx: 5, defaultLabel: "TINGGI", defaultUnit: "m", defaultWidth: 62, num: true, editable: true },
  { id: "luas", logicalIdx: 6, defaultLabel: "LUAS/ISI", defaultWidth: 70, num: true, editable: false },
  { id: "jml", logicalIdx: 7, defaultLabel: "JML", defaultUnit: "bh", defaultWidth: 52, num: true, editable: true },
  { id: "koef", logicalIdx: 8, defaultLabel: "KOEFISIEN", defaultWidth: 72, num: true, editable: true },
  { id: "isi", logicalIdx: 9, defaultLabel: "ISI", defaultWidth: 70, num: true, editable: false },
  { id: "volume", logicalIdx: 10, defaultLabel: "VOLUME", defaultWidth: 90, num: true, editable: true },
  { id: "sat", logicalIdx: 11, defaultLabel: "SAT", defaultWidth: 42, editable: true },
];

interface BuiltinCalcTemplate {
  id: string;
  name: string;
  rows: Omit<VolRow, "id">[];
}

const BUILTIN_CALC_TEMPLATES: BuiltinCalcTemplate[] = [
  {
    id: "tpl-galian-sumbu",
    name: "Galian Fondasi (Sumbu X & Sumbu Y)",
    rows: [
      { ket: "Sumbu X", kind: "plt", n: 1, p: 12, l: 2, t: 1.5, k: 1 },
      { ket: "Sumbu Y", kind: "plt", n: 1, p: 6, l: 2, t: 1.5, k: 1 },
    ],
  },
  {
    id: "tpl-dinding-bukaan",
    name: "Pasangan Dinding dikurangi Bukaan Pintu/Jendela",
    rows: [
      { ket: "Bidang dinding kotor", kind: "pl", n: 1, p: 24, l: 3.6, k: 1 },
      { ket: "Dikurangi bukaan pintu P1", kind: "pl", n: -2, p: 0.9, l: 2.1, k: 1 },
      { ket: "Dikurangi bukaan jendela J1", kind: "pl", n: -4, p: 1.6, l: 1.4, k: 1 },
    ],
  },
  {
    id: "tpl-beton-kolom",
    name: "Beton Kolom Struktur (P × L × T × Jml)",
    rows: [{ ket: "Kolom struktur K1", kind: "plt", n: 16, p: 0.4, l: 0.4, t: 3.8, k: 1 }],
  },
  {
    id: "tpl-pembesian-rasio",
    name: "Pembesian Rasio kg/m³ (P × L × T × Koef kg/m³)",
    rows: [{ ket: "Tulangan utama + sengkang", kind: "faktor", n: 16, p: 0.4, l: 0.4, t: 3.8, k: 145 }],
  },
];

type FlatVolRow =
  | {
      rowKey: string;
      sheetRowIndex: number;
      kind: "group";
      rabRow: Row;
    }
  | {
      rowKey: string;
      sheetRowIndex: number;
      kind: "item";
      rabRow: Row;
      item: WorkItem;
      method: "direct" | "formula" | "breakdown" | "table";
      hasBreakdown: boolean;
      effectiveVol: number;
      formulaError?: string;
    }
  | {
      rowKey: string;
      sheetRowIndex: number;
      kind: "detail";
      rabRow: Row;
      item: WorkItem;
      detailIdx: number;
      vrow: VolRow;
      geom: number;
      isi: number;
    };

function computeGeomOfVolRow(v: VolRow): number {
  const hasP = v.p !== undefined;
  const hasL = v.l !== undefined;
  const hasT = v.t !== undefined;
  if (v.kind === "trap") {
    return (v.p ?? 0) * (((v.l ?? 0) + (v.l2 ?? v.l ?? 0)) / 2) * (v.t ?? 1);
  }
  if (hasP && hasL && hasT) return (v.p ?? 0) * (v.l ?? 0) * (v.t ?? 0);
  if (hasP && hasL) return (v.p ?? 0) * (v.l ?? 0);
  if (hasP && hasT) return (v.p ?? 0) * (v.t ?? 0);
  if (hasP) return v.p ?? 0;
  return 1;
}

function inferKindFromDims(p?: number, l?: number, t?: number, k?: number): VolKind {
  if (k !== undefined && k !== 1) return "faktor";
  if (p !== undefined && l !== undefined && t !== undefined) return "plt";
  if (p !== undefined && l !== undefined) return "pl";
  if (p !== undefined) return "p";
  return "n";
}

function makeUpdatedVolRow(cur: VolRow, patch: Partial<{ ket: string; p?: number; l?: number; t?: number; n: number; k: number }>): VolRowX {
  const nextP = "p" in patch ? patch.p : cur.p;
  const nextL = "l" in patch ? patch.l : cur.l;
  const nextT = "t" in patch ? patch.t : cur.t;
  const nextN = patch.n !== undefined ? patch.n : cur.n;
  const nextK = patch.k !== undefined ? patch.k : (cur.k ?? 1);
  const kind = inferKindFromDims(nextP, nextL, nextT, nextK);
  const res: VolRowX = {
    ...(cur as VolRowX),
    ket: patch.ket !== undefined ? patch.ket : cur.ket,
    kind,
    n: nextN,
  };
  if (nextP !== undefined) res.p = nextP; else delete res.p;
  if (nextL !== undefined) res.l = nextL; else delete res.l;
  if (nextT !== undefined) res.t = nextT; else delete res.t;
  if (kind === "faktor") {
    res.p = nextP ?? 1;
    res.l = nextL ?? 1;
    res.t = nextT ?? 1;
    res.k = nextK;
  } else if (nextK !== 1) {
    res.kind = "faktor";
    res.p = nextP ?? 1;
    res.l = nextL ?? 1;
    res.t = nextT ?? 1;
    res.k = nextK;
  } else {
    delete res.k;
  }
  return res;
}

const DIM_OF: Record<string, DimKey> = { pjg: "p", lbr: "l", tinggi: "t", jml: "n", koef: "k" };

/** Simpan (atau hapus) rumus asli pada dimensi agar dihitung ulang otomatis. */
function withExpr(row: VolRowX, colId: string, text: string): VolRowX {
  const d = DIM_OF[colId];
  const expr = { ...row.expr };
  if (text.startsWith("=")) expr[d] = text;
  else delete expr[d];
  const next: VolRowX = { ...row, expr };
  if (!Object.keys(expr).length) delete next.expr;
  return next;
}

export function VolumeWorksheetDoc({ panelId }: PanelProps) {
  const p = useProject();
  const c = useComputed();
  const selId = useSel();

  const [filter, setFilter] = usePUi<string>("volws.filter", "");
  const [collapsedGroups, setCollapsedGroups] = usePUi<Record<string, true>>("volws.colGrp", {});
  const [collapsedDetails, setCollapsedDetails] = usePUi<Record<string, true>>("volws.colDet", {});
  const [activePos, setActivePos] = useState<{ rowIdx: number; colId: string }>({ rowIdx: 0, colId: "volume" });
  const [selEndPos, setSelEndPos] = useState<{ rowIdx: number; colId: string } | null>(null);
  const [editing, setEditing] = useState<{ rowIdx: number; colId: string; draft: string } | null>(null);
  const [formulaErrors, setFormulaErrors] = useState<Record<string, string>>({});
  const [showParamBar, setShowParamBar] = useState(false);

  const gridRef = useRef<HTMLDivElement | null>(null);
  const editInputRef = useRef<HTMLInputElement | null>(null);

  const prefs: VolumeWorksheetPrefs = p ? prefsOf(p) : {};
  const customParams: VolumeParamDef[] = prefs.customParams ?? [];
  const namedValues: Record<string, number> = prefs.namedValues ?? { BUKAAN: 0 };

  // Susun daftar kolom lengkap (bawaan + parameter kustom), tahan sembunyi & ubah urutan
  const allCols = useMemo<VolColSpec[]>(() => {
    const extras: VolColSpec[] = customParams.map((cp, idx) => ({
      id: `param:${cp.key}`,
      logicalIdx: DEFAULT_VOL_COLS.length + idx,
      defaultLabel: cp.label || cp.key,
      defaultUnit: cp.unit,
      defaultWidth: 82,
      num: true,
      editable: true,
      customParamKey: cp.key,
    }));
    const combined = [...DEFAULT_VOL_COLS, ...extras];
    const order = prefs.colOrder ?? [];
    if (!order.length) return combined;
    const byId = new Map(combined.map((col) => [col.id, col]));
    const ordered: VolColSpec[] = [];
    for (const id of order) {
      const hit = byId.get(id);
      if (hit) {
        ordered.push(hit);
        byId.delete(id);
      }
    }
    for (const rem of byId.values()) ordered.push(rem);
    return ordered;
  }, [customParams, prefs.colOrder]);

  const hiddenSet = useMemo(() => {
    if (!prefs.visibleCols) return new Set<string>();
    const vis = new Set(prefs.visibleCols);
    return new Set(allCols.map((col) => col.id).filter((id) => !vis.has(id)));
  }, [allCols, prefs.visibleCols]);

  const visibleCols = useMemo(() => allCols.filter((col) => !hiddenSet.has(col.id)), [allCols, hiddenSet]);

  const colLabel = (col: VolColSpec) => prefs.colLabels?.[col.id] ?? col.defaultLabel;
  const colUnit = (col: VolColSpec) => prefs.colUnits?.[col.id] ?? col.defaultUnit ?? "";
  const colWidth = (col: VolColSpec) => prefs.colWidths?.[col.id] ?? col.defaultWidth;

  const updatePrefs = (patch: Partial<VolumeWorksheetPrefs>, label = "Ubah pengaturan kolom Lembar Volume") => {
    mutate(label, (cur) => {
      const out: ProjectX = { ...cur };
      out.volSheetPrefs = { ...prefsOf(cur), ...patch };
      return out;
    });
  };

  // Bangun baris tampilan yang mencerminkan struktur RAB persis 1:1 melalui WorkItem.id permanen
  const flatRows = useMemo<FlatVolRow[]>(() => {
    if (!p || !c) return [];
    const out: FlatVolRow[] = [];
    const ql = filter.trim().toLowerCase();
    let hiddenLevel: number | null = null;
    const canon = new Map(canonicalVolumeRows(p.items).map((x, i) => [x.key, i]));

    for (const r of c.rows) {
      if (hiddenLevel !== null) {
        if (r.level > hiddenLevel) continue;
        hiddenLevel = null;
      }
      if (r.type === "group") {
        if (!ql) {
          out.push({ rowKey: `grp:${r.id}`, sheetRowIndex: canon.get(r.id) ?? 0, kind: "group", rabRow: r });
          if (collapsedGroups[r.id]) hiddenLevel = r.level;
        } else {
          out.push({ rowKey: `grp:${r.id}`, sheetRowIndex: canon.get(r.id) ?? 0, kind: "group", rabRow: r });
        }
        continue;
      }

      const it = r.item;
      if (ql && !r.name.toLowerCase().includes(ql) && !r.no.toLowerCase().includes(ql) && !(it.code ?? "").toLowerCase().includes(ql)) {
        continue;
      }
      const hasBreakdown = Boolean(it.vol && it.vol.length > 0);
      const hasTable = Boolean(it.volTables && it.volTables.length > 0 && it.activeVolTableId);
      const method: "direct" | "formula" | "breakdown" | "table" = hasTable
        ? "table"
        : hasBreakdown
          ? "breakdown"
          : it.qtyExpr
            ? "formula"
            : "direct";
      const effectiveVol = itemVolume(it, p);
      out.push({
        rowKey: `itm:${r.id}`,
        sheetRowIndex: canon.get(r.id) ?? 0,
        kind: "item",
        rabRow: r,
        item: it,
        method,
        hasBreakdown,
        effectiveVol,
        formulaError: formulaErrors[r.id],
      });

      // Hanya tampilkan baris rincian bila perhitungan rincian memang ada dan tidak sedang dilipat
      if (hasBreakdown && !collapsedDetails[r.id]) {
        (it.vol ?? []).forEach((vr, dIdx) => {
          const geom = computeGeomOfVolRow(vr);
          const isi = volRowValue(vr);
          out.push({
            rowKey: `det:${r.id}:${vr.id}`,
            sheetRowIndex: canon.get(`${r.id}|${vr.id}`) ?? 0,
            kind: "detail",
            rabRow: r,
            item: it,
            detailIdx: dIdx,
            vrow: vr,
            geom,
            isi,
          });
        });
      }
    }
    return out;
  }, [p, c, filter, collapsedGroups, collapsedDetails, formulaErrors]);

  // Konteks evaluasi rumus lintas-sel, lintas-sheet & parameter bernama (tidak pecah walau kolom disembunyikan/digeser!)
  const makeEvalContext = useCallback(
    (targetRow: FlatVolRow | undefined): SpreadsheetEvalContext => {
      const getNumericCellFromRow = (fr: FlatVolRow | undefined, logicalColIdx: number): number | string | null => {
        if (!fr) return null;
        if (fr.kind === "group") {
          if (logicalColIdx === 1) return fr.rabRow.name;
          return null;
        }
        if (fr.kind === "item") {
          const firstV = fr.item.vol?.[0];
          switch (logicalColIdx) {
            case 0: return fr.rabRow.path;
            case 1: return fr.item.name;
            case 2: return firstV?.ket ?? "";
            case 3: return firstV?.p ?? null;
            case 4: return firstV?.l ?? null;
            case 5: return firstV?.t ?? null;
            case 6: return firstV ? computeGeomOfVolRow(firstV) : null;
            case 7: return firstV?.n ?? null;
            case 8: return firstV?.k ?? 1;
            case 9: return firstV ? volRowValue(firstV) : fr.effectiveVol;
            case 10: return fr.effectiveVol;
            case 11: return fr.item.unit ?? "";
            default: {
              const cp = customParams[logicalColIdx - DEFAULT_VOL_COLS.length];
              return cp ? (namedValues[`${fr.item.id}:${cp.key}`] ?? namedValues[cp.key] ?? cp.defaultValue ?? null) : null;
            }
          }
        }
        // detail row
        switch (logicalColIdx) {
          case 2: return fr.vrow.ket;
          case 3: return fr.vrow.p ?? null;
          case 4: return fr.vrow.l ?? null;
          case 5: return fr.vrow.t ?? null;
          case 6: return fr.geom;
          case 7: return fr.vrow.n;
          case 8: return fr.vrow.k ?? 1;
          case 9: return fr.isi;
          case 10: return fr.isi;
          case 11: return fr.item.unit ?? "";
          default: {
            const cp = customParams[logicalColIdx - DEFAULT_VOL_COLS.length];
            return cp ? (namedValues[`${fr.item.id}:${cp.key}`] ?? namedValues[cp.key] ?? cp.defaultValue ?? null) : null;
          }
        }
      };

      return {
        selfKey: targetRow ? `R${targetRow.sheetRowIndex + 1}` : undefined,
        getCell: (col, row, sheetName) => {
          if (sheetName && p?.multiRab) {
            const sheets = listSheets(p);
            const found = sheets.find((s) => s.node.name.toLowerCase() === sheetName.toLowerCase() || s.node.id === sheetName);
            if (!found) return undefined;
            const itemsOnly = found.project.items;
            const hit = itemsOnly[row];
            if (!hit) return undefined;
            if (col === 10 || col === 4) return itemVolume(hit, found.project);
            return undefined;
          }
          if (targetRow && row === targetRow.sheetRowIndex && col === 10) {
            // Cegah referensi diri langsung pada sel VOLUME baris yang sama
            throw new Error(`Referensi melingkar (#CYCLE!) pada sel K${row + 1}`);
          }
          return getNumericCellFromRow(flatRows.find((x) => x.sheetRowIndex === row), col);
        },
        getParam: (name) => {
          const up = name.toUpperCase();
          if (targetRow && (targetRow.kind === "item" || targetRow.kind === "detail")) {
            const vr = targetRow.kind === "detail" ? targetRow.vrow : targetRow.item.vol?.[0];
            if (up === "PJG" || up === "P") return vr?.p ?? namedValues.PJG;
            if (up === "LBR" || up === "L") return vr?.l ?? namedValues.LBR;
            if (up === "TINGGI" || up === "T") return vr?.t ?? namedValues.TINGGI;
            if (up === "LUAS" || up === "LUAS_ISI") return vr ? computeGeomOfVolRow(vr) : namedValues.LUAS;
            if (up === "JML" || up === "N") return vr?.n ?? namedValues.JML ?? 1;
            if (up === "KOEFISIEN" || up === "KOEF" || up === "K") return vr?.k ?? namedValues.KOEFISIEN ?? 1;
            const itemSpecific = namedValues[`${targetRow.item.id}:${up}`] ?? namedValues[`${targetRow.item.id}:${name}`];
            if (itemSpecific !== undefined) return itemSpecific;
          }
          if (namedValues[name] !== undefined) return namedValues[name];
          if (namedValues[up] !== undefined) return namedValues[up];
          const cp = customParams.find((x) => x.key.toUpperCase() === up);
          return cp?.defaultValue;
        },
      };
    },
    [p, flatRows, customParams, namedValues],
  );

  useEffect(() => {
    if (editing && editInputRef.current) {
      editInputRef.current.focus();
    }
  }, [editing?.rowIdx, editing?.colId]);

  useEffect(() => {
    if (!selId) return;
    const cur = flatRows[activePos.rowIdx];
    if (cur?.rabRow.id === selId) return;
    const idx = flatRows.findIndex((x) => x.rabRow.id === selId);
    if (idx < 0) return;
    setActivePos({ rowIdx: idx, colId: "volume" });
    setSelEndPos(null);
    gridRef.current?.querySelectorAll("tbody tr")[idx]?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selId]);

  if (!p || !c) return null;

  const activeRow = flatRows[Math.min(activePos.rowIdx, Math.max(0, flatRows.length - 1))];
  const activeColSpec = visibleCols.find((x) => x.id === activePos.colId) ?? visibleCols[0] ?? DEFAULT_VOL_COLS[0];
  const activeAddress = `${indexToCol(activeColSpec.logicalIdx)}${(activeRow?.sheetRowIndex ?? 0) + 1}`;

  const rawValueOfCell = (fr: FlatVolRow | undefined, col: VolColSpec): string => {
    if (!fr) return "";
    if (fr.kind === "group") return col.id === "no" ? fr.rabRow.no : col.id === "name" ? fr.rabRow.name : "";
    if (fr.kind === "item") {
      if (col.customParamKey) {
        const v = namedValues[`${fr.item.id}:${col.customParamKey}`] ?? namedValues[col.customParamKey];
        return v !== undefined ? String(v).replace(".", ",") : "";
      }
      switch (col.id) {
        case "no": return fr.rabRow.path;
        case "name": return fr.item.name;
        case "ket":
          return fr.method === "breakdown"
            ? `${fr.item.vol?.length ?? 0} rincian`
            : fr.method === "formula"
              ? "Rumus kustom"
              : fr.method === "table"
                ? "Tabel P2 aktif"
                : "";
        case "volume":
          if (fr.hasBreakdown || fr.method === "table") return String(Math.round(fr.effectiveVol * 1e6) / 1e6).replace(".", ",");
          return fr.item.qtyExpr ?? (fr.item.qty !== undefined ? String(fr.item.qty).replace(".", ",") : "0");
        case "sat": return fr.item.unit ?? "";
        default: return "";
      }
    }
    // detail row
    if (col.customParamKey) {
      const v = namedValues[`${fr.item.id}:${col.customParamKey}`] ?? namedValues[col.customParamKey];
      return v !== undefined ? String(v).replace(".", ",") : "";
    }
    const formula = DIM_OF[col.id] ? exprOf(fr.vrow)?.[DIM_OF[col.id]] : undefined;
    if (formula) return formula;
    switch (col.id) {
      case "ket": return fr.vrow.ket;
      case "pjg": return fr.vrow.p !== undefined ? String(fr.vrow.p).replace(".", ",") : "";
      case "lbr": return fr.vrow.l !== undefined ? String(fr.vrow.l).replace(".", ",") : "";
      case "tinggi": return fr.vrow.t !== undefined ? String(fr.vrow.t).replace(".", ",") : "";
      case "luas": return fmt(fr.geom, 2);
      case "jml": return String(fr.vrow.n).replace(".", ",");
      case "koef": return String(fr.vrow.k ?? 1).replace(".", ",");
      case "isi": return fmt(fr.isi, 2);
      case "sat": return fr.item.unit ?? "";
      default: return "";
    }
  };

  const commitCellValue = (rowIdx: number, colId: string, rawText: string): boolean => {
    const seen = flatRows[rowIdx];
    const col = allCols.find((x) => x.id === colId);
    // A5: baca ulang proyek hidup — tempel multi-sel menulis berturut-turut dalam satu kejadian
    // tanpa render di antaranya; snapshot layar akan menimpa dimensi yang baru ditulis.
    const liveP = getProject();
    if (!seen || !col || !col.editable || !liveP) return true;
    const liveItem = liveP.items.find((x) => x.id === seen.rabRow.id);
    if (!liveItem) return true;
    let fr = seen;
    if (seen.kind === "item") {
      fr = {
        ...seen,
        item: liveItem,
        hasBreakdown: Boolean(liveItem.vol?.length),
        method: liveItem.volTables?.length && liveItem.activeVolTableId ? "table" : liveItem.vol?.length ? "breakdown" : liveItem.qtyExpr ? "formula" : "direct",
        effectiveVol: itemVolume(liveItem, liveP),
      };
    } else if (seen.kind === "detail") {
      const di = (liveItem.vol ?? []).findIndex((v) => v.id === seen.vrow.id);
      if (di < 0) return true;
      const liveVrow = (liveItem.vol ?? [])[di];
      fr = { ...seen, item: liveItem, detailIdx: di, vrow: liveVrow, geom: computeGeomOfVolRow(liveVrow), isi: volRowValue(liveVrow) };
    }
    const liveNamedValues: Record<string, number> = prefsOf(liveP).namedValues ?? { BUKAAN: 0 };
    const trimmed = rawText.trim();

    if (col.customParamKey && (fr.kind === "item" || fr.kind === "detail")) {
      const numVal = trimmed === "" ? 0 : trimmed.startsWith("=") ? evaluateExcelFormula(trimmed, makeEvalContext(fr)).value : parseSmartNumber(trimmed);
      if (numVal === null) {
        toast(`Nilai parameter ${col.customParamKey} ("${trimmed}") tidak sah`);
        return false;
      }
      updatePrefs(
        { namedValues: { ...liveNamedValues, [`${fr.item.id}:${col.customParamKey}`]: numVal } },
        `Ubah parameter ${col.customParamKey}`,
      );
      // Re-evaluasi rumus item jika item memakai rumus parameter bernama
      if (fr.item.qtyExpr) {
        const nextCtx = makeEvalContext(fr);
        const origGetParam = nextCtx.getParam;
        const ev = evaluateExcelFormula(fr.item.qtyExpr, {
          ...nextCtx,
          getParam: (nm) => (nm.toUpperCase() === col.customParamKey!.toUpperCase() ? numVal : origGetParam?.(nm)),
        });
        if (ev.ok && ev.value !== null) {
          updateItem(fr.item.id, { qty: ev.value, qtyExpr: fr.item.qtyExpr }, "Hitung ulang rumus parameter");
        }
      }
      return true;
    }

    if (fr.kind === "group") {
      if (colId === "name" && trimmed && trimmed !== fr.rabRow.name) {
        updateItem(fr.rabRow.id, { name: trimmed }, "Ubah nama bab");
      }
      return true;
    }

    if (fr.kind === "item") {
      if (colId === "name") {
        if (trimmed && trimmed !== fr.item.name) updateItem(fr.item.id, { name: trimmed }, "Ubah uraian pekerjaan");
        return true;
      }
      if (colId === "sat") {
        updateItem(fr.item.id, { unit: trimmed }, "Ubah satuan pekerjaan");
        return true;
      }
      if (colId === "ket") {
        // Mengetik keterangan langsung di baris item membuat baris rincian pertama bila belum ada
        if (trimmed && !fr.hasBreakdown) {
          setVolRows(fr.item.id, [{ id: `${fr.item.id}-v1`, ket: trimmed, kind: "n", n: fr.effectiveVol || 1 }], "Tambah keterangan rincian volume");
        }
        return true;
      }
      if (colId === "pjg" || colId === "lbr" || colId === "tinggi" || colId === "jml" || colId === "koef") {
        // Memasukkan dimensi langsung pada baris item memulai rincian terstruktur (Metode C) & menggantikan qty manual!
        if (trimmed === "") return true;
        const val = trimmed.startsWith("=") ? evaluateExcelFormula(trimmed, makeEvalContext(fr)).value : parseSmartNumber(trimmed);
        if (val === null) {
          toast(`Dimensi "${trimmed}" bukan angka atau rumus yang sah`);
          return false;
        }
        const baseRow: VolRow = fr.item.vol?.[0] ?? { id: `${fr.item.id}-v1`, ket: "Perhitungan 1", kind: "n", n: 1 };
        const updated = makeUpdatedVolRow(baseRow, {
          ...(colId === "pjg" ? { p: val } : {}),
          ...(colId === "lbr" ? { l: val } : {}),
          ...(colId === "tinggi" ? { t: val } : {}),
          ...(colId === "jml" ? { n: val } : {}),
          ...(colId === "koef" ? { k: val } : {}),
        });
        const kept = withExpr(updated, colId, trimmed);
        const nextRows = fr.item.vol?.length ? [kept, ...fr.item.vol.slice(1)] : [kept];
        setVolRows(fr.item.id, nextRows, `Isi dimensi ${colId.toUpperCase()} pada ${fr.item.name}`);
        if (collapsedDetails[fr.item.id]) {
          const cp = { ...collapsedDetails };
          delete cp[fr.item.id];
          setCollapsedDetails(cp);
        }
        return true;
      }
      if (colId === "volume") {
        if (fr.hasBreakdown) {
          toast("Volume berasal dari jumlah Rincian di bawahnya (satu sumber efektif). Ubah baris rincian atau hapus rincian untuk input langsung.");
          return true;
        }
        if (trimmed === "") {
          setFormulaErrors((prev) => { const n = { ...prev }; delete n[fr.item.id]; return n; });
          updateItem(fr.item.id, { qty: 0, qtyExpr: undefined }, "Kosongkan volume langsung");
          return true;
        }
        if (trimmed.startsWith("=")) {
          const ev = evaluateExcelFormula(trimmed, makeEvalContext(fr));
          if (!ev.ok || ev.value === null) {
            const errMsg = `${ev.errorCode ?? "#ERROR!"} — ${ev.message ?? "Rumus tidak valid"}`;
            setFormulaErrors((prev) => ({ ...prev, [fr.item.id]: errMsg }));
            toast(`Rumus ditolak (total RAB aman tidak berubah): ${errMsg}`);
            return false;
          }
          setFormulaErrors((prev) => { const n = { ...prev }; delete n[fr.item.id]; return n; });
          updateItem(fr.item.id, { qty: ev.value, qtyExpr: trimmed }, `Rumus volume ${trimmed}`);
          return true;
        }
        const parsed = parseSmartNumber(trimmed);
        if (parsed === null || parsed < 0) {
          toast(`Volume "${trimmed}" tidak sah — masukkan angka positif atau rumus diawali '='`);
          return false;
        }
        setFormulaErrors((prev) => { const n = { ...prev }; delete n[fr.item.id]; return n; });
        updateItem(fr.item.id, { qty: parsed, qtyExpr: undefined }, `Input volume langsung ${parsed}`);
        return true;
      }
    }

    if (fr.kind === "detail") {
      const rows = [...(fr.item.vol ?? [])];
      const cur = rows[fr.detailIdx];
      if (!cur) return true;
      if (colId === "ket") {
        rows[fr.detailIdx] = { ...cur, ket: rawText };
        setVolRows(fr.item.id, rows, "Ubah keterangan rincian volume");
        return true;
      }
      const parseDim = (allowEmpty: boolean): { ok: boolean; val: number | undefined } => {
        if (trimmed === "") return { ok: allowEmpty, val: undefined };
        const v = trimmed.startsWith("=") ? evaluateExcelFormula(trimmed, makeEvalContext(fr)).value : parseSmartNumber(trimmed);
        if (v === null) {
          toast(`Nilai "${trimmed}" bukan angka atau rumus yang sah`);
          return { ok: false, val: undefined };
        }
        return { ok: true, val: v };
      };
      if (colId === "pjg" || colId === "lbr" || colId === "tinggi") {
        const d = parseDim(true);
        if (!d.ok) return false;
        if (d.val !== undefined && d.val < 0) {
          toast("Dimensi PJG/LBR/TINGGI tidak boleh negatif (gunakan JML negatif untuk pengurangan bukaan)");
          return false;
        }
        rows[fr.detailIdx] = withExpr(makeUpdatedVolRow(cur, {
          ...(colId === "pjg" ? { p: d.val } : {}),
          ...(colId === "lbr" ? { l: d.val } : {}),
          ...(colId === "tinggi" ? { t: d.val } : {}),
        }), colId, trimmed);
        setVolRows(fr.item.id, rows, `Ubah dimensi ${colId.toUpperCase()} rincian volume`);
        return true;
      }
      if (colId === "jml") {
        const d = parseDim(false);
        if (!d.ok || d.val === undefined) return false;
        rows[fr.detailIdx] = withExpr(makeUpdatedVolRow(cur, { n: d.val }), colId, trimmed);
        setVolRows(fr.item.id, rows, "Ubah jumlah (JML) rincian volume");
        return true;
      }
      if (colId === "koef") {
        const d = parseDim(false);
        if (!d.ok || d.val === undefined || d.val < 0) return false;
        rows[fr.detailIdx] = withExpr(makeUpdatedVolRow(cur, { k: d.val }), colId, trimmed);
        setVolRows(fr.item.id, rows, "Ubah koefisien rincian volume");
        return true;
      }
    }
    return true;
  };

  const addBreakdownRowToItem = (it: WorkItem) => {
    const existing = it.vol ?? [];
    const nextRow: VolRow = {
      id: `${it.id}-v${existing.length + 1}-${Date.now().toString(36).slice(-3)}`,
      ket: `Rincian ${existing.length + 1}`,
      kind: "plt",
      n: 1,
      p: 1,
      l: 1,
      t: 1,
    };
    setVolRows(it.id, [...existing, nextRow], `Tambah baris rincian volume pada ${it.name}`);
    if (collapsedDetails[it.id]) {
      const cp = { ...collapsedDetails };
      delete cp[it.id];
      setCollapsedDetails(cp);
    }
  };

  const removeBreakdownRow = (it: WorkItem, idx: number) => {
    const existing = [...(it.vol ?? [])];
    const lastNet = volRowValue(existing[0] ?? { id: "x", ket: "", kind: "n", n: 0 });
    existing.splice(idx, 1);
    if (existing.length === 0) {
      mutate("Kembali ke mode input langsung (semua rincian dihapus)", (cur) => ({
        ...cur,
        items: cur.items.map((x) => (x.id === it.id ? { ...x, vol: undefined, qty: x.qty ?? Math.max(0, lastNet) } : x)),
      }));
    } else {
      setVolRows(it.id, existing, "Hapus baris rincian volume");
    }
  };

  const applyTemplateToSelectedItem = (tpl: BuiltinCalcTemplate) => {
    const targetItem =
      activeRow?.kind === "item"
        ? activeRow.item
        : activeRow?.kind === "detail"
          ? activeRow.item
          : selId
            ? c.byId.get(selId)?.item
            : undefined;
    if (!targetItem || targetItem.type !== "item") {
      toast("Pilih baris pekerjaan terlebih dahulu sebelum menerapkan templat perhitungan");
      return;
    }
    const built: VolRow[] = tpl.rows.map((r, i) => ({
      ...r,
      id: `${targetItem.id}-tpl${i + 1}-${Date.now().toString(36).slice(-3)}`,
    }));
    setVolRows(targetItem.id, built, `Terapkan templat volume "${tpl.name}"`);
    if (collapsedDetails[targetItem.id]) {
      const cp = { ...collapsedDetails };
      delete cp[targetItem.id];
      setCollapsedDetails(cp);
    }
    toast(`Templat "${tpl.name}" diterapkan ke "${targetItem.name}"`);
  };

  const openColumnMenu = (anchor: HTMLElement) => {
    const items: MenuItem[] = [
      { head: "Kolom Tampil / Sembunyi" },
      ...allCols.map((col): MenuItem => {
        const isVis = !hiddenSet.has(col.id);
        return {
          label: `${colLabel(col)}${colUnit(col) ? ` (${colUnit(col)})` : ""}`,
          checked: isVis,
          disabled: col.id === "no" || col.id === "name" || col.id === "volume",
          run: () => {
            const curVis = new Set(visibleCols.map((x) => x.id));
            if (isVis) curVis.delete(col.id);
            else curVis.add(col.id);
            updatePrefs({ visibleCols: [...curVis] }, `Tampilkan/sembunyikan kolom ${colLabel(col)}`);
          },
        };
      }),
      { sep: true },
      {
        label: "Tambah Parameter / Kolom Kustom…",
        icon: Plus,
        run: () =>
          openDialog({
            title: "Tambah Parameter Perhitungan Baru",
            message: "Parameter baru langsung dapat ditampilkan sebagai kolom dan dirujuk di dalam rumus (mis. =PJG*LBR-BUKAAN).",
            fields: [
              { key: "key", label: "Kode Parameter (huruf/angka, mis. BUKAAN)", value: "BUKAAN_PINTU" },
              { key: "label", label: "Label Kolom", value: "BUKAAN" },
              { key: "unit", label: "Satuan", value: "m²" },
              { key: "def", label: "Nilai Bawaan", value: "0" },
            ],
            okLabel: "Tambah Parameter",
            onOk: (v) => {
              const key = (v.key || "").trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_");
              if (!key) return toast("Kode parameter wajib diisi");
              if (customParams.some((x) => x.key.toUpperCase() === key)) return toast(`Parameter ${key} sudah ada`);
              const defVal = parseSmartNumber(v.def) ?? 0;
              const nextParams: VolumeParamDef[] = [
                ...customParams,
                { id: `PRM-${Date.now().toString(36)}`, key, label: v.label || key, unit: v.unit || "", defaultValue: defVal },
              ];
              const nextVis = prefs.visibleCols ? [...prefs.visibleCols, `param:${key}`] : undefined;
              updatePrefs(
                {
                  customParams: nextParams,
                  namedValues: { ...namedValues, [key]: defVal },
                  ...(nextVis ? { visibleCols: nextVis } : {}),
                },
                `Tambah parameter ${key}`,
              );
              toast(`Parameter ${key} ditambahkan`);
            },
          }),
      },
      {
        label: "Ubah Label & Satuan Kolom Aktif…",
        icon: SlidersHorizontal,
        run: () =>
          openDialog({
            title: `Ubah Kolom "${colLabel(activeColSpec)}"`,
            fields: [
              { key: "label", label: "Label Tampilan Kolom", value: colLabel(activeColSpec) },
              { key: "unit", label: "Satuan Kolom", value: colUnit(activeColSpec) },
            ],
            okLabel: "Simpan",
            onOk: (v) => {
              updatePrefs(
                {
                  colLabels: { ...(prefs.colLabels ?? {}), [activeColSpec.id]: v.label || activeColSpec.defaultLabel },
                  colUnits: { ...(prefs.colUnits ?? {}), [activeColSpec.id]: v.unit ?? "" },
                },
                `Ubah label kolom ${activeColSpec.id}`,
              );
            },
          }),
      },
      {
        label: "Geser Kolom Aktif ke Kiri",
        icon: ArrowLeft,
        run: () => {
          const order = allCols.map((x) => x.id);
          const idx = order.indexOf(activeColSpec.id);
          if (idx > 0) {
            [order[idx - 1], order[idx]] = [order[idx], order[idx - 1]];
            updatePrefs({ colOrder: order }, "Geser kolom ke kiri");
          }
        },
      },
      {
        label: "Geser Kolom Aktif ke Kanan",
        icon: ArrowRight,
        run: () => {
          const order = allCols.map((x) => x.id);
          const idx = order.indexOf(activeColSpec.id);
          if (idx >= 0 && idx < order.length - 1) {
            [order[idx + 1], order[idx]] = [order[idx], order[idx + 1]];
            updatePrefs({ colOrder: order }, "Geser kolom ke kanan");
          }
        },
      },
      { sep: true },
      {
        label: "Pulihkan Kolom Standar (Default)",
        icon: RotateCcw,
        run: () => updatePrefs({ visibleCols: undefined, colOrder: undefined, colLabels: undefined }, "Pulihkan kolom standar Lembar Volume"),
      },
    ];
    const r = anchor.getBoundingClientRect();
    openMenu({ x: r.left, y: r.bottom + 2 }, items);
  };

  const openTemplateMenu = (anchor: HTMLElement) => {
    const customTpls = p.volumeTemplates ?? [];
    const items: MenuItem[] = [
      { head: "Templat Perhitungan Siap Pakai" },
      ...BUILTIN_CALC_TEMPLATES.map((t): MenuItem => ({
        label: t.name,
        run: () => applyTemplateToSelectedItem(t),
      })),
      ...(customTpls.length
        ? [
            { sep: true } as MenuItem,
            { head: "Templat Tersimpan Proyek" } as MenuItem,
            ...customTpls.map((ct): MenuItem => ({
              label: ct.name,
              run: () =>
                applyTemplateToSelectedItem({
                  id: ct.id,
                  name: ct.name,
                  rows: [{ ket: ct.name, kind: "plt", n: 1, p: 1, l: 1, t: 1, k: 1 }],
                }),
            })),
          ]
        : []),
      { sep: true },
      {
        label: "Buka Katalog Parameter & Templat Lengkap…",
        icon: Calculator,
        run: () => openPanel("tool.volp5"),
      },
    ];
    const r = anchor.getBoundingClientRect();
    openMenu({ x: r.left, y: r.bottom + 2 }, items);
  };

  const handleGridKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (editing) return;
    const colIdx = Math.max(0, visibleCols.findIndex((x) => x.id === activePos.colId));
    const maxR = Math.max(0, flatRows.length - 1);
    const maxC = Math.max(0, visibleCols.length - 1);

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
      e.preventDefault();
      redo();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const nr = Math.min(maxR, activePos.rowIdx + 1);
      if (e.shiftKey) setSelEndPos({ rowIdx: nr, colId: activePos.colId });
      else { setActivePos({ rowIdx: nr, colId: activePos.colId }); setSelEndPos(null); }
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      const nr = Math.max(0, activePos.rowIdx - 1);
      if (e.shiftKey) setSelEndPos({ rowIdx: nr, colId: activePos.colId });
      else { setActivePos({ rowIdx: nr, colId: activePos.colId }); setSelEndPos(null); }
      return;
    }
    if (e.key === "ArrowRight" || (e.key === "Tab" && !e.shiftKey)) {
      e.preventDefault();
      const nc = visibleCols[Math.min(maxC, colIdx + 1)]?.id ?? activePos.colId;
      setActivePos({ rowIdx: activePos.rowIdx, colId: nc });
      setSelEndPos(null);
      return;
    }
    if (e.key === "ArrowLeft" || (e.key === "Tab" && e.shiftKey)) {
      e.preventDefault();
      const nc = visibleCols[Math.max(0, colIdx - 1)]?.id ?? activePos.colId;
      setActivePos({ rowIdx: activePos.rowIdx, colId: nc });
      setSelEndPos(null);
      return;
    }
    if (e.key === "F2" || e.key === "Enter") {
      e.preventDefault();
      if (activeColSpec.editable) {
        setEditing({ rowIdx: activePos.rowIdx, colId: activeColSpec.id, draft: rawValueOfCell(activeRow, activeColSpec) });
      }
      return;
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      if (activeColSpec.editable) {
        e.preventDefault();
        commitCellValue(activePos.rowIdx, activeColSpec.id, "");
      }
      return;
    }
    if (e.altKey && e.key === "Insert") {
      e.preventDefault();
      if (activeRow?.kind === "item") addBreakdownRowToItem(activeRow.item);
      else if (activeRow?.kind === "detail") addBreakdownRowToItem(activeRow.item);
      return;
    }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && activeColSpec.editable) {
      e.preventDefault();
      setEditing({ rowIdx: activePos.rowIdx, colId: activeColSpec.id, draft: e.key });
    }
  };

  const handleCopy = (e: ClipboardEvent<HTMLDivElement>) => {
    if (editing) return;
    const end = selEndPos ?? activePos;
    const r0 = Math.min(activePos.rowIdx, end.rowIdx);
    const r1 = Math.max(activePos.rowIdx, end.rowIdx);
    const ci0 = visibleCols.findIndex((x) => x.id === activePos.colId);
    const ci1 = visibleCols.findIndex((x) => x.id === end.colId);
    const c0 = Math.max(0, Math.min(ci0, ci1));
    const c1 = Math.max(0, Math.max(ci0, ci1));
    const lines: string[] = [];
    for (let r = r0; r <= r1; r++) {
      const cells: string[] = [];
      for (let ci = c0; ci <= c1; ci++) {
        cells.push(rawValueOfCell(flatRows[r], visibleCols[ci]));
      }
      lines.push(cells.join("\t"));
    }
    e.clipboardData.setData("text/plain", lines.join("\n"));
    e.preventDefault();
    toast(`Disalin ${r1 - r0 + 1} baris × ${c1 - c0 + 1} kolom ke clipboard`);
  };

  const handlePaste = (e: ClipboardEvent<HTMLDivElement>) => {
    if (editing) return;
    const txt = e.clipboardData.getData("text/plain");
    if (!txt.trim()) return;
    e.preventDefault();
    const lines = txt.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n").filter((l) => l.length > 0);
    const startCi = Math.max(0, visibleCols.findIndex((x) => x.id === activePos.colId));
    let applied = 0;
    for (let dr = 0; dr < lines.length; dr++) {
      const cells = lines[dr].split("\t");
      for (let dc = 0; dc < cells.length; dc++) {
        const tCol = visibleCols[startCi + dc];
        if (!tCol || !tCol.editable) continue;
        const rawCell = cells[dc].trim().startsWith("=") ? shiftFormulaReferences(cells[dc].trim(), dc, dr) : cells[dc];
        if (commitCellValue(activePos.rowIdx + dr, tCol.id, rawCell)) applied++;
      }
    }
    toast(`Tempel berhasil diterapkan pada ${applied} sel di Lembar Volume`);
  };

  const handleAutofillDown = () => {
    const end = selEndPos;
    if (!end || end.rowIdx <= activePos.rowIdx) {
      toast("Pilih rentang sel ke bawah (Shift+Panah Bawah) lalu klik Isi Otomatis (Autofill)");
      return;
    }
    const srcRaw = rawValueOfCell(activeRow, activeColSpec);
    for (let r = activePos.rowIdx + 1; r <= end.rowIdx; r++) {
      const deltaR = r - activePos.rowIdx;
      const nextVal = srcRaw.trim().startsWith("=") ? shiftFormulaReferences(srcRaw, 0, deltaR) : srcRaw;
      commitCellValue(r, activeColSpec.id, nextVal);
    }
    toast(`Autofill diterapkan ke ${end.rowIdx - activePos.rowIdx} baris (referensi relatif disesuaikan)`);
  };

  const fbarValue = editing ? editing.draft : rawValueOfCell(activeRow, activeColSpec);
  const namedParamKeys = ["PJG", "LBR", "TINGGI", "LUAS", "JML", "KOEFISIEN", "BUKAAN", ...customParams.map((x) => x.key)];
  const suggestions = editing ? getFormulaAutocomplete(editing.draft, namedParamKeys) : [];

  return (
    <div className="pan" data-testid="volume-worksheet-doc">
      <style>{`[data-testid=volume-worksheet-doc] tbody tr>td:nth-last-child(-n+2),[data-testid=volume-worksheet-doc] thead th:nth-last-child(-n+2){position:sticky;right:0;z-index:2;background-color:#f1f8f7}[data-testid=volume-worksheet-doc] tbody tr>td:nth-last-child(2),[data-testid=volume-worksheet-doc] thead th:nth-last-child(2){right:${colWidth(visibleCols[visibleCols.length - 1])}px;border-left:2px solid var(--acc3)}[data-testid=volume-worksheet-doc] thead th:nth-last-child(-n+2){z-index:4}[data-testid=volume-worksheet-doc] .col-rz{z-index:5}`}</style>
      {p.multiRab && <MultiSheetBar p={p} onNavigator={() => openPanel("tool.multinav")} />}

      {/* Toolbar ringkas seragam dengan RAB */}
      <div className="ptool">
        <label className="srch" title="Cari pekerjaan pada Lembar Volume">
          <Search />
          <input value={filter} placeholder="Cari uraian / nomor pekerjaan…" onChange={(e) => setFilter(e.target.value)} />
        </label>
        <span className="sep" />
        <button
          type="button"
          className="tbtn"
          title="Tambah baris rincian perhitungan di bawah pekerjaan aktif (Alt+Insert)"
          onClick={() => {
            if (activeRow?.kind === "item") addBreakdownRowToItem(activeRow.item);
            else if (activeRow?.kind === "detail") addBreakdownRowToItem(activeRow.item);
            else toast("Pilih baris pekerjaan untuk menambahkan rincian volume");
          }}
        >
          <Plus />
          <span className="lbl">Rincian</span>
        </button>
        <button type="button" className="tbtn" onClick={(e) => openTemplateMenu(e.currentTarget)} title="Terapkan templat perhitungan volume">
          <Layers />
          <span className="lbl">Templat</span>
        </button>
        <button type="button" className="tbtn" onClick={(e) => openColumnMenu(e.currentTarget)} title="Tambah/sembunyikan/ubah urutan kolom & parameter">
          <Columns3 />
          <span className="lbl">Kolom &amp; Parameter</span>
        </button>
        <button type="button" className={cls("tbtn", showParamBar && "on")} onClick={() => setShowParamBar((v) => !v)} title="Atur nilai parameter bersama (mis. BUKAAN)">
          <SlidersHorizontal />
          <span className="lbl">Variabel</span>
        </button>
        <button type="button" className="tbtn" onClick={handleAutofillDown} title="Isi otomatis (Autofill) ke rentang seleksi bawah">
          <FileSpreadsheet />
          <span className="lbl">Autofill</span>
        </button>
        <span className="grow" />
        <span className="chip ok" title="Struktur terhubung permanen 1:1 dengan RAB lewat WorkItem.id">
          Sinkron Otomatis RAB · {c.nItems} pekerjaan
        </span>
      </div>

      {/* Bar parameter global / bernama opsional */}
      {showParamBar && (
        <div className="ptool wrap" style={{ background: "#f4f8fb" }}>
          <b className="small">Parameter Bernama Proyek:</b>
          {["BUKAAN", ...customParams.map((x) => x.key)].map((k) => (
            <label key={k} className="inline-lab small" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <code>{k}</code>=
              <input
                className="ni num"
                style={{ width: 68, background: "#fff", borderColor: "var(--line)" }}
                value={namedValues[k] ?? 0}
                onChange={(e) => {
                  const nv = parseSmartNumber(e.target.value) ?? 0;
                  updatePrefs({ namedValues: { ...namedValues, [k]: nv } }, `Set parameter ${k}=${nv}`);
                }}
              />
            </label>
          ))}
          <span className="muted small">Gunakan langsung di rumus, contoh: <code>=ROUND((PJG*LBR)-BUKAAN;2)</code></span>
        </div>
      )}

      {/* Formula Bar ala Microsoft Excel */}
      <div className="ptool" style={{ minHeight: 26, gap: 6, background: "#fff", position: "relative" }}>
        <span
          className="code"
          style={{ minWidth: 46, textAlign: "center", border: "1px solid var(--line)", borderRadius: 2, padding: "1px 6px", background: "var(--panel2)", fontWeight: 600 }}
          title="Alamat sel logis (tidak berubah walau kolom digeser/disembunyikan)"
        >
          {activeAddress}
        </span>
        <b style={{ fontStyle: "italic", color: "var(--acc)", padding: "0 4px" }}>fx</b>
        <input
          className="ni"
          data-testid="volws-formulabar"
          style={{ flex: 1, borderColor: "var(--line)", background: "#fff", height: 22 }}
          placeholder="Ketik angka langsung (450) atau rumus Excel (=12*5, =(12*4)-(2*3), =ROUND((PJG*LBR)-BUKAAN;2), =SUM(J2:J10))…"
          value={fbarValue}
          readOnly={!activeColSpec.editable}
          onFocus={() => {
            if (!editing && activeColSpec.editable) {
              setEditing({ rowIdx: activePos.rowIdx, colId: activeColSpec.id, draft: rawValueOfCell(activeRow, activeColSpec) });
            }
          }}
          onChange={(e) => {
            if (activeColSpec.editable) {
              setEditing({ rowIdx: activePos.rowIdx, colId: activeColSpec.id, draft: e.target.value });
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && editing) {
              e.preventDefault();
              if (commitCellValue(editing.rowIdx, editing.colId, editing.draft)) setEditing(null);
            } else if (e.key === "Escape") {
              e.preventDefault();
              setEditing(null);
            }
          }}
        />
        {suggestions.length > 0 && (
          <div
            style={{
              position: "absolute",
              left: 92,
              top: 26,
              zIndex: 60,
              background: "#fff",
              border: "1px solid #8a96a8",
              boxShadow: "0 6px 18px rgba(0,0,0,.2)",
              maxWidth: 520,
              padding: "3px 0",
            }}
          >
            {suggestions.map((s) => (
              <button
                key={s.label}
                type="button"
                className="mi"
                onMouseDown={(ev) => {
                  ev.preventDefault();
                  if (!editing) return;
                  const nextDraft = editing.draft.slice(0, editing.draft.length - s.token.length) + s.insert;
                  setEditing({ ...editing, draft: nextDraft });
                }}
              >
                <span className="code">{s.kind === "fn" ? "fx" : "prm"}</span>
                <span className="mi-l">{s.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Grid Spreadsheet */}
      <div
        ref={gridRef}
        className="pan-body"
        tabIndex={0}
        onKeyDown={handleGridKeyDown}
        onCopy={handleCopy}
        onPaste={handlePaste}
        style={{ outline: "none" }}
      >
        <table className="tbl" style={{ tableLayout: "fixed", width: "max-content", minWidth: "100%" }}>
          <thead>
            <tr>
              {visibleCols.map((col) => (
                <th
                  key={col.id}
                  className={cls(col.num && "num")}
                  style={{ width: colWidth(col), position: "sticky", top: 0, zIndex: 3, userSelect: "none" }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: col.num ? "flex-end" : "space-between", gap: 4 }}>
                    <span>
                      {colLabel(col)}
                      {colUnit(col) ? <em className="muted small" style={{ fontStyle: "normal" }}> ({colUnit(col)})</em> : null}
                    </span>
                    <span className="muted" style={{ fontSize: 9 }}>{indexToCol(col.logicalIdx)}</span>
                  </div>
                  <div
                    className="col-rz"
                    onPointerDown={(ev) => {
                      ev.preventDefault();
                      ev.stopPropagation();
                      const startX = ev.clientX;
                      const startW = colWidth(col);
                      const onMove = (mv: PointerEvent) => {
                        const nw = Math.max(44, Math.min(540, Math.round(startW + (mv.clientX - startX))));
                        updatePrefs({ colWidths: { ...(prefs.colWidths ?? {}), [col.id]: nw } }, "Ubah lebar kolom");
                      };
                      const onUp = () => {
                        window.removeEventListener("pointermove", onMove);
                        window.removeEventListener("pointerup", onUp);
                      };
                      window.addEventListener("pointermove", onMove);
                      window.addEventListener("pointerup", onUp);
                    }}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {flatRows.map((fr, rIdx) => {
              const isRowSel = activePos.rowIdx === rIdx;
              const end = selEndPos ?? activePos;
              const inRowRange = rIdx >= Math.min(activePos.rowIdx, end.rowIdx) && rIdx <= Math.max(activePos.rowIdx, end.rowIdx);

              if (fr.kind === "group") {
                const isCol = !!collapsedGroups[fr.rabRow.id];
                return (
                  <tr
                    key={fr.rowKey}
                    className={cls("sec", isRowSel && "sel")}
                    onClick={() => {
                      setActivePos({ rowIdx: rIdx, colId: "name" });
                      selectItem(fr.rabRow.id);
                    }}
                  >
                    {visibleCols.map((col) => {
                      if (col.id === "no") return <td key={col.id} className="code">{fr.rabRow.no}</td>;
                      if (col.id === "name") {
                        return (
                          <td key={col.id} style={{ paddingLeft: 6 + fr.rabRow.level * 12 }}>
                            <button
                              type="button"
                              style={{ marginRight: 4, verticalAlign: "middle" }}
                              onClick={(ev) => {
                                ev.stopPropagation();
                                const cp = { ...collapsedGroups };
                                if (cp[fr.rabRow.id]) delete cp[fr.rabRow.id];
                                else cp[fr.rabRow.id] = true;
                                setCollapsedGroups(cp);
                              }}
                            >
                              {isCol ? <ChevronRight /> : <ChevronDown />}
                            </button>
                            <b>{fr.rabRow.name}</b>
                          </td>
                        );
                      }
                      return <td key={col.id} />;
                    })}
                  </tr>
                );
              }

              if (fr.kind === "item") {
                const detCollapsed = !!collapsedDetails[fr.item.id];
                return (
                  <tr
                    key={fr.rowKey}
                    className={cls(isRowSel && "sel")}
                    style={{ background: fr.hasBreakdown ? "#f9fbfd" : undefined, fontWeight: fr.hasBreakdown ? 600 : 400 }}
                    onClick={() => selectItem(fr.item.id)}
                  >
                    {visibleCols.map((col) => {
                      const isActiveCell = isRowSel && activePos.colId === col.id;
                      const isEd = editing?.rowIdx === rIdx && editing.colId === col.id;

                      let content: React.ReactNode = null;
                      if (col.customParamKey) {
                        const pv = namedValues[`${fr.item.id}:${col.customParamKey}`] ?? namedValues[col.customParamKey];
                        content = pv !== undefined ? fmt(pv, 2) : "";
                      } else if (col.id === "no") {
                        content = <span className="code">{fr.rabRow.path}</span>;
                      } else if (col.id === "name") {
                        content = (
                          <div style={{ display: "flex", alignItems: "center", gap: 4, paddingLeft: fr.rabRow.level * 10 }}>
                            {fr.hasBreakdown ? (
                              <button
                                type="button"
                                title={detCollapsed ? "Buka rincian perhitungan" : "Lipat rincian perhitungan"}
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  const cp = { ...collapsedDetails };
                                  if (cp[fr.item.id]) delete cp[fr.item.id];
                                  else cp[fr.item.id] = true;
                                  setCollapsedDetails(cp);
                                }}
                              >
                                {detCollapsed ? <ChevronRight /> : <ChevronDown />}
                              </button>
                            ) : (
                              <span style={{ width: 14, display: "inline-block" }} />
                            )}
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{fr.item.name}</span>
                            <button
                              type="button"
                              className="xbtn"
                              style={{ marginLeft: "auto", color: "var(--acc)" }}
                              title="Tambah baris rincian perhitungan di bawah pekerjaan ini"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                addBreakdownRowToItem(fr.item);
                              }}
                            >
                              <Plus />
                            </button>
                          </div>
                        );
                      } else if (col.id === "ket") {
                        content =
                          fr.method === "breakdown" ? (
                            <span className="chip ok">{fr.item.vol?.length} rincian aktif</span>
                          ) : fr.method === "formula" ? (
                            <span className="chip" title={fr.item.qtyExpr}><code>{fr.item.qtyExpr}</code></span>
                          ) : fr.method === "table" ? (
                            <span className="chip ok">Tabel Volume P2</span>
                          ) : null;
                      } else if (col.id === "volume") {
                        content = (
                          <span title={fr.item.qtyExpr ? `Rumus: ${fr.item.qtyExpr} = ${fr.effectiveVol}` : `Volume efektif tunggal: ${fr.effectiveVol}`}>
                            {fr.formulaError ? (
                              <span className="bad"><TriangleAlert style={{ display: "inline", width: 11, height: 11 }} /> {fr.formulaError.split("—")[0]}</span>
                            ) : (
                              <b>{fmt(fr.effectiveVol, 2)}</b>
                            )}
                          </span>
                        );
                      } else if (col.id === "sat") {
                        content = fr.item.unit ?? "";
                      }

                      return (
                        <td
                          key={col.id}
                          className={cls(col.num && "num")}
                          style={{
                            outline: isActiveCell ? "2px solid var(--acc)" : inRowRange && activePos.colId === col.id ? "1px dashed var(--acc)" : undefined,
                            outlineOffset: -2,
                            background: isActiveCell ? "#eef8f6" : undefined,
                          }}
                          onClick={() => {
                            setActivePos({ rowIdx: rIdx, colId: col.id });
                            setSelEndPos(null);
                          }}
                          onDoubleClick={() => {
                            if (col.editable) {
                              setEditing({ rowIdx: rIdx, colId: col.id, draft: rawValueOfCell(fr, col) });
                            }
                          }}
                        >
                          {isEd ? (
                            <input
                              ref={editInputRef}
                              className={cls("ni", col.num && "num")}
                              style={{ background: "#fff", borderColor: "var(--acc)" }}
                              value={editing.draft}
                              onChange={(ev) => setEditing({ ...editing, draft: ev.target.value })}
                              onBlur={() => {
                                if (commitCellValue(rIdx, col.id, editing.draft)) setEditing(null);
                              }}
                              onKeyDown={(ev) => {
                                ev.stopPropagation();
                                if (ev.key === "Enter") {
                                  ev.preventDefault();
                                  if (commitCellValue(rIdx, col.id, editing.draft)) {
                                    setEditing(null);
                                    setActivePos({ rowIdx: Math.min(flatRows.length - 1, rIdx + 1), colId: col.id });
                                  }
                                } else if (ev.key === "Tab") {
                                  ev.preventDefault();
                                  if (commitCellValue(rIdx, col.id, editing.draft)) {
                                    setEditing(null);
                                    const ci = visibleCols.findIndex((x) => x.id === col.id);
                                    const nextC = visibleCols[Math.min(visibleCols.length - 1, Math.max(0, ci + (ev.shiftKey ? -1 : 1)))];
                                    if (nextC) setActivePos({ rowIdx: rIdx, colId: nextC.id });
                                  }
                                } else if (ev.key === "Escape") {
                                  ev.preventDefault();
                                  setEditing(null);
                                }
                              }}
                            />
                          ) : (
                            content
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              }

              // Baris Rincian Perhitungan (Detail Row di bawah pekerjaan)
              return (
                <tr
                  key={fr.rowKey}
                  className={cls(isRowSel && "sel", fr.isi < 0 && "neg")}
                  style={{ background: "#fffef9", color: "#344356" }}
                  onClick={() => selectItem(fr.item.id)}
                >
                  {visibleCols.map((col) => {
                    const isActiveCell = isRowSel && activePos.colId === col.id;
                    const isEd = editing?.rowIdx === rIdx && editing.colId === col.id;

                    let content: React.ReactNode = null;
                    if (col.customParamKey) {
                      const pv = namedValues[`${fr.item.id}:${col.customParamKey}`] ?? namedValues[col.customParamKey];
                      content = pv !== undefined ? fmt(pv, 2) : "";
                    } else if (col.id === "no") {
                      content = <span className="muted small" style={{ paddingLeft: 10 }}>↳ {fr.detailIdx + 1}</span>;
                    } else if (col.id === "name") {
                      content = (
                        <div style={{ display: "flex", alignItems: "center", paddingLeft: 26, color: "var(--muted)" }}>
                          <span className="small">
                            {fr.vrow.p !== undefined ? `${fmt(fr.vrow.p, 2)}` : ""}
                            {fr.vrow.l !== undefined ? ` × ${fmt(fr.vrow.l, 2)}` : ""}
                            {fr.vrow.t !== undefined ? ` × ${fmt(fr.vrow.t, 2)}` : ""}
                            {fr.vrow.n !== 1 ? ` (×${fmt(fr.vrow.n, 2)})` : ""}
                          </span>
                          <button
                            type="button"
                            className="xbtn"
                            style={{ marginLeft: "auto" }}
                            title="Hapus baris rincian ini"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              removeBreakdownRow(fr.item, fr.detailIdx);
                            }}
                          >
                            <Trash2 />
                          </button>
                        </div>
                      );
                    } else if (col.id === "ket") {
                      content = fr.vrow.ket;
                    } else if (col.id === "pjg") {
                      content = fr.vrow.p !== undefined ? fmt(fr.vrow.p, 2) : "";
                    } else if (col.id === "lbr") {
                      content = fr.vrow.l !== undefined ? fmt(fr.vrow.l, 2) : "";
                    } else if (col.id === "tinggi") {
                      content = fr.vrow.t !== undefined ? fmt(fr.vrow.t, 2) : "";
                    } else if (col.id === "luas") {
                      content = <span className="muted">{fmt(fr.geom, 2)}</span>;
                    } else if (col.id === "jml") {
                      content = fmt(fr.vrow.n, 2);
                    } else if (col.id === "koef") {
                      content = fmt(fr.vrow.k ?? 1, 3);
                    } else if (col.id === "isi") {
                      content = <b>{fmt(fr.isi, 2)}</b>;
                    } else if (col.id === "volume") {
                      content = <span className="muted">{fmt(fr.isi, 2)}</span>;
                    } else if (col.id === "sat") {
                      content = <span className="muted">{fr.item.unit ?? ""}</span>;
                    }

                    return (
                      <td
                        key={col.id}
                        className={cls(col.num && "num")}
                        style={{
                          outline: isActiveCell ? "2px solid var(--acc)" : inRowRange && activePos.colId === col.id ? "1px dashed var(--acc)" : undefined,
                          outlineOffset: -2,
                        }}
                        onClick={() => {
                          setActivePos({ rowIdx: rIdx, colId: col.id });
                          setSelEndPos(null);
                        }}
                        onDoubleClick={() => {
                          if (col.editable && col.id !== "name" && col.id !== "volume" && col.id !== "sat") {
                            setEditing({ rowIdx: rIdx, colId: col.id, draft: rawValueOfCell(fr, col) });
                          }
                        }}
                      >
                        {isEd ? (
                          <input
                            ref={editInputRef}
                            className={cls("ni", col.num && "num")}
                            style={{ background: "#fff", borderColor: "var(--acc)" }}
                            value={editing.draft}
                            onChange={(ev) => setEditing({ ...editing, draft: ev.target.value })}
                            onBlur={() => {
                              if (commitCellValue(rIdx, col.id, editing.draft)) setEditing(null);
                            }}
                            onKeyDown={(ev) => {
                              ev.stopPropagation();
                              if (ev.key === "Enter") {
                                ev.preventDefault();
                                if (commitCellValue(rIdx, col.id, editing.draft)) {
                                  setEditing(null);
                                  setActivePos({ rowIdx: Math.min(flatRows.length - 1, rIdx + 1), colId: col.id });
                                }
                              } else if (ev.key === "Tab") {
                                ev.preventDefault();
                                if (commitCellValue(rIdx, col.id, editing.draft)) {
                                  setEditing(null);
                                  const ci = visibleCols.findIndex((x) => x.id === col.id);
                                  const nextC = visibleCols[Math.min(visibleCols.length - 1, Math.max(0, ci + (ev.shiftKey ? -1 : 1)))];
                                  if (nextC) setActivePos({ rowIdx: rIdx, colId: nextC.id });
                                }
                              } else if (ev.key === "Escape") {
                                ev.preventDefault();
                                setEditing(null);
                              }
                            }}
                          />
                        ) : (
                          content
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {activeRow?.kind === "item" && activeRow.method === "table" && (
        <div style={{ height: "45%", overflow: "auto", borderTop: "2px solid var(--acc3)" }} data-testid="volws-table-editor">
          <VolumePanel panelId={panelId} />
        </div>
      )}

      <div className="pfoot">
        <span>F2 / Klik ganda: Edit sel</span>
        <span>·</span>
        <span>Alt+Insert: Tambah baris rincian</span>
        <span>·</span>
        <span>Ctrl+C / Ctrl+V: Salin &amp; Tempel Excel</span>
        <span>·</span>
        <span>Satu sumber volume efektif per pekerjaan (Rincian menggantikan Volume manual tanpa penjumlahan ganda)</span>
      </div>
    </div>
  );
}
