import { activities, compute, summarize, type Act, type Computed } from "./compute";
import { isIsoDate } from "./harianNotes";
import { cashFlow } from "./integration";
import { listSheets } from "./multiO";
import type { Project } from "./types";

/**
 * Kalender jadwal sah bila tanggal mulai kosong/bawaan (sama dengan
 * analyzeSheet MultiKendali) atau tanggal ISO nyata. Tanggal tersimpan
 * pengguna hanya dibaca — tidak pernah diperbaiki atau diubah diam-diam.
 */
export function scheduleCalendarValid(p: Project): boolean {
  const rawStart = p.schedule?.calendar?.startDate;
  return rawStart === undefined || rawStart === "" || isIsoDate(rawStart);
}

export interface UnscheduledItem {
  itemId: string;
  name: string;
  /** Biaya langsung (RAP) item. */
  amount: number;
  /** Nilai RAB (A) item, sebelum PPN. */
  contract: number;
  reason: string;
}

export interface ScheduleCoverage {
  /** Biaya langsung seluruh item (RAP). */
  budget: number;
  /** Biaya langsung item yang tercakup aktivitas jadwal. */
  scheduled: number;
  /** Biaya langsung item yang belum tercakup. */
  unscheduled: number;
  /** Nilai RAB (A, sebelum PPN) seluruh item. */
  contract: number;
  /** Nilai RAB item yang tercakup aktivitas jadwal. */
  scheduledContract: number;
  /** Nilai RAB item yang belum tercakup. */
  unscheduledContract: number;
  unscheduledItems: UnscheduledItem[];
}

/**
 * Basis biaya langsung (RAP), tanpa pajak. Setiap baris pekerjaan dihitung sekali.
 * `contract*` memakai nilai RAB (Row.total, sudah termasuk markup) agar dapat
 * dibandingkan langsung dengan status RAB; `budget/scheduled/unscheduled` tetap
 * basis biaya langsung agar identik dengan RAP.
 */
export function scheduleCoverage(p: Project, acts: readonly Act[] = activities(p, 0), c: Computed = compute(p), calendarValid?: boolean): ScheduleCoverage {
  // Bila pemanggil tidak menyatakan validitas, turunkan dari tanggal kalender
  // tersimpan. Pemanggil yang sudah menghitungnya (panel, MultiKendali) tetap
  // dapat melewatkannya secara eksplisit dengan nilai yang sama.
  const kalenderSah = calendarValid ?? scheduleCalendarValid(p);
  const leaves = new Set(acts.filter((a) => !a.summary && Number.isFinite(a.start) && a.start >= 0 && Number.isFinite(a.end) && a.end > a.start).map((a) => a.id));
  const covered = new Map<string, boolean>();
  const result: ScheduleCoverage = {
    budget: 0, scheduled: 0, unscheduled: 0,
    contract: 0, scheduledContract: 0, unscheduledContract: 0,
    unscheduledItems: [],
  };
  // compute.rows mengikuti urutan hierarki RAB, induk selalu mendahului anak.
  for (const row of c.rows) {
    const included = kalenderSah && (leaves.has(row.id) || (row.parent !== null && covered.get(row.parent) === true));
    covered.set(row.id, included);
    if (row.type !== "item") continue;
    result.budget += row.totalDirect;
    result.contract += row.total;
    if (included) {
      result.scheduled += row.totalDirect;
      result.scheduledContract += row.total;
    } else {
      result.unscheduled += row.totalDirect;
      result.unscheduledContract += row.total;
      let indukTerjadwal: { start: number; dur: number } | null = null;
      let par = row.parent;
      while (par) {
        const jadwal = p.sched?.[par];
        if (jadwal) { indukTerjadwal = jadwal; break; }
        par = c.byId.get(par)?.parent ?? null;
      }
      const reason = !kalenderSah
        ? "Tanggal mulai kalender jadwal tidak sah"
        : p.sched?.[row.id]
          ? "Jadwal baris tidak sah (mulai negatif atau durasi kosong)"
          : indukTerjadwal
            ? "Jadwal bab induk tidak sah (mulai negatif atau durasi kosong)"
            : row.parent === null
              ? "Pekerjaan bebas tanpa aktivitas jadwal"
              : "Tidak ada aktivitas jadwal yang mencakup pekerjaan";
      result.unscheduledItems.push({ itemId: row.id, name: row.name, amount: row.totalDirect, contract: row.total, reason });
    }
  }
  return result;
}

/**
 * Ringkasan status RAB yang dipakai untuk rekonsiliasi. Bentuknya sengaja
 * struktural agar `Summary` (compute.ts) maupun `VersionedSummary` (jalur
 * kanonis di adapters/compute.ts) dapat diberikan tanpa konversi angka.
 */
export interface ScheduleStatusBasis {
  a: number;
  x: number;
  dpp: number;
  ppnRate: number;
  pajak: number;
  totalAkhir: number;
  bulat: number;
  pembulatan: number;
  rap: number;
}

/**
 * Basis arus kas pada rekonsiliasi ini. Tiap angka tetap pada dasarnya sendiri dan
 * tidak dipaksa sama: `planned` adalah rencana biaya langsung (RAP) daun terjadwal
 * dari sumber tunggal `cashFlow` (integration.ts, sama dengan panel CommercialDoc
 * dan laporan 33/36); `scheduledDirect` adalah biaya langsung item yang benar-benar
 * tercakup jadwal sah (digerbang kalender, item dihitung sekali pada coverage);
 * tagihan/pembayaran/retensi/DP adalah termin tersimpan pada basis RAB neto.
 */
export interface ScheduleCashflowBasis {
  /** Σ cashFlow(p).planned — biaya langsung daun tersebar linear per minggu (termasuk daun tak sah/ganda apa adanya). */
  planned: number;
  /** coverage.scheduled — biaya langsung item tercakup jadwal sah (kalender sah; item sekali). */
  scheduledDirect: number;
  /** planned − scheduledDirect: selisih antarbasis yang harus dijelaskan, bukan angka hilang. */
  selisihPlannedTerjadwal: number;
  /** Σ terms.gross tersimpan (bruto termin, sebelum retensi & pengembalian DP). */
  termsGross: number;
  /** Σ terms.net tersimpan — tagihan neto; sumber billing cashFlow/Laporan. */
  billingNet: number;
  /** Σ payments.amount tersimpan. */
  payment: number;
  /** Σ actualEntries.amount tersimpan (arus kas aktual CommercialDoc). */
  actualEntries: number;
  /** Σ terms.retention tersimpan. */
  retentionAmount: number;
  /** Σ terms.downPayment tersimpan (pengembalian uang muka pada termin). */
  downPaymentAmount: number;
  /** Tarif retensi tersimpan; bawaan aplikasi 5% (makeTerm/control.tsx). */
  retentionPct: number;
  /** Tarif pengembalian DP tersimpan; bawaan aplikasi 0% — bukan bawaan 20% pada OPUS projectModel/SONNET projectSchedule yang tidak diadopsi. */
  downPaymentPct: number;
}

export interface ScheduleReconciliation {
  status: ScheduleStatusBasis;
  coverage: ScheduleCoverage;
  /** Rekonsiliasi arus kas (planned RAP vs terjadwal langsung vs termin tersimpan) pada basis masing-masing. */
  cashflow: ScheduleCashflowBasis;
  /** Validitas tanggal mulai kalender jadwal (eksplisit dari pemanggil, atau diturunkan dari tanggal tersimpan). */
  calendarValid: boolean;
  /** Seluruh baris item RAB pada lingkup ini. */
  jumlahItem: number;
  /** Item yang benar-benar tercakup aktivitas jadwal sah pada kalender sah. */
  jumlahItemTerjadwal: number;
  /**
   * Cakupan lengkap: kalender sah, tidak ada kegiatan daun tidak sah, ada
   * item untuk dibandingkan, dan tidak ada item belum tercakup — termasuk
   * item bernilai nol, yang tidak boleh hilang hanya karena nominalnya Rp0.
   */
  cakupanLengkap: boolean;
  /** scheduled/budget × 100 pada basis biaya langsung (RAP); null bila pembagi nol (bukan 0%). */
  persenCakupanLangsung: number | null;
  /** scheduledContract/contract × 100 pada basis nilai RAB A sebelum PPN; null bila pembagi nol (bukan 0%). */
  persenCakupanKontrak: number | null;
  activityCount: number;
  /** Kegiatan daun yang tidak sah (mulai negatif, akhir <= mulai) dan tidak dihitung sebagai jadwal. */
  activityInvalid: number;
  /** Jumlah nilai RAB kegiatan daun sah menurut minggu relatif (Row.total). Bila kalender tak sah nilai ini tetap dijumlahkan apa adanya agar selisih terhadap cakupan (0) terlihat dan dapat dijelaskan — bukan bukti cakupan. */
  activityContract: number;
  /** Jumlah biaya langsung kegiatan daun (Row.totalDirect). */
  activityDirect: number;
  /** status.a − activityContract: selisih yang dilihat pengguna antara status dan jadwal. */
  selisih: number;
  /** status.a − coverage.contract: ringkasan status vs penjumlahan item (dokumen/rekap). */
  selisihStatus: number;
  /** coverage.scheduledContract − activityContract: item tercakup vs kegiatan (tumpang tindih/hilang). */
  selisihKegiatan: number;
  /** status.a − status.rap: markup yang sudah ada pada status. */
  markup: number;
  /** coverage.contract − coverage.budget: markup yang terbaca dari baris item. */
  markupItems: number;
  /** Selisih status−jadwal sama dengan nilai item belum tercakup dan tidak ada selisih lain. */
  terjelaskan: boolean;
  /** status.a − activityContract == 0 secara nominal saja, tanpa syarat validitas/cakupan pada `setara`. */
  nominalSama: boolean;
  /**
   * Kesetaraan yang boleh dinyatakan: nominal sama DAN kalender sah, semua
   * kegiatan daun sah, semua item tercakup, dan basis status/item/kegiatan
   * konsisten. Cakupan 0% (mis. kalender tak sah), jadwal kosong, atau
   * kesamaan 0 = 0 dari item bernilai nol yang belum terjadwal tidak pernah
   * mencapai keadaan ini.
   */
  setara: boolean;
  /** Ada basis yang tidak cocok (status/baris, item/kegiatan, langsung, markup) selain pajak/pembulatan. */
  perluPerhatian: boolean;
  warnings: string[];
}

const near = (a: number, b: number): boolean => {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.abs(a - b) <= 0.01 + 1e-12 * Math.max(Math.abs(a), Math.abs(b));
};

/**
 * Rekonsiliasi jadwal terhadap status RAB: dasar angka, lingkup, dan selisih
 * yang dapat dijelaskan dari data. Tidak pernah memaksa angka sama dan tidak
 * mengubah rumus PPN/pembulatan; PPN dan pembulatan status hanya dilaporkan
 * sebagai di luar basis nilai jadwal.
 *
 * `opts.status` kosong = summarize(p) (sumber tunggal di compute.ts). Pemanggil
 * UI dapat memberi ringkasan kanonis berversi bila tersedia. `opts.calendarValid`
 * kosong = diturunkan dari tanggal mulai kalender tersimpan (scheduleCalendarValid)
 * tanpa mengubah tanggal itu.
 */
export function scheduleReconciliation(
  p: Project,
  opts: { acts?: readonly Act[]; c?: Computed; calendarValid?: boolean; status?: ScheduleStatusBasis } = {},
): ScheduleReconciliation {
  const acts = opts.acts ?? activities(p, 0);
  const c = opts.c ?? compute(p);
  const calendarValid = opts.calendarValid ?? scheduleCalendarValid(p);
  const coverage = scheduleCoverage(p, acts, c, calendarValid);
  const status: ScheduleStatusBasis = opts.status ?? summarize(p);
  const leaves = acts.filter((a) => !a.summary);
  const validLeaves = leaves.filter((a) => Number.isFinite(a.start) && a.start >= 0 && Number.isFinite(a.end) && a.end > a.start);
  const activityInvalid = leaves.length - validLeaves.length;
  const activityContract = validLeaves.reduce((s, a) => s + a.row.total, 0);
  const activityDirect = validLeaves.reduce((s, a) => s + a.row.totalDirect, 0);
  const selisih = status.a - activityContract;
  const sisaTidakTerjelaskan = selisih - coverage.unscheduledContract;
  const selisihStatus = status.a - coverage.contract;
  const selisihKegiatan = coverage.scheduledContract - activityContract;
  const markup = status.a - status.rap;
  const markupItems = coverage.contract - coverage.budget;
  // Basis arus kas: planned dari sumber tunggal cashFlow (integration.ts) — bukan mesin
  // kedua. Planned itu daun apa adanya (tanpa gerbang kalender, termasuk daun tak
  // sah/ganda), sedangkan coverage.scheduled menghitung item sekali hanya bila
  // kalender+jadwal sah; selisih keduanya dijelaskan pada warnings, tidak dipaksa nol.
  // Termin tersimpan dibaca apa adanya (gross/retensi/DP/neto); tarif hanya dilaporkan
  // pada kebijakan aplikasi (retensi 5 / DP 0 bila kosong, sama dengan makeTerm).
  const terms = p.commercial?.terms ?? [];
  const retentionPctStored = p.commercial?.retentionPct;
  const downPaymentPctStored = p.commercial?.downPaymentPct;
  const retentionPct = typeof retentionPctStored === "number" && Number.isFinite(retentionPctStored) && retentionPctStored >= 0 && retentionPctStored <= 100 ? retentionPctStored : 5;
  const downPaymentPct = typeof downPaymentPctStored === "number" && Number.isFinite(downPaymentPctStored) && downPaymentPctStored >= 0 && downPaymentPctStored <= 100 ? downPaymentPctStored : 0;
  const cashflow: ScheduleCashflowBasis = {
    planned: cashFlow(p).reduce((s, w) => s + w.planned, 0),
    scheduledDirect: coverage.scheduled,
    selisihPlannedTerjadwal: 0,
    termsGross: terms.reduce((s, t) => s + t.gross, 0),
    billingNet: terms.reduce((s, t) => s + t.net, 0),
    payment: (p.commercial?.payments ?? []).reduce((s, x) => s + x.amount, 0),
    actualEntries: (p.commercial?.actualEntries ?? []).reduce((s, x) => s + x.amount, 0),
    retentionAmount: terms.reduce((s, t) => s + t.retention, 0),
    downPaymentAmount: terms.reduce((s, t) => s + t.downPayment, 0),
    retentionPct,
    downPaymentPct,
  };
  cashflow.selisihPlannedTerjadwal = cashflow.planned - cashflow.scheduledDirect;
  const terjelaskan = near(selisihStatus, 0) && near(selisihKegiatan, 0) && near(selisih, coverage.unscheduledContract);
  const nominalSama = near(selisih, 0);
  const jumlahItem = c.rows.reduce((s, r) => s + (r.type === "item" ? 1 : 0), 0);
  const jumlahItemTerjadwal = jumlahItem - coverage.unscheduledItems.length;
  const persenCakupan = (terjadwal: number, dasar: number): number | null =>
    Number.isFinite(terjadwal) && Number.isFinite(dasar) && dasar > 0 ? (terjadwal / dasar) * 100 : null;
  const persenCakupanLangsung = persenCakupan(coverage.scheduled, coverage.budget);
  const persenCakupanKontrak = persenCakupan(coverage.scheduledContract, coverage.contract);
  const cakupanLengkap =
    calendarValid &&
    activityInvalid === 0 &&
    jumlahItem > 0 &&
    coverage.unscheduledItems.length === 0 &&
    near(coverage.unscheduledContract, 0) &&
    near(coverage.unscheduled, 0);
  // Nominal sama tidak cukup: cakupan 0% karena kalender tak sah, jadwal
  // kosong, kegiatan tak sah, atau item nol yang belum terjadwal membuat
  // selisih tampak nol tanpa membuktikan kesetaraan.
  const setara =
    cakupanLengkap &&
    validLeaves.length > 0 &&
    nominalSama &&
    near(selisihStatus, 0) &&
    near(selisihKegiatan, 0) &&
    near(coverage.scheduled, activityDirect);
  const warnings: string[] = [];
  if (!calendarValid) {
    warnings.push("Tanggal mulai kalender jadwal tidak sah; semua item dianggap belum tercakup jadwal sampai kalender diperbaiki.");
  }
  if (!validLeaves.length) {
    warnings.push(
      coverage.contract > 0
        ? `Belum ada kegiatan terjadwal; seluruh nilai RAB ${coverage.contract} belum masuk jadwal.`
        : jumlahItem === 0
          ? "Tidak ada kegiatan terjadwal dan tidak ada item RAB; tidak ada basis untuk menyatakan kesetaraan jadwal terhadap status."
          : "Belum ada kegiatan terjadwal dan nilai RAB masih nol; kesamaan nominal 0 = 0 bukan bukti cakupan jadwal.",
    );
  }
  if (activityInvalid > 0) {
    warnings.push(`${activityInvalid} kegiatan daun tidak sah (mulai negatif atau akhir <= mulai) dan tidak dihitung sebagai jadwal; item terkait muncul di daftar belum terjadwal.`);
  }
  if (!near(selisihStatus, 0)) {
    warnings.push(
      `Ringkasan status RAB (A ${status.a}) berbeda dari penjumlahan item (${coverage.contract}); selisih ${selisihStatus}. Pastikan sumber status dan sumber baris menunjuk dokumen RAB yang sama sebelum menyimpulkan.`,
    );
  }
  if (!near(selisihKegiatan, 0)) {
    warnings.push(
      !calendarValid
        ? `Nilai item yang tercakup jadwal (${coverage.scheduledContract}) berbeda dari jumlah nilai kegiatan daun sah (${activityContract}); selisih ${selisihKegiatan}. Penyebab langsungnya gerbang kalender: tanggal mulai kalender tidak sah sehingga cakupan dihitung 0, sedangkan kegiatan daun sah tetap dijumlahkan menurut minggu relatifnya. Perbaiki tanggal mulai kalender itu sendiri (tanggal tersimpan tidak diubah diam-diam) sebelum menyimpulkan kesetaraan.`
        : `Nilai item yang tercakup jadwal (${coverage.scheduledContract}) berbeda dari jumlah nilai kegiatan (${activityContract}); selisih ${selisihKegiatan}. Periksa kegiatan yang tumpang tindih, kegiatan ringkasan/tidak sah, atau ID baris ganda.`,
    );
  }
  if (!setara) {
    if (nominalSama) {
      // Selisih uang nol, tetapi syarat kesetaraan belum terpenuhi: sebutkan
      // syarat mana yang gagal agar kesamaan nominal (termasuk 0 = 0) tidak
      // dibaca sebagai cakupan penuh.
      const alasan: string[] = [];
      if (!calendarValid) alasan.push("kalender tidak sah sehingga cakupan jadwal dihitung 0%");
      if (activityInvalid > 0) alasan.push(`${activityInvalid} kegiatan daun tidak sah`);
      if (coverage.unscheduledItems.length > 0) {
        alasan.push(
          `${coverage.unscheduledItems.length} item belum tercakup (nilai RAB ${coverage.unscheduledContract}, biaya langsung ${coverage.unscheduled})${near(coverage.unscheduledContract, 0) && near(coverage.unscheduled, 0) ? " — nilai nol pada item tersebut tidak menghapus status belum tercakup" : ""}`,
        );
      }
      if (!validLeaves.length) alasan.push("tidak ada kegiatan daun sah sebagai pembanding");
      if (jumlahItem === 0) alasan.push("tidak ada item RAB sebagai pembanding");
      if (!near(selisihStatus, 0)) alasan.push("ringkasan status berbeda dari penjumlahan item");
      if (!near(selisihKegiatan, 0) && calendarValid) alasan.push("nilai item tercakup berbeda dari jumlah nilai kegiatan");
      if (!near(coverage.scheduled, activityDirect)) alasan.push("biaya langsung item tercakup berbeda dari biaya langsung kegiatan");
      warnings.push(
        `Nilai jadwal ${activityContract} sama dengan status RAB ${status.a} secara nominal (selisih ${selisih}), tetapi belum dapat dinyatakan setara karena ${alasan.join("; ") || "validitas/basis belum terpenuhi"}. Cakupan 0% atau kesamaan nominal akibat nilai nol tidak diperlakukan sebagai kesetaraan sampai syarat tersebut terpenuhi.`,
      );
    } else if (terjelaskan) {
      warnings.push(
        `Nilai jadwal ${activityContract} berbeda ${selisih} dari status RAB ${status.a}; seluruh selisih itu adalah nilai ${coverage.unscheduledItems.length} item yang belum tercakup jadwal. Ini bukan angka hilang: cakupan jadwal belum penuh.`,
      );
    } else {
      warnings.push(
        `Nilai jadwal ${activityContract} berbeda ${selisih} dari status RAB ${status.a}; hanya ${coverage.unscheduledContract} yang dapat dijelaskan sebagai item belum terjadwal (sisa ${sisaTidakTerjelaskan}). Periksa pemilihan dokumen, kegiatan ganda, atau baris yang tidak terpetakan.`,
      );
    }
    // Kandidat penjelas dari komponen status: ditampilkan hanya bila angkanya cocok,
    // tidak pernah dipakai untuk memaksa selisih menjadi nol.
    const koreksiBulatKandidat = status.bulat - status.totalAkhir;
    const kandidat: [number, string][] = [
      [status.pajak, "PPN status"],
      [status.x, "nilai NONPPN status (X)"],
      [markup, "markup status (A − RAP)"],
      [markupItems, "markup baris item"],
      [koreksiBulatKandidat, "pembulatan status (bulat − total akhir)"],
      [status.pajak + koreksiBulatKandidat, "PPN + pembulatan status"],
      [coverage.unscheduledContract + status.pajak, "item belum terjadwal + PPN status"],
      [coverage.unscheduledContract + status.pajak + koreksiBulatKandidat, "item belum terjadwal + PPN + pembulatan status"],
    ];
    for (const [nilai, label] of kandidat) {
      if (near(nilai, 0) || near(nilai, coverage.unscheduledContract)) continue;
      if (near(selisih, nilai)) warnings.push(`Selisih ${selisih} sama dengan ${label} (${nilai}); kemungkinan kedua angka memakai basis berbeda.`);
    }
  }
  if (!near(coverage.scheduled, activityDirect)) {
    warnings.push(
      `Biaya langsung item tercakup (${coverage.scheduled}) berbeda dari biaya langsung kegiatan (${activityDirect}); selisih ${coverage.scheduled - activityDirect}.`,
    );
  }
  if (!near(markup, markupItems)) {
    warnings.push(
      `Markup status RAB ${markup} berbeda dari markup baris item ${markupItems}; status dan baris dapat memakai sumber harga/OHP berbeda.`,
    );
  }
  if (!near(status.x, 0)) {
    warnings.push(`Pekerjaan NONPPN bernilai ${status.x} memengaruhi DPP/PPN status, bukan nilai kegiatan jadwal.`);
  }
  if (!near(status.pajak, 0)) {
    warnings.push(`PPN ${status.pajak} (tarif ${status.ppnRate}%) dihitung pada status RAB; nilai jadwal di atas tidak termasuk PPN.`);
  }
  const koreksiBulat = status.bulat - status.totalAkhir;
  if (!near(status.pembulatan, 0) || !near(koreksiBulat, 0)) {
    warnings.push(`Pembulatan status RAB ${status.pembulatan} (total akhir ${status.totalAkhir} → ${status.bulat}; koreksi ${koreksiBulat}) bukan bagian dari nilai jadwal.`);
  }
  if (!near(status.pembulatan, koreksiBulat)) {
    warnings.push(`Pembulatan tersimpan ${status.pembulatan} berbeda dari selisih bulat − total akhir ${koreksiBulat}; periksa sumber angka status.`);
  }
  if (!near(cashflow.planned, cashflow.scheduledDirect)) {
    warnings.push(
      `Arus kas rencana (planned) ${cashflow.planned} pada basis biaya langsung daun (cashFlow) berbeda ${cashflow.planned - cashflow.scheduledDirect} dari biaya langsung item tercakup jadwal ${cashflow.scheduledDirect}. Planned tidak digerbang kalender dan menghitung daun apa adanya (termasuk daun tidak sah/ganda), sedangkan cakupan menghitung item sekali hanya bila kalender dan jadwal sah; periksa kalender, kegiatan tidak sah, dan kegiatan ganda — selisih antarbasis ini tidak dipaksa nol.`,
    );
  }
  if (!near(cashflow.billingNet, cashflow.termsGross - cashflow.retentionAmount - cashflow.downPaymentAmount)) {
    warnings.push(
      `Termin tersimpan tidak konsisten: neto ${cashflow.billingNet} berbeda dari bruto ${cashflow.termsGross} − retensi ${cashflow.retentionAmount} − pengembalian DP ${cashflow.downPaymentAmount} (= ${cashflow.termsGross - cashflow.retentionAmount - cashflow.downPaymentAmount}); periksa retensi/pengembalian DP pada termin tersimpan — angka tidak diubah diam-diam.`,
    );
  }
  if (retentionPctStored !== undefined && (!Number.isFinite(retentionPctStored) || retentionPctStored < 0 || retentionPctStored > 100)) {
    warnings.push(`Tarif retensi tersimpan ${retentionPctStored} tidak sah (harus 0–100); rekonsiliasi menampilkan bawaan 5% tanpa mengubah tarif tersimpan.`);
  }
  if (downPaymentPctStored !== undefined && (!Number.isFinite(downPaymentPctStored) || downPaymentPctStored < 0 || downPaymentPctStored > 100)) {
    warnings.push(`Tarif pengembalian DP tersimpan ${downPaymentPctStored} tidak sah (harus 0–100); rekonsiliasi menampilkan bawaan 0% tanpa mengubah tarif tersimpan.`);
  }
  return {
    status, coverage, cashflow, calendarValid, jumlahItem, jumlahItemTerjadwal, cakupanLengkap,
    persenCakupanLangsung, persenCakupanKontrak,
    activityCount: validLeaves.length, activityInvalid, activityContract, activityDirect,
    selisih, selisihStatus, selisihKegiatan, markup, markupItems, terjelaskan, nominalSama, setara,
    perluPerhatian: !calendarValid || !cakupanLengkap || !setara || activityInvalid > 0 || !near(selisihStatus, 0) || !near(selisihKegiatan, 0) || !near(coverage.scheduled, activityDirect) || !near(markup, markupItems) || !near(status.pembulatan, status.bulat - status.totalAkhir) || !near(cashflow.selisihPlannedTerjadwal, 0) || !near(cashflow.billingNet, cashflow.termsGross - cashflow.retentionAmount - cashflow.downPaymentAmount),
    warnings,
  };
}

// ===================== Jadwal proyek konsolidasi (port SONNET S4) =====================
// Port dari demo SONNET 5.6 `src/domain/projectSchedule.ts` (salinan beku
// reference/SONNET56/, lihat evidence/port-notes.md) di atas scheduleCoverage
// kita yang sudah direkonsiliasi di M6.2. ADAPTASI WAJIB (deviasi tercatat):
//  1. TIDAK ada jadwal karangan `estimatePhase` SONNET untuk bab yang belum
//     dijadwalkan. Aktivitas HANYA berasal dari entri `sched` eksplisit yang
//     sah (sama persis dengan gerbang validitas scheduleCoverage/activities);
//     item tanpa pemilik terjadwal dihitung sebagai belum terjadwal, bukan
//     diberi minggu mulai/durasi tebakan. Kurva S tidak pernah dipaksa 100%.
//  2. Penyebut Kurva-S adalah `contractTotal` (nilai seluruh item dalam
//     lingkup sebelum PPN), bukan total aktivitas terjadwal seperti SONNET.
//     Bila cakupan < 100%, kumulatif akhir = persen cakupan — terlihat, bukan
//     disembunyikan. `total` tetap nilai terjadwal (jumlah aktivitas).
//  3. Progres aktivitas memakai `activities()` kita (resolver progres terpadu
//     opname/legacy pada minggu laporan sheet), bukan `p.prog` mentah SONNET.
//  4. Arus kas: kas keluar = biaya langsung terjadwal per minggu (bukan
//     totalDirect seluruh sheet x bobot), dan uang muka memakai kebijakan
//     aplikasi (bawaan 0%, lihat ScheduleCashflowBasis di atas) — bukan
//     bawaan 20% SONNET. Retensi bawaan 5% dan termin tiap 4 minggu dipertahankan.
//  5. `projectTotals` SONNET TIDAK diport: aplikasi sudah punya satu sumber
//     total proyek `summarize()` (compute.ts) dengan kebijakan pajak/
//     pembulatan sendiri; menduplikatkannya akan membuka dua kebijakan.
//  6. Entri jadwal tak sah (mulai negatif/tak hingga, durasi <= 0) ditolak
//     apa adanya dan dihitung di `invalidActivityCount`, tidak di-clamp
//     diam-diam menjadi sah seperti SONNET. Kalender tak sah per sheet
//     menahan seluruh sheet itu (gerbang yang sama dengan scheduleCoverage).

export interface ScheduleActivity {
  key: string;
  sheetId: string;
  sheetName: string;
  buildingId: string;
  buildingName: string;
  groupId: string;
  name: string;
  /** Nilai RAB (sebelum PPN) item-item pemilik ini. */
  value: number;
  /** Biaya langsung (RAP) item-item pemilik ini. */
  directValue: number;
  /** Minggu mulai berbasis 0 (dari entri sched eksplisit). */
  start: number;
  dur: number;
  /** 0..1 dari resolver progres terpadu activities() pada minggu laporan sheet. */
  progress: number;
  itemIds: string[];
  /** true = nilai aktivitas sama dengan subtotal bab (pemilik adalah bab). */
  whole: boolean;
}

export interface ScheduleScopeFilter {
  buildingId?: string;
  sheetId?: string;
}

export interface CashRow {
  week: number;
  cumPct: number;
  cashIn: number;
  cashOut: number;
  net: number;
  balance: number;
}

export interface ProjectScheduleModel {
  weeks: number;
  /** Nilai terjadwal (sebelum PPN) = jumlah nilai aktivitas. */
  total: number;
  /** Nilai seluruh item dalam lingkup (sebelum PPN) — PENYEBUT Kurva-S. */
  contractTotal: number;
  /** Biaya langsung terjadwal = jumlah directValue aktivitas. */
  directCost: number;
  /** Biaya langsung seluruh item dalam lingkup. */
  directCostTotal: number;
  activities: ScheduleActivity[];
  /** Bobot mingguan atas contractTotal (%). */
  weeklyPct: number[];
  /** Kumulatif atas contractTotal (%); akhir = coveragePctContract (bukan selalu 100). */
  cumPct: number[];
  weeklyValue: number[];
  weeklyDirect: number[];
  cash: CashRow[];
  downPaymentPct: number;
  retentionPct: number;
  termEvery: number;
  /** Nilai x progres tercatat / contractTotal (%). */
  actualPct: number;
  /** total/contractTotal x 100; null bila contractTotal <= 0 (bukan 0%). */
  coveragePctContract: number | null;
  jumlahItem: number;
  jumlahItemTerjadwal: number;
  unscheduledCount: number;
  unscheduledValue: number;
  unscheduledDirect: number;
  /** Kegiatan daun dari entri sched tak sah pada sheet berkalender sah. */
  invalidActivityCount: number;
  /** Sheet yang seluruhnya ditahan karena tanggal mulai kalendernya tak sah. */
  calendarInvalidSheets: number;
  /** Nilai aktivitas di luar horizon 260 minggu yang tidak ikut terdistribusi. */
  truncatedValue: number;
}

export function scheduleSheets(p: Project) {
  if (!p.multiRab) return [{ sheetId: p.id, sheetName: "RAB", buildingId: p.id, buildingName: p.info.name, project: p }];
  const nodes = new Map(p.multiRab.nodes.map((n) => [n.id, n]));
  return listSheets(p).map((s) => {
    const parent = s.node.parentId ? nodes.get(s.node.parentId) : undefined;
    return {
      sheetId: s.node.id,
      sheetName: s.node.name,
      buildingId: parent?.id ?? s.node.id,
      buildingName: parent?.name ?? s.node.name,
      project: s.project,
    };
  });
}

const schedSah = (s?: { start: number; dur: number } | null): boolean =>
  !!s && Number.isFinite(s.start) && Number.isFinite(s.dur) && s.start >= 0 && s.dur > 0;

const pctTarif = (v: unknown, bawaan: number): number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100 ? v : bawaan;

const CAP_WEEKS = 260;

export function buildProjectSchedule(p: Project, filter: ScheduleScopeFilter = {}): ProjectScheduleModel {
  const sheets = scheduleSheets(p).filter(
    (s) => (!filter.buildingId || s.buildingId === filter.buildingId) && (!filter.sheetId || s.sheetId === filter.sheetId),
  );
  const durasi = p.info?.durasi;
  const planned = typeof durasi === "number" && Number.isFinite(durasi) && durasi > 0 ? Math.min(CAP_WEEKS, Math.round(durasi)) : 0;
  const actsOut: ScheduleActivity[] = [];
  let contractTotal = 0;
  let directCostTotal = 0;
  let unscheduledValue = 0;
  let unscheduledDirect = 0;
  let unscheduledCount = 0;
  let invalidActivityCount = 0;
  let calendarInvalidSheets = 0;
  let jumlahItem = 0;

  for (const s of sheets) {
    const sp = s.project;
    const c = compute(sp);
    const kalenderSah = scheduleCalendarValid(sp);
    if (!kalenderSah) calendarInvalidSheets++;
    const leaves = new Map<string, Act>();
    if (kalenderSah) {
      for (const a of activities(sp, sp.info?.minggu)) {
        if (a.summary) continue;
        if (schedSah({ start: a.start, dur: a.end - a.start })) leaves.set(a.id, a);
        else invalidActivityCount++;
      }
    }
    const byOwner = new Map<string, ScheduleActivity>();
    for (const r of c.rows) {
      if (r.type !== "item") continue;
      jumlahItem++;
      contractTotal += r.total;
      directCostTotal += r.totalDirect;
      // Pemilik = leluhur terdekat (atau diri sendiri) yang merupakan kegiatan
      // daun sah — gerbang yang sama dengan scheduleCoverage. Tanpa pemilik,
      // item belum terjadwal: tidak dikarang jadwalnya.
      let ownerId: string | null = null;
      let cur: string | null = r.id;
      const seen = new Set<string>();
      while (cur && !seen.has(cur)) {
        seen.add(cur);
        if (leaves.has(cur)) { ownerId = cur; break; }
        cur = c.byId.get(cur)?.parent ?? null;
      }
      if (!ownerId) {
        unscheduledCount++;
        unscheduledValue += r.total;
        unscheduledDirect += r.totalDirect;
        continue;
      }
      let a = byOwner.get(ownerId);
      if (!a) {
        const leaf = leaves.get(ownerId)!;
        a = {
          key: `${s.sheetId}:${ownerId}`,
          sheetId: s.sheetId,
          sheetName: s.sheetName,
          buildingId: s.buildingId,
          buildingName: s.buildingName,
          groupId: ownerId,
          name: leaf.row.name,
          value: 0,
          directValue: 0,
          start: leaf.start,
          dur: leaf.end - leaf.start,
          progress: Math.max(0, Math.min(1, leaf.prog / 100)),
          itemIds: [],
          whole: false,
        };
        byOwner.set(ownerId, a);
      }
      a.value += r.total;
      a.directValue += r.totalDirect;
      a.itemIds.push(r.id);
    }
    for (const a of byOwner.values()) {
      const row = c.byId.get(a.groupId);
      a.whole = !!row && row.type === "group" && Math.abs(row.total - a.value) < 0.005;
      actsOut.push(a);
    }
  }

  const maxEnd = actsOut.reduce((m, a) => Math.max(m, Math.ceil(a.start + a.dur)), 0);
  const weeks = Math.min(CAP_WEEKS, Math.max(planned, maxEnd));
  const total = actsOut.reduce((sum, a) => sum + a.value, 0);
  const directCost = actsOut.reduce((sum, a) => sum + a.directValue, 0);
  const weeklyValue = new Array<number>(weeks).fill(0);
  const weeklyDirect = new Array<number>(weeks).fill(0);
  let truncatedValue = 0;
  for (const a of actsOut) {
    // Distribusi linear per minggu (bobot Kurva-S compute.sCurve yang diskrit):
    // nilai per minggu sebanding irisan [start, start+dur) dengan minggu itu.
    // Untuk start/durasi bilangan bulat hasilnya sama persis dengan
    // value/dur per minggu penuh seperti SONNET.
    const end = a.start + a.dur;
    for (let w = Math.floor(a.start); w < Math.min(weeks, Math.ceil(end)); w++) {
      const overlap = Math.max(0, Math.min(end, w + 1) - Math.max(a.start, w));
      if (overlap <= 0 || !(a.dur > 0)) continue;
      weeklyValue[w] += (a.value * overlap) / a.dur;
      weeklyDirect[w] += (a.directValue * overlap) / a.dur;
    }
    if (end > weeks) truncatedValue += (a.value * Math.min(a.dur, end - weeks)) / a.dur;
  }
  const weeklyPct = weeklyValue.map((v) => (contractTotal > 0 ? (v / contractTotal) * 100 : 0));
  const cumPct: number[] = [];
  weeklyPct.reduce((acc, v) => {
    cumPct.push(acc + v);
    return acc + v;
  }, 0);

  // Kebijakan tarif aplikasi (sama dengan ScheduleCashflowBasis di atas):
  // uang muka bawaan 0% (bukan 20% SONNET), retensi bawaan 5%; tarif tak sah
  // jatuh ke bawaan tanpa mengubah tarif tersimpan. Termin tiap 4 minggu
  // dipertahankan dari SONNET (tidak ada kebijakan aplikasi yang bertentangan).
  const downPaymentPct = pctTarif(p.commercial?.downPaymentPct, 0);
  const retentionPct = pctTarif(p.commercial?.retentionPct, 5);
  const termEvery = 4;
  const faktorTermin = Math.max(0, 100 - downPaymentPct - retentionPct) / 100;
  let balance = 0;
  let billed = 0;
  const cash: CashRow[] = cumPct.map((cum, i) => {
    const week = i + 1;
    let cashIn = i === 0 ? (contractTotal * downPaymentPct) / 100 : 0;
    if (week % termEvery === 0 || i === weeks - 1) {
      cashIn += (contractTotal * ((cum - billed) / 100)) * faktorTermin;
      billed = cum;
    }
    const cashOut = weeklyDirect[i];
    balance += cashIn - cashOut;
    return { week, cumPct: cum, cashIn, cashOut, net: cashIn - cashOut, balance };
  });

  const coveragePctContract =
    Number.isFinite(contractTotal) && contractTotal > 0 ? (total / contractTotal) * 100 : null;
  return {
    weeks,
    total,
    contractTotal,
    directCost,
    directCostTotal,
    activities: actsOut,
    weeklyPct,
    cumPct,
    weeklyValue,
    weeklyDirect,
    cash,
    downPaymentPct,
    retentionPct,
    termEvery,
    actualPct: contractTotal > 0 ? (actsOut.reduce((sum, a) => sum + a.value * a.progress, 0) / contractTotal) * 100 : 0,
    coveragePctContract,
    jumlahItem,
    jumlahItemTerjadwal: jumlahItem - unscheduledCount,
    unscheduledCount,
    unscheduledValue,
    unscheduledDirect,
    invalidActivityCount,
    calendarInvalidSheets,
    truncatedValue,
  };
}

/**
 * Tulis jadwal ke lembar pemiliknya (aktif maupun nonaktif) tanpa mengganti
 * lembar aktif. Entri tak sah DITOLAK (proyek dikembalikan apa adanya) —
 * tidak di-clamp diam-diam seperti SONNET; pemanggil UI memvalidasi lebih
 * dulu lewat checkStartWeek/checkDuration dan menampilkan alasannya.
 */
export function setActivitySchedule(p: Project, sheetId: string, groupId: string, start: number, dur: number): Project {
  if (!Number.isFinite(start) || !Number.isFinite(dur)) return p;
  const s = Math.round(start);
  const d = Math.round(dur);
  if (s < 0 || d < 1 || s > CAP_WEEKS - 1 || d > CAP_WEEKS) return p;
  const entry = { start: s, dur: d };
  if (!p.multiRab || p.multiRab.activeId === sheetId) return { ...p, sched: { ...p.sched, [groupId]: entry } };
  const sheet = p.multiRab.sheets[sheetId];
  if (!sheet) return p;
  return {
    ...p,
    multiRab: { ...p.multiRab, sheets: { ...p.multiRab.sheets, [sheetId]: { ...sheet, sched: { ...sheet.sched, [groupId]: entry } } } },
  };
}
