"use client";
// Adapter jendela OS independen O15 untuk Titik Rancang Estimator NEXT.
//
// - Jendela Windows sungguhan (di luar jendela induk) untuk sheet RAB dan panel,
//   termasuk panel Multi-RAB; host native-nya di studio/src-tauri (window_o15*).
// - Hanya memanggil perintah lokal sempit window_o15_*; tidak ada jaringan,
//   tidak ada URL bebas, tidak ada label jendela bebas dari frontend.
// - Isolasi per proyek: setiap panggilan membawa projectId dan host menolak
//   jendela milik proyek lain.
// - Tanpa dependensi runtime @tauri-apps/api: memakai global window.__TAURI__
//   (withGlobalTauri) seperti adapters/desktop.ts.
// - Fallback bersih di browser biasa / Node: outcome "unavailable", bukan sukses palsu.
//
// Kontrak integrasi lengkap untuk A12 ada di agen/4/api.md.

import { getInvoke } from "./desktop";

/** Fungsi invoke Tauri; sama bentuknya dengan yang dipakai adapters/desktop.ts. */
export type InvokeFn = <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

export const WINDOW_O15_MAX_ID = 160;
export const WINDOW_O15_MAX_TITLE = 120;
export const WINDOW_O15_EVENT_CLOSE_REQUESTED = "o15-close-requested";
export const WINDOW_O15_EVENT_CLOSED = "o15-window-closed";
export const WINDOW_O15_UNAVAILABLE = "Jendela OS independen hanya tersedia pada aplikasi desktop.";
export const WINDOW_O15_KINDS = ["sheet", "panel"] as const;

export type WindowO15Kind = (typeof WINDOW_O15_KINDS)[number];
export type WindowO15CloseReason = "close" | "return" | "project-teardown";
export type WindowO15ClosedReason = WindowO15CloseReason | "forced" | "destroyed";

export interface WindowO15Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WindowO15Monitor {
  id: string;
  name: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  workX: number;
  workY: number;
  workWidth: number;
  workHeight: number;
  scaleFactor: number;
  primary: boolean;
}

export interface WindowO15Record {
  label: string;
  projectId: string;
  kind: WindowO15Kind;
  targetId: string;
  monitorId: string | null;
  bounds: WindowO15Bounds | null;
  phase: "open" | "close-requested";
  token: number | null;
  reason: WindowO15CloseReason | null;
}

export interface WindowO15OpenRequest {
  projectId: string;
  kind: WindowO15Kind;
  targetId: string;
  title?: string;
  monitorId?: string | null;
}

export interface WindowO15OpenResult {
  label: string;
  reused: boolean;
  monitorId: string | null;
  bounds: WindowO15Bounds | null;
}

export interface WindowO15Monitors {
  monitors: WindowO15Monitor[];
  primary: string | null;
}

export interface WindowO15Ticket {
  label: string;
  token: number;
  reason: WindowO15CloseReason;
}

export interface WindowO15Closed {
  label: string;
  projectId: string;
  kind: WindowO15Kind;
  targetId: string;
  reason: WindowO15ClosedReason;
}

export interface WindowO15DetachResult {
  label: string;
  monitorId: string | null;
  bounds: WindowO15Bounds | null;
}

export interface WindowO15CloseProjectResult {
  closed: number;
  windows: WindowO15Closed[];
}

/** Hasil seragam: jelas beda antara sukses, tidak tersedia (browser) dan galat shell. */
export type WindowO15Outcome<T> =
  | { status: "ok"; value: T }
  | { status: "unavailable"; message: string }
  | { status: "error"; message: string };

export interface WindowO15Bridge {
  available(): boolean;
  monitors(): Promise<WindowO15Outcome<WindowO15Monitors>>;
  open(request: WindowO15OpenRequest): Promise<WindowO15Outcome<WindowO15OpenResult>>;
  focus(projectId: string, label: string): Promise<WindowO15Outcome<{ label: string }>>;
  detach(projectId: string, label: string, monitorId: string): Promise<WindowO15Outcome<WindowO15DetachResult>>;
  requestClose(projectId: string, label: string, reason?: "close" | "return"): Promise<WindowO15Outcome<WindowO15Ticket>>;
  confirmClose(projectId: string, label: string, token: number): Promise<WindowO15Outcome<WindowO15Closed>>;
  cancelClose(projectId: string, label: string, token: number): Promise<WindowO15Outcome<{ label: string }>>;
  forceClose(projectId: string, label: string): Promise<WindowO15Outcome<WindowO15Closed>>;
  closeProject(projectId: string): Promise<WindowO15Outcome<WindowO15CloseProjectResult>>;
  list(projectId: string): Promise<WindowO15Outcome<WindowO15Record[]>>;
}

// ---------- Validasi bentuk (pertahanan berlapis; Rust tetap otoritas final) ----------

const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

/** Id proyek/target valid: teks tak kosong, tanpa spasi tepi, tanpa kontrol, <= max karakter. */
export function validWindowO15Ident(raw: unknown, max: number = WINDOW_O15_MAX_ID): raw is string {
  return (
    typeof raw === "string" &&
    raw.length > 0 &&
    raw === raw.trim() &&
    [...raw].length <= max &&
    !CONTROL.test(raw)
  );
}

/** Teks bebas (judul, id monitor) valid: boleh berspasi dalam, tanpa kontrol, <= max karakter. */
export function validWindowO15Text(raw: unknown, max: number): raw is string {
  return typeof raw === "string" && raw.length > 0 && [...raw].length <= max && !CONTROL.test(raw);
}

export function isWindowO15Kind(raw: unknown): raw is WindowO15Kind {
  return raw === "sheet" || raw === "panel";
}

export function isWindowO15CloseReason(raw: unknown): raw is WindowO15CloseReason {
  return raw === "close" || raw === "return" || raw === "project-teardown";
}

// ---------- Kontrak query jendela anak ----------

export interface WindowO15Target {
  kind: WindowO15Kind;
  projectId: string;
  targetId: string;
}

export type WindowO15QueryParse =
  | { status: "none" }
  | { status: "ok"; target: WindowO15Target }
  | { status: "invalid"; message: string };

/** Target jendela untuk satu sheet RAB (id node/sheet Multi-RAB). */
export function windowO15TargetForSheet(projectId: string, sheetId: string): WindowO15Target {
  return { kind: "sheet", projectId, targetId: sheetId };
}

/** Target jendela untuk satu panel docking (mis. "doc.rab", panel Multi-RAB). */
export function windowO15TargetForPanel(projectId: string, panelId: string): WindowO15Target {
  return { kind: "panel", projectId, targetId: panelId };
}

/**
 * Query URL jendela anak. Nilai di-encode; perbandingan kontrak bersifat
 * semantik setelah decode (encodeURIComponent vs persen-encode Rust boleh beda).
 */
export function windowO15Query(target: WindowO15Target): string {
  if (!isWindowO15Kind(target.kind) || !validWindowO15Ident(target.projectId) || !validWindowO15Ident(target.targetId)) {
    throw new Error("Target jendela O15 tidak valid (kind, projectId, targetId).");
  }
  return `o15=${target.kind}&project=${encodeURIComponent(target.projectId)}&target=${encodeURIComponent(target.targetId)}`;
}

/**
 * Baca query jendela anak. "none" = jendela utama biasa; "invalid" = ada
 * parameter O15 tetapi rusak/tidak lengkap (jangan menebak target).
 */
export function parseWindowO15Query(search: string): WindowO15QueryParse {
  const raw = (search ?? "").trim().replace(/^\?/, "");
  if (!raw) return { status: "none" };
  let marker: string | null = null;
  let project: string | null = null;
  let target: string | null = null;
  for (const part of raw.split("&")) {
    if (!part) continue;
    const eq = part.indexOf("=");
    if (eq < 0) return { status: "invalid", message: `Bagian query '${part}' tanpa '='.` };
    const key = part.slice(0, eq);
    const value = part.slice(eq + 1);
    if (key === "o15") {
      if (marker !== null) return { status: "invalid", message: "Parameter o15 ganda." };
      marker = value;
    } else if (key === "project") {
      if (project !== null) return { status: "invalid", message: "Parameter project ganda." };
      project = value;
    } else if (key === "target") {
      if (target !== null) return { status: "invalid", message: "Parameter target ganda." };
      target = value;
    }
  }
  if (marker === null && project === null && target === null) return { status: "none" };
  if (!isWindowO15Kind(marker) || project === null || target === null) {
    return { status: "invalid", message: "Query jendela O15 tidak lengkap atau jenisnya tidak dikenal." };
  }
  let projectId: string;
  let targetId: string;
  try {
    projectId = decodeURIComponent(project);
    targetId = decodeURIComponent(target);
  } catch {
    return { status: "invalid", message: "Query jendela O15 memuat persen-encode yang rusak." };
  }
  if (!validWindowO15Ident(projectId) || !validWindowO15Ident(targetId)) {
    return { status: "invalid", message: "Id proyek/target jendela O15 tidak valid." };
  }
  return { status: "ok", target: { kind: marker, projectId, targetId } };
}

// ---------- Penjaga bentuk respons shell ----------

function errMessage(err: unknown): string {
  if (typeof err === "string" && err.trim()) return err.trim();
  if (err instanceof Error && err.message.trim()) return err.message.trim();
  return "Kesalahan tidak diketahui pada jembatan jendela O15";
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isInt(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && Number.isInteger(v);
}

function isNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function nullableStr(v: unknown): v is string | null {
  return v === null || typeof v === "string";
}

/** undefined = bentuk rusak; null = memang tidak ada. */
function readBounds(v: unknown): WindowO15Bounds | null | undefined {
  if (v === null || v === undefined) return null;
  if (!isObj(v)) return undefined;
  const { x, y, width, height } = v;
  if (!isInt(x) || !isInt(y) || !isInt(width) || !isInt(height) || width < 0 || height < 0) return undefined;
  return { x, y, width, height };
}

function readMonitor(v: unknown): WindowO15Monitor | null {
  if (!isObj(v)) return null;
  const { id, name, x, y, width, height, workX, workY, workWidth, workHeight, scaleFactor, primary } = v;
  if (!validWindowO15Text(id, WINDOW_O15_MAX_ID)) return null;
  if (!nullableStr(name)) return null;
  if (!isInt(x) || !isInt(y) || !isInt(width) || !isInt(height)) return null;
  if (width <= 0 || height <= 0) return null;
  if (!isInt(workX) || !isInt(workY) || !isInt(workWidth) || !isInt(workHeight)) return null;
  if (workWidth <= 0 || workHeight <= 0) return null;
  if (!isNum(scaleFactor) || scaleFactor <= 0) return null;
  if (typeof primary !== "boolean") return null;
  return { id, name, x, y, width, height, workX, workY, workWidth, workHeight, scaleFactor, primary };
}

function readRecord(v: unknown): WindowO15Record | null {
  if (!isObj(v)) return null;
  const { label, projectId, kind, targetId, monitorId, bounds, phase, token, reason } = v;
  if (!validWindowO15Text(label, WINDOW_O15_MAX_ID)) return null;
  if (!validWindowO15Ident(projectId) || !isWindowO15Kind(kind) || !validWindowO15Ident(targetId)) return null;
  if (!nullableStr(monitorId)) return null;
  const b = readBounds(bounds);
  if (b === undefined) return null;
  if (phase !== "open" && phase !== "close-requested") return null;
  if (phase === "open") {
    // Jendela terbuka tidak boleh membawa token/alasan tutup: itu fase basi yang
    // dapat membuat pembatalan memakai token yang tidak berlaku.
    if (token !== null || reason !== null) return null;
  } else {
    if (!isInt(token) || token <= 0) return null;
    if (!isWindowO15CloseReason(reason)) return null;
  }
  return { label, projectId, kind, targetId, monitorId, bounds: b, phase, token, reason };
}

function readTicket(v: unknown): WindowO15Ticket | null {
  if (!isObj(v)) return null;
  const { label, token, reason } = v;
  if (!validWindowO15Text(label, WINDOW_O15_MAX_ID)) return null;
  if (!isInt(token) || token <= 0) return null;
  if (!isWindowO15CloseReason(reason)) return null;
  return { label, token, reason };
}

function readClosed(v: unknown): WindowO15Closed | null {
  if (!isObj(v)) return null;
  const { label, projectId, kind, targetId, reason } = v;
  if (!validWindowO15Text(label, WINDOW_O15_MAX_ID)) return null;
  if (!validWindowO15Ident(projectId) || !isWindowO15Kind(kind) || !validWindowO15Ident(targetId)) return null;
  if (reason !== "close" && reason !== "return" && reason !== "project-teardown" && reason !== "forced" && reason !== "destroyed") return null;
  return { label, projectId, kind, targetId, reason };
}

// ---------- Jembatan ----------

function bad(message: string): { status: "error"; message: string } {
  return { status: "error", message };
}

/**
 * Buat jembatan dengan sumber invoke yang dapat diganti untuk uji.
 * `getInvokeFn` dipanggil tiap operasi sehingga aman di SSR/Node (tanpa window).
 */
export function createWindowO15(getInvokeFn: () => InvokeFn | null = getInvoke): WindowO15Bridge {
  async function call(cmd: string, args: Record<string, unknown>): Promise<WindowO15Outcome<unknown>> {
    const invoke = getInvokeFn();
    if (!invoke) return { status: "unavailable", message: WINDOW_O15_UNAVAILABLE };
    try {
      return { status: "ok", value: await invoke(cmd, args) };
    } catch (err) {
      return { status: "error", message: errMessage(err) };
    }
  }

  return {
    available: () => getInvokeFn() !== null,

    async monitors() {
      const out = await call("window_o15_monitors", {});
      if (out.status !== "ok") return out;
      const v = out.value;
      if (!isObj(v) || !Array.isArray(v.monitors) || !nullableStr(v.primary)) {
        return bad("Respons daftar monitor dari shell tidak lengkap.");
      }
      const monitors: WindowO15Monitor[] = [];
      for (const item of v.monitors) {
        const m = readMonitor(item);
        if (!m) return bad("Entri monitor dari shell tidak valid.");
        monitors.push(m);
      }
      if (v.primary !== null && !monitors.some((m) => m.id === v.primary)) {
        return bad("Monitor utama dari shell tidak ada di daftar monitor.");
      }
      return { status: "ok", value: { monitors, primary: v.primary } };
    },

    async open(request) {
      if (!validWindowO15Ident(request?.projectId) || !isWindowO15Kind(request?.kind) || !validWindowO15Ident(request?.targetId)) {
        return bad("Permintaan buka jendela tidak lengkap (projectId, kind, targetId).");
      }
      if (request.title !== undefined && !validWindowO15Text(request.title, WINDOW_O15_MAX_TITLE)) {
        return bad("Judul jendela tidak valid (kosong/kontrol/terlalu panjang).");
      }
      if (request.monitorId !== undefined && request.monitorId !== null && !validWindowO15Text(request.monitorId, WINDOW_O15_MAX_ID)) {
        return bad("monitorId tidak valid.");
      }
      const out = await call("window_o15_open", {
        projectId: request.projectId,
        kind: request.kind,
        targetId: request.targetId,
        title: request.title ?? null,
        monitorId: request.monitorId ?? null,
      });
      if (out.status !== "ok") return out;
      const v = out.value;
      if (!isObj(v) || !validWindowO15Text(v.label, WINDOW_O15_MAX_ID) || typeof v.reused !== "boolean" || !nullableStr(v.monitorId)) {
        return bad("Respons buka jendela dari shell tidak lengkap.");
      }
      const bounds = readBounds(v.bounds);
      if (bounds === undefined) return bad("Batas jendela dari shell tidak valid.");
      return { status: "ok", value: { label: v.label, reused: v.reused, monitorId: v.monitorId, bounds } };
    },

    async focus(projectId, label) {
      if (!validWindowO15Ident(projectId) || !validWindowO15Text(label, WINDOW_O15_MAX_ID)) return bad("focus butuh projectId dan label jendela.");
      const out = await call("window_o15_focus", { projectId, label });
      if (out.status !== "ok") return out;
      const v = out.value;
      if (!isObj(v) || v.label !== label) return bad("Respons fokus jendela dari shell tidak cocok.");
      return { status: "ok", value: { label } };
    },

    async detach(projectId, label, monitorId) {
      if (!validWindowO15Ident(projectId) || !validWindowO15Text(label, WINDOW_O15_MAX_ID)) return bad("detach butuh projectId dan label jendela.");
      if (!validWindowO15Text(monitorId, WINDOW_O15_MAX_ID)) return bad("detach butuh monitorId yang valid.");
      const out = await call("window_o15_detach", { projectId, label, monitorId });
      if (out.status !== "ok") return out;
      const v = out.value;
      if (!isObj(v) || v.label !== label || !nullableStr(v.monitorId)) return bad("Respons lepas jendela dari shell tidak lengkap.");
      const bounds = readBounds(v.bounds);
      if (bounds === undefined) return bad("Batas jendela dari shell tidak valid.");
      return { status: "ok", value: { label, monitorId: v.monitorId, bounds } };
    },

    async requestClose(projectId, label, reason = "close") {
      if (!validWindowO15Ident(projectId) || !validWindowO15Text(label, WINDOW_O15_MAX_ID)) return bad("requestClose butuh projectId dan label jendela.");
      if (reason !== "close" && reason !== "return") return bad("Alasan tutup hanya 'close' atau 'return'.");
      const out = await call("window_o15_request_close", { projectId, label, reason });
      if (out.status !== "ok") return out;
      const t = readTicket(out.value);
      if (!t || t.label !== label || t.reason !== reason) return bad("Respons permintaan tutup dari shell tidak lengkap.");
      return { status: "ok", value: t };
    },

    async confirmClose(projectId, label, token) {
      if (!validWindowO15Ident(projectId) || !validWindowO15Text(label, WINDOW_O15_MAX_ID)) return bad("confirmClose butuh projectId dan label jendela.");
      if (!isInt(token) || token <= 0) return bad("Token tutup tidak valid.");
      const out = await call("window_o15_confirm_close", { projectId, label, token });
      if (out.status !== "ok") return out;
      const c = readClosed(out.value);
      if (!c || c.label !== label || c.projectId !== projectId) return bad("Respons konfirmasi tutup dari shell tidak lengkap.");
      return { status: "ok", value: c };
    },

    async cancelClose(projectId, label, token) {
      if (!validWindowO15Ident(projectId) || !validWindowO15Text(label, WINDOW_O15_MAX_ID)) return bad("cancelClose butuh projectId dan label jendela.");
      if (!isInt(token) || token <= 0) return bad("Token tutup tidak valid.");
      const out = await call("window_o15_cancel_close", { projectId, label, token });
      if (out.status !== "ok") return out;
      const v = out.value;
      if (!isObj(v) || v.label !== label) return bad("Respons batal tutup dari shell tidak lengkap.");
      return { status: "ok", value: { label } };
    },

    async forceClose(projectId, label) {
      if (!validWindowO15Ident(projectId) || !validWindowO15Text(label, WINDOW_O15_MAX_ID)) return bad("forceClose butuh projectId dan label jendela.");
      const out = await call("window_o15_force_close", { projectId, label });
      if (out.status !== "ok") return out;
      const c = readClosed(out.value);
      if (!c || c.label !== label || c.projectId !== projectId) return bad("Respons tutup paksa dari shell tidak lengkap.");
      return { status: "ok", value: c };
    },

    async closeProject(projectId) {
      if (!validWindowO15Ident(projectId)) return bad("closeProject butuh projectId.");
      const out = await call("window_o15_close_project", { projectId });
      if (out.status !== "ok") return out;
      const v = out.value;
      if (!isObj(v) || !isInt(v.closed) || v.closed < 0 || !Array.isArray(v.windows)) {
        return bad("Respons tutup proyek dari shell tidak lengkap.");
      }
      const windows: WindowO15Closed[] = [];
      for (const item of v.windows) {
        const c = readClosed(item);
        if (!c || c.projectId !== projectId) return bad("Entri jendela tertutup dari shell tidak valid.");
        // Teardown proyek tidak boleh menyamar sebagai alasan lain (mis. return)
        // yang akan memicu pemulihan panel.
        if (c.reason !== "project-teardown") return bad("Alasan jendela tertutup dari shell harus project-teardown.");
        windows.push(c);
      }
      if (windows.length !== v.closed) return bad("Jumlah jendela tertutup dari shell tidak cocok.");
      return { status: "ok", value: { closed: v.closed, windows } };
    },

    async list(projectId) {
      if (!validWindowO15Ident(projectId)) return bad("list butuh projectId.");
      const out = await call("window_o15_list", { projectId });
      if (out.status !== "ok") return out;
      if (!Array.isArray(out.value)) return bad("Respons daftar jendela dari shell harus array.");
      const records: WindowO15Record[] = [];
      for (const item of out.value) {
        const r = readRecord(item);
        if (!r || r.projectId !== projectId) return bad("Entri daftar jendela dari shell tidak valid.");
        records.push(r);
      }
      return { status: "ok", value: records };
    },
  };
}

/** Jembatan hidup untuk aplikasi: invoke Tauri dibaca saat dipanggil. */
export const windowO15: WindowO15Bridge = createWindowO15();

// ---------- Event jendela (opsional, gagal dengan jujur) ----------

interface TauriEventListen {
  listen<T>(
    event: string,
    handler: (event: { event: string; id: number; payload: T }) => void,
    options?: { target?: unknown },
  ): Promise<() => void>;
}

export interface WindowO15EventHandlers {
  /** Permintaan tutup dari host: simpan dulu, lalu konfirmasi/batalkan. */
  closeRequested?: (ticket: WindowO15Ticket) => void;
  /** Jendela benar-benar tertutup: pulihkan panel di jendela utama. */
  windowClosed?: (closed: WindowO15Closed) => void;
}

export interface WindowO15Listener {
  unsubscribe: () => void;
  /** Event yang gagal didengarkan (izin/runtime); UI harus tetap menyegarkan saat fokus. */
  errors: string[];
}

/**
 * Dengarkan event O15 bila runtime menyediakan event plugin. Tidak pernah melempar:
 * tanpa Tauri/izin, hasilnya listener kosong dengan errors terisi.
 */
export async function listenWindowO15(
  handlers: WindowO15EventHandlers = {},
  options: { windowLabel?: string } = {},
): Promise<WindowO15Listener> {
  const unlisteners: Array<() => void> = [];
  const errors: string[] = [];
  const noop: WindowO15Listener = { unsubscribe: () => {}, errors };
  if (typeof window === "undefined") return noop;
  const tauri = (window as unknown as { __TAURI__?: { event?: { listen?: TauriEventListen["listen"] }; window?: { getCurrentWindow?: () => { label?: string } } } }).__TAURI__;
  const listen = tauri?.event?.listen;
  if (typeof listen !== "function") return noop;
  let label = options.windowLabel;
  if (!label) {
    try {
      label = tauri?.window?.getCurrentWindow?.()?.label;
    } catch {
      label = undefined;
    }
  }
  // Event O15 dikirim ke label tertentu (emit_to), jadi listener harus mendaftar
  // pada target label itu; target "Any" tidak menerima event berlabel.
  const listenOpts = label ? { target: { kind: "AnyLabel", label } } : undefined;

  const subscribe = async <T,>(event: string, deliver: (payload: T) => void): Promise<void> => {
    try {
      const un = await listen<T>(event, (e) => deliver(e?.payload), listenOpts);
      if (typeof un === "function") unlisteners.push(un);
      else errors.push(`Event ${event}: pendengar tidak dapat dilepas.`);
    } catch (err) {
      errors.push(`Event ${event}: ${errMessage(err)}`);
    }
  };

  if (handlers.closeRequested) {
    await subscribe<unknown>(WINDOW_O15_EVENT_CLOSE_REQUESTED, (payload) => {
      const t = readTicket(payload);
      if (t) handlers.closeRequested?.(t);
    });
  }
  if (handlers.windowClosed) {
    await subscribe<unknown>(WINDOW_O15_EVENT_CLOSED, (payload) => {
      const c = readClosed(payload);
      if (c) handlers.windowClosed?.(c);
    });
  }
  return {
    unsubscribe: () => {
      for (const un of unlisteners.splice(0)) {
        try {
          un();
        } catch {
          /* sudah dilepas */
        }
      }
    },
    errors,
  };
}
