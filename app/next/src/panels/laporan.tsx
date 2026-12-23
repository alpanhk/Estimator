"use client";
// Pelaporan: pratinjau cetak, parameter laporan, dan dokumen Bantuan.
import { useEffect, useMemo } from "react";
import { Download, Printer } from "lucide-react";
import { cls } from "@/core/cls";
import { fmt, rp, terbilang } from "@/core/format";
import { usePersistScroll } from "@/core/store";
import { useVersionedSummary } from "@/adapters/compute";
import { activities, resourceNeeds } from "@/domain/compute";
import { REPORT_BUILDERS, REPORT60_META, ctxOf60, reportIdOf, reportKeyOf } from "@/domain/reports";
import { backupVolumeWith, rekapVolumeWith } from "@/domain/reports/g1";
import { cellVal, type Cell, type Column, type ReportDoc } from "@/domain/reports/contract";
import type { Project } from "@/domain/types";
import { VOLUME_DOC_COLUMNS } from "@/domain/volumeP7";
import type { VolumeDocMode, VolumeDocOptions } from "@/domain/volumeP7";
import { bbsLength, bbsTotal, bbsWeight, cashFlow, criticalPath, fmtDate, weekDate } from "@/domain/integration";
import { resolveScheduleScope } from "@/domain/multiO7";
import { validateFinal } from "@/domain/volumeP9";
import { sheetViews } from "@/domain/volumeP1";
import { exportBlockerSummary, exportReadiness } from "@/domain/revisionGuard";
import {
  buildReportSnapshot,
  reportFigures,
  scopeOptions,
  REPORT_DOCUMENT_LABELS,
  type ReportFigures,
  type SnapshotResourceLine,
  type ValidatedReportSnapshot,
} from "@/domain/multiO6model";
import { COMMANDS, runCmd } from "@/registry/commands";
import { PANELS } from "@/registry/meta";
import { openPanel } from "@/state/layout";
import { useComputed, useProject } from "@/state/project";
import { useUi } from "@/state/ui";
import { AdendumInputs } from "./AdendumInputs";
import { AlatSmkkInputs } from "./AlatSmkkInputs";
import { SimTag, type PanelProps } from "./common";
import { EvmReportView } from "./EvmReport";
import { clampPrintScalePct, paperDimsMm, PRINT_MARGIN_PRESETS, printMarginsForPreset, reportFooterText, type PrintMarginPresetId } from "./exportFiles";
import { HarianInputs } from "./HarianInputs";
import { ScheduleScopeSelect, SCHEDULE_SCOPE_DEFAULT, SCHEDULE_SCOPE_KEY } from "./scheduleScope";

/** Daftar pemilih Laporan yang sama, kini 60 ID terikat Dokumen60 (kunci lama dipertahankan pada 8 jenis lama). */
const TYPES: [string, string, string][] = REPORT60_META.map((m) => [reportKeyOf(m.id), m.title, `${m.id} · ${m.phase}`]);

const fmtCell60 = (cell: Cell, kind?: Column["kind"]): string => {
  const v = cellVal(cell);
  if (v === null) return "—";
  if (typeof v !== "number") return String(v);
  if (kind === "pct") return `${fmt(v, 2)}%`;
  if (kind === "money" || kind === "num") return fmt(v, 2);
  return String(v);
};

/**
 * M5.3 — preset perusahaan (margin SONNET/OPUS MARGIN_PRESETS): standar 20/20/20/20,
 * profesional L30, jilid 35/20/25/20, buku-dua-sisi sama + mirror (halaman berhadapan).
 * Sumber tunggal PRINT_MARGIN_PRESETS di exportFiles dipakai pratinjau ini DAN jalur
 * cetak/PDF bersama (commands.reportPaperOpts -> printDoc/printPdf), agar preset,
 * cermin, skala, batas manual, dan nomor halaman tidak berbeda antarjalur.
 */
const PRINT_PRESETS_PERUSAHAAN = PRINT_MARGIN_PRESETS;
type PrintPresetId = PrintMarginPresetId;
const printPresetOf = (raw: unknown) => printMarginsForPreset(raw);
/** Batas manual: nomor baris 1-based per tabel ("5, 12"), tak sah/duplikat dibuang. */
const parseManualBreaks = (raw: unknown): number[] => {
  const out: number[] = [];
  for (const part of String(raw ?? "").split(/[,\s;]+/)) {
    const n = Number(part);
    if (Number.isInteger(n) && n >= 1 && !out.includes(n)) out.push(n);
  }
  return out.sort((a, b) => a - b);
};
const parseOrientByDoc = (raw: unknown): Record<string, string> => {
  try {
    const v = JSON.parse(String(raw ?? "{}")) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, val] of Object.entries(v ?? {})) if (val === "portrait" || val === "landscape") out[k] = val;
    return out;
  } catch { return {}; }
};

/** Render generik dokumen builder 60 (seksi tabel + penahan final + jejak sumber + tanda tangan dari data proyek). */
function Report60View({ doc, p, revisionLabel, manualBreaks }: { doc: ReportDoc; p: Project; revisionLabel?: string; manualBreaks?: readonly number[] }) {
  const manualSet = new Set(manualBreaks ?? []);
  return (
    <>
      {doc.blockers.length > 0 && (
        <div className="notice bad" data-report-blocked role="alert">
          Final ditahan — {doc.blockers.join(" ")}
        </div>
      )}
      {/* M5.3: kop MILIK halaman pertama dokumen ini saja — blok mandiri SEBELUM tabel.
          Kop TIDAK lagi di dalam <thead>: thead diulang CSS cetak (table-header-group)
          sebagai kepala tabel independen, kop mandiri mengalir sekali di halaman pertama. */}
      <KopContent title={doc.title} p={p} revisionLabel={revisionLabel} />
      {doc.sections.map((sec, si) => (
        <div className="blk" key={si}>
          {sec.title && <h3>{sec.title}</h3>}
          {sec.note && <p className="muted">{sec.note}</p>}
          <table>
            <thead>
              <tr>
                {sec.columns.map((col, ci) => (
                  <th key={ci} className={col.kind && col.kind !== "text" ? "num" : undefined} style={col.width ? { width: col.width } : undefined}>
                    {col.label}
                    {col.unit ? ` (${col.unit})` : ""}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sec.rows.map((r, ri) => (
                <tr key={ri} style={manualSet.has(ri + 1) && ri > 0 ? { breakBefore: "page" } : undefined}>
                  {r.map((cell, ci) => (
                    <td key={ci} className={sec.columns[ci]?.kind && sec.columns[ci]?.kind !== "text" ? "num" : undefined}>
                      {fmtCell60(cell, sec.columns[ci]?.kind)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {sec.foot && sec.foot.length > 0 && (
              <tfoot>
                {sec.foot.map((r, ri) => (
                  <tr key={ri}>
                    {r.map((cell, ci) => (
                      <td key={ci} className={sec.columns[ci]?.kind && sec.columns[ci]?.kind !== "text" ? "num" : undefined}>
                        {fmtCell60(cell, sec.columns[ci]?.kind)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tfoot>
            )}
          </table>
        </div>
      ))}
      {doc.terbilang != null && (
        <p>
          <b>Terbilang:</b> {terbilang(doc.terbilang)}
        </p>
      )}
      {/* U11: jejak teknis adalah lampiran audit terpisah (tertutup; tidak ikut alur laporan klien). */}
      <details className="audit-lampiran">
        <summary>Lampiran audit — jejak sumber perhitungan</summary>
        {doc.traces.map((t, i) => (
          <p key={i} className="muted">
            {t}
          </p>
        ))}
      </details>
      {doc.signRole && (
        <p data-print-signature="last" style={{ breakInside: "avoid" }}>
          {doc.signRole},
          <br />
          <br />
          <br />
          {p.info.pemilik || "—"}
        </p>
      )}
    </>
  );
}

/** Kop laporan: blok mandiri sebelum tabel (halaman pertama tiap dokumen, M5.3). */
function KopContent({ title, p, revisionLabel }: { title: string; p: Project; revisionLabel?: string }) {
  return (
    <div className="kop" data-print-kop="first-page" style={{ breakAfter: "avoid" }}>
      <div>
        <h1>{title.toUpperCase()}</h1>
        <h2>{p.info.name}</h2>
      </div>
      <div className="meta">
        Lokasi: {p.info.lokasi || "—"}
        <br />
        Tahun anggaran: {p.info.tahun}
        <br />
        Sumber harga: {p.info.sumberHarga}
        {p.info.pemilik && (
          <>
            <br />
            Pemilik / pengguna jasa: {p.info.pemilik}
          </>
        )}
        {p.info.acuan && (
          <>
            <br />
            Acuan: {p.info.acuan}
          </>
        )}
        {revisionLabel && (
          <>
            <br />
            Revisi laporan (snapshot): {revisionLabel}
          </>
        )}
      </div>
    </div>
  );
}

/* M5.3: Kop TIDAK lagi sebagai baris <thead> (dulu berulang tiap halaman cetak karena
 * table-header-group). Semua cabang kini memakai <KopContent> mandiri sebelum tabel;
 * yang berulang tiap halaman hanya baris kepala tabel <th> di <thead> (independen). */

/**
 * M5.1: dokumen-dokumen uang yang pada proyek multi-RAB dibaca dari SATU
 * snapshot revisi tervalidasi (buildReportSnapshot/reportFigures), bukan dari
 * builder computed sheet aktif. Pada proyek tunggal jalur builder lama tetap
 * dipakai — untuk sheet tunggal itu totals kanonisnya adalah objek yang sama
 * dengan sheet snapshot.
 */
const SNAPSHOT_DOC_IDS = new Set(["01", "02", "04", "05", "06", "07", "08", "09", "11", "15", "16", "17", "23"]);

/** Strip cakupan+revisi snapshot: tampil di semua jenis laporan pada proyek multi maupun tunggal. */
function SnapshotStrip({ snapshot }: { snapshot: ValidatedReportSnapshot }) {
  const docs = (keys: readonly string[]) => keys.map((k) => REPORT_DOCUMENT_LABELS[k as keyof typeof REPORT_DOCUMENT_LABELS] ?? k).join(", ");
  return (
    <div className="notice" data-report-snapshot>
      <b>Snapshot laporan:</b> revisi <span data-snapshot-revision>{snapshot.revisionId}</span> · cakupan{" "}
      <span data-snapshot-scope>{snapshot.scopeLabel}</span> · sheet terhitung {snapshot.summary.counted}/{snapshot.summary.sheets} · total resmi{" "}
      {snapshot.ready ? `Rp ${rp(snapshot.summary.totalResmi)}` : "ditahan"} · terbilang:{" "}
      {snapshot.terbilangAmount !== null ? terbilang(snapshot.terbilangAmount) : "ditahan (snapshot belum siap final)"}
      {snapshot.blockers.map((b, i) => (
        <div key={`b${i}`} className="bad" role="alert" data-snapshot-blocker>
          Galat dalam cakupan — {b.location} ({b.sheet}): {b.reason} Dokumen terdampak: {docs(b.affectedDocuments)}.
        </div>
      ))}
      {snapshot.otherErrors.map((b, i) => (
        <div key={`o${i}`} data-snapshot-other-error>
          Galat di RAB lain di luar cakupan — {b.location} ({b.sheet}): {b.reason} Dokumen terdampak bila RAB ini masuk cakupan: {docs(b.potentialDocuments)}.
        </div>
      ))}
    </div>
  );
}

function SnapshotResourceTable({ title, lines, manualBreaks }: { title: string; lines: SnapshotResourceLine[]; manualBreaks?: readonly number[] }) {
  const manualSet = new Set(manualBreaks ?? []);
  return (
    <table>
      <thead>
        <tr><th>{title}</th><th>Kode</th><th>Sat</th><th className="num">Kebutuhan</th><th className="num">Harga (Rp)</th><th className="num">Jumlah (Rp)</th><th>Sheet</th></tr>
      </thead>
      <tbody>
        {lines.map((l, ri) => (
          <tr key={l.key} style={manualSet.has(ri + 1) && ri > 0 ? { breakBefore: "page" } : undefined}>
            <td>{l.name}</td><td>{l.code}</td><td>{l.unit}</td>
            <td className="num">{fmt(l.qty, 2)}</td><td className="num">{fmt(l.unitPrice, 0)}</td><td className="num">{fmt(l.amount, 2)}</td>
            <td>{l.sheets.join(", ")}</td>
          </tr>
        ))}
        {lines.length === 0 && <tr><td colSpan={7}>Tidak ada baris pada snapshot revisi ini.</td></tr>}
      </tbody>
    </table>
  );
}

/** Dokumen snapshot M5.1: semua angka disalin dari ReportFigures (snapshot yang sama). */
function SnapshotDocView({ effId, title, p, snapshot, figures, manualBreaks }: { effId: string; title: string; p: Project; snapshot: ValidatedReportSnapshot; figures: ReportFigures; manualBreaks?: readonly number[] }) {
  const revisionLabel = `${snapshot.revisionId} · ${snapshot.scopeLabel}`;
  const kop = <KopContent title={title} p={p} revisionLabel={revisionLabel} />;
  const terbilangLine = snapshot.terbilangAmount !== null ? (
    <p><b>Terbilang:</b> {terbilang(snapshot.terbilangAmount)} (total resmi snapshot {snapshot.revisionId})</p>
  ) : null;
  if (effId === "01") {
    return (
      <>
        {kop}
        {figures.rabSheets.map((s) => (
          <div className="blk" key={s.nodeId ?? s.sheet}>
            <h3>{s.location}</h3>
            <table>
              <thead><tr><th>Pekerjaan</th><th>AHSP</th><th>Sat</th><th className="num">Volume</th><th className="num">Harga satuan teralokasi markup proyek kanonis (Rp)</th><th className="num">Jumlah teralokasi markup proyek kanonis (Rp)</th></tr></thead>
              <tbody>
                {s.rows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.name}</td><td>{r.analysis}</td><td>{r.unit}</td>
                    <td className="num">{r.qty === null ? "—" : fmt(r.qty, 2)}</td>
                    <td className="num">{r.hsp === null ? "—" : fmt(r.hsp, 0)}</td>
                    <td className="num">{r.amount === null ? "—" : fmt(r.amount, 2)}</td>
                  </tr>
                ))}
              </tbody>
              {s.summary && (
                <tfoot>
                  <tr><td colSpan={5}>Subtotal pra-markup (direct kanonis, sebelum alokasi markup proyek)</td><td className="num">{rp(s.summary.direct)}</td></tr>
                  <tr><td colSpan={5}>Markup overhead/profit proyek teralokasi per baris</td><td className="num">{rp(s.summary.markupAmount)}</td></tr>
                  <tr><td colSpan={5}>Dasar sebelum pajak (A) — jumlah baris teralokasi markup proyek</td><td className="num">{rp(s.summary.dasar)}</td></tr>
                  <tr><td colSpan={5}>PPN</td><td className="num">{rp(s.summary.ppn)}</td></tr>
                  <tr><td colSpan={5}>Pembulatan</td><td className="num">{rp(s.summary.pembulatan)}</td></tr>
                  <tr><td colSpan={5}>Total resmi sheet ini</td><td className="num">{rp(s.summary.totalResmi)}</td></tr>
                </tfoot>
              )}
            </table>
          </div>
        ))}
        {terbilangLine}
      </>
    );
  }
  if (effId === "02") {
    return (
      <>
        {kop}
        <table>
          <thead><tr><th>Rekap snapshot {snapshot.revisionId}</th><th className="num">Nilai (Rp)</th></tr></thead>
          <tbody>
            <tr><td>Dasar sebelum pajak (A)</td><td className="num">{rp(figures.rekap.dasar)}</td></tr>
            <tr><td>PPN</td><td className="num">{rp(figures.rekap.ppn)}</td></tr>
            <tr><td>Total sebelum pembulatan</td><td className="num">{rp(figures.rekap.basis)}</td></tr>
            <tr><td>Pembulatan</td><td className="num">{rp(figures.rekap.pembulatan)}</td></tr>
            <tr><td><b>Total resmi (bulat)</b></td><td className="num"><b>{rp(figures.rekap.totalResmi)}</b></td></tr>
            <tr><td>RAP (biaya langsung kanonis)</td><td className="num">{rp(figures.rekap.rap)}</td></tr>
          </tbody>
        </table>
        <table>
          <thead><tr><th>Sheet penyusun</th><th className="num">Dasar (Rp)</th><th className="num">PPN (Rp)</th><th className="num">Total resmi (Rp)</th></tr></thead>
          <tbody>
            {figures.rabSheets.map((s) => (
              <tr key={s.nodeId ?? s.sheet}><td>{s.location}</td>
                <td className="num">{s.summary ? rp(s.summary.dasar) : "—"}</td>
                <td className="num">{s.summary ? rp(s.summary.ppn) : "—"}</td>
                <td className="num">{s.summary ? rp(s.summary.totalResmi) : "—"}</td></tr>
            ))}
          </tbody>
        </table>
        {terbilangLine}
      </>
    );
  }
  if (effId === "08") {
    return (
      <>
        {kop}
        <table>
          <thead><tr><th>Lokasi</th><th>Pekerjaan</th><th className="num">Qty rincian</th><th>Keterangan rincian</th></tr></thead>
          <tbody>
            {figures.backupRows.map((r, i) => (
              <tr key={i}><td>{r.location}</td><td>{r.itemName}</td><td className="num">{fmt(r.qty, 2)}</td><td>{r.note}</td></tr>
            ))}
            {figures.backupRows.length === 0 && <tr><td colSpan={4}>Tidak ada rincian volume pada snapshot revisi ini.</td></tr>}
          </tbody>
        </table>
        {terbilangLine}
      </>
    );
  }
  if (effId === "09") {
    return (
      <>
        {kop}
        <table>
          <thead><tr><th>Satuan</th><th className="num">Volume total snapshot</th></tr></thead>
          <tbody>
            {figures.rekapVolume.map((r) => (
              <tr key={r.unit}><td>{r.unit}</td><td className="num">{fmt(r.qty, 2)}</td></tr>
            ))}
          </tbody>
        </table>
        {terbilangLine}
      </>
    );
  }
  if (effId === "04") {
    return (
      <>
        {kop}
        <table>
          <thead><tr><th>Kode AHSP</th><th>Analisa</th><th>Sat</th><th className="num">Harga satuan dasar (Rp)</th><th className="num">Volume</th><th className="num">Jumlah (Rp)</th><th>Sheet</th></tr></thead>
          <tbody>
            {figures.ahsp.lines.map((l) => (
              <tr key={l.key}><td>{l.code}</td><td>{l.name}</td><td>{l.unit}</td>
                <td className="num">{fmt(l.price, 0)}</td><td className="num">{fmt(l.qty, 2)}</td><td className="num">{fmt(l.amount, 2)}</td><td>{l.sheets.join(", ")}</td></tr>
            ))}
          </tbody>
        </table>
        {terbilangLine}
      </>
    );
  }
  if (effId === "05" || effId === "15") return <>{kop}<SnapshotResourceTable title={effId === "05" ? "Daftar harga upah (HSD terpakai)" : "Kebutuhan material"} lines={effId === "05" ? figures.tenaga : figures.material} manualBreaks={manualBreaks} />{terbilangLine}</>;
  if (effId === "16") return <>{kop}<SnapshotResourceTable title="Kebutuhan tenaga kerja" lines={figures.tenaga} manualBreaks={manualBreaks} />{terbilangLine}</>;
  if (effId === "06") return <>{kop}<SnapshotResourceTable title="Daftar harga bahan (HSD terpakai)" lines={figures.material} manualBreaks={manualBreaks} />{terbilangLine}</>;
  if (effId === "07" || effId === "17") return <>{kop}<SnapshotResourceTable title={effId === "07" ? "Daftar harga alat (HSD terpakai)" : "Kebutuhan peralatan"} lines={figures.alat} manualBreaks={manualBreaks} />{terbilangLine}</>;
  if (effId === "23") {
    return (
      <>
        {kop}
        <table>
          <thead><tr><th>Lokasi / Sheet</th><th className="num">RAP — biaya langsung kanonis (Rp)</th><th className="num">Jumlah sebelum pajak (Rp)</th><th className="num">Total resmi (Rp)</th></tr></thead>
          <tbody>
            {figures.rapSheets.map((s) => (
              <tr key={s.nodeId ?? s.sheet}><td>{s.location}</td>
                <td className="num">{s.rap === null ? "—" : rp(s.rap)}</td>
                <td className="num">{s.dasar === null ? "—" : rp(s.dasar)}</td>
                <td className="num">{s.totalResmi === null ? "—" : rp(s.totalResmi)}</td></tr>
            ))}
          </tbody>
          <tfoot><tr><td>Total RAP snapshot</td><td className="num">{rp(figures.rekap.rap)}</td><td className="num">{rp(figures.rekap.dasar)}</td><td className="num">{rp(figures.rekap.totalResmi)}</td></tr></tfoot>
        </table>
        {terbilangLine}
      </>
    );
  }
  if (effId === "11") {
    return (
      <>
        {kop}
        {!figures.k3.adaData ? (
          <p className="notice bad" role="alert">Rincian K3/SMKK ditahan — belum ada komponen biaya SMKK pada sheet dalam cakupan snapshot {snapshot.revisionId}; laporan tidak mengarang angka.</p>
        ) : (
          <>
            <table>
              <thead><tr><th>Lokasi</th><th>Kategori</th><th>Uraian</th><th>Sat</th><th className="num">Koefisien</th><th className="num">Harga (Rp)</th><th className="num">Jumlah (Rp)</th></tr></thead>
              <tbody>
                {figures.k3.perSheet.flatMap((s) => s.rows.map((r, i) => (
                  <tr key={`${s.sheet}-${i}`}><td>{s.location}</td><td>{r.kategori}</td><td>{r.uraian}</td><td>{r.satuan}</td>
                    <td className="num">{r.koefisien ?? "—"}</td><td className="num">{r.harga ?? "—"}</td><td className="num">{r.jumlah ?? "—"}</td></tr>
                )))}
              </tbody>
              <tfoot><tr><td colSpan={6}>Total K3/SMKK snapshot</td><td className="num">{figures.k3.totalK3 === null ? "ditahan (ada baris tak lengkap)" : rp(figures.k3.totalK3)}</td></tr></tfoot>
            </table>
          </>
        )}
        {terbilangLine}
      </>
    );
  }
  return <>{kop}{terbilangLine}</>;
}

export function LaporanDoc(_: PanelProps) {
  const p = useProject();
  const c = useComputed();
  const [type] = useUi("lap.type", "rab");
  const [snapScopeSetting] = useUi("lap.snapshot.scope", "semua");
  const [scheduleScope] = useUi<string>(SCHEDULE_SCOPE_KEY, SCHEDULE_SCOPE_DEFAULT);
  // Setelan pratinjau cetak dokumen volume 08/09 (terpisah dari susunan kolom tampilan grid).
  const [volMode] = useUi("lap.volmode", "konvensional");
  const [volScope] = useUi("lap.volscope", "aktif");
  const [volGrid] = useUi("lap.volgrid", true);
  const [volFloor] = useUi("lap.volfloor", true);
  const [volDrawing] = useUi("lap.voldrawing", true);
  const [volFormula] = useUi("lap.volformula", false);
  const [volSource] = useUi("lap.volsource", false);
  const [volHideCols] = useUi("lap.volcolumns.hidden", "");
  // M5.3: setelan cetak buku — kertas/orientasi yang sama yang dibaca commands
  // (lap.paper/lap.orient/lap.paperW/lap.paperH) kini dipakai pratinjau ini juga,
  // ditambah orientasi per dokumen, preset perusahaan, berhadapan, skala, batas
  // manual, dan nomor halaman.
  const [printPaper] = useUi("lap.paper", "A4");
  const [printOrientGlobal, setPaperOrientGlobal] = useUi("lap.orient", "portrait");
  const [printPaperW] = useUi("lap.paperW", 210);
  const [printPaperH] = useUi("lap.paperH", 297);
  const [orientByDocRaw] = useUi("lap.orientByDoc", "{}");
  const [printPresetRaw] = useUi("lap.printPreset", "standar");
  const [facingPages] = useUi("lap.facingPages", false);
  const [printScaleRaw] = useUi("lap.printScalePct", 100);
  const [showPageNumbers] = useUi("lap.showPageNumbers", true);
  const [manualBreaksRaw] = useUi("lap.manualBreaks", "");
  const ref = usePersistScroll(`lap:${type}`);
  const ver = useVersionedSummary(p);
  const volumeBlocked = useMemo(() => p ? validateFinal(p).blocked : true, [p]);
  // M5.1: SATU snapshot revisi tervalidasi untuk laporan ini. Dokumen volume
  // 08/09 mengikuti lingkup sheet aktif/semua yang sudah ada; dokumen lain
  // mengikuti pemilih cakupan snapshot. Angka per laporan diturunkan dari
  // snapshot ini saja (reportFigures), tanpa hitung ulang divergen.
  const snapshot = useMemo(() => {
    if (!p) return null;
    const id = reportIdOf(type);
    const scope = id === "08" || id === "09"
      ? volScope === "semua" ? "semua" : p.multiRab ? `rab:${p.multiRab.activeId}` : "semua"
      : snapScopeSetting;
    return buildReportSnapshot(p, scope);
  }, [p, type, volScope, snapScopeSetting]);
  const figures = useMemo(() => (snapshot ? reportFigures(snapshot) : null), [snapshot]);
  // Orientasi efektif dokumen aktif: override per-dokumen (lap.orientByDoc[type])
  // didahulukan atas global lap.orient. Dicerminkan kembali ke lap.orient global
  // agar jalur Cetak/PDF lama (commands membaca hanya lap.orient) mengikuti
  // dokumen yang sedang dilihat, bukan dokumen terakhir yang diubah orientasinya.
  const effPrintOrient = useMemo(() => {
    const byDoc = parseOrientByDoc(orientByDocRaw);
    const v = byDoc[type] ?? byDoc[reportIdOf(type)] ?? String(printOrientGlobal);
    return v === "landscape" ? "landscape" : "portrait";
  }, [orientByDocRaw, type, printOrientGlobal]);
  useEffect(() => {
    if (effPrintOrient !== printOrientGlobal) setPaperOrientGlobal(effPrintOrient);
  }, [effPrintOrient, printOrientGlobal, setPaperOrientGlobal]);
  const printPreset = printPresetOf(printPresetRaw);
  const printScalePct = clampPrintScalePct(printScaleRaw);
  const printManualBreaks = useMemo(() => parseManualBreaks(manualBreaksRaw), [manualBreaksRaw]);
  if (!p || !c) return null;
  const effId = reportIdOf(type);
  const title = type === "need" ? "Kebutuhan Sumber Daya" : (REPORT60_META.find((m) => m.id === effId)?.title ?? "");
  const sum = ver.status === "ok" ? ver.summary : null;
  const verMsg = ver.status === "rejected" || ver.status === "unavailable" || ver.status === "error" ? ver.message : "";
  const canonById = ver.status === "ok" ? new Map(ver.response.rows.map((r) => [r.id, r])) : null;
  const ppn = sum?.pajak ?? 0;
  const finalErrs = c.issues.filter((i) => i.sev === "error");
  // U09 di panel laporan: kesiapan ekspor memakai mesin berversi + penahan revisi,
  // bukan hanya galat layar — tombol cetak/ekspor ditahan dengan alasan yang sama.
  const verErrs = ver.status === "ok" ? ver.response.issues.filter((i) => i.sev === "error") : [];
  const readiness = exportReadiness(p, { integrityErrors: finalErrs.length, versionedErrors: verErrs });
  let body = null;
  let reportHeld = false;
  const revisionLabel = snapshot ? `${snapshot.revisionId} · ${snapshot.scopeLabel}` : undefined;
  if (p.multiRab && snapshot && figures && SNAPSHOT_DOC_IDS.has(effId)) {
    reportHeld = !snapshot.ready;
    body = <SnapshotDocView effId={effId} title={title} p={p} snapshot={snapshot} figures={figures} manualBreaks={printManualBreaks} />;
  } else if (effId === "08" || effId === "09") {
    const hiddenCols = new Set(String(volHideCols).split(",").filter(Boolean));
    const volOpts: Partial<VolumeDocOptions> = {
      mode: volMode as VolumeDocMode,
      ...(volScope === "semua" ? { scope: { sheetIds: sheetViews(p).map((v) => v.sheetId) } } : {}),
      ...(hiddenCols.size ? { columns: VOLUME_DOC_COLUMNS.filter((c) => !hiddenCols.has(c)) } : {}),
      showGrid: volGrid,
      showFloor: volFloor,
      showDrawing: volDrawing,
      showFormula: volFormula,
      showSource: volSource,
    };
    const doc60 = effId === "08" ? backupVolumeWith(volOpts)(ctxOf60(p, c)) : rekapVolumeWith(volOpts)(ctxOf60(p, c));
    reportHeld = doc60.blockers.length > 0;
    body = <Report60View doc={doc60} p={p} revisionLabel={revisionLabel} manualBreaks={printManualBreaks} />;
  } else if (effId === "18") {
    body = <><KopContent title={title} p={p} revisionLabel={revisionLabel} /><table><thead><tr><th>Pekerjaan</th><th>Mark</th><th>Ø</th><th>Bentuk</th><th className="num">Panjang/btg</th><th className="num">Jumlah</th><th className="num">Berat (kg)</th></tr></thead><tbody>
      {(p.bbs??[]).map(r=><tr key={r.id}><td>{c.byId.get(r.itemId)?.name}</td><td>{r.mark}</td><td>{r.diameter}</td><td>{r.shape}</td><td className="num">{fmt(bbsLength(r),2)}</td><td className="num">{r.qty}</td><td className="num">{fmt(bbsWeight(r),2)}</td></tr>)}
    </tbody><tfoot><tr><td colSpan={6}>Total</td><td className="num">{fmt(bbsTotal(p.bbs??[]),2)} kg</td></tr></tfoot></table></>;
  } else if (effId === "44") {
    const cpm=criticalPath(p);
    body=<><KopContent title={title} p={p} revisionLabel={revisionLabel} /><table><thead><tr><th>WBS</th><th>Aktivitas</th><th>Mulai</th><th>Selesai</th><th className="num">Durasi</th><th className="num">Float</th><th>Kritis</th><th className="num">Progres</th></tr></thead><tbody>
      {activities(p).filter(a=>!a.summary).map(a=><tr key={a.id}><td>{a.row.no}</td><td>{a.row.name}</td><td>{fmtDate(weekDate(p,a.start))}</td><td>{fmtDate(weekDate(p,a.end,true))}</td><td className="num">{fmt(a.end-a.start,1)} mg</td><td className="num">{fmt(cpm.nodes.get(a.id)?.float??0,1)}</td><td>{cpm.nodes.get(a.id)?.critical?"Ya":""}</td><td className="num">{fmt(a.prog,0)}%</td></tr>)}
    </tbody></table></>;
  } else if (effId === "47") {
    // A14/A23: tabel indikator legacy diganti tampilan dari builder G6 "47" yang sama dengan
    // ekspor Excel, sehingga layar 47 = XLSX 47 = laporan 48. Cash flow mingguan dipertahankan.
    body = (
      <>
        <KopContent title={title} p={p} revisionLabel={revisionLabel} />
        <EvmReportView p={p} />
        <h3>Cash flow mingguan</h3>
        <table><thead><tr><th>Minggu</th><th className="num">Rencana</th><th className="num">Aktual</th><th className="num">Tagihan</th><th className="num">Dibayar</th><th className="num">Kumulatif</th></tr></thead><tbody>{cashFlow(p).map(w=><tr key={w.week}><td>{w.week+1}</td><td className="num">{rp(w.planned)}</td><td className="num">{rp(w.actual)}</td><td className="num">{rp(w.billing)}</td><td className="num">{rp(w.payment)}</td><td className="num">{rp(w.cumulative)}</td></tr>)}</tbody></table>
      </>
    );
  } else if (type !== "need" && REPORT_BUILDERS[effId]) {
    const doc60 = REPORT_BUILDERS[effId]({ ...ctxOf60(p, c), scheduleScope });
    reportHeld = doc60.blockers.length > 0;
    body = <Report60View doc={doc60} p={p} revisionLabel={revisionLabel} manualBreaks={printManualBreaks} />;
  } else {
    const needs = resourceNeeds(p);
    const sec = (k: string, l: string) => {
      const ls = needs.filter((n) => n.r.kind === k);
      return [
        <tr key={k} className="g0">
          <td colSpan={5}>{l}</td>
          <td className="num">{fmt(ls.reduce((s, n) => s + n.amount, 0), 2)}</td>
        </tr>,
        ...ls.map((n) => (
          <tr key={n.r.id}>
            <td>{n.r.id}</td>
            <td>{n.r.name}</td>
            <td>{n.r.unit}</td>
            <td className="num">{fmt(n.qty, 2)}</td>
            <td className="num">{fmt(n.qty?n.amount/n.qty:0, 0)}</td>
            <td className="num">{fmt(n.amount, 2)}</td>
          </tr>
        )),
      ];
    };
    body = (
      <>
        <KopContent title={title} p={p} revisionLabel={revisionLabel} />
      <table>
        <thead>
          <tr>
            <th style={{ width: 46 }}>Kode</th>
            <th>Sumber daya</th>
            <th style={{ width: 50 }}>Sat</th>
            <th className="num" style={{ width: 100 }}>Kebutuhan</th>
            <th className="num" style={{ width: 100 }}>Harga (Rp)</th>
            <th className="num" style={{ width: 130 }}>Jumlah (Rp)</th>
          </tr>
        </thead>
        <tbody>
          {sec("upah", "A. TENAGA KERJA")}
          {sec("bahan", "B. BAHAN")}
          {sec("alat", "C. PERALATAN")}
        </tbody>
      </table>
      </>
    );
  }
  // A23: panel input data per ID laporan. Selalu dirender untuk ID-nya, termasuk saat
  // dokumen ditahan (blokir hanya menahan final, bukan penyuntingan draf).
  const inputPanel =
    effId === "10" || effId === "11" ? <AlatSmkkInputs /> :
    effId === "34" ? <HarianInputs /> :
    effId === "39" || effId === "40" ? <AdendumInputs /> :
    null;
  // M5.3: dimensi efektif dari builder bersama paperDimsMm (A4/A3/F4/kustom,
  // kustom tak sah jatuh ke A4 di sana) + orientasi dokumen ini.
  const [basePrintWmm, basePrintHmm] = paperDimsMm({ paper: String(printPaper), orient: effPrintOrient, widthMm: Number(printPaperW), heightMm: Number(printPaperH) });
  const printWmm = effPrintOrient === "landscape" ? Math.max(basePrintWmm, basePrintHmm) : Math.min(basePrintWmm, basePrintHmm);
  const printHmm = effPrintOrient === "landscape" ? Math.min(basePrintWmm, basePrintHmm) : Math.max(basePrintWmm, basePrintHmm);
  const printPaperLabel = `${String(printPaper).toUpperCase()} ${effPrintOrient === "landscape" ? "lanskap" : "potret"} ${printWmm}×${printHmm} mm`;
  // Lebar pratinjau dibatasi ke area cetak (lebar kertas - jumlah margin preset
  // kiri+kanan, sama dengan printableWidthPx jalur cetak): commands mengukur lebar
  // .paper (rect) untuk memilih orientasi otomatis — lebar selembar penuh selalu
  // terbaca "lebih lebar dari area cetak potret" dan akan membalik potret pilihan
  // pengguna ke lanskap. Kertas sangat kecil (<120mm): padding samping pratinjau
  // diturunkan agar isi tak negatif (margin @page tetap preset).
  const tinyPrintPaper = printWmm < 120;
  const previewPadLeftMm = tinyPrintPaper ? 5 : printPreset.left;
  const previewPadRightMm = tinyPrintPaper ? 5 : printPreset.right;
  const printPageCss =
    `@page{size:${printWmm}mm ${printHmm}mm;margin:${printPreset.top}mm ${printPreset.right}mm ${printPreset.bottom}mm ${printPreset.left}mm;` +
    `${showPageNumbers ? `@bottom-center{content:"Halaman " counter(page) " / " counter(pages);font-size:9px}` : ""}}` +
    `${facingPages ? `@page :left{margin:${printPreset.top}mm ${printPreset.left}mm ${printPreset.bottom}mm ${printPreset.right}mm}@page :right{margin:${printPreset.top}mm ${printPreset.right}mm ${printPreset.bottom}mm ${printPreset.left}mm}` : ""}`;
  return (
    <div className="pan">
      <style>{".lap-input-host{flex:none;max-height:46%;overflow:auto;border-bottom:1px solid var(--line);background:#fff}.lap-input-host>.pan{height:auto}@media print{.lap-input-host{display:none!important}}" + printPageCss}</style>
      <div className="ptool">
        <b>{title}</b>
        <span className="muted" data-print-paper-label>· pratinjau cetak {printPaperLabel}</span>
        <span className="grow" />
        <button className="tbtn" disabled={readiness.exportBlocked || ver.status === "loading"} onClick={() => runCmd("lap.print")} title={readiness.exportBlocked ? exportBlockerSummary(readiness) : ver.status === "loading" ? "Menghitung via mesin berversi…" : "Cetak / simpan PDF (Ctrl+P)"}>
          <Printer />
          <span className="lbl">Cetak / PDF</span>
        </button>
        <button className="tbtn" disabled={readiness.exportBlocked || ver.status === "loading"} onClick={() => runCmd("lap.csv")} title={readiness.exportBlocked ? exportBlockerSummary(readiness) : type === "rab" ? "Ekspor RAB ke CSV untuk Excel" : "Ekspor laporan aktif ke .xlsx formula aktif"}>
          <Download />
          <span className="lbl">{type === "rab" ? "Excel (CSV)" : "Excel (.xlsx)"}</span>
        </button>
      </div>
      {ver.status !== "ok" && ver.status !== "loading" && (
        <div className="notice bad" data-versioned-unavailable role="alert">
          Total versi berversi belum tersedia: {verMsg}
        </div>
      )}
      {readiness.exportBlocked && (
        <div className="notice" data-final-blocked role="alert">
          Pratinjau draf — cetak/PDF dan ekspor final diblokir ({readiness.blockers.length} penghalang; integritas layar {finalErrs.length} galat): {readiness.blockers.slice(0, 8).join("; ")}{readiness.blockers.length > 8 ? " …" : ""} Perbaiki pada pekerjaan terkait; simpan draf tetap boleh.
        </div>
      )}
      {inputPanel && (
        <div className="lap-input-host" data-lap-inputs={effId}>
          {inputPanel}
        </div>
      )}
      <div className="paper-wrap" ref={ref}>
        <div className="paper" data-report-print={readiness.exportBlocked || volumeBlocked || reportHeld || ver.status !== "ok" ? "blocked" : "ready"} data-print-paper={printPaperLabel} data-print-orient={effPrintOrient} data-print-preset={String(printPresetRaw)} data-print-scale={printScalePct} data-print-facing={facingPages ? "mirror" : "single"} data-print-pages={showPageNumbers ? "on" : "off"} style={{ width: `${Math.round((Math.max(10, printWmm - (printPreset.left + printPreset.right)) * 96) / 25.4)}px`, minWidth: tinyPrintPaper ? 0 : undefined, padding: `${printPreset.top}mm ${previewPadRightMm}mm ${printPreset.bottom}mm ${previewPadLeftMm}mm`, fontSize: `${((11 * printScalePct) / 100).toFixed(2)}px` }}>
          {snapshot && <SnapshotStrip snapshot={snapshot} />}
          {body}
          <div className="sim">{reportFooterText(!!p.sample)}</div>
        </div>
      </div>
    </div>
  );
}

export function LapParamPanel(_: PanelProps) {
  const p = useProject();
  const c = useComputed();
  const ver = useVersionedSummary(p);
  const [type, setType] = useUi("lap.type", "rab");
  const [snapScope, setSnapScope] = useUi("lap.snapshot.scope", "semua");
  const [scheduleScope, setScheduleScope] = useUi<string>(SCHEDULE_SCOPE_KEY, SCHEDULE_SCOPE_DEFAULT);
  const [depth, setDepth] = useUi("lap.depth", 3);
  const [harga, setHarga] = useUi("lap.harga", true);
  const [paper, setPaper] = useUi("lap.paper", "A4");
  const [orient, setOrient] = useUi("lap.orient", "portrait");
  const [paperW, setPaperW] = useUi("lap.paperW", 210);
  const [paperH, setPaperH] = useUi("lap.paperH", 297);
  // Format dokumen 08/09 (pratinjau cetak) — TERPISAH dari susunan kolom tampilan grid volume.
  const [volMode, setVolMode] = useUi("lap.volmode", "konvensional");
  const [volScope, setVolScope] = useUi("lap.volscope", "aktif");
  const [volGrid, setVolGrid] = useUi("lap.volgrid", true);
  const [volFloor, setVolFloor] = useUi("lap.volfloor", true);
  const [volDrawing, setVolDrawing] = useUi("lap.voldrawing", true);
  const [volFormula, setVolFormula] = useUi("lap.volformula", false);
  const [volSource, setVolSource] = useUi("lap.volsource", false);
  const [volHideCols, setVolHideCols] = useUi("lap.volcolumns.hidden", "");
  // M5.3 cetak buku: preset perusahaan, berhadapan, skala, batas manual, nomor halaman,
  // orientasi per dokumen (lap.orientByDoc; global lap.orient dicerminkan utk commands).
  const [printPreset, setPrintPreset] = useUi("lap.printPreset", "standar");
  const [facingPages, setFacingPages] = useUi("lap.facingPages", false);
  const [printScalePct, setPrintScalePct] = useUi("lap.printScalePct", 100);
  const [showPageNumbers, setShowPageNumbers] = useUi("lap.showPageNumbers", true);
  const [manualBreaks, setManualBreaks] = useUi("lap.manualBreaks", "");
  const [orientByDocRaw, setOrientByDocRaw] = useUi("lap.orientByDoc", "{}");
  if (!p || !c) return null;
  const orientByDoc = parseOrientByDoc(orientByDocRaw);
  const docOrient = orientByDoc[type] ?? orientByDoc[reportIdOf(type)] ?? orient;
  const setDocOrient = (v: string): void => {
    setOrientByDocRaw(JSON.stringify({ ...orientByDoc, [type]: v }));
    setOrient(v);
  };
  const customPaperInvalid = String(paper).toLowerCase() === "custom" && !(Number(paperW) >= 50 && Number(paperW) <= 1000 && Number(paperH) >= 50 && Number(paperH) <= 1000);
  const scaleClamped = clampPrintScalePct(printScalePct) !== Number(printScalePct);
  const isVolDoc = reportIdOf(type) === "08" || reportIdOf(type) === "09";
  const scopeInfo = p.multiRab ? resolveScheduleScope(p, scheduleScope) : null;
  // Format kustom Q7: pilih kolom parameter yang dicetak. Minimal satu kolom selalu tersisa.
  const hiddenCols = new Set(String(volHideCols).split(",").filter(Boolean));
  const toggleVolColumn = (c: string): void => {
    const next = new Set(hiddenCols);
    if (next.has(c)) next.delete(c);
    else if (VOLUME_DOC_COLUMNS.length - next.size > 1) next.add(c);
    setVolHideCols([...next].join(","));
  };
  return (
    <div className="pan">
      <div className="pan-body pad">
        <div className="sub-h">Jenis laporan</div>
        {TYPES.map(([k, t, d]) => (
          <button
            key={k}
            className={cls("rep", type === k && "sel")}
            data-rep={k}
            onClick={() => {
              setType(k);
              openPanel("doc.laporan");
            }}
          >
            <b>{t}</b>
            <span>{d}</span>
          </button>
        ))}
        {p.multiRab && (
          <label className="frm">Cakupan snapshot laporan (M5.1)
            <select
              className="ni"
              aria-label="Cakupan snapshot laporan"
              data-testid="lap-snapshot-scope"
              value={snapScope}
              onChange={(e) => setSnapScope(e.target.value)}
            >
              {scopeOptions(p).map((o) => (
                <option key={o.id} value={o.id}>{o.label}</option>
              ))}
            </select>
            <span className="muted small" data-testid="lap-snapshot-scope-info">
              Cover, RAB, rekap, backup volume, AHSP, HSD, material, tenaga, alat, RAP, K3 dan terbilang membaca satu revisi snapshot pada cakupan ini (dokumen volume 08/09 mengikuti lingkup sheet aktif/semua di bawah).
            </span>
          </label>
        )}
        {reportIdOf(type) === "29" && p.multiRab && (
          <label className="frm">Cakupan Kurva S
            <ScheduleScopeSelect p={p} value={scheduleScope} onChange={setScheduleScope} testId="lap-cakupan-kurva-s" />
            {scopeInfo && (
              <span className={cls("muted small", scopeInfo.error && "bad")} data-testid="lap-cakupan-info" role={scopeInfo.error ? "alert" : undefined}>
                {scopeInfo.error ?? `${scopeInfo.label} · angka dan daftar RAB penyusun mengikuti cakupan ini`}
              </span>
            )}
          </label>
        )}
        {isVolDoc && (
          <>
            <div className="sub-h">Format dokumen volume (08/09)</div>
            <div className="frm" data-vol-doc-settings>
              <label>Mode</label>
              <select
                className="ni"
                aria-label="Mode dokumen volume"
                value={volMode}
                onChange={(e) => {
                  const m = e.target.value;
                  setVolMode(m);
                  // Detail teknis membuka rumus + sumber; mode lain menutupnya (masih bisa diubah manual).
                  setVolFormula(m === "detail-teknis");
                  setVolSource(m === "detail-teknis");
                }}
              >
                <option value="konvensional">Konvensional (12 kolom)</option>
                <option value="detail-teknis">Detail teknis</option>
                <option value="ringkas">Ringkas</option>
              </select>
              <label>Lingkup sheet</label>
              <select className="ni" aria-label="Lingkup sheet volume" value={volScope} onChange={(e) => setVolScope(e.target.value)}>
                <option value="aktif">Sheet aktif</option>
                <option value="semua">Semua sheet</option>
              </select>
              <label>Tampilkan di KET</label>
              <label className="chk">
                <input type="checkbox" checked={volGrid} onChange={(e) => setVolGrid(e.target.checked)} /> as / grid
              </label>
              <label className="chk">
                <input type="checkbox" checked={volFloor} onChange={(e) => setVolFloor(e.target.checked)} /> lantai
              </label>
              <label className="chk">
                <input type="checkbox" checked={volDrawing} onChange={(e) => setVolDrawing(e.target.checked)} /> gambar &amp; revisi
              </label>
              <label className="chk">
                <input type="checkbox" checked={volFormula} onChange={(e) => setVolFormula(e.target.checked)} /> rumus
              </label>
              <label className="chk">
                <input type="checkbox" checked={volSource} onChange={(e) => setVolSource(e.target.checked)} /> sumber / ID
              </label>
              <label>Kolom dicetak</label>
              <div className="vol-cols" data-vol-doc-columns>
                {VOLUME_DOC_COLUMNS.map((c) => {
                  const shown = !hiddenCols.has(c);
                  return (
                    <label className="chk" key={c}>
                      <input
                        type="checkbox"
                        checked={shown}
                        disabled={shown && VOLUME_DOC_COLUMNS.length - hiddenCols.size <= 1}
                        onChange={() => toggleVolColumn(c)}
                      />{" "}
                      {c}
                    </label>
                  );
                })}
              </div>
              <p className="muted" data-vol-doc-note>
                Setelan ini hanya untuk pratinjau cetak 08/09 (dan ekspor A8) — bukan susunan kolom tampilan grid Rincian Volume.
              </p>
            </div>
          </>
        )}
        <div className="sub-h">Parameter</div>
        <div className="frm">
          <label>Kedalaman RAB</label>
          <select className="ni" aria-label="Kedalaman RAB" value={depth} onChange={(e) => setDepth(Number(e.target.value))}>
            <option value={1}>Bab saja</option>
            <option value={2}>Bab + sub bab</option>
            <option value={3}>Lengkap sampai pekerjaan</option>
          </select>
          <label>Harga satuan</label>
          <label className="chk">
            <input type="checkbox" checked={harga} onChange={(e) => setHarga(e.target.checked)} /> tampilkan kolom
          </label>
          <label>Kertas cetak</label>
          <select className="ni" aria-label="Kertas cetak" value={paper} onChange={(e) => setPaper(e.target.value)}>
            <option value="A4">A4</option>
            <option value="F4">F4 (Folio)</option>
            <option value="A3">A3</option>
            <option value="custom">Custom (mm)</option>
          </select>
          {String(paper).toLowerCase() === "custom" && (
            <>
              <label>Lebar (mm)</label>
              <input className="ni" aria-label="Lebar kertas (mm)" type="number" value={paperW} onChange={(e) => setPaperW(Number(e.target.value))} />
              <label>Tinggi (mm)</label>
              <input className="ni" aria-label="Tinggi kertas (mm)" type="number" value={paperH} onChange={(e) => setPaperH(Number(e.target.value))} />
              {customPaperInvalid && <span className="muted small" data-testid="lap-custom-invalid" role="alert">Di luar 50–1000 mm: jalur cetak/PDF (paperDimsMm) jatuh ke A4 — bukan ukuran ini.</span>}
            </>
          )}
          <label>Orientasi dokumen ini</label>
          <select className="ni" aria-label="Orientasi kertas dokumen ini" data-testid="lap-orient-doc" value={docOrient} onChange={(e) => setDocOrient(e.target.value)}>
            <option value="portrait">Potret</option>
            <option value="landscape">Lanskap</option>
          </select>
          <span className="muted small">Orientasi tersimpan per jenis laporan; pilihan ini juga dicerminkan ke orientasi global yang dibaca tombol Cetak/PDF.</span>
          <label>Preset perusahaan</label>
          <select className="ni" aria-label="Preset perusahaan cetak" data-testid="lap-print-preset" value={String(printPreset)} onChange={(e) => { setPrintPreset(e.target.value); setFacingPages(PRINT_PRESETS_PERUSAHAAN[e.target.value as PrintPresetId]?.mirror ?? false); }}>
            {(Object.keys(PRINT_PRESETS_PERUSAHAAN) as PrintPresetId[]).map((id) => (
              <option key={id} value={id}>{PRINT_PRESETS_PERUSAHAAN[id].label}</option>
            ))}
          </select>
          <label className="chk">
            <input type="checkbox" checked={facingPages} onChange={(e) => setFacingPages(e.target.checked)} /> halaman berhadapan (margin dalam/luar bercermin)
          </label>
          <label>Skala cetak (%)</label>
          <input className="ni" aria-label="Skala cetak persen" data-testid="lap-print-scale" type="number" min={40} max={160} step={5} value={printScalePct} onChange={(e) => setPrintScalePct(Number(e.target.value))} />
          {scaleClamped && <span className="muted small" role="alert">Dibatasi ke {clampPrintScalePct(printScalePct)}% (rentang 40–160%).</span>}
          <label className="chk">
            <input type="checkbox" checked={showPageNumbers} onChange={(e) => setShowPageNumbers(e.target.checked)} /> nomor halaman (Halaman x / y)
          </label>
          <label>Batas manual — mulai baris ke- (per tabel)</label>
          <input className="ni" aria-label="Batas manual baris" data-testid="lap-manual-breaks" type="text" placeholder="mis. 5, 12" value={String(manualBreaks)} onChange={(e) => setManualBreaks(e.target.value)} />
          <span className="muted small">
            Baris tsb mulai halaman baru pada tabel generik Dokumen60 &amp; tabel sumber daya snapshot; baris ke-1 tidak pernah memaksa halaman kosong.
            Kop hanya di halaman pertama tiap dokumen; kepala tabel mengulang independen; tanda tangan hanya di akhir dokumen.
          </span>
          <span className="muted small" data-testid="lap-print-driver-limit">
            Batas driver/jalur: preset, cermin berhadapan, skala, batas manual, dan nomor halaman di atas terbawa ke tombol Cetak (@page builder bersama) dan PDF offline (paginasi ulang dengan margin/skala yang sama). Yang tetap bergantung driver: dukungan @page :left/:right dan margin-box counter(page) pada browser/printer fisik (Ctrl+P/WebView2 tidak selalu identik); skala pada jalur cetak browser mengikuti font-size pratinjau, pada PDF offline mengikuti skala font PDF.
          </span>
        </div>
        <div className="sub-h">Proyek</div>
        <div className="kv">
          <span>Nama</span>
          <b>{p.info.name}</b>
          <span>Total RAB (sebelum pajak, berversi)</span>
          <b>{ver.status === "ok" ? `Rp ${rp(ver.summary.a)}` : "—"}</b>
          <span>Pekerjaan</span>
          <b>{c.nItems}</b>
        </div>
      </div>
    </div>
  );
}

const MAP: [string, string][] = [
  ["Pilih baris di RAB", "Properties, Detail AHSP, Rincian Volume, Catatan, Biaya & Progres, Daftar Elemen, Model BIM (sorot), Jadwal (aktivitas), Rekap & Distribusi Biaya (bab), status bar"],
  ["Klik elemen di Model BIM", "Properti Elemen + memilih pekerjaan beton terkait di RAB (lalu seluruh panel di atas mengikuti)"],
  ["Klik aktivitas di Jadwal / baris Pengendalian", "Memilih bab / sub bab di RAB; Model menyorot seluruh elemen kelompok tersebut"],
  ["Klik masalah di Validasi, bab di Navigator / Rekap / Grafik", "RAB membuka bab induk dan menggulir ke baris tersebut"],
  ["Klik ganda AHSP di Database Master", "Menerapkan analisa ke pekerjaan aktif; harga satuan dan total langsung diperbarui"],
  ["Ubah Rincian Volume / Kalkulator", "Kolom Volume RAB, jumlah harga, rekap, kebutuhan sumber daya"],
  ["Geser Timeline 4D", "Warna status elemen pada Model BIM"],
];

export function BantuanDoc(_: PanelProps) {
  const ref = usePersistScroll("bantuan");
  return (
    <div className="pan">
      <div className="pan-body pad help" ref={ref}>
        <h2>Titik Rancang Estimator NEXT — panduan singkat</h2>
        <p className="muted">Putaran 6: RAB, database/AHSP/BBS, BIM quantity takeoff, CPM/4D, cost control 5D, laporan dan pemulihan dalam satu data proyek. Dokumentasi lengkap ada di docs/PUTARAN-6.md.</p>
        <h3>Mulai bekerja</h3>
        <ol>
          <li>
            <b>File › Proyek Baru</b> (Alt+N) → isi nama → lembar RAB kosong terbuka. Klik <b>Tambah Bab pertama</b> atau tempel baris dari Excel.
          </li>
          <li>Isi sel langsung seperti di Excel: panah untuk berpindah, <kbd>Enter</kbd>/<kbd>F2</kbd> atau langsung ketik untuk mengubah, <kbd>Tab</kbd> ke kanan, <kbd>Esc</kbd> batal. Kolom Volume menerima rumus seperti <kbd>=2*3,5</kbd>.</li>
          <li>Ketik kode pada kolom <b>Kode AHSP</b> (ada saran otomatis) atau klik ganda analisa di <b>Database Master</b>.</li>
          <li>Buka <b>Rincian Volume</b> untuk menghitung volume dari dimensi; setiap baris memperlihatkan rumus dan sketsanya.</li>
          <li>BIM sepenuhnya opsional — workspace Estimasi tidak menampilkan panel model sama sekali.</li>
        </ol>
        <h3>Mengatur ruang kerja (docking)</h3>
        <ul>
          <li><b>Seret tab</b> = memindahkan satu panel saja. <b>Seret area kosong di bilah tab</b> = memindahkan seluruh kelompok.</li>
          <li>Saat menyeret: lepaskan di tengah panel lain untuk menggabung sebagai tab, di tepinya untuk membelah (kiri/kanan/atas/bawah), pada penanda di tepi layar untuk dock ke sisi workspace, atau di luar area kerja untuk menjadikannya floating. <kbd>Esc</kbd> membatalkan.</li>
          <li>Tanpa drag: klik kanan tab atau tombol <b>⋮</b> → Dock ke sisi, Pisahkan, Gabung dengan, Float, Auto-hide, Maksimalkan.</li>
          <li>Klik ganda tab atau <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>Enter</kbd> = maksimalkan / restore. Klik ganda pembatas = samakan ukuran.</li>
          <li>Panel yang ditutup dibuka kembali lewat <b>Tampilan › Panel</b>, ribbon, Navigator, atau <kbd>Ctrl</kbd>+<kbd>K</kbd>.</li>
          <li>Ikon gembok pada bilah konteks panel = <b>kunci konteks</b>: panel berhenti mengikuti pilihan sehingga dua pekerjaan dapat dibandingkan.</li>
          <li>Susunan tersimpan otomatis per workspace. <b>Tampilan › Simpan Sebagai</b> membuat workspace pribadi; <b>Reset</b> mengembalikan bawaan tanpa menyentuh data proyek.</li>
        </ul>
        <h3>Peta hubungan panel</h3>
        <table className="tbl">
          <thead>
            <tr>
              <th style={{ width: "34%" }}>Tindakan</th>
              <th>Panel / dokumen yang ikut diperbarui</th>
            </tr>
          </thead>
          <tbody>
            {MAP.map(([a, b]) => (
              <tr key={a}>
                <td>{a}</td>
                <td>{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3>Pintasan keyboard</h3>
        <div className="keys">
          {COMMANDS.filter((x) => x.keys).map((x) => (
            <span key={x.id}>
              <kbd>{x.keys}</kbd> {x.title}
            </span>
          ))}
          <span>
            <kbd>Alt+Q</kbd> Cari perintah (alternatif)
          </span>
          <span>
            <kbd>Spasi</kbd> Lipat / buka kelompok di RAB
          </span>
        </div>
        <h3>Dokumen dan panel ({PANELS.length})</h3>
        <table className="tbl">
          <tbody>
            {PANELS.map((x) => (
              <tr key={x.id}>
                <td style={{ width: 150 }}>
                  <b>{x.title}</b>
                </td>
                <td style={{ width: 70 }}>{x.kind === "doc" ? "Dokumen" : "Panel"}</td>
                <td style={{ width: 110 }}>{x.cat}</td>
                <td>{x.desc}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3>Alur lengkap</h3><ol><li>Susun RAB atau tempel Excel, pilih buku harga dan AHSP, lalu rincikan volume/BBS.</li><li>Bila memakai BIM, ambil kuantitas dari rules; snapshot sebelum revisi model.</li><li>Buat jadwal dari WBS, atur kalender dan dependensi, hitung CPM, lalu simpan baseline.</li><li>Catat progres, biaya aktual dan opname; terbitkan termin dan pembayaran untuk EVM/cash flow.</li><li>Ekspor workbook atau cetak PDF dari Data &amp; Integritas dan Pratinjau Laporan.</li></ol>
        <h3>Batas workbook</h3><ul><li><b>Workbook desktop (.xlsx)</b> memuat RAB/AHSP/kebutuhan/BBS; templat jadwal/opname/termin/arus kas/serah terima di dalamnya tidak memuat data NEXT proyek — gunakan laporan PDF untuk dokumen itu.</li><li>Workbook browser (.xls SpreadsheetML) memuat jadwal, cash flow dan EVM karena dirakit dari proyek NEXT di peramban; angka final tetap dari mesin berversi.</li></ul>
        <h3>Batas versi browser</h3><ul><li>Model bawaan dan buku harga adalah data simulasi berlabel. JSON konektor Revit dapat diimpor penuh; IFC STEP baru membaca metadata entitas, bukan triangulasi geometri.</li><li>Kurva S dan histogram memakai distribusi linear di dalam aktivitas.</li><li>Penyimpanan browser bukan pengganti berkas proyek desktop dengan transaksi atomik.</li></ul><SimTag>SIMULASI</SimTag>
      </div>
    </div>
  );
}
