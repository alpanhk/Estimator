import { activities, compute, summarize, type Act, type Computed } from "./compute";
import type { Project } from "./types";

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
export function scheduleCoverage(p: Project, acts: readonly Act[] = activities(p, 0), c: Computed = compute(p), calendarValid = true): ScheduleCoverage {
  const leaves = new Set(acts.filter((a) => !a.summary && Number.isFinite(a.start) && a.start >= 0 && Number.isFinite(a.end) && a.end > a.start).map((a) => a.id));
  const covered = new Map<string, boolean>();
  const result: ScheduleCoverage = {
    budget: 0, scheduled: 0, unscheduled: 0,
    contract: 0, scheduledContract: 0, unscheduledContract: 0,
    unscheduledItems: [],
  };
  // compute.rows mengikuti urutan hierarki RAB, induk selalu mendahului anak.
  for (const row of c.rows) {
    const included = calendarValid && (leaves.has(row.id) || (row.parent !== null && covered.get(row.parent) === true));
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
      const reason = !calendarValid
        ? "Tanggal mulai tidak sah"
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

export interface ScheduleReconciliation {
  status: ScheduleStatusBasis;
  coverage: ScheduleCoverage;
  activityCount: number;
  /** Kegiatan daun yang tidak sah (mulai negatif, akhir <= mulai) dan tidak dihitung sebagai jadwal. */
  activityInvalid: number;
  /** Jumlah nilai RAB kegiatan daun yang benar-benar terjadwal (Row.total). */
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
  /** status.a dan activityContract sama (dalam toleransi uang). */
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
 * UI dapat memberi ringkasan kanonis berversi bila tersedia.
 */
export function scheduleReconciliation(
  p: Project,
  opts: { acts?: readonly Act[]; c?: Computed; calendarValid?: boolean; status?: ScheduleStatusBasis } = {},
): ScheduleReconciliation {
  const acts = opts.acts ?? activities(p, 0);
  const c = opts.c ?? compute(p);
  const calendarValid = opts.calendarValid ?? true;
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
  const terjelaskan = near(selisihStatus, 0) && near(selisihKegiatan, 0) && near(selisih, coverage.unscheduledContract);
  const setara = near(selisih, 0);
  const warnings: string[] = [];
  if (!calendarValid) {
    warnings.push("Tanggal mulai kalender jadwal tidak sah; semua item dianggap belum tercakup jadwal sampai kalender diperbaiki.");
  }
  if (!validLeaves.length) {
    warnings.push(
      coverage.contract > 0
        ? `Belum ada kegiatan terjadwal; seluruh nilai RAB ${coverage.contract} belum masuk jadwal.`
        : "Belum ada kegiatan terjadwal dan nilai RAB masih nol.",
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
      `Nilai item yang tercakup jadwal (${coverage.scheduledContract}) berbeda dari jumlah nilai kegiatan (${activityContract}); selisih ${selisihKegiatan}. Periksa kegiatan yang tumpang tindih, kegiatan ringkasan/tidak sah, atau ID baris ganda.`,
    );
  }
  if (!setara) {
    if (terjelaskan) {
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
  return {
    status, coverage, activityCount: validLeaves.length, activityInvalid, activityContract, activityDirect,
    selisih, selisihStatus, selisihKegiatan, markup, markupItems, terjelaskan, setara,
    perluPerhatian: !calendarValid || !setara || activityInvalid > 0 || !near(selisihStatus, 0) || !near(selisihKegiatan, 0) || !near(coverage.scheduled, activityDirect) || !near(markup, markupItems) || !near(status.pembulatan, status.bulat - status.totalAkhir),
    warnings,
  };
}
