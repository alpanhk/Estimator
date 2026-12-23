"use client";
// SMART SINGLE-WORKBOOK EXCEL EXPORT & PROFESSIONAL PRINT / BOOKBINDING STUDIO (Requirements 8, 9, 10)
//
// Port S5 dari OPUS 5.6 `panels/SmartExportPrintStudio.tsx` sebagai UI di atas
// engine app (bukan salinan): Excel memakai adaptor `smartWorkbookXlsx` ->
// `multiO6xlsx.buildMultiXlsx` (satu sumber kanonis buildReportSnapshot),
// dokumen cetak dibangun dari `reportFigures(snapshot)` app, dan pratinjau/
// PDF memakai `domain/printLayout` (drawDocument yang sama dengan PDF).
//
// Deviasi tercatat dari sumber OPUS/SONNET:
// - Tidak ada `projectModel`/`printDocuments`/`p.printSettings` di app:
//   model cetak berasal dari snapshot app (multiO6model.buildReportSnapshot +
//   reportFigures); pengaturan halaman adalah draf sesi studio (persistensi
//   printSettings menunggu integrator/skema proyek, di luar lingkup S5).
// - Filter gedung/RAB jamak OPUS diganti satu lingkup app (scopeOptions:
//   semua/lokasi/gedung/rab/disiplin) — engine hanya menerima satu lingkup.
// - Dokumen cetak jadwal/cash-flow tidak ada di studio ini (milik lane S4);
//   dokumen uang (rekap/rab/backup/ahsp/hsd/keb/rap/smkk) dari snapshot sama.
// - Kolom backup-vol cetak memakai qty+ket dari DTO snapshot (dimensi hidup
//   ada di sheet BACKUP VOLUME XLSX, bukan di DTO cetak).
import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown, ArrowUp, BookOpen, Download, Eye, FileSpreadsheet, FileText, Printer, ZoomIn, ZoomOut,
} from "lucide-react";
import { cls } from "@/core/cls";
import { rp } from "@/core/format";
import { getInvoke } from "@/adapters/desktop";
import {
  buildBookbindingPdfBytes,
  defaultPageSetup,
  drawDocument,
  MARGIN_PRESETS,
  PAPER_SIZES,
  paperOptsForSetup,
  resolvePaperDimensionsMm,
  type BindingSide,
  type DocumentPageSetup,
  type DrawnPage,
  type PrintHeaderMode,
  type PrintScaleMode,
} from "@/domain/printLayout";
import {
  buildPrintableDocModel,
  buildSmartSingleWorkbookXlsx,
  PRINT_DOCS,
  resolveRequiredSheets,
  WORKBOOK_SHEET_CATALOG,
  type PrintDocId,
  type SmartExportMode,
  type WorkbookSheetKind,
} from "@/domain/smartWorkbookXlsx";
import {
  exportBlockers,
  scopeOptions,
  sheetsForScope,
} from "@/domain/multiO6model";
import type { Project } from "@/domain/types";
import { buildMultiPdf } from "./multiO6pdf";
import { savePdfFile } from "./printPdf";
import { useProject } from "@/state/project";

type StudioTab = "excel" | "print";

// Ekspor-ulang untuk kompatibilitas impor SONNET (@/panels/SmartExportPrintStudio):
// builder model cetak hidup di domain/smartWorkbookXlsx (dapat diuji runtime).
export { buildPrintableDocModel, PRINT_DOCS, setupFor, type PrintDocId } from "@/domain/smartWorkbookXlsx";

interface ExportPresetItem {
  id: string;
  name: string;
  mode: SmartExportMode;
  kinds: WorkbookSheetKind[];
}

const DEFAULT_EXPORT_PRESETS: ExportPresetItem[] = [
  {
    id: "tender-full",
    name: "Paket Tender Lengkap (Full Formula)",
    mode: "full-formula",
    kinds: WORKBOOK_SHEET_CATALOG.map((x) => x.id),
  },
  {
    id: "client-compact",
    name: "Paket Klien Ringkas (Compact Formula + Hidden HSD/AHSP)",
    mode: "compact-formula",
    kinds: ["COVER", "REKAP_PROYEK", "RAB_ALL"],
  },
  {
    id: "final-static",
    name: "Penawaran Statis Final (Values Only · Tanpa Rumus)",
    mode: "values-only",
    kinds: ["COVER", "REKAP_PROYEK", "RAB_ALL"],
  },
];

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function saveXlsxBytes(bytes: Uint8Array, name: string): Promise<{ ok: boolean; message: string }> {
  const invoke = getInvoke();
  if (invoke) {
    try {
      const res = await invoke<{ cancelled?: boolean; path?: string | null }>("next_multi_save_bytes", {
        bytes: Array.from(bytes),
        defaultName: name,
        ext: "xlsx",
      });
      if (res?.cancelled || !res?.path) return { ok: false, message: "Simpan Excel dibatalkan — tidak ada berkas ditulis" };
      return { ok: true, message: `Excel tersimpan: ${res.path}` };
    } catch {
      // Perintah native belum terintegrasi -> lanjut ke unduhan WebView.
    }
  }
  if (typeof document === "undefined" || typeof URL === "undefined" || typeof Blob === "undefined") {
    return { ok: false, message: "Tidak ada jalur simpan Excel di lingkungan ini" };
  }
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  const blob = new Blob([copy.buffer as ArrayBuffer], { type: XLSX_MIME });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  try { a.click(); } finally { a.remove(); }
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return { ok: true, message: `Excel diunduh: ${name} (folder Unduhan)` };
}

/** Halaman persis seperti PDF: dirender dari daftar gambar yang sama. */
function PageSvg({ d, zoom, guides }: { d: DrawnPage; zoom: number; guides: boolean }) {
  const k = 72 / 25.4, m = d.page.margins, W = d.wPt, H = d.hPt;
  const g = Math.max(0, (m.bindingEdge === "top" ? m.topMm : m.bindingEdge === "right" ? m.rightMm : m.leftMm) * k);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W * zoom * 1.333} height={H * zoom * 1.333} style={{ background: "#fff", boxShadow: "0 3px 14px rgba(15,25,40,.22)", flex: "none" }} fontFamily="Helvetica, Arial, 'Liberation Sans', sans-serif" role="img" aria-label={`Halaman ${d.page.pageNumber} dari ${d.page.totalPages}`} data-page={d.page.pageNumber}>
      {guides && <><rect {...(m.bindingEdge === "top" ? { x: 0, y: 0, width: W, height: g } : { x: m.bindingEdge === "right" ? W - g : 0, y: 0, width: g, height: H })} fill="#0d6861" opacity=".07" /><rect x={m.leftMm * k} y={m.topMm * k} width={W - (m.leftMm + m.rightMm) * k} height={H - (m.topMm + m.bottomMm) * k} fill="none" stroke="#5a7896" strokeWidth=".6" strokeDasharray="4 3" opacity=".6" /></>}
      {d.ops.map((o, i) => o.t === "rect" ? <rect key={i} x={o.x} y={o.y} width={o.w} height={o.h} fill={`rgb(${Array(3).fill(Math.round(o.gray * 255)).join()})`} /> : o.t === "line" ? <line key={i} x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} stroke="#404040" strokeWidth={o.w} /> : <text key={i} x={o.x} y={o.y} fontSize={o.size} fontWeight={o.bold ? 700 : 400}>{o.s}</text>)}
    </svg>
  );
}

/** Cetak dokumen (bukan layar aplikasi) lewat PDF yang sama dengan unduhan. */
function printPdfBytes(bytes: Uint8Array) {
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  const url = URL.createObjectURL(new Blob([copy.buffer as ArrayBuffer], { type: "application/pdf" }));
  document.getElementById("tr-pdf-print")?.remove();
  const fr = Object.assign(document.createElement("iframe"), { id: "tr-pdf-print", src: url, title: "Cetak dokumen" });
  fr.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0";
  fr.onload = () => { try { fr.contentWindow!.focus(); fr.contentWindow!.print(); } catch { window.open(url, "_blank"); } };
  document.body.appendChild(fr);
  setTimeout(() => URL.revokeObjectURL(url), 300_000);
}

export function SmartExportPrintStudio(props?: { p?: Project; panelId?: string }) {
  const storeP = useProject();
  const p = props?.p ?? storeP;
  const [studioTab, setStudioTab] = useState<StudioTab>("excel");

  // ---------- State Ekspor Excel Cerdas ----------
  const [exportMode, setExportMode] = useState<SmartExportMode>("full-formula");
  const [selectedKinds, setSelectedKinds] = useState<WorkbookSheetKind[]>(() => WORKBOOK_SHEET_CATALOG.map((x) => x.id));
  const [sheetOrder, setSheetOrder] = useState<WorkbookSheetKind[]>(() => WORKBOOK_SHEET_CATALOG.map((x) => x.id));
  const [sheetRenames, setSheetRenames] = useState<Record<string, string>>({});
  const [exportScope, setExportScope] = useState("semua");
  const [customPresets, setCustomPresets] = useState<ExportPresetItem[]>([]);
  const [exportNotes, setExportNotes] = useState<string[]>([]);
  const [newPresetName, setNewPresetName] = useState("");
  const [status, setStatus] = useState("");

  // ---------- State Cetak & Penjilidan Buku ----------
  const [previewDoc, setPreviewDoc] = useState<PrintDocId>("rekap-proyek");
  const [viewMode, setViewMode] = useState<"single" | "multi" | "facing">("facing");
  const [previewZoom, setPreviewZoom] = useState(0.78);
  const [shownPages, setShownPages] = useState(12);
  const [currentPage, setCurrentPage] = useState(1);
  const [showMarginGuides, setShowMarginGuides] = useState(true);
  const [draftSetup, setDraftSetup] = useState<DocumentPageSetup>(() => defaultPageSetup());
  const effectiveSetup = draftSetup;

  const scopeOpts = useMemo(() => (p ? scopeOptions(p) : []), [p]);
  const scopeId = scopeOpts.some((o) => o.id === exportScope) ? exportScope : "semua";
  const refs = useMemo(() => (p ? sheetsForScope(p, scopeId) : []), [p, scopeId]);
  const blockers = useMemo(() => (p ? exportBlockers(p, refs, scopeId) : []), [p, refs, scopeId]);
  const alasanPenahan = blockers.length
    ? `Ekspor ditahan: ${blockers.map((b) => `"${b.sheet}"${b.nodeId ? ` (${b.nodeId})` : ""}: ${b.reason}`).join("; ")}`
    : "";

  const depPreview = useMemo(() => resolveRequiredSheets(selectedKinds, exportMode), [selectedKinds, exportMode]);
  const printableModel = useMemo(() => (p ? buildPrintableDocModel(p, previewDoc, scopeId) : null), [p, previewDoc, scopeId]);
  const paginatedPages = useMemo(
    () => (printableModel ? drawDocument(printableModel, effectiveSetup) : []),
    [printableModel, effectiveSetup],
  );

  useEffect(() => { setCurrentPage(1); }, [previewDoc, scopeId]);

  if (!p) {
    return (
      <div className="pan" data-testid="smart-export-print-studio">
        <div className="pan-body pad">Tidak ada proyek aktif untuk studio ekspor & cetak.</div>
      </div>
    );
  }

  const handleRunSmartExcelExport = async () => {
    let res: ReturnType<typeof buildSmartSingleWorkbookXlsx>;
    try {
      res = buildSmartSingleWorkbookXlsx(p, {
        mode: exportMode,
        selectedKinds,
        sheetOrder,
        sheetRenames,
        scopeId,
        pageSetup: effectiveSetup,
      });
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Ekspor Excel gagal");
      return;
    }
    setExportNotes(res.staticNotes);
    const saved = await saveXlsxBytes(res.bytes, res.fileName);
    setStatus(saved.ok
      ? `${saved.message} — ${res.visibleSheets.length} sheet tampil, ${res.hiddenSheets.length} hidden, ${res.formulaCount} rumus hidup. Total resmi Rp ${rp(res.summaryTotals.roundedContract)} · Terbilang: ${res.summaryTotals.terbilang}`
      : saved.message);
  };

  const handleDownloadBookPdf = async () => {
    if (!printableModel) return;
    const pdf = buildBookbindingPdfBytes(printableModel, effectiveSetup);
    const fname = `${previewDoc.toUpperCase()}_${effectiveSetup.paper}_${effectiveSetup.orient}_${effectiveSetup.presetName ?? "custom"}.pdf`;
    const saved = await savePdfFile(pdf.bytes, fname);
    setStatus(saved.ok ? `${saved.message} (${pdf.pageCount} halaman · ${effectiveSetup.paper} ${effectiveSetup.orient})` : saved.message);
  };

  const handleDownloadMultiPdf = async () => {
    try {
      const res = buildMultiPdf(p, scopeId, paperOptsForSetup(effectiveSetup));
      const saved = await savePdfFile(res.bytes, res.fileName);
      setStatus(saved.ok ? `${saved.message} (${res.pageCount} halaman · ${res.sheetCount} RAB)` : saved.message);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "PDF multi gagal");
    }
  };

  const moveOrder = (kind: WorkbookSheetKind, dir: -1 | 1) => {
    const arr = [...sheetOrder];
    const idx = arr.indexOf(kind);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= arr.length) return;
    [arr[idx], arr[nextIdx]] = [arr[nextIdx], arr[idx]];
    setSheetOrder(arr);
  };

  const toggleKind = (kind: WorkbookSheetKind) => {
    setSelectedKinds((prev) => (prev.includes(kind) ? prev.filter((x) => x !== kind) : [...prev, kind]));
  };

  const totalPages = Math.max(1, paginatedPages.length);
  const clampedPage = Math.max(1, Math.min(totalPages, currentPage));
  const dims = resolvePaperDimensionsMm(effectiveSetup);
  const exportDisabled = selectedKinds.length === 0 || !!alasanPenahan || refs.length === 0;
  const exportReason = selectedKinds.length === 0
    ? "Pilih minimal satu jenis sheet Excel"
    : refs.length === 0
      ? "Tidak ada RAB pada lingkup ini"
      : alasanPenahan;

  return (
    <div className="pan" data-testid="smart-export-print-studio">
      <div className="ptool wrap">
        <b>Ekspor &amp; Cetak</b>
        <div className="seg">
          <button className={cls(studioTab === "excel" && "on")} onClick={() => setStudioTab("excel")}>
            <FileSpreadsheet style={{ display: "inline", width: 12, height: 12, marginRight: 4 }} />
            Excel (.xlsx)
          </button>
          <button className={cls(studioTab === "print" && "on")} onClick={() => setStudioTab("print")}>
            <BookOpen style={{ display: "inline", width: 12, height: 12, marginRight: 4 }} />
            Cetak &amp; PDF
          </button>
        </div>
        <span className="grow" />
      </div>

      {studioTab === "excel" ? (
        <div className="pan-body pad">
          <div className="kgrid">
            <div className="kcell b">
              <span>Mode Rumus Excel</span>
              <select
                className="ni"
                data-testid="smart-export-mode"
                value={exportMode}
                onChange={(e) => setExportMode(e.target.value as SmartExportMode)}
              >
                <option value="full-formula">1. FULL FORMULA — Semua Sheet &amp; Rumus Hidup</option>
                <option value="compact-formula">2. COMPACT FORMULA — Hanya Terpilih Tampil (Pendukung Hidden)</option>
                <option value="values-only">3. VALUES ONLY — Nilai Statis Final Tanpa Rumus</option>
              </select>
            </div>
            <div className="kcell">
              <span>Preset Konfigurasi Ekspor</span>
              <select
                className="ni"
                defaultValue=""
                onChange={(e) => {
                  const found = [...DEFAULT_EXPORT_PRESETS, ...customPresets].find((x) => x.id === e.target.value);
                  if (!found) return;
                  setExportMode(found.mode);
                  setSelectedKinds(found.kinds);
                  setStatus(`Preset ekspor "${found.name}" dimuat`);
                }}
              >
                <option value="">— Pilih Preset Cepat —</option>
                {[...DEFAULT_EXPORT_PRESETS, ...customPresets].map((pr) => (
                  <option key={pr.id} value={pr.id}>{pr.name}</option>
                ))}
              </select>
            </div>
            <div className="kcell">
              <span>Simpan Preset Kustom (sesi ini)</span>
              <div style={{ display: "flex", gap: 4 }}>
                <input
                  className="ni"
                  placeholder="Nama preset baru…"
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                />
                <button
                  type="button"
                  className="btn sm"
                  disabled={!newPresetName.trim()}
                  title={newPresetName.trim() ? "Simpan preset kustom sesi ini" : "Isi nama preset dulu"}
                  onClick={() => {
                    setCustomPresets((prev) => [
                      ...prev,
                      { id: `cus-${Date.now()}`, name: newPresetName.trim(), mode: exportMode, kinds: [...selectedKinds] },
                    ]);
                    setNewPresetName("");
                    setStatus("Preset ekspor kustom disimpan untuk sesi ini");
                  }}
                >
                  <Download />
                </button>
              </div>
            </div>
            <div className="kcell">
              <span>Pratinjau Dependensi Sheet</span>
              <div className="small">
                <b>{depPreview.visible.size}</b> tampil · <b>{depPreview.hidden.size}</b> hidden ·{" "}
                {exportMode === "values-only" ? "Nilai Statis" : "Rumus Hidup Aktif"}
              </div>
            </div>
          </div>

          <label htmlFor="smart-export-scope" style={{ display: "block", marginTop: 8 }}>
            <b>Lingkup ekspor</b>
          </label>
          <select
            id="smart-export-scope"
            data-testid="smart-export-scope"
            className="ni"
            value={scopeId}
            onChange={(e) => setExportScope(e.target.value)}
          >
            {scopeOpts.map((o) => (
              <option key={o.id} value={o.id}>{o.label}</option>
            ))}
          </select>
          {alasanPenahan && (
            <div data-testid="smart-export-penahan" role="alert" style={{ marginTop: 8 }}><b>{alasanPenahan}</b></div>
          )}

          {exportNotes.length > 0 && <div className="notice" role="status" data-testid="export-notes"><b>{exportNotes.length} catatan ekspor:</b> {exportNotes.slice(0, 5).join("; ")}{exportNotes.length > 5 ? " …" : ""}</div>}
          <div className="notice" style={{ borderColor: "#9ed0c9", background: "#eef8f6" }}>
            <b>Rantai Rumus Asli Microsoft Excel:</b>{" "}
            <code>HSD → AHSP RINCIAN → HARGA SATUAN → RAB → REKAP → TERBILANG</code> ·{" "}
            <code>BACKUP VOLUME → KUANTITAS RAB → JUMLAH HARGA</code>.{" "}
            Mengubah harga di sheet <b>HSD</b>, koefisien di <b>AHSP RINCIAN</b>, atau dimensi di <b>BACKUP VOLUME</b> langsung di Microsoft Excel akan menghitung ulang workbook otomatis tanpa membuka aplikasi Estimator.
          </div>

          <div className="two" style={{ minHeight: 340, border: "1px solid var(--line)" }}>
            <div className="two-a" style={{ padding: 6 }}>
              <div className="ptool" style={{ marginBottom: 4 }}>
                <b>Daftar Dokumen / Sheet ({selectedKinds.length}/{WORKBOOK_SHEET_CATALOG.length})</b>
                <span className="grow" />
                <button type="button" className="btn sm" onClick={() => setSelectedKinds(WORKBOOK_SHEET_CATALOG.map((x) => x.id))}>
                  Pilih Semua
                </button>
                <button type="button" className="btn sm" onClick={() => setSelectedKinds(["REKAP_PROYEK", "RAB_ALL"])}>
                  Ringkas
                </button>
              </div>
              <table className="tbl hover">
                <thead>
                  <tr>
                    <th style={{ width: 26 }}>✓</th>
                    <th>Dokumen</th>
                    <th>Nama Sheet Excel</th>
                    <th>Status</th>
                    <th style={{ width: 52 }}>Urutan</th>
                  </tr>
                </thead>
                <tbody>
                  {sheetOrder.map((kindId, idx) => {
                    const cat = WORKBOOK_SHEET_CATALOG.find((x) => x.id === kindId)!;
                    const checked = selectedKinds.includes(kindId);
                    const isHiddenAuto = depPreview.hidden.has(kindId);
                    const isVisibleAuto = depPreview.visible.has(kindId);
                    return (
                      <tr key={kindId}>
                        <td>
                          <input type="checkbox" checked={checked} onChange={() => toggleKind(kindId)} />
                        </td>
                        <td>
                          <b>{cat.defaultName}</b>
                          <div className="small muted">{cat.desc}</div>
                        </td>
                        <td>
                          <input
                            className="ni"
                            style={{ borderColor: "var(--line2)", background: "#fff" }}
                            placeholder={cat.defaultName}
                            value={sheetRenames[kindId] ?? ""}
                            onChange={(e) => setSheetRenames((prev) => ({ ...prev, [kindId]: e.target.value }))}
                          />
                        </td>
                        <td>
                          {isVisibleAuto ? (
                            <span className="chip ok">Tampil</span>
                          ) : isHiddenAuto ? (
                            <span className="chip warn" title="Disertakan tersembunyi agar rumus tidak #REF!">Hidden Dep.</span>
                          ) : (
                            <span className="muted small">Tidak ikut</span>
                          )}
                        </td>
                        <td>
                          <div style={{ display: "flex", gap: 2 }}>
                            <button type="button" className="xbtn" disabled={idx === 0} onClick={() => moveOrder(kindId, -1)} title="Naikkan urutan">
                              <ArrowUp />
                            </button>
                            <button type="button" className="xbtn" disabled={idx === sheetOrder.length - 1} onClick={() => moveOrder(kindId, 1)} title="Turunkan urutan">
                              <ArrowDown />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="two-b" style={{ padding: 8, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ padding: 8, background: "var(--panel2)", border: "1px solid var(--line2)", borderRadius: 2 }}>
                <div className="sub-h">Pengaturan Cetak Excel Tertanam</div>
                <p className="small muted" style={{ marginTop: 4 }}>
                  Kertas: <b>{effectiveSetup.paper}</b> ({dims.widthMm} × {dims.heightMm} mm · {effectiveSetup.orient}) · Margin Kiri/Kanan:{" "}
                  <b>{effectiveSetup.marginLeftMm}/{effectiveSetup.marginRightMm} mm</b> · Gutter: <b>{effectiveSetup.gutterMm} mm</b> · Skala:{" "}
                  <b>{effectiveSetup.scaleMode === "fit-width" ? "Fit 1 Halaman Lebar" : `${effectiveSetup.customScalePct}%`}</b> (diatur di tab Cetak &amp; PDF).
                </p>
              </div>

              <div style={{ marginTop: "auto", display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn primary"
                  style={{ height: 34, flex: 1, justifyContent: "center" }}
                  disabled={exportDisabled}
                  title={exportReason || "Unduh satu workbook Excel (.xlsx)"}
                  onClick={() => void handleRunSmartExcelExport()}
                >
                  <Download /> Unduh Single Workbook Excel (.xlsx) — {exportMode.toUpperCase()}
                </button>
              </div>
            </div>
          </div>
          {status && <div data-testid="smart-export-status" role="status" style={{ marginTop: 8 }}>{status}</div>}
        </div>
      ) : (
        <div className="two" style={{ flex: 1, minHeight: 0 }}>
          <div className="two-a" style={{ flex: "0 0 330px", padding: 8, display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="sub-h">1. Pilih Dokumen Proyek</div>
            <select
              className="ni"
              style={{ borderColor: "var(--line)", background: "#fff", height: 26 }}
              value={previewDoc}
              onChange={(e) => {
                setPreviewDoc(e.target.value as PrintDocId);
                setCurrentPage(1);
              }}
            >
              {PRINT_DOCS.map(([id, label]) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
            <select className="ni" data-testid="print-scope" aria-label="Cakupan dokumen" style={{ borderColor: "var(--line)", background: "#fff", height: 26 }} value={scopeId} onChange={(e) => { setExportScope(e.target.value); setCurrentPage(1); }}>
              {scopeOpts.map((o) => (
                <option key={o.id} value={o.id}>{o.label}</option>
              ))}
            </select>

            <div className="sub-h">2. Ukuran Kertas &amp; Orientasi</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 110px", gap: 4 }}>
              <select
                className="ni"
                data-testid="print-paper"
                style={{ borderColor: "var(--line)", background: "#fff" }}
                value={effectiveSetup.paper}
                onChange={(e) => setDraftSetup((s) => ({ ...s, paper: e.target.value }))}
              >
                {PAPER_SIZES.map((ps) => (
                  <option key={ps.id} value={ps.id}>{ps.label}</option>
                ))}
              </select>
              <select
                className="ni"
                style={{ borderColor: "var(--line)", background: "#fff" }}
                value={effectiveSetup.orient}
                onChange={(e) => setDraftSetup((s) => ({ ...s, orient: e.target.value as "portrait" | "landscape" }))}
              >
                <option value="portrait">Potret</option>
                <option value="landscape">Lanskap</option>
              </select>
            </div>
            {effectiveSetup.paper === "CUSTOM" && (
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <span className="small muted">Lebar (mm):</span>
                <input
                  type="number"
                  className="ni num"
                  style={{ width: 68, borderColor: "var(--line)", background: "#fff" }}
                  value={effectiveSetup.widthMm ?? 210}
                  onChange={(e) => setDraftSetup((s) => ({ ...s, widthMm: Number(e.target.value) || 210 }))}
                />
                <span className="small muted">Tinggi (mm):</span>
                <input
                  type="number"
                  className="ni num"
                  style={{ width: 68, borderColor: "var(--line)", background: "#fff" }}
                  value={effectiveSetup.heightMm ?? 297}
                  onChange={(e) => setDraftSetup((s) => ({ ...s, heightMm: Number(e.target.value) || 297 }))}
                />
              </div>
            )}

            <div className="sub-h">3. Preset Margin &amp; Penjilidan Buku (mm)</div>
            <select
              className="ni"
              style={{ borderColor: "var(--line)", background: "#fff" }}
              value={effectiveSetup.presetName ?? "standard"}
              onChange={(e) => {
                const pr = MARGIN_PRESETS.find((x) => x.id === e.target.value);
                if (pr) setDraftSetup((s) => ({ ...s, ...pr.patch }));
              }}
            >
              {MARGIN_PRESETS.map((mp) => (
                <option key={mp.id} value={mp.id}>{mp.name}</option>
              ))}
            </select>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
              {(
                [
                  ["marginTopMm", "Atas (mm)"],
                  ["marginBottomMm", "Bawah (mm)"],
                  ["marginLeftMm", effectiveSetup.mirrorMargins ? "Dalam / Inside (mm)" : "Kiri (mm)"],
                  ["marginRightMm", effectiveSetup.mirrorMargins ? "Luar / Outside (mm)" : "Kanan (mm)"],
                  ["headerMm", "Header (mm)"],
                  ["footerMm", "Footer (mm)"],
                  ["gutterMm", "Gutter Jilid (mm)"],
                ] as const
              ).map(([k, lbl]) => (
                <label key={k} className="small" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4 }}>
                  <span className="muted">{lbl}</span>
                  <input
                    type="number"
                    className="ni num"
                    style={{ width: 58, borderColor: "var(--line)", background: "#fff" }}
                    value={effectiveSetup[k]}
                    onChange={(e) => setDraftSetup((s) => ({ ...s, [k]: Math.max(0, Number(e.target.value) || 0) }))}
                  />
                </label>
              ))}
              <label className="small" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4 }}>
                <span className="muted">Posisi Jilid</span>
                <select
                  className="ni"
                  style={{ width: 72, borderColor: "var(--line)", background: "#fff" }}
                  value={effectiveSetup.bindingSide}
                  onChange={(e) => setDraftSetup((s) => ({ ...s, bindingSide: e.target.value as BindingSide }))}
                >
                  <option value="left">Kiri</option>
                  <option value="right">Kanan</option>
                  <option value="top">Atas</option>
                </select>
              </label>
            </div>
            <label className="chk small">
              <input
                type="checkbox"
                checked={effectiveSetup.mirrorMargins}
                onChange={(e) => setDraftSetup((s) => ({ ...s, mirrorMargins: e.target.checked }))}
              />
              Margin Bolak-Balik (Mirrored Ganjil–Genap)
            </label>

            <div className="sub-h">4. Manajemen Kop Dokumen &amp; Header Tabel</div>
            <label className="small" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <span className="muted">Mode Kop Utama (Logo, Judul, Info Proyek)</span>
              <select
                className="ni"
                style={{ borderColor: "var(--line)", background: "#fff" }}
                value={effectiveSetup.docHeaderMode}
                onChange={(e) => setDraftSetup((s) => ({ ...s, docHeaderMode: e.target.value as PrintHeaderMode }))}
              >
                <option value="first-page">Halaman Pertama Saja (Standar Profesional)</option>
                <option value="every-page">Ulangi Setiap Halaman</option>
                <option value="custom-pages">Halaman Tertentu (mis. 1,3-5)</option>
                <option value="disabled">Nonaktifkan Kop Utama</option>
              </select>
            </label>
            {effectiveSetup.docHeaderMode === "custom-pages" && (
              <input
                className="ni"
                style={{ borderColor: "var(--line)", background: "#fff" }}
                placeholder="Contoh: 1,3,5-7"
                value={effectiveSetup.customHeaderPages ?? "1"}
                onChange={(e) => setDraftSetup((s) => ({ ...s, customHeaderPages: e.target.value }))}
              />
            )}
            <label className="chk small">
              <input
                type="checkbox"
                checked={effectiveSetup.repeatTableHeader}
                onChange={(e) => setDraftSetup((s) => ({ ...s, repeatTableHeader: e.target.checked }))}
              />
              Ulangi Header Kolom Tabel di tiap halaman
            </label>
            <label className="chk small">
              <input
                type="checkbox"
                checked={effectiveSetup.signatureLastPageOnly}
                onChange={(e) => setDraftSetup((s) => ({ ...s, signatureLastPageOnly: e.target.checked }))}
              />
              Blok Tanda Tangan hanya di halaman akhir
            </label>
            <label className="chk small">
              <input
                type="checkbox"
                checked={effectiveSetup.showPageNumbers}
                onChange={(e) => setDraftSetup((s) => ({ ...s, showPageNumbers: e.target.checked }))}
              />
              Tampilkan Nomor Halaman &amp; Footer
            </label>

            <div className="sub-h">5. Skala Cetak &amp; Penerapan</div>
            <div style={{ display: "flex", gap: 4 }}>
              <select
                className="ni"
                style={{ flex: 1, borderColor: "var(--line)", background: "#fff" }}
                value={effectiveSetup.scaleMode}
                onChange={(e) => setDraftSetup((s) => ({ ...s, scaleMode: e.target.value as PrintScaleMode }))}
              >
                <option value="fit-width">Fit to Width (1 Halaman Lebar)</option>
                <option value="actual">Ukuran Aktual (100%)</option>
                <option value="custom">Skala Kustom (%)</option>
              </select>
              {effectiveSetup.scaleMode === "custom" && (
                <input
                  type="number"
                  className="ni num"
                  style={{ width: 62, borderColor: "var(--line)", background: "#fff" }}
                  value={effectiveSetup.customScalePct}
                  onChange={(e) => setDraftSetup((s) => ({ ...s, customScalePct: Math.max(40, Math.min(160, Number(e.target.value) || 100)) }))}
                />
              )}
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              Pengaturan di atas adalah draf sesi studio (pratinjau, PDF, dan kertas tertanam XLSX langsung mengikuti). Penyimpanan permanen printSettings per proyek menunggu integrasi skema oleh integrator.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
              <button type="button" className="btn sm primary" disabled={!printableModel || !!alasanPenahan} title={alasanPenahan || "Unduh PDF dokumen terpilih"} onClick={() => void handleDownloadBookPdf()}>
                <FileText /> Unduh PDF Dokumen
              </button>
              <button type="button" className="btn sm" disabled={!!alasanPenahan || refs.length === 0} title={alasanPenahan || "Unduh PDF gabungan multi-RAB dengan daftar isi"} onClick={() => void handleDownloadMultiPdf()}>
                <FileText /> PDF Gabungan Multi-RAB
              </button>
            </div>
          </div>

          <div className="two-b" style={{ display: "flex", flexDirection: "column", background: "#d4dce4" }}>
            <div className="ptool wrap" style={{ background: "#f7f8fa" }}>
              <div className="seg">
                <button className={cls(viewMode === "single" && "on")} onClick={() => setViewMode("single")}>1 Halaman</button>
                <button className={cls(viewMode === "multi" && "on")} onClick={() => setViewMode("multi")}>Semua Halaman</button>
                <button className={cls(viewMode === "facing" && "on")} onClick={() => setViewMode("facing")}>Buku Berhadapan</button>
              </div>
              <label className="chk small">
                <input type="checkbox" checked={showMarginGuides} onChange={(e) => setShowMarginGuides(e.target.checked)} />
                Garis Margin &amp; Area Jilid
              </label>
              <span className="sep" />
              <button type="button" className="tbtn" onClick={() => setPreviewZoom((z) => Math.max(0.45, Math.round((z - 0.1) * 100) / 100))}>
                <ZoomOut />
              </button>
              <span className="small b">{Math.round(previewZoom * 100)}%</span>
              <button type="button" className="tbtn" onClick={() => setPreviewZoom((z) => Math.min(1.4, Math.round((z + 0.1) * 100) / 100))}>
                <ZoomIn />
              </button>
              <span className="sep" />
              <span className="chip ok">
                <Eye /> {totalPages} halaman · {effectiveSetup.paper} ({dims.widthMm}×{dims.heightMm} mm)
              </span>
              {viewMode === "single" && (
                <>
                  <button type="button" className="btn sm" disabled={clampedPage <= 1} onClick={() => setCurrentPage((n) => Math.max(1, n - 1))}>
                    ‹
                  </button>
                  <span className="small">Hal {clampedPage}/{totalPages}</span>
                  <button type="button" className="btn sm" disabled={clampedPage >= totalPages} onClick={() => setCurrentPage((n) => Math.min(totalPages, n + 1))}>
                    ›
                  </button>
                </>
              )}
              <span className="grow" />
              <button type="button" className="btn sm primary" disabled={!printableModel || !!alasanPenahan} title={alasanPenahan || "Unduh PDF Penjilidan"} onClick={() => void handleDownloadBookPdf()}>
                <FileText /> Unduh PDF Penjilidan
              </button>
              <button type="button" className="btn sm" disabled={!printableModel || !!alasanPenahan} title={alasanPenahan || "Cetak PDF dokumen terpilih"} onClick={() => printableModel && printPdfBytes(buildBookbindingPdfBytes(printableModel, effectiveSetup).bytes)}>
                <Printer /> Cetak
              </button>
            </div>

            <div
              className="pan-body"
              style={{
                padding: 18,
                display: "flex",
                flexDirection: viewMode === "facing" ? "row" : "column",
                flexWrap: viewMode === "facing" ? "wrap" : "nowrap",
                alignItems: viewMode === "facing" ? "flex-start" : "center",
                justifyContent: "center",
                gap: viewMode === "facing" ? 16 : 20,
              }}
            >
              {(viewMode === "single" ? paginatedPages.slice(clampedPage - 1, clampedPage) : paginatedPages.slice(0, shownPages)).map((d) => <PageSvg key={d.page.pageNumber} d={d} zoom={previewZoom} guides={showMarginGuides} />)}
              {viewMode !== "single" && paginatedPages.length > shownPages && <button type="button" className="btn" onClick={() => setShownPages((n) => n + 20)}>Tampilkan 20 halaman berikutnya ({paginatedPages.length - shownPages} lagi)</button>}
            </div>
            {status && <div data-testid="smart-export-status" role="status" style={{ marginTop: 8 }}>{status}</div>}
          </div>
        </div>
      )}
    </div>
  );
}
