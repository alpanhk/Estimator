"use client";
// Panel pendukung: Navigator, Validasi, Catatan, Riwayat, Rekapitulasi, Informasi Proyek, Distribusi Biaya.
import { useMemo } from "react";
import { CircleAlert, CircleCheck, FolderTree, History, Info, Redo2, Search, ShieldCheck, StickyNote, TriangleAlert, Undo2 } from "lucide-react";
import { cls } from "@/core/cls";
import { fmt, fmtTime, rp, terbilang } from "@/core/format";
import { usePersistScroll, useStore } from "@/core/store";
import * as M from "@/docking/model";
import { nonppnConfirmationList, useVersionedSummary } from "@/adapters/compute";
import type { VersionedSummary } from "@/adapters/compute";
import { ancestors, resourceNeeds } from "@/domain/compute";
import type { Row } from "@/domain/compute";
import { exportReadiness } from "@/domain/revisionGuard";
import { exportBlockers, formatVolumeBlocker, validateFinal, type VolumeBlocker } from "@/domain/volumeP9";
import type { ProjectInfo } from "@/domain/types";
import { runCmd } from "@/registry/commands";
import { PANELS } from "@/registry/meta";
import { openPanel, useLayout } from "@/state/layout";
import { projectStore, setInfo, setNote, updateItem, useComputed, useProject } from "@/state/project";
import { pkey, selectItem, setUi, usePUi, useSel, useUi } from "@/state/ui";
import { ContextBar, Empty, SimTag, useCtxRow, type PanelProps } from "./common";
import { NumInput, TextInput } from "./estimasi";

export function NavigatorPanel(_: PanelProps) {
  const p = useProject();
  const c = useComputed();
  const sel = useSel();
  const layout = useLayout();
  const [q, setQ] = useUi("nav.q", "");
  const ref = usePersistScroll("nav");
  if (!p || !c) return null;
  const anc = new Set(sel ? [sel, ...ancestors(c, sel).map((a) => a.id)] : []);
  const ql = q.trim().toLowerCase();
  const groups = c.rows.filter((r) => r.type === "group" && (!ql || r.name.toLowerCase().includes(ql)));
  const nearest = sel ? ([sel, ...ancestors(c, sel).map((a) => a.id).reverse()].find((id) => c.byId.get(id)?.type === "group") ?? null) : null;
  return (
    <div className="pan">
      <div className="pan-body" ref={ref}>
        <div className="nav-h">Dokumen</div>
        {PANELS.filter((x) => x.kind === "doc").map((d) => (
          <button key={d.id} className={cls("nav-doc", M.isOpen(layout, d.id) && "open")} onClick={() => openPanel(d.id)} title={d.desc}>
            <d.icon />
            <span>{d.title}</span>
            {M.isOpen(layout, d.id) && <i>terbuka</i>}
          </button>
        ))}
        <div className="nav-h">
          Struktur Pekerjaan
          <label className="srch mini">
            <Search />
            <input value={q} placeholder="saring bab…" onChange={(e) => setQ(e.target.value)} />
          </label>
        </div>
        {groups.map((r) => (
          <button
            key={r.id}
            className={cls("nav-row", `l${Math.min(r.level, 2)}`, r.id === nearest && "sel", anc.has(r.id) && "anc")}
            style={{ paddingLeft: 8 + r.level * 12 }}
            onClick={() => {
              selectItem(r.id, true);
              openPanel("doc.rab");
            }}
            title={`${r.no} ${r.name} — Rp ${rp(r.total)}`}
          >
            <span className="no">{r.no}</span>
            <span className="nm">{r.name}</span>
            <span className="pc">{c.total ? fmt((r.total / c.total) * 100, 1) : "0"}%</span>
          </button>
        ))}
        {!groups.length && (
          <Empty icon={FolderTree} title={c.rows.length ? "Tidak ada bab yang cocok" : "Belum ada struktur pekerjaan"}>
            {!c.rows.length && (
              <button className="btn" onClick={() => runCmd("rab.addBab")}>
                Tambah Bab
              </button>
            )}
          </Empty>
        )}
      </div>
    </div>
  );
}

export function ValidasiPanel(_: PanelProps) {
  const p = useProject();
  const c = useComputed();
  const sel = useSel();
  const ref = usePersistScroll("valid");
  const ver = useVersionedSummary(p);
  const volumeFinal = useMemo(() => (p ? validateFinal(p) : null), [p]);
  const volumeBlockers = useMemo(() => (p && volumeFinal ? exportBlockers(p, volumeFinal) : []), [p, volumeFinal]);
  if (!c) return null;
  const conf = p ? nonppnConfirmationList(p) : [];
  const verMsg = ver.status === "rejected" || ver.status === "unavailable" || ver.status === "error" ? ver.message : "";
  const n = (s: string) => c.issues.filter((i) => i.sev === s).length;
  // U09: integritas layar (compute lokal) TERPISAH dari kesiapan ekspor final
  // (mesin berversi + penahan revisi) — 0 galat layar ≠ siap ekspor.
  const verErrs = ver.status === "ok" ? ver.response.issues.filter((i) => i.sev === "error") : [];
  const readiness = exportReadiness(p!, { integrityErrors: n("error"), versionedErrors: verErrs });
  const activeSheetId = p ? (p.multiRab?.activeId ?? p.id) : "";
  const openBlocker = (b: VolumeBlocker) => {
    if (!b.itemId) {
      openPanel("tool.volaudit");
      return;
    }
    if (b.sheetId !== activeSheetId) {
      openPanel("tool.multinav");
      return;
    }
    selectItem(b.itemId, true);
    if (b.tableId || b.rowId) {
      setUi(pkey("vol.focus"), {
        itemId: b.itemId,
        ...(b.tableId ? { tableId: b.tableId } : {}),
        ...(b.rowId ? { rowId: b.rowId } : {}),
        ...(b.columnId ? { columnId: b.columnId } : {}),
      });
    }
    openPanel("tool.vol");
  };
  return (
    <div className="pan">
      <div className="ptool">
        <span className="chip err">
          <CircleAlert /> {n("error")} galat RAB (lokal)
        </span>
        <span className="chip warn">
          <TriangleAlert /> {n("warn")} peringatan RAB (lokal)
        </span>
        <span className="chip">
          <Info /> {n("info")} info
        </span>
        <span className="chip" data-sb="engine" title={verMsg || ver.modeLabel}>{ver.modeLabel}</span>
        <span className="chip" data-volume-export-readiness={volumeBlockers.length ? "blocked" : "clear"} title="Lingkup volume: semua sheet/RAB proyek">
          {volumeBlockers.length ? <CircleAlert /> : <CircleCheck />} {volumeBlockers.length ? `${volumeBlockers.length} penghalang volume (lintas RAB)` : "Volume: tanpa penghalang"}
        </span>
        {ver.status === "loading" ? (
          <span className="chip" data-export-readiness>Menghitung kesiapan ekspor…</span>
        ) : readiness.exportBlocked ? (
          <span className="chip err" data-export-readiness title="Integritas layar dan kesiapan ekspor adalah dua hal berbeda — final ditahan, draf tetap boleh disimpan"><CircleAlert /> {readiness.blockers.length} penghalang ekspor final</span>
        ) : ver.status === "ok" ? (
          <span className="chip ok" data-export-readiness><CircleCheck /> Ekspor final siap dihitung</span>
        ) : (
          <span className="chip warn" data-export-readiness title={verMsg}>Kesiapan ekspor belum dapat dipastikan</span>
        )}
        {conf.length > 0 && (
          <span className="chip warn" data-nonppn-confirm-count>{conf.length} konfirmasi NONPPN</span>
        )}
        <span className="grow" />
        <span className="muted">Klik baris untuk menuju pekerjaan</span>
      </div>
      <div className="pan-body" ref={ref}>
        {readiness.exportBlocked && (
          <div className="notice bad" data-export-blockers role="alert">
            <b>Ekspor final ditahan ({readiness.blockers.length}) — integritas layar {readiness.integrityErrors} galat tidak sama dengan kesiapan ekspor.</b>{" "}
            Perbaiki daftar ini pada pekerjaan terkait lalu hitung ulang; simpan draf tetap boleh kapan pun.
            <div style={{ marginTop: 4 }}>{readiness.blockers.slice(0, 8).join("; ")}{readiness.blockers.length > 8 ? " …" : ""}</div>
          </div>
        )}
        {volumeBlockers.length > 0 && (
          <div className="notice bad" data-volume-export-blockers role="alert">
            <b>Ekspor final volume ditahan ({volumeBlockers.length}) — lintas RAB, bukan hanya RAB yang aktif.</b>{" "}
            Draf tetap boleh disimpan; perbaiki lalu ekspor ulang.
            <ul style={{ margin: "4px 0", paddingLeft: 18 }}>
              {volumeBlockers.slice(0, 8).map((b, i) => (
                <li key={`${b.sheetId}-${b.rowId ?? ""}-${b.issue.code}-${i}`} data-blocker-code={b.issue.code} data-sheet-id={b.sheetId} data-row-id={b.rowId ?? ""}>
                  <span>{formatVolumeBlocker(b)}</span>{" "}
                  <button type="button" className="btn sm" data-testid="valid-open-volume-blocker" onClick={() => openBlocker(b)}>
                    {!b.itemId ? "Buka audit" : b.sheetId === activeSheetId ? "Buka volume" : "Buka navigator"}
                  </button>
                </li>
              ))}
            </ul>
            {volumeBlockers.length > 8 ? <div className="muted">…{volumeBlockers.length - 8} penghalang lain ada di panel Audit Volume.</div> : null}
          </div>
        )}
        {conf.length > 0 && (
          <div className="notice" data-nonppn-confirm role="alert">
            <b>{conf.length} item menunggu konfirmasi NONPPN kanonis.</b> Token NONPPN hanya pada uraian lama;
            jalur wired (adapters/compute) tetap mengenakan pajak sampai token dipindah ke{" "}
            <code>Item.source [NONPPN]</code> secara sadar — tidak dipindah diam-diam.
            <table className="tbl" style={{ marginTop: 8 }}>
              <tbody>
                {conf.map((x) => (
                  <tr key={x.id}>
                    <td>{c.byId.get(x.id)?.path ?? ""}</td>
                    <td>{x.name}</td>
                    <td className="muted">{x.msg}</td>
                    <td>
                      <button
                        className="btn sm primary"
                        data-nonppn-confirm-item={x.id}
                        onClick={() => updateItem(x.id, { source: "[NONPPN]" }, "Konfirmasi NONPPN ke Item.source")}
                      >
                        Konfirmasi: pakai [NONPPN] di source
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {ver.status !== "ok" && ver.status !== "loading" && (
          <div className="notice bad" data-versioned-unavailable role="alert">
            Mesin berversi belum memberi total: {verMsg}
          </div>
        )}
        {!c.issues.length ? (
          <Empty icon={ShieldCheck} title={c.nItems ? "Tidak ada masalah data RAB (lokal)" : "Belum ada pekerjaan untuk diperiksa"} />
        ) : (
          <table className="tbl hover">
            <thead>
              <tr>
                <th style={{ width: 22 }} />
                <th style={{ width: 76 }}>No</th>
                <th>Pekerjaan</th>
                <th>Masalah</th>
              </tr>
            </thead>
            <tbody>
              {[...c.issues]
                .sort((a, b) => "ewi".indexOf(a.sev[0]) - "ewi".indexOf(b.sev[0]))
                .map((i, k) => {
                  const r = c.byId.get(i.id);
                  const colGuess = /volume|rincian/i.test(i.msg) ? "vol" : /harga|AHSP/i.test(i.msg) ? "price" : /satuan/i.test(i.msg) ? "unit" : "name";
                  return (
                    <tr key={k} className={cls(i.id === sel && "sel")} title="Klik untuk membuka jalur bab, menyorot sel, dan memilih baris" onClick={() => { openPanel("doc.rab"); selectItem(i.id, true); setUi(pkey("col"), colGuess); setUi(pkey("gsel"), { boxes: [{ a: { id: i.id, col: colGuess }, b: { id: i.id, col: colGuess } }], active: { id: i.id, col: colGuess } }); }}>
                      <td className={cls("sevc", i.sev)}>{i.sev === "error" ? <CircleAlert /> : i.sev === "warn" ? <TriangleAlert /> : <Info />}</td>
                      <td className="code">{r?.path}</td>
                      <td>{r?.name || "(tanpa uraian)"}</td>
                      <td>{i.msg}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

const NOTE_EMPTY: Record<string, string> = {};
export function CatatanPanel({ panelId }: PanelProps) {
  const { p, row } = useCtxRow(panelId);
  const [drafts, setDrafts] = usePUi<Record<string, string>>("noteDraft", NOTE_EMPTY);
  if (!p) return null;
  const saved = row ? (p.notes[row.id] ?? "") : "";
  const draft = row ? drafts[row.id] : undefined;
  const dirty = draft !== undefined && draft !== saved;
  const others = Object.keys(drafts).filter((k) => k !== row?.id && drafts[k] !== (p.notes[k] ?? "")).length;
  const drop = (id: string) => {
    const d = { ...drafts };
    delete d[id];
    setDrafts(d);
  };
  return (
    <div className="pan">
      <ContextBar
        panelId={panelId}
        row={row}
        extra={
          <>
            {dirty && <span className="chip draft">Draf belum disimpan</span>}
            {others > 0 && <span className="chip">{others} draf di pekerjaan lain</span>}
          </>
        }
      />
      {!row ? (
        <Empty icon={StickyNote} title="Pilih baris di RAB untuk menulis catatan" />
      ) : (
        <div className="note">
          <textarea
            data-note
            value={draft ?? saved}
            placeholder="Catatan pekerjaan: asumsi volume, acuan gambar, klarifikasi harga… (draf tersimpan otomatis dan tidak hilang saat panel dipindah atau browser dimuat ulang)"
            onChange={(e) => setDrafts({ ...drafts, [row.id]: e.target.value })}
            onKeyDown={(e) => e.stopPropagation()}
          />
          <div className="note-act">
            <button
              className="btn primary sm"
              disabled={!dirty}
              data-act="note-save"
              onClick={() => {
                setNote(row.id, draft ?? "");
                drop(row.id);
              }}
            >
              Simpan catatan
            </button>
            <button className="btn sm" disabled={!dirty} onClick={() => drop(row.id)}>
              Buang draf
            </button>
            <span className="muted">{dirty ? "Draf — belum menjadi bagian data proyek" : saved ? "Tersimpan di data proyek" : "Belum ada catatan"}</span>
          </div>
        </div>
      )}
    </div>
  );
}

export function RiwayatPanel(_: PanelProps) {
  const p = useProject();
  const c = useComputed();
  const log = useStore(projectStore, (s) => s.log);
  const nu = useStore(projectStore, (s) => s.undo.length);
  const nr = useStore(projectStore, (s) => s.redo.length);
  const ref = usePersistScroll("hist");
  if (!p || !c) return null;
  const list = log.filter((l) => l.pid === p.id);
  return (
    <div className="pan">
      <div className="ptool">
        <button className="tbtn" disabled={!nu} onClick={() => runCmd("edit.undo")}>
          <Undo2 />
          <span className="lbl">Urungkan ({nu})</span>
        </button>
        <button className="tbtn" disabled={!nr} onClick={() => runCmd("edit.redo")}>
          <Redo2 />
          <span className="lbl">Ulangi ({nr})</span>
        </button>
        <span className="grow" />
        <span className="muted">{list.length} perubahan tercatat</span>
      </div>
      <div className="pan-body" ref={ref}>
        {!list.length ? (
          <Empty icon={History} title="Belum ada perubahan data">
            Setiap perubahan uraian, volume, harga, struktur dan catatan tercatat di sini. Memindah panel atau mengganti workspace tidak tercatat karena tidak mengubah data proyek.
          </Empty>
        ) : (
          <table className="tbl hover">
            <tbody>
              {list.map((l, i) => {
                const r = l.itemId ? c.byId.get(l.itemId) : null;
                return (
                  <tr key={i} onClick={() => r && selectItem(r.id, true)}>
                    <td className="code" style={{ width: 52 }}>{fmtTime(l.t)}</td>
                    <td>{l.label}</td>
                    <td className="muted">{r ? `${r.path} ${r.name}` : ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export interface RekapRowView {
  id: string;
  no: string;
  name: string;
  amount: number;
  /** Bobot (%) terhadap total; null bila total tidak positif (dibagi nol ditolak). */
  bobot: number | null;
}

/**
 * Model baris panel Rekap (dipisah agar dapat diuji tanpa DOM).
 * - Baris tingkat atas = `parent` null, bukan hanya level 0: proyek flat tanpa bab
 *   (item level > 0 tanpa induk) tetap tampil, tidak "RAB masih kosong" saat total nonzero.
 * - Jumlah baris kanonis dialokasikan markup proyek sekali (sama dengan canonFactor laporan 02)
 *   dan bobot memakai A (subtotal sebelum pajak), bukan biaya langsung: pembilang dan
 *   penyebut satu basis sehingga jumlah bobot 100% dan paritas dengan laporan 02/Excel.
 */
export function rekapRowsModel(
  rows: Row[],
  canonAmountOf: (id: string) => number | undefined,
  totals: VersionedSummary | null,
): RekapRowView[] {
  const top = rows.filter((r) => r.parent === null);
  const factor = totals && totals.direct > 0 ? 1 + totals.markupAmount / totals.direct : 1;
  const basis = totals?.a ?? 0;
  return top.map((r) => {
    const canon = canonAmountOf(r.id);
    const amount = canon === undefined ? r.total : canon * factor;
    return { id: r.id, no: r.type === "group" ? r.no : "—", name: r.name, amount, bobot: basis > 0 ? (amount / basis) * 100 : null };
  });
}

export function RekapDoc(_: PanelProps) {
  const p = useProject();
  const c = useComputed();
  const sel = useSel();
  const ref = usePersistScroll("rekap");
  const ver = useVersionedSummary(p);
  if (!p || !c) return null;
  const sum = ver.status === "ok" ? ver.summary : null;
  const verMsg = ver.status === "rejected" || ver.status === "unavailable" || ver.status === "error" ? ver.message : "";
  const canonById = ver.status === "ok" ? new Map(ver.response.rows.map((r) => [r.id, r])) : null;
  const view = rekapRowsModel(c.rows, (id) => canonById?.get(id)?.amount, sum);
  const anc = sel ? (ancestors(c, sel)[0]?.id ?? sel) : null;
  const ppn = sum?.pajak ?? 0;
  const grand = sum?.totalAkhir ?? 0;
  const bulat = sum?.bulat ?? 0;
  const mx = Math.max(1, ...view.map((r) => r.amount));
  return (
    <div className="pan">
      <div className="pan-body pad" ref={ref}>
        <div className="doc-h">
          <b>REKAPITULASI RENCANA ANGGARAN BIAYA</b>
          <span>
            {p.info.name} · {p.info.lokasi || "lokasi belum diisi"} · Tahun {p.info.tahun}
          </span>
        </div>
        <table className="tbl hover rekap">
          <thead>
            <tr>
              <th style={{ width: 48 }}>No</th>
              <th>Uraian Pekerjaan</th>
              <th className="num" style={{ width: 150 }}>Jumlah Harga (Rp)</th>
              <th className="num" style={{ width: 62 }}>Bobot</th>
              <th style={{ width: "22%" }} />
            </tr>
          </thead>
          <tbody>
            {view.map((r) => (
              <tr key={r.id} className={cls(r.id === anc && "sel")} onClick={() => selectItem(r.id, true)} title="Klik untuk menuju bab ini di RAB">
                <td className="code">{r.no}</td>
                <td>{r.name}</td>
                <td className="num">{canonById ? fmt(r.amount, 2) : "—"}</td>
                <td className="num">{canonById && r.bobot !== null ? fmt(r.bobot, 2) : "—"}</td>
                <td>
                  <div className="bar">
                    <i style={{ width: `${canonById ? (r.amount / mx) * 100 : 0}%` }} />
                  </div>
                </td>
              </tr>
            ))}
            {!view.length && (
              <tr>
                <td colSpan={5} className="muted">
                  RAB masih kosong.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {sum ? (
          <>
            <table className="tbl hover rekap">
              <tfoot>
                <tr>
                  <td colSpan={2}>A. Jumlah pekerjaan (sebelum pajak, markup proyek sekali)</td>
                  <td className="num">{fmt(sum.a, 2)}</td>
                  <td colSpan={2} />
                </tr>
                <tr>
                  <td colSpan={2}>X. Pekerjaan tidak dikenakan pajak ([NONPPN] pada Item.source)</td>
                  <td className="num">{fmt(sum.x, 2)}</td>
                  <td colSpan={2} />
                </tr>
                <tr>
                  <td colSpan={2}>B. Dasar pengenaan pajak = A − X</td>
                  <td className="num">{fmt(sum.dpp, 2)}</td>
                  <td colSpan={2} />
                </tr>
                <tr>
                  <td colSpan={2}>C. PPN {fmt(sum.ppnRate, 0)}% × B</td>
                  <td className="num">{fmt(ppn, 2)}</td>
                  <td colSpan={2} />
                </tr>
                <tr>
                  <td colSpan={2}>D. Total akhir (A + C)</td>
                  <td className="num">{fmt(grand, 2)}</td>
                  <td colSpan={2} />
                </tr>
                <tr className="grand">
                  <td colSpan={2}>E. Total sesudah pembulatan proyek kanonis</td>
                  <td className="num">{fmt(bulat, 2)}</td>
                  <td colSpan={2} className="muted">
                    koreksi {fmt(sum.pembulatan, 2)}
                  </td>
                </tr>
              </tfoot>
            </table>
            <div className="terbilang">
              <b>Terbilang:</b> {terbilang(bulat)}
            </div>
            <div className="muted small">
              {ver.modeLabel} · Biaya langsung (dasar RAP): Rp {rp(sum.rap)} · {c.nItems} pekerjaan ({sum.taxableItems} dikenakan pajak · {sum.nonTaxItems} NONPPN) · pembulatan tercantum transparan
            </div>
          </>
        ) : (
          <div className="notice bad" data-versioned-unavailable role="alert">
            {ver.status === "loading" ? "Menghitung via mesin berversi…" : `Total rekap belum tersedia dari mesin berversi: ${verMsg}`}
          </div>
        )}
      </div>
    </div>
  );
}

const INFO_TXT: [keyof ProjectInfo, string][] = [["name", "Nama proyek"], ["lokasi", "Lokasi"], ["pemilik", "Pemilik / pengguna jasa"], ["sumberHarga", "Sumber harga"], ["acuan", "Acuan AHSP"]];
const INFO_NUM: [keyof ProjectInfo, string][] = [["tahun", "Tahun anggaran"], ["overhead", "Overhead (%)"], ["profit", "Profit (%)"], ["ppn", "PPN (%)"], ["durasi", "Durasi (minggu)"], ["minggu", "Minggu berjalan"], ["luas", "Luas bangunan (m²)"], ["lantai", "Jumlah lantai"]];
export function InfoProyekPanel(_: PanelProps) {
  const p = useProject();
  const c = useComputed();
  const ref = usePersistScroll("info");
  const ver = useVersionedSummary(p);
  if (!p || !c) return null;
  const verSum = ver.status === "ok" ? ver.summary : null;
  return (
    <div className="pan">
      <div className="pan-body pad" ref={ref}>
        <div className="frm wide">
          {INFO_TXT.map(([k, l]) => (
            <span key={k} style={{ display: "contents" }}>
              <label>{l}</label>
              <TextInput value={String(p.info[k])} onCommit={(s) => setInfo({ [k]: s })} />
            </span>
          ))}
          {INFO_NUM.map(([k, l]) => (
            <span key={k} style={{ display: "contents" }} data-info={k}>
              <label>{l}</label>
              <NumInput value={Number(p.info[k])} onCommit={(n) => setInfo({ [k]: n })} />
            </span>
          ))}
        </div>
        <div className="kv">
          <span>Total RAB (sebelum pajak, mesin berversi)</span>
          <b>{verSum ? `Rp ${rp(verSum.a)}` : "—"}</b>
          <span>Biaya per m²</span>
          <b>{verSum && p.info.luas > 0 ? `Rp ${rp(verSum.a / p.info.luas)}` : "—"}</b>
          <span>Model BIM</span>
          <b>{p.hasModel ? "Model contoh tertaut (simulasi)" : "Tidak digunakan"}</b>
        </div>
        <div className="muted small">Mengubah overhead / profit langsung memperbarui harga satuan seluruh pekerjaan ber-AHSP. Harga langsung dianggap sudah termasuk overhead dan profit.</div>
      </div>
    </div>
  );
}

export function ChartPanel(_: PanelProps) {
  const p = useProject();
  const c = useComputed();
  const sel = useSel();
  const ref = usePersistScroll("chart");
  if (!p || !c) return null;
  const top = c.rows.filter((r) => r.level === 0 && r.type === "group");
  const anc = sel ? (ancestors(c, sel)[0]?.id ?? sel) : null;
  const mx = Math.max(1, ...top.map((r) => r.total));
  const needs = resourceNeeds(p);
  const sum = (k: string) => needs.filter((n) => n.r.kind === k).reduce((s, n) => s + n.amount, 0);
  const comp: [string, number, string][] = [["Upah", sum("upah"), "c1"], ["Bahan", sum("bahan"), "c2"], ["Alat", sum("alat"), "c3"]];
  const lain = Math.max(0, c.totalDirect - comp.reduce((s, x) => s + x[1], 0));
  comp.push(["Harga langsung", lain, "c4"]);
  const tot = c.totalDirect || 1;
  return (
    <div className="pan">
      <div className="pan-body pad" ref={ref}>
        <div className="sub-h">Komposisi biaya langsung (Σ volume × koefisien × harga dasar)</div>
        <div className="stack">
          {comp.map(([n, v, k]) => (
            <i key={n} className={k} style={{ width: `${(v / tot) * 100}%` }} title={`${n}: Rp ${rp(v)} (${fmt((v / tot) * 100, 1)}%)`} />
          ))}
        </div>
        <div className="legend">
          {comp.map(([n, v, k]) => (
            <span key={n}>
              <i className={k} />
              {n} {fmt((v / tot) * 100, 1)}%
            </span>
          ))}
        </div>
        <div className="sub-h">Distribusi biaya per bab</div>
        {top.map((r) => (
          <button key={r.id} className={cls("hbar", r.id === anc && "sel")} onClick={() => selectItem(r.id, true)} title={`${r.no} ${r.name}: Rp ${rp(r.total)}`}>
            <span className="no">{r.no}</span>
            <span className="nm">{r.name}</span>
            <span className="bar">
              <i style={{ width: `${(r.total / mx) * 100}%` }} />
            </span>
            <span className="pc">{c.total ? fmt((r.total / c.total) * 100, 1) : "0"}%</span>
          </button>
        ))}
        {!top.length && <div className="muted">Belum ada bab.</div>}
        <SimTag>DATA CONTOH</SimTag>
      </div>
    </div>
  );
}
