// A2 · Mesin penghubung AHSP ⇄ HSD (rabLink) untuk Estimator NEXT R2.
//
// Satu HSD dipakai ulang oleh semua AHSP terkait melalui satu ID resource proyek yang
// stabil. Harga selalu berasal dari satu wilayah aktif; tidak ada pencampuran wilayah,
// konversi satuan diam-diam, atau rata-rata rentang. Total pratinjau dihitung mesin resmi
// compute.ts (ahspCalc), bukan penjumlahan buatan modul ini.
//
// Toleransi data (K1, audit B/10): indeks() tidak gagal hanya karena satu entri pustaka
// tidak lengkap — satuan kosong, harga tidak sah, duplikat, dsb. dikarantina dan baru
// terbaca sebagai masalah saat pratinjau/terapkan AHSP terkait, bukan saat render panel.
// Tipe pustaka diimpor sebagai `import type` dari ./rabDb (kontrak A1).
import { ahspByCode, ahspCalc, compute, ohpPct, projectAhsp, projectResources, snapshotPriceOf } from "./compute";
import { EMBEDDED_DB_VERSION, PRICE_BOOKS, priceBook } from "@/data/master";
import { normalizeIdentityText, normalizeIdentityUnit } from "./catalogMatch";
import { listSheets } from "./multiO";
import type { Ahsp, PriceTrace, Project, Resource } from "./types";
import type { Analisis, Dasar, Komponen, Pustaka, Wilayah } from "@/domain/rabDb";

// ---------- tipe publik ----------

export interface HargaWilayah {
  min: number;
  max: number;
}

export interface IndeksFilter {
  jenis?: string;
  satuan?: string;
}

/**
 * Indeks HSD satu wilayah aktif. `area` adalah kode wilayah (kontrak), dan seluruh
 * pencarian harga di dalamnya hanya memakai wilayah itu.
 */
export interface Indeks {
  readonly area: string;
  readonly wilayah: Wilayah | null;
  readonly dasar: readonly Dasar[];
  readonly ahspById: ReadonlyMap<string, Analisis>;
  readonly ahspByKode: ReadonlyMap<string, readonly Analisis[]>;
  dasarById(id: string): Dasar | undefined;
  /** Harga tunggal wilayah aktif; null bila tidak ada atau ambigu. */
  harga(id: string): HargaWilayah | null;
  /** Alasan bila harga satu HSD ganda/ambigu; null bila tidak. */
  konflikHarga(id: string): string | null;
  /** Cari seluruh HSD; filter jenis/satuan memakai kesetaraan sempit. */
  cari(kata: string, filter?: IndeksFilter): Dasar[];
  /** Cari seluruh AHSP (termasuk yang terkarantina) berdasarkan id/kode/uraian/bidang. */
  cariAhsp(kata: string): Analisis[];
  /**
   * Semua HSD berjenis+satuan setara dengan komponen, diurutkan: nama persis dulu,
   * lalu yang berharga sah di wilayah aktif, lalu kedekatan nama. Tetap mengembalikan
   * HSD tanpa harga wilayah aktif (panel dapat menandainya), bukan membuangnya.
   */
  opsi(komponen: Komponen): Dasar[];
  /**
   * M2.2: indeks balik HSD → analisis yang bergantung padanya (arah rantai
   * komponen→HSD memakai aturan padanan pratinjau yang sama). Opsional agar
   * pemanggil lama/fake indeks tetap sah secara tipe.
   */
  analisisPerHsd?: ReadonlyMap<string, readonly string[]>;
  /** Analisis yang memakai HSD ini pada wilayah aktif (kosong bila tak dikenal/tak ada). */
  analisisTerdampak?(hsdId: string): string[];
  /** Spesifikasi mentah per HSD bila sumber menyatakannya; tidak dikarang. */
  spesifikasiPerId?: ReadonlyMap<string, string>;
  /** Tanggal/periode harga mentah per HSD bila sumber menyatakannya; null bila sumber diam. */
  tanggalHargaPerId?: ReadonlyMap<string, string>;
}

export type Baris = {
  key: string;
  komponen: Komponen;
  id?: string;
  harga?: number;
  min?: number;
  max?: number;
  opsi: Dasar[];
  masalah?: string;
  terpakai: boolean;
};

export type Pratinjau = {
  baris: Baris[];
  masalah: string[];
  kode: string;
  siap: boolean;
  total?: number;
};

export interface PilihanKomponen {
  id?: string;
  harga?: number;
}

// ---------- validasi dasar ----------

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const teks = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

function wajib(v: unknown, nama: string): string {
  const s = teks(v);
  if (!s) throw new Error(`[rabLink] ${nama} wajib teks tidak kosong`);
  return s;
}

function objek(v: unknown, nama: string): Record<string, unknown> {
  if (!isObj(v)) throw new Error(`[rabLink] ${nama} harus objek`);
  return v;
}

function larik(v: unknown, nama: string): unknown[] {
  if (!Array.isArray(v)) throw new Error(`[rabLink] ${nama} harus array`);
  return v;
}

function angka(v: unknown, nama: string, ketat = false): number {
  if (typeof v !== "number" || !Number.isFinite(v) || (ketat ? v <= 0 : v < 0)) {
    throw new Error(`[rabLink] ${nama} harus angka ${ketat ? "positif" : "tidak negatif"} yang sah`);
  }
  return v;
}


// ---------- kesetaraan identitas (sempit, mengikuti kontrak A5 G10) ----------

const JENIS_KE_KIND: Readonly<Record<string, Resource["kind"]>> = {
  tenaga: "upah",
  upah: "upah",
  labor: "upah",
  bahan: "bahan",
  material: "bahan",
  peralatan: "alat",
  alat: "alat",
  equipment: "alat",
};

/** Jenis sumber daya sumber (tenaga/bahan/peralatan/upah/…) → jenis Resource proyek. */
export function kindSumber(jenis: string): Resource["kind"] | null {
  const k = normalizeIdentityText(typeof jenis === "string" ? jenis : "");
  return JENIS_KE_KIND[k] ?? null;
}

const grupKunci = (jenis: string, satuan: string): string =>
  `${kindSumber(jenis) ?? `lain:${normalizeIdentityText(jenis)}`}\u0000${normalizeIdentityUnit(satuan)}`;

// ---------- indeks ----------

/**
 * Bangun indeks satu wilayah aktif dari Pustaka untuk pencarian.
 *
 * Hanya kegagalan struktur total yang melempar galat (Pustaka bukan objek, field bukan
 * array, wilayah aktif tidak ada) — pemanggil panel menangkapnya sekali. Kekurangan data
 * per entri (satuan kosong, harga tidak sah, duplikat, koefisien aneh) DITOLERANSI dan
 * dikarantina: entri tetap dapat dicari/ditampilkan, dan baru menjadi masalah follower
 * yang jelas saat pratinjau/terapkan AHSP terkait (K1). Baris harga wilayah lain tidak
 * pernah dipakai sebagai harga wilayah aktif.
 */
export function indeks(db: Pustaka, area: string): Indeks {
  const data = objek(db, "Pustaka");
  const kodeArea = wajib(area, "area");

  const wilayahList: Wilayah[] = [];
  const wilayahByKode = new Map<string, Wilayah>();
  larik(data.wilayah, "Pustaka.wilayah").forEach((raw) => {
    if (!isObj(raw)) return;
    const kode = teks(raw.kode);
    if (!kode || wilayahByKode.has(kode)) return; // entri tanpa kode / duplikat dikarantina
    const w: Wilayah = { kode, nama: teks(raw.nama), periode: teks(raw.periode) };
    wilayahByKode.set(kode, w);
    wilayahList.push(w);
  });
  const wilayah = wilayahByKode.get(kodeArea) ?? null;
  if (!wilayah) throw new Error(`[rabLink] wilayah aktif "${kodeArea}" tidak ada di pustaka (${wilayahList.length} wilayah terbaca)`);

  const dasarList: Dasar[] = [];
  const dasarById = new Map<string, Dasar>();
  // M2.2: spesifikasi mentah dipertahankan terpisah (kontrak Dasar lama tidak
  // berubah); hanya dibaca dari medan sumber bila dinyatakan.
  const spesifikasiPerId = new Map<string, string>();
  larik(data.hsd, "Pustaka.hsd").forEach((raw) => {
    if (!isObj(raw)) return;
    const id = teks(raw.id);
    if (!id || dasarById.has(id)) return; // tanpa id / duplikat: entri pertama menang
    // Jenis/uraian/satuan kosong tetap disimpan agar dapat dicari; auto-match tidak akan
    // memilihnya dan pratinjau menerbitkan alasan bila dipakai.
    const out: Dasar = { id, jenis: teks(raw.jenis), uraian: teks(raw.uraian), satuan: teks(raw.satuan) };
    dasarById.set(id, out);
    dasarList.push(out);
    const spec = teks((raw.spesifikasi ?? raw.spec ?? raw.spek) as unknown);
    if (spec) spesifikasiPerId.set(id, spec);
  });

  const grup = new Map<string, Dasar[]>();
  for (const d of dasarList) {
    const k = grupKunci(d.jenis, d.satuan);
    const l = grup.get(k);
    if (l) l.push(d);
    else grup.set(k, [d]);
  }

  // Hanya observasi wilayah aktif yang diindeks. Baris tidak sah (sumber tak dikenal,
  // harga bukan angka positif, maks < min) dilewati: HSD terkait lalu tampak tanpa harga
  // sah wilayah aktif — bukan gagal seluruh indeks.
  const obsPerDasar = new Map<string, HargaWilayah[]>();
  // M2.2: tanggal harga mentah per HSD (tanggal_harga/tanggal/periode) bila
  // sumber menyatakannya; kosong berarti sumber tidak menyatakan, bukan tebakan.
  const tanggalHargaPerId = new Map<string, string>();
  larik(data.harga, "Pustaka.harga").forEach((raw) => {
    if (!isObj(raw)) return;
    const sumber = teks(raw.sumber_daya);
    const wil = teks(raw.wilayah);
    if (!sumber || wil !== kodeArea) return;
    if (!dasarById.has(sumber)) return;
    const tgl = teks((raw.tanggal_harga ?? raw.tanggal ?? raw.periode) as unknown);
    if (tgl && !tanggalHargaPerId.has(sumber)) tanggalHargaPerId.set(sumber, tgl);
    const min = raw.harga_min;
    const max = raw.harga_max;
    if (typeof min !== "number" || !Number.isFinite(min) || min <= 0) return;
    if (typeof max !== "number" || !Number.isFinite(max) || max < min) return;
    const l = obsPerDasar.get(sumber);
    if (l) l.push({ min, max });
    else obsPerDasar.set(sumber, [{ min, max }]);
  });

  const hargaTunggal = new Map<string, HargaWilayah>();
  const hargaKonflik = new Map<string, string>();
  for (const [id, daftar] of obsPerDasar) {
    const unik = new Map<string, HargaWilayah>();
    for (const h of daftar) unik.set(`${h.min}\u0000${h.max}`, h);
    if (unik.size === 1) hargaTunggal.set(id, [...unik.values()][0]);
    else {
      const rincian = [...unik.values()].map((h) => `${h.min}–${h.max}`).join("; ");
      hargaKonflik.set(id, `Harga ganda/ambigu untuk ${id} di wilayah ${kodeArea}: ${rincian} — pilih eksplisit`);
    }
  }

  const ahspById = new Map<string, Analisis>();
  const ahspByKode = new Map<string, Analisis[]>();
  const ahspList: Analisis[] = [];
  larik(data.ahsp, "Pustaka.ahsp").forEach((raw) => {
    if (!isObj(raw)) return;
    const id = teks(raw.id);
    if (!id || ahspById.has(id)) return; // tanpa id / duplikat: entri pertama menang
    const halamanRaw = raw.halaman_pdf;
    const halaman = typeof halamanRaw === "number" && Number.isFinite(halamanRaw) && halamanRaw >= 0 ? halamanRaw : 0;
    const komponenRaw = Array.isArray(raw.komponen) ? raw.komponen : [];
    const komponen = komponenRaw.map((kr): Komponen => {
      if (!isObj(kr)) return { jenis: "", kode: "", uraian: "", satuan: "", koefisien: null };
      const koef = kr.koefisien;
      return {
        jenis: teks(kr.jenis),
        kode: teks(kr.kode),
        uraian: teks(kr.uraian),
        satuan: teks(kr.satuan),
        koefisien: typeof koef === "number" && Number.isFinite(koef) ? koef : null,
      };
    });
    // Satuan AHSP kosong (27 entri pada pustaka asli) TETAP terindeks dan dapat dicari;
    // pratinjau yang menerbitkan masalah "Satuan AHSP kosong" untuk AHSP itu (K1).
    const a: Analisis = {
      id,
      kode: teks(raw.kode),
      uraian: teks(raw.uraian),
      satuan: teks(raw.satuan),
      bidang: teks(raw.bidang),
      halaman_pdf: halaman,
      komponen,
    };
    ahspById.set(id, a);
    ahspList.push(a);
    const l = ahspByKode.get(a.kode);
    if (l) l.push(a);
    else ahspByKode.set(a.kode, [a]);
  });

  const peringkatCari = (d: Dasar, q: string, token: readonly string[]): number => {
    if (!q) return 3;
    const u = normalizeIdentityText(d.uraian);
    if (u === q) return 0;
    if (u.startsWith(q)) return 1;
    const bagian = u.split(" ").filter(Boolean);
    const sama = bagian.filter((t) => token.includes(t)).length;
    return sama > 0 ? 2 : 3;
  };

  const cari = (kata: string, filter?: IndeksFilter): Dasar[] => {
    if (typeof kata !== "string") throw new Error("[rabLink] kata pencarian harus teks");
    const q = normalizeIdentityText(kata);
    const token = q.split(" ").filter(Boolean);
    let fk: Resource["kind"] | undefined;
    if (filter?.jenis !== undefined) {
      const k = kindSumber(filter.jenis);
      if (!k) throw new Error(`[rabLink] jenis filter tidak dikenal: ${filter.jenis}`);
      fk = k;
    }
    const fu = filter?.satuan === undefined ? undefined : normalizeIdentityUnit(filter.satuan);
    return dasarList
      .filter((d) => {
        if (fk !== undefined && kindSumber(d.jenis) !== fk) return false;
        if (fu !== undefined && normalizeIdentityUnit(d.satuan) !== fu) return false;
        if (!q) return true;
        return normalizeIdentityText(`${d.id} ${d.uraian}`).includes(q);
      })
      .sort(
        (x, y) =>
          peringkatCari(x, q, token) - peringkatCari(y, q, token) ||
          x.uraian.localeCompare(y.uraian, "id") ||
          x.id.localeCompare(y.id),
      );
  };

  const cariAhsp = (kata: string): Analisis[] => {
    if (typeof kata !== "string") throw new Error("[rabLink] kata pencarian harus teks");
    const q = normalizeIdentityText(kata);
    if (!q) return [...ahspList];
    return ahspList.filter((a) =>
      normalizeIdentityText(`${a.id} ${a.kode}`).includes(q) ||
      normalizeIdentityText(a.uraian).includes(q) ||
      normalizeIdentityText(a.bidang).includes(q),
    );
  };

  const opsi = (komponen: Komponen): Dasar[] => {
    const k = objek(komponen, "komponen");
    const jenis = teks(k.jenis);
    const satuan = teks(k.satuan);
    if (!jenis || !satuan) return []; // satuan/jenis kosong: tidak ada aman memilih padanan
    const uraian = teks(k.uraian);
    const daftar = grup.get(grupKunci(jenis, satuan)) ?? [];
    const n = normalizeIdentityText(uraian);
    const token = new Set(n.split(" ").filter(Boolean));
    const skor = (d: Dasar): number => {
      const u = normalizeIdentityText(d.uraian);
      if (n && u === n) return 0;
      if (n && u.startsWith(n)) return 1;
      const bagian = u.split(" ").filter(Boolean);
      const sama = bagian.filter((t) => token.has(t)).length;
      return 2 + (bagian.length ? 1 - sama / Math.max(token.size, bagian.length) : 1);
    };
    // Dalam kelompok sejenis yang setara, yang punya harga sah di wilayah aktif
    // didahulukan (T1) — HSD area lain tetap ada sebagai pilihan eksplisit.
    const berharga = (d: Dasar): number => (hargaTunggal.has(d.id) ? 0 : 1);
    return [...daftar].sort(
      (x, y) =>
        skor(x) - skor(y) ||
        berharga(x) - berharga(y) ||
        x.uraian.localeCompare(y.uraian, "id") ||
        x.id.localeCompare(y.id),
    );
  };

  // M2.2: indeks balik HSD → analisis memakai aturan padanan yang sama dengan
  // pratinjau (nama persis unik, atau unik yang berharga sah di wilayah aktif).
  // Padanan ambigu tidak ditautkan ke mana-mana di sini — pratinjau yang
  // menahannya per komponen, bukan indeks yang membuang seluruh pustaka.
  const analisisPerHsd = new Map<string, Set<string>>();
  {
    const grupDasar = new Map<string, Dasar[]>();
    for (const d of dasarList) {
      const k = grupKunci(d.jenis, d.satuan);
      const kk = `${k}\u0000${normalizeIdentityText(d.uraian)}`;
      const l = grupDasar.get(kk);
      if (l) l.push(d);
      else grupDasar.set(kk, [d]);
    }
    for (const a of ahspList) {
      const terhubung = new Set<string>();
      for (const k of a.komponen) {
        const kind = kindSumber(teks(k.jenis));
        if (!kind || !teks(k.satuan) || !teks(k.uraian)) continue;
        const kk = `${grupKunci(k.jenis, k.satuan)}\u0000${normalizeIdentityText(k.uraian)}`;
        const cand = grupDasar.get(kk) ?? [];
        let pilih: Dasar | undefined;
        if (cand.length === 1) pilih = cand[0];
        else if (cand.length > 1) {
          const berharga = cand.filter((d) => hargaTunggal.has(d.id));
          if (berharga.length === 1) pilih = berharga[0];
        }
        if (pilih) terhubung.add(pilih.id);
      }
      for (const id of terhubung) {
        const s = analisisPerHsd.get(id);
        if (s) s.add(a.id);
        else analisisPerHsd.set(id, new Set([a.id]));
      }
    }
    for (const [id, s] of analisisPerHsd) analisisPerHsd.set(id, new Set([...s].sort()));
  }
  const analisisPerHsdFinal: ReadonlyMap<string, readonly string[]> = new Map(
    [...analisisPerHsd.entries()].map(([id, s]) => [id, [...s]]),
  );

  return {
    area: kodeArea,
    wilayah,
    dasar: dasarList,
    ahspById,
    ahspByKode,
    analisisPerHsd: analisisPerHsdFinal,
    analisisTerdampak: (hsdId: string) =>
      typeof hsdId === "string" ? [...(analisisPerHsdFinal.get(hsdId) ?? [])] : [],
    spesifikasiPerId,
    tanggalHargaPerId,
    dasarById: (id: string) => dasarById.get(id),
    harga: (id: string) => {
      const h = typeof id === "string" ? hargaTunggal.get(id) : undefined;
      return h ? { min: h.min, max: h.max } : null;
    },
    konflikHarga: (id: string) => (typeof id === "string" ? hargaKonflik.get(id) ?? null : null),
    cari,
    cariAhsp,
    opsi,
  };
}

// ---------- pratinjau ----------

function validasiProject(p: Project): void {
  const r = objek(p, "Project");
  objek(r.info, "Project.info");
  larik(r.items, "Project.items");
  if (r.customAhsp !== undefined) larik(r.customAhsp, "Project.customAhsp");
  if (r.customResources !== undefined) larik(r.customResources, "Project.customResources");
  if (r.priceOv !== undefined) objek(r.priceOv, "Project.priceOv");
  if (r.snapshotProyek !== undefined && r.snapshotProyek !== null) objek(r.snapshotProyek, "Project.snapshotProyek");
}

/**
 * Pratinjau tidak melempar galat untuk data AHSP yang terkarantina (satuan kosong,
 * koefisien null/aneh, jenis tak dikenal, …) — semua itu menjadi `masalah` per baris.
 * Yang tetap melempar hanya bentuk yang salah secara struktur (bukan objek, komponen
 * bukan array, entri komponen bukan objek) karena indeks pilihan tidak dapat dipetakan.
 */
function validasiAnalisis(a: Analisis): void {
  const r = objek(a, "Analisis");
  larik(r.komponen, "Analisis.komponen").forEach((kr, i) => {
    objek(kr, `Analisis.komponen[${i}]`);
  });
}

/** Pilihan: indeks 0-based kanonis, id teks, harga angka positif. Bentuk salah → throw. */
function validasiPilihan(pilihan: Record<number, PilihanKomponen> | undefined, jumlah: number): Map<number, PilihanKomponen> {
  const out = new Map<number, PilihanKomponen>();
  if (pilihan === undefined) return out;
  const r = objek(pilihan, "pilihan");
  for (const [k, v] of Object.entries(r)) {
    if (!/^(0|[1-9]\d*)$/.test(k)) throw new Error(`[rabLink] indeks pilihan tidak sah: "${k}"`);
    const i = Number(k);
    if (i >= jumlah) throw new Error(`[rabLink] indeks pilihan ${i} di luar ${jumlah} komponen`);
    const o = objek(v, `pilihan[${i}]`);
    const item: PilihanKomponen = {};
    if (o.id !== undefined) item.id = wajib(o.id, `pilihan[${i}].id`);
    if (o.harga !== undefined) item.harga = angka(o.harga, `pilihan[${i}].harga`, true);
    out.set(i, item);
  }
  return out;
}

const areaDariSumber = (source: unknown): string | null => {
  if (typeof source !== "string") return null;
  const m = /^TRDB:([^:·\s]+):/.exec(source);
  return m ? m[1] : null;
};

const identitasSama = (r: Resource, kind: Resource["kind"], nama: string, satuan: string): boolean =>
  r.kind === kind &&
  normalizeIdentityText(r.name) === normalizeIdentityText(nama) &&
  normalizeIdentityUnit(r.unit) === normalizeIdentityUnit(satuan);

interface BarisKerja {
  baris: Baris;
  key: string;
  koef: number | null;
  kind: Resource["kind"] | null;
  dasar: Dasar | null;
  harga?: number;
  resource?: Resource;
}

function samaAhsp(x: Ahsp, a: Analisis, comps: readonly [string, number][]): boolean {
  return (
    x.name === teks(a.uraian) &&
    x.unit === teks(a.satuan) &&
    x.comps.length === comps.length &&
    x.comps.every(([id, k], i) => id === comps[i][0] && k === comps[i][1])
  );
}

const tanpaArea = (k: string): string => k.replace(/^TRDB:[^:]+:/, "");

/** AHSP yang sama secara struktur, hanya berbeda wilayah pada ID resource-nya. */
function samaAhspLintasWilayah(x: Ahsp, a: Analisis, comps: readonly [string, number][]): boolean {
  return (
    x.name === teks(a.uraian) &&
    x.unit === teks(a.satuan) &&
    x.comps.length === comps.length &&
    x.comps.every(([id, k], i) => k === comps[i][1] && tanpaArea(id) === tanpaArea(comps[i][0]))
  );
}

function pilihKode(p: Project, a: Analisis, comps: readonly [string, number][]): { kode: string; masalah?: string } {
  const id = teks(a.id);
  const asli = teks(a.kode) || id;
  if (!asli) return { kode: `TRDB:AHSP:tanpa-id`, masalah: "AHSP tanpa kode dan tanpa id" };
  const ada = ahspByCode(p, asli);
  if (!ada) return { kode: asli };
  if (samaAhsp(ada, a, comps)) return { kode: asli };
  if (samaAhspLintasWilayah(ada, a, comps)) {
    return { kode: asli, masalah: `AHSP yang sama sudah dipakai dari wilayah lain sebagai ${asli} — satu AHSP hanya satu wilayah; hapus AHSP lama atau buat proyek baru` };
  }
  const turunan = `TRDB:AHSP:${id || asli}`;
  if (turunan === asli) return { kode: asli, masalah: `Kode AHSP ${asli} bentrok dengan AHSP berbeda` };
  const ada2 = ahspByCode(p, turunan);
  if (!ada2) return { kode: turunan };
  if (samaAhsp(ada2, a, comps)) return { kode: turunan };
  return { kode: turunan, masalah: `Kode AHSP turunan ${turunan} bentrok dengan AHSP berbeda` };
}

function sumberResource(idx: Indeks, d: Dasar | null, a: Analisis, i: number): string {
  const w = idx.wilayah;
  if (d) return `TRDB:${idx.area} · ${d.id} · ${w ? `${w.nama} ${w.periode}`.trim() || idx.area : idx.area}`;
  return `TRDB:${idx.area} · manual · ${teks(a.id)}#${i}`;
}

function buatResource(b: Baris, d: Dasar | null, kind: Resource["kind"], idx: Indeks, a: Analisis, i: number): Resource {
  return {
    id: b.key,
    kind,
    name: d?.uraian ?? teks(b.komponen.uraian),
    unit: d?.satuan ?? teks(b.komponen.satuan),
    price: b.harga as number,
    source: sumberResource(idx, d, a, i),
  };
}

/**
 * Pratinjau murni satu AHSP: tidak memutasi proyek. Hanya wilayah aktif indeks yang
 * dipakai, dan harga manual proyek yang sudah ada tidak pernah diset ulang.
 */
export function pratinjau(
  p: Project,
  idx: Indeks,
  a: Analisis,
  pilihan: Record<number, PilihanKomponen>,
): Pratinjau {
  validasiProject(p);
  validasiAnalisis(a);
  if (!idx || typeof idx !== "object" || typeof idx.area !== "string" || !idx.area) {
    throw new Error("[rabLink] Indeks tidak sah — bangun dengan indeks(db, area)");
  }
  const komponen = a.komponen;
  const pilihanMap = validasiPilihan(pilihan, komponen.length);
  const uraian = teks(a.uraian);
  const satuanAhsp = teks(a.satuan);
  const idAhsp = teks(a.id);

  const masalahGlobal: string[] = [];
  if (p.snapshotProyek) masalahGlobal.push("Proyek terkunci pin harga (snapshotProyek) — buka pin sebelum menerapkan AHSP/harga.");
  if (!komponen.length) masalahGlobal.push("AHSP tidak memiliki komponen.");
  if (!idAhsp) masalahGlobal.push("AHSP tanpa id.");
  if (!uraian) masalahGlobal.push("Uraian AHSP kosong.");
  if (!satuanAhsp) masalahGlobal.push("Satuan AHSP kosong.");

  const resourceEfektif = new Map(projectResources(p).map((r) => [r.id, r]));
  /** HSD identitas-penuh yang sudah menjadi resource proyek wilayah ini (prioritas T1-1). */
  const terpakaiDiProyek = (d: Dasar, kind: Resource["kind"] | null): boolean => {
    if (!kind) return false;
    const r = resourceEfektif.get(`TRDB:${idx.area}:${d.id}`);
    return !!r && identitasSama(r, kind, d.uraian, d.satuan);
  };
  const priceOv = p.priceOv ?? {};
  const advOv = (k: string): number | undefined =>
    Object.prototype.hasOwnProperty.call(priceOv, k) ? priceOv[k] : undefined;
  const hargaPerKey = new Map<string, number>();

  const kerja: BarisKerja[] = [];
  komponen.forEach((k, i) => {
    const pil = pilihanMap.get(i) ?? {};
    const galat: string[] = [];
    const kJenis = teks(k.jenis);
    const kUraian = teks(k.uraian);
    const kSatuan = teks(k.satuan);
    const koef = k.koefisien;
    if (koef === null || koef === undefined) galat.push("Koefisien komponen kosong (null)");
    else if (typeof koef !== "number" || !Number.isFinite(koef) || koef < 0) galat.push(`Koefisien tidak sah: ${String(koef)}`);
    if (!kJenis) galat.push("Jenis komponen kosong");
    if (!kUraian) galat.push("Uraian komponen kosong");
    if (!kSatuan) galat.push("Satuan komponen kosong");
    const kind = kindSumber(kJenis);
    if (kJenis && !kind) galat.push(`Jenis "${kJenis}" tidak dikenal (tenaga/bahan/peralatan atau upah/bahan/alat)`);

    const daftarOpsi = idx.opsi(k);
    let dasar: Dasar | null = null;
    if (pil.id !== undefined) {
      dasar = idx.dasarById(pil.id) ?? null;
      if (!dasar) galat.push(`HSD pilihan tidak ada di pustaka: ${pil.id}`);
    } else {
      const nama = normalizeIdentityText(kUraian);
      const namaSama = daftarOpsi.filter((d) => normalizeIdentityText(d.uraian) === nama);
      if (namaSama.length === 1) dasar = namaSama[0];
      else if (namaSama.length > 1) {
        // T1: identitas penuh sama di lebih dari satu HSD sumber. Otomatis hanya bila
        // (1) tepat satu yang sudah terpakai sebagai resource proyek wilayah aktif, atau
        // (2) tepat satu yang punya observasi sah di wilayah aktif — HSD wilayah lain
        // tidak ikut mengambigukan. Selain itu tetap ambigu dan wajib pilihan id.
        const dipakai = namaSama.filter((d) => terpakaiDiProyek(d, kind));
        const berhargaAktif = namaSama.filter((d) => idx.harga(d.id) !== null);
        if (dipakai.length === 1) dasar = dipakai[0];
        else if (berhargaAktif.length === 1) dasar = berhargaAktif[0];
        else galat.push(`HSD ambigu: ${namaSama.length} entri bernama sama (${namaSama.map((d) => d.id).join(", ")}) — pilih id eksplisit`);
      } else if (pil.harga === undefined) {
        galat.push(`HSD tidak ditemukan untuk "${kUraian}" (${kJenis} · ${kSatuan})`);
      }
    }

    if (dasar && kind) {
      const dk = kindSumber(dasar.jenis);
      if (dk !== kind) {
        galat.push(`HSD ${dasar.id} berjenis "${dasar.jenis}" tidak setara komponen "${kJenis}"`);
        dasar = null;
      } else if (normalizeIdentityUnit(dasar.satuan) !== normalizeIdentityUnit(kSatuan)) {
        galat.push(`Satuan HSD ${dasar.id} "${dasar.satuan}" tidak setara komponen "${kSatuan}"`);
        dasar = null;
      }
    }

    const key = dasar ? `TRDB:${idx.area}:${dasar.id}` : `TRDB:${idx.area}:manual:${idAhsp}:${i}`;
    let min: number | undefined;
    let max: number | undefined;
    let harga: number | undefined;

    let konflik: string | null = null;
    if (dasar) {
      const h = idx.harga(dasar.id);
      if (h) {
        min = h.min;
        max = h.max;
        if (h.min === h.max) harga = h.min;
      }
      konflik = idx.konflikHarga(dasar.id);
    }

    const ov = advOv(key);
    if (pil.harga !== undefined) {
      if (ov !== undefined && ov !== pil.harga) {
        galat.push(`Harga ${key} sudah diatur manual Rp${ov}; tidak diset ulang ke Rp${pil.harga} (ubah priceOv)`);
        // Tampilkan harga proyek yang benar-benar dipertahankan, bukan harga pilihan yang ditolak.
        harga = ov;
      } else harga = pil.harga;
    } else if (ov !== undefined) {
      harga = ov;
    } else if (harga === undefined) {
      if (min !== undefined && max !== undefined && min !== max) {
        galat.push(`Harga rentang ${min}–${max}; isi harga eksplisit (bukan rata-rata)`);
      } else if (dasar && !konflik) {
        galat.push(`Harga wilayah ${idx.area} tidak tersedia untuk ${dasar.id}`);
      }
    }
    // D1: konflik observasi hanya memblokir bila tidak ada harga eksplisit/proyek yang
    // menyelesaikan baris ini; pilihan harga eksplisit pengguna menutupnya secara sadar.
    if (konflik && pil.harga === undefined && ov === undefined) galat.push(konflik);

    const resAda = resourceEfektif.get(key);
    if (resAda && kind) {
      const namaHarap = dasar?.uraian ?? kUraian;
      const satuanHarap = dasar?.satuan ?? kSatuan;
      if (!identitasSama(resAda, kind, namaHarap, satuanHarap)) {
        galat.push(`ID resource bentrok: ${key} sudah ada dengan jenis/nama/satuan berbeda`);
      }
      const asal = areaDariSumber(resAda.source);
      if (asal && asal !== idx.area) {
        galat.push(`Resource ${key} berasal dari wilayah ${asal}, bukan ${idx.area} — jangan campur wilayah`);
      }
    }

    if (harga !== undefined) {
      const lain = hargaPerKey.get(key);
      if (lain !== undefined && lain !== harga) {
        galat.push(`Dua komponen AHSP menunjuk HSD sama (${key}) dengan harga berbeda (Rp${lain} vs Rp${harga})`);
      } else hargaPerKey.set(key, harga);
    }

    const terpakai = koef !== null && kind !== null && harga !== undefined && galat.length === 0;
    const baris: Baris = {
      key,
      komponen: k,
      opsi: daftarOpsi,
      terpakai,
    };
    if (dasar) baris.id = dasar.id;
    if (min !== undefined) baris.min = min;
    if (max !== undefined) baris.max = max;
    // Harga yang berhasil ditentukan tetap ditampilkan walau baris belum dapat diterapkan
    // (mis. komponen lain bermasalah): harga tidak boleh "hilang" hanya karena `terpakai`
    // false. Penerapan tetap dijaga `terpakai`/`siap`, bukan oleh tampilan ini.
    if (harga !== undefined) baris.harga = harga;
    if (galat.length) baris.masalah = galat.join("; ");
    const kerjaSatu: BarisKerja = { baris, key, koef, kind, dasar };
    if (terpakai) {
      kerjaSatu.harga = harga;
      kerjaSatu.resource = buatResource(baris, dasar, kind as Resource["kind"], idx, a, i);
    }
    kerja.push(kerjaSatu);
  });

  const comps = kerja.map((x): [string, number] => [x.key, x.koef ?? 0]);
  const kodeHasil = pilihKode(p, a, comps);
  if (kodeHasil.masalah) masalahGlobal.push(kodeHasil.masalah);

  let siap = masalahGlobal.length === 0 && kerja.length > 0 && kerja.every((x) => x.baris.terpakai);
  let total: number | undefined;
  if (siap) {
    const ahspBaru: Ahsp = {
      code: kodeHasil.kode,
      name: uraian,
      unit: satuanAhsp,
      comps: kerja.map((x) => [x.key, x.koef as number]),
    };
    const customAhsp = [...(p.customAhsp ?? []).filter((x) => x.code !== kodeHasil.kode), ahspBaru];
    const customResources = [...(p.customResources ?? [])];
    for (const x of kerja) {
      if (x.resource && !customResources.some((r) => r.id === x.resource!.id)) customResources.push(x.resource);
    }
    const priceOvBaru = { ...priceOv };
    for (const x of kerja) priceOvBaru[x.key] = x.harga as number;
    const scratch: Project = { ...p, customAhsp, customResources, priceOv: priceOvBaru };
    const calc = ahspCalc(kodeHasil.kode, ohpPct(p), priceOvBaru, scratch);
    const hitungGalat: string[] = [];
    if (!calc) hitungGalat.push("AHSP tidak dapat dihitung mesin resmi compute.ts");
    else {
      if (calc.empty) hitungGalat.push("AHSP tanpa komponen saat dihitung");
      if (calc.missing.length) hitungGalat.push(`Komponen hilang saat dihitung: ${calc.missing.join(", ")}`);
      if (calc.badCoef.length) hitungGalat.push(`Koefisien tidak sah saat dihitung: ${calc.badCoef.join(", ")}`);
      if (calc.badPrice.length) hitungGalat.push(`Harga efektif tidak positif: ${calc.badPrice.join(", ")}`);
      if (!hitungGalat.length && !(calc.total > 0)) hitungGalat.push("Total AHSP tidak positif");
      if (!hitungGalat.length) total = calc.total;
    }
    if (hitungGalat.length) {
      masalahGlobal.push(...hitungGalat);
      siap = false;
    }
  }

  const hasil: Pratinjau = {
    baris: kerja.map((x) => x.baris),
    masalah: masalahGlobal,
    kode: kodeHasil.kode,
    siap,
  };
  if (siap && total !== undefined) hasil.total = total;
  return hasil;
}

// ---------- terapkan ----------

/**
 * Terapkan satu AHSP sebagai satu perubahan harga proyek: hasil BARU berisi
 * customAhsp, customResources dan priceOv; tidak menambah item RAB. AHSP yang sudah
 * identik dipakai ulang tanpa menimpa harga manual. Belum siap → throw.
 */
export function terapkan(
  p: Project,
  idx: Indeks,
  a: Analisis,
  pilihan: Record<number, PilihanKomponen>,
): Project {
  const pr = pratinjau(p, idx, a, pilihan);
  if (!pr.siap) {
    const rinci = pr.baris
      .map((b, i) => (b.masalah ? `komponen ${i + 1}: ${b.masalah}` : ""))
      .filter(Boolean);
    throw new Error(`[rabLink] AHSP "${a.kode || a.id}" belum siap diterapkan: ${[...pr.masalah, ...rinci].join("; ")}`);
  }
  const comps = pr.baris.map((b): [string, number] => [b.key, b.komponen.koefisien as number]);
  const lama = (p.customAhsp ?? []).find((x) => x.code === pr.kode);
  if (lama && !samaAhsp(lama, a, comps)) {
    throw new Error(`[rabLink] ID AHSP bentrok: ${pr.kode} sudah dipakai AHSP berbeda`);
  }

  const customAhsp = [...(p.customAhsp ?? [])];
  if (!lama) {
    customAhsp.push({
      code: pr.kode,
      name: teks(a.uraian),
      unit: teks(a.satuan),
      comps,
    });
  }
  const customResources = [...(p.customResources ?? [])];
  const priceOv = { ...(p.priceOv ?? {}) };
  let berubah = !lama;

  pr.baris.forEach((b, i) => {
    const d = b.id !== undefined ? idx.dasarById(b.id) ?? null : null;
    const kind = kindSumber(d?.jenis ?? b.komponen.jenis);
    if (!kind) throw new Error(`[rabLink] jenis komponen ${i + 1} tidak dikenal`);
    if (!customResources.some((r) => r.id === b.key)) {
      customResources.push(buatResource(b, d, kind, idx, a, i));
      berubah = true;
    }
    if (priceOv[b.key] === undefined) {
      priceOv[b.key] = b.harga as number;
      berubah = true;
    }
  });

  if (!berubah) return p;
  return { ...p, customAhsp, customResources, priceOv };
}

// ---------- M2.2: impor harga CSV/XLSX dengan pratinjau, kunci, rollback ----------
//
// Adaptor offline di atas Pustaka/Indeks yang ada. Masukan boleh berupa teks
// CSV (template titik-koma/koma Indonesia), baris lembar XLSX yang sudah
// diekstrak pemanggil menjadi `unknown[][]` (uraiXlsxHarga di bawah membaca
// byte XLSX mentah menjadi bentuk itu), atau baris objek. Pencocokan TIDAK
// berdasar kode saja:
// kandidat wajib cocok jenis+uraian+satuan (+spesifikasi bila kedua sisi
// menyatakannya); kode/id hanya pendukung dan kode yang menunjuk identitas
// berbeda menahan baris itu saja. Harga manual proyek (priceOv) dan pin
// snapshot proyek adalah kunci: baris yang menabraknya ditahan
// (held-locked) dan harga kunci dipertahankan. Tanggal harga baris
// diteruskan apa adanya; tidak dinyatakan sumber tetap null.

export interface BarisHargaImpor {
  baris?: number;
  kode?: string;
  id?: string;
  jenis?: string;
  uraian?: string;
  nama?: string;
  satuan?: string;
  spesifikasi?: string;
  harga: number | string;
  wilayah?: string;
  tanggalHarga?: string;
  alias?: string;
  sumber?: string;
}

export type AksiBarisImpor =
  | "apply" | "skip" | "held-locked" | "held-ambiguous" | "held-review"
  | "held-wilayah" | "unmapped" | "reject";

export interface HasilBarisImporHarga {
  baris: number;
  aksi: AksiBarisImpor;
  alasan: string;
  kode?: string;
  hsdId?: string;
  keyProyek?: string;
  jenis?: string;
  uraian?: string;
  satuan?: string;
  spesifikasi?: string;
  hargaSebelum: number | null;
  hargaSesudah?: number;
  tanggalHarga: string | null;
  analisisTerdampak: string[];
}

export interface PratinjauImporHarga {
  area: string;
  siap: boolean;
  fatal: string[];
  baris: HasilBarisImporHarga[];
  perubahan: HasilBarisImporHarga[];
  ditahan: HasilBarisImporHarga[];
  belumTerpetakan: HasilBarisImporHarga[];
  kolomTakTerpetakan: string[];
  sidikJari: string;
}

export interface TransaksiImporHarga {
  versi: 1;
  area: string;
  sidikJari: string;
  /** keyProyek → harga priceOv sebelum impor; null = tidak ada sebelumnya. */
  sebelum: Record<string, number | null>;
  /** keyProyek → harga sesudah impor. */
  sesudah: Record<string, number>;
  diterapkan: string[];
  tanggalHarga: Record<string, string | null>;
}

export interface OpsiImporHarga {
  /** Tanggal harga bawaan bila baris tidak menyatakannya; tak diisi = null. */
  defaultTanggalHarga?: string;
  /** Pemetaan eksplisit hsdId katalog → resourceId proyek; bawaan TRDB:<area>:<hsdId>. */
  pemetaanProyek?: Readonly<Record<string, string>>;
}

const HEADER_IMPOR: Record<string, string> = {
  kode: "kode", id: "id", hsdid: "id", sumberdaya: "id", resourceid: "id",
  uraian: "uraian", nama: "uraian", namasumberdaya: "uraian", deskripsi: "uraian", item: "uraian",
  jenis: "jenis", kind: "jenis", kategori: "jenis", kelompok: "jenis",
  satuan: "satuan", unit: "satuan", sat: "satuan",
  spesifikasi: "spesifikasi", spek: "spesifikasi", spec: "spesifikasi", keterangan: "spesifikasi",
  harga: "harga", hargasatuan: "harga", price: "harga", nilai: "harga",
  wilayah: "wilayah", area: "wilayah", kodewilayah: "wilayah", region: "wilayah",
  tanggalharga: "tanggalHarga", tanggal: "tanggalHarga", periode: "tanggalHarga", period: "tanggalHarga", date: "tanggalHarga",
  alias: "alias", aliaslama: "alias", idlama: "alias",
  sumber: "sumber", source: "sumber", sumberharga: "sumber",
};
const kunciHeader = (s: unknown): string => normalizeIdentityText(typeof s === "string" ? s : "").replace(/[^a-z0-9]/g, "");

/** Parse harga teks Indonesia ("Rp150.000", "150.000,50", "150,000", angka). */
export function parseHargaImpor(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? v : null;
  if (typeof v !== "string") return null;
  const s = v.trim().replace(/^rp\.?\s*/i, "").replace(/\s+/g, "");
  if (!s) return null;
  let n: number;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) n = Number(s.replace(/\./g, "").replace(",", "."));
  else if (/^-?\d{1,3}(,\d{3})+$/.test(s)) n = Number(s.replace(/,/g, ""));
  else if (/^-?\d+(,\d+)?$/.test(s)) n = Number(s.replace(",", "."));
  else if (/^-?\d+\.\d+$/.test(s)) n = Number(s);
  else return null;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Uraikan teks CSV/TSV (kutip ganda, delimiter otomatis ; , tab) menjadi baris nilai. */
export function uraiCsvHarga(text: string): string[][] {
  const src = String(text ?? "").replace(/^\ufeff/, "");
  const firstLine = src.split(/\r?\n/)[0] ?? "";
  const delim = [";", ",", "\t"].reduce((best, d) => (firstLine.split(d).length > firstLine.split(best).length ? d : best), ";");
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

// ---------- XLSX (port bridge.mjs parseXlsxBytes ke jalur TS) ----------

const xmlUnescapeImpor = (s: string): string =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

const indeksKolomXlsx = (ref: string): number => {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, "")) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

/**
 * Baca XLSX minimal (workbook → sheet pertama menurut nama berkas, sharedStrings,
 * inlineStr) menjadi baris 2D untuk pratinjauImporHarga. Metode ZIP 8 memakai
 * DecompressionStream('deflate-raw') seperti pola rabDb; metode 0 dibaca langsung.
 * Bila DecompressionStream tidak tersedia, fungsi ini melempar galat yang jelas —
 * tidak pernah mengarang baris. Port dari adaptor bridge M2.1/M2.2 agar jalur TS
 * mandiri membaca XLSX tanpa berkas bridge.mjs di aplikasi.
 */
export async function uraiXlsxHarga(input: Uint8Array | ArrayBuffer): Promise<string[][]> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("DecompressionStream tidak tersedia; XLSX tidak dapat dibaca di lingkungan ini");
  }
  const bytes = input instanceof Uint8Array ? new Uint8Array(input) : new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (o: number): number => view.getUint16(o, true);
  const u32 = (o: number): number => view.getUint32(o, true);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 66000); i--) {
    if (u32(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Bukan berkas XLSX/ZIP yang sah (end of central directory tidak ditemukan)");
  const count = u16(eocd + 10);
  let off = u32(eocd + 16);
  const entries = new Map<string, { method: number; compSize: number; localOff: number }>();
  for (let n = 0; n < count; n++) {
    if (u32(off) !== 0x02014b50) throw new Error("Direktori pusat ZIP XLSX rusak");
    const method = u16(off + 10);
    const compSize = u32(off + 20);
    const nameLen = u16(off + 28);
    const extraLen = u16(off + 30);
    const commentLen = u16(off + 32);
    const localOff = u32(off + 42);
    const name = new TextDecoder().decode(bytes.subarray(off + 46, off + 46 + nameLen));
    entries.set(name, { method, compSize, localOff });
    off += 46 + nameLen + extraLen + commentLen;
  }
  const readEntry = async (name: string): Promise<Uint8Array<ArrayBuffer> | null> => {
    const e = entries.get(name);
    if (!e) return null;
    const lo = e.localOff;
    if (u32(lo) !== 0x04034b50) throw new Error("Header lokal ZIP rusak: " + name);
    const start = lo + 30 + u16(lo + 26) + u16(lo + 28);
    const raw = bytes.subarray(start, start + e.compSize);
    if (e.method === 0) return new Uint8Array(raw);
    if (e.method !== 8) throw new Error("Metode kompresi ZIP tidak didukung: " + e.method);
    const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  };
  const dec = new TextDecoder();
  const sharedXml = await readEntry("xl/sharedStrings.xml");
  const shared: string[] = sharedXml
    ? [...dec.decode(sharedXml).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
        [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => xmlUnescapeImpor(t[1])).join(""))
    : [];
  const sheetName = [...entries.keys()].filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort()[0];
  if (!sheetName) throw new Error("Sheet XLSX tidak ditemukan");
  const sheetBytes = await readEntry(sheetName);
  if (!sheetBytes) throw new Error("Sheet XLSX tidak ditemukan: " + sheetName);
  const sheetXml = dec.decode(sheetBytes);
  const rows: string[][] = [];
  for (const rm of sheetXml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: (string | undefined)[] = [];
    for (const cm of rm[1].matchAll(/<c\s+([^>]*)>([\s\S]*?)<\/c>|<c\s+([^>]*)\/>/g)) {
      const attrs = cm[1] ?? cm[3] ?? "";
      const inner = cm[2] ?? "";
      const ref = /r="([A-Z]+)\d+"/.exec(attrs)?.[1] ?? "A";
      const type = /t="([^"]+)"/.exec(attrs)?.[1] ?? "n";
      let val = "";
      const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      if (type === "s") val = shared[Number(v)] ?? "";
      else if (type === "inlineStr") {
        val = [...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => xmlUnescapeImpor(t[1])).join("");
      } else if (v !== undefined) val = xmlUnescapeImpor(v);
      else {
        const t = /<t[^>]*>([\s\S]*?)<\/t>/.exec(inner);
        if (t) val = xmlUnescapeImpor(t[1]);
      }
      cells[indeksKolomXlsx(ref)] = val;
    }
    rows.push(cells.map((c) => c ?? ""));
  }
  return rows;
}

function barisObjekImpor(input: string | readonly (BarisHargaImpor | readonly unknown[])[]):
  { rows: BarisHargaImpor[]; kolomTakTerpetakan: string[]; fatal: string[] } {
  const tabel: readonly unknown[][] =
    typeof input === "string" ? uraiCsvHarga(input)
    : (input.length && Array.isArray(input[0]) ? (input as readonly unknown[][]) : []);
  if (typeof input === "string" || tabel.length) {
    const rows2d = tabel.filter((r) => r.some((c) => String(c ?? "").trim() !== ""));
    if (!rows2d.length) return { rows: [], kolomTakTerpetakan: [], fatal: ["Tabel impor kosong"] };
    const indeks = new Map<string, number>();
    const kolomTakTerpetakan: string[] = [];
    rows2d[0].forEach((cell, i) => {
      const field = HEADER_IMPOR[kunciHeader(cell)];
      if (field && !indeks.has(field)) indeks.set(field, i);
      else if (String(cell ?? "").trim()) kolomTakTerpetakan.push(String(cell).trim());
    });
    const fatal = ["uraian", "satuan", "harga"].filter((f) => !indeks.has(f)).map((f) => `Kolom wajib hilang: ${f}`);
    const rows = rows2d.slice(1).map((r, i) => {
      const o: Record<string, unknown> = { baris: i + 2 };
      for (const [field, ci] of indeks) o[field] = r[ci] ?? "";
      return o as unknown as BarisHargaImpor;
    });
    return { rows, kolomTakTerpetakan, fatal };
  }
  const fatal: string[] = [];
  const rows = (input as BarisHargaImpor[]).map((o, i) => {
    const out: Record<string, unknown> = { baris: typeof o?.baris === "number" ? o.baris : i + 1 };
    for (const [k, v] of Object.entries(o ?? {})) {
      if (k === "baris") continue;
      out[HEADER_IMPOR[kunciHeader(k)] ?? k] = v;
    }
    return out as unknown as BarisHargaImpor;
  });
  return { rows, kolomTakTerpetakan: [], fatal };
}

/**
 * Pratinjau impor harga: tidak memutasi proyek maupun indeks. Baris yang
 * ambigu/terkunci/belum terpetakan ditahan per baris — baris lain tetap
 * `apply`, jadi hanya hasil yang bergantung pada baris tertahan yang berhenti.
 */
export function pratinjauImporHarga(
  project: Project,
  idx: Indeks,
  input: string | readonly (BarisHargaImpor | readonly unknown[])[],
  opts: OpsiImporHarga = {},
): PratinjauImporHarga {
  validasiProject(project);
  if (!idx || typeof idx !== "object" || typeof idx.area !== "string" || !idx.area) {
    throw new Error("[rabLink] Indeks tidak sah untuk pratinjau impor harga");
  }
  const { rows, kolomTakTerpetakan, fatal } = barisObjekImpor(input);
  const hasil: HasilBarisImporHarga[] = [];
  const priceOv = project.priceOv ?? {};

  for (const o of rows) {
    const baris = typeof o.baris === "number" ? o.baris : hasil.length + 1;
    const uraian = teks(o.uraian ?? o.nama);
    const satuan = teks(o.satuan);
    const jenis = teks(o.jenis);
    const spesifikasi = teks(o.spesifikasi) || undefined;
    const kode = teks(o.kode ?? o.id) || undefined;
    const tanggalHarga = teks(o.tanggalHarga) || opts.defaultTanggalHarga || null;
    const base: HasilBarisImporHarga = {
      baris, aksi: "reject", alasan: "", kode,
      jenis: jenis || undefined, uraian: uraian || undefined, satuan: satuan || undefined,
      spesifikasi, hargaSebelum: null, tanggalHarga, analisisTerdampak: [],
    };
    const dorong = (aksi: AksiBarisImpor, alasan: string, extra: Partial<HasilBarisImporHarga> = {}) =>
      hasil.push({ ...base, aksi, alasan, ...extra });

    const harga = parseHargaImpor(o.harga);
    if (harga === null) { dorong("reject", `Harga tidak sah: ${JSON.stringify(o.harga ?? "")}`); continue; }
    if (!uraian || !satuan) { dorong("reject", "Uraian dan satuan wajib ada untuk pencocokan identitas (kode saja tidak cukup)"); continue; }
    if (teks(o.wilayah) && teks(o.wilayah) !== idx.area) {
      dorong("held-wilayah", `Wilayah baris "${teks(o.wilayah)}" bukan area indeks "${idx.area}" — tidak digabung lintas wilayah`);
      continue;
    }
    const kind = jenis ? kindSumber(jenis) : null;
    let candidates = idx.dasar.filter((d) =>
      normalizeIdentityUnit(d.satuan) === normalizeIdentityUnit(satuan) &&
      normalizeIdentityText(d.uraian) === normalizeIdentityText(uraian) &&
      (!kind || kindSumber(d.jenis) === kind) &&
      (!spesifikasi || !idx.spesifikasiPerId?.get(d.id) ||
        normalizeIdentityText(idx.spesifikasiPerId.get(d.id) as string) === normalizeIdentityText(spesifikasi)));
    // Kode/id HSD hanya pendukung: bila menunjuk identitas lain, tahan baris.
    const kodeHsd = kode ? idx.dasarById(kode) : undefined;
    if (kodeHsd && !candidates.includes(kodeHsd)) {
      dorong("held-ambiguous", `Kode ${kode} menunjuk ${kodeHsd.id} ("${kodeHsd.uraian}" ${kodeHsd.satuan}) yang berbeda identitas dari baris — tidak digabung berdasar kode saja`,
        { hsdId: kodeHsd.id, analisisTerdampak: idx.analisisTerdampak?.(kodeHsd.id) ?? [] });
      continue;
    }
    if (!candidates.length) { dorong("unmapped", `Belum terpetakan: tidak ada HSD ${jenis || "?"} "${uraian}" ${satuan} pada indeks ${idx.area}`); continue; }
    let chosen: Dasar;
    if (candidates.length === 1) chosen = candidates[0];
    else {
      // Selaras pratinjau AHSP: hanya bila tepat satu yang berharga sah di wilayah aktif.
      const berharga = candidates.filter((d) => idx.harga(d.id) !== null);
      if (berharga.length !== 1) {
        const deps = [...new Set(candidates.flatMap((d) => idx.analisisTerdampak?.(d.id) ?? []))].sort();
        dorong("held-ambiguous", `Identitas cocok ${candidates.length} HSD (${candidates.map((d) => d.id).join(", ")}) dan ${berharga.length} berharga sah di ${idx.area} — pilih eksplisit; hanya ${deps.length} analisis bergantung yang ditahan`,
          { analisisTerdampak: deps });
        continue;
      }
      chosen = berharga[0];
    }
    const keyProyek = opts.pemetaanProyek?.[chosen.id] ?? `TRDB:${idx.area}:${chosen.id}`;
    const deps = idx.analisisTerdampak?.(chosen.id) ?? [];
    const hargaDasar = idx.harga(chosen.id)?.min ?? null;
    const manual = Object.prototype.hasOwnProperty.call(priceOv, keyProyek) ? priceOv[keyProyek] : undefined;
    const pin = snapshotPriceOf(project, keyProyek);
    const common: Partial<HasilBarisImporHarga> = {
      hsdId: chosen.id, keyProyek, hargaSebelum: manual ?? hargaDasar, analisisTerdampak: deps,
      spesifikasi: spesifikasi ?? idx.spesifikasiPerId?.get(chosen.id),
      tanggalHarga: tanggalHarga ?? idx.tanggalHargaPerId?.get(chosen.id) ?? null,
    };
    const konflik = idx.konflikHarga(chosen.id);
    if (manual !== undefined) {
      if (manual === harga) dorong("skip", "Harga sudah persis harga manual proyek", { ...common, hargaSesudah: harga });
      else dorong("held-locked", `Harga manual proyek dipertahankan Rp${manual} — impor Rp${harga} tidak diterapkan`, { ...common, hargaSesudah: manual });
      continue;
    }
    if (pin !== undefined) {
      if (pin === harga) dorong("skip", "Harga sudah persis harga pin snapshot proyek", { ...common, hargaSesudah: harga });
      else dorong("held-locked", `Harga pin snapshot dipertahankan Rp${pin} — impor Rp${harga} tidak diterapkan`, { ...common, hargaSesudah: pin });
      continue;
    }
    if (konflik) { dorong("held-ambiguous", konflik, common); continue; }
    if (hargaDasar === harga) { dorong("skip", "Harga sudah persis harga indeks wilayah aktif", { ...common, hargaSesudah: harga }); continue; }
    dorong("apply", "Siap diterapkan: identitas lengkap cocok pada indeks wilayah aktif", { ...common, hargaSesudah: harga });
  }

  const sidikParts = [idx.area, ...hasil.map((b) => `${b.baris}|${b.hsdId ?? ""}|${b.hargaSesudah ?? ""}|${b.aksi}`)];
  let h = 5381;
  const sidikSrc = sidikParts.join("\u0000");
  for (let i = 0; i < sidikSrc.length; i++) h = ((h * 33) ^ sidikSrc.charCodeAt(i)) >>> 0;
  return {
    area: idx.area,
    siap: fatal.length === 0,
    fatal,
    baris: hasil,
    perubahan: hasil.filter((b) => b.aksi === "apply"),
    ditahan: hasil.filter((b) => b.aksi.startsWith("held")),
    belumTerpetakan: hasil.filter((b) => b.aksi === "unmapped" || b.aksi === "reject"),
    kolomTakTerpetakan,
    sidikJari: h.toString(16).padStart(8, "0"),
  };
}

/**
 * Terapkan pratinjau impor sebagai SATU transaksi priceOv pada proyek BARU:
 * hanya baris `apply`; kunci manual/pin diperiksa ulang terhadap proyek
 * terkini (berubah sejak pratinjau → throw, bukan menimpa). Mengembalikan
 * transaksi yang dapat disimpan JSON untuk rollback dan simpan ulang.
 */
export function terapkanImporHarga(
  project: Project,
  preview: PratinjauImporHarga,
): { project: Project; transaksi: TransaksiImporHarga } {
  validasiProject(project);
  if (!preview.siap) throw new Error(`[rabLink] Pratinjau impor harga tidak sah: ${preview.fatal.join("; ")}`);
  const priceOv: Record<string, number> = { ...(project.priceOv ?? {}) };
  const transaksi: TransaksiImporHarga = {
    versi: 1, area: preview.area, sidikJari: preview.sidikJari,
    sebelum: {}, sesudah: {}, diterapkan: [], tanggalHarga: {},
  };
  for (const b of preview.perubahan) {
    const key = b.keyProyek as string;
    const manual = Object.prototype.hasOwnProperty.call(priceOv, key) ? priceOv[key] : undefined;
    // priceOv pada salinan kerja ini sudah memuat baris apply sebelumnya pada
    // transaksi yang sama; manual dari proyek asal hanya bila belum diterapkan.
    const sudahDiTransaksiIni = Object.prototype.hasOwnProperty.call(transaksi.sesudah, key);
    if (!sudahDiTransaksiIni && manual !== undefined && manual !== b.hargaSesudah) {
      throw new Error(`[rabLink] Harga ${key} kini manual Rp${manual} (berubah sejak pratinjau) — terapkan ditolak, kunci dipertahankan`);
    }
    if (!sudahDiTransaksiIni) {
      const pin = snapshotPriceOf(project, key);
      if (pin !== undefined && pin !== b.hargaSesudah) {
        throw new Error(`[rabLink] Harga ${key} terpin snapshot Rp${pin} — terapkan ditolak, pin dipertahankan`);
      }
      transaksi.sebelum[key] = manual ?? null;
    }
    transaksi.sesudah[key] = b.hargaSesudah as number;
    if (!transaksi.diterapkan.includes(key)) transaksi.diterapkan.push(key);
    transaksi.tanggalHarga[key] = b.tanggalHarga ?? null;
    priceOv[key] = b.hargaSesudah as number;
  }
  if (!transaksi.diterapkan.length) throw new Error("[rabLink] Pratinjau impor harga tidak memiliki baris yang dapat diterapkan");
  return { project: { ...project, priceOv }, transaksi };
}

/**
 * Rollback transaksi impor harga: priceOv proyek baru dikembalikan persis
 * seperti sebelum impor. Bila nilai berjalan berbeda dari hasil impor
 * (ada suntingan antara), rollback DITOLAK agar suntingan itu tidak hilang.
 */
export function rollbackImporHarga(project: Project, transaksi: TransaksiImporHarga): Project {
  validasiProject(project);
  if (!transaksi || transaksi.versi !== 1 || !isObj(transaksi.sebelum) || !isObj(transaksi.sesudah)) {
    throw new Error("[rabLink] Transaksi impor harga tidak sah");
  }
  const priceOv: Record<string, number> = { ...(project.priceOv ?? {}) };
  for (const [key, sesudah] of Object.entries(transaksi.sesudah)) {
    if (priceOv[key] !== sesudah) {
      throw new Error(`[rabLink] Rollback ditolak: harga ${key} kini ${priceOv[key] ?? "(tidak ada)"}, bukan hasil impor ${sesudah} — suntingan antara dipertahankan`);
    }
  }
  for (const [key, sebelum] of Object.entries(transaksi.sebelum)) {
    if (sebelum === null) delete priceOv[key];
    else priceOv[key] = sebelum;
  }
  return { ...project, priceOv };
}

// ---------- M2.2: adaptor katalog offline → Pustaka (port bridge.mjs) ----------

/** Komponen katalog offline (bentuk paket M2.1); medan mentah diteruskan apa adanya. */
export interface KomponenKatalog {
  jenis?: string;
  kode?: string;
  uraian?: string;
  satuan?: string;
  koefisien?: number;
}

/** Satu analisis katalog offline; alias id/id_lama dipertahankan pada pemanggil untuk pencarian. */
export interface AnalisisKatalog {
  analysisId: string;
  id?: string;
  id_lama?: string;
  kode?: string;
  uraian?: string;
  satuan?: string;
  bidang?: string;
  halaman_pdf?: number;
  komponen?: readonly KomponenKatalog[];
}

/** Resource katalog offline: legacyKey dan tautan wilayah [hsdId, status] mentah. */
export interface ResourceKatalog {
  resourceId: string;
  legacyKey: string;
  links: Readonly<Record<string, readonly [string, string]>>;
}

/** HSD katalog offline; spesifikasi diteruskan sebagai medan mentah bila dinyatakan. */
export interface HsdKatalog {
  id: string;
  jenis: string;
  uraian: string;
  satuan: string;
  spesifikasi?: string;
}

export interface OpsiAdaptKatalog {
  area: string;
  prices: ReadonlyMap<string, number>;
  /** Tanggal/periode harga; null/tidak diisi = sumber diam (tidak diisi tebakan). */
  tanggalHarga?: string | null;
  namaWilayah?: string;
}

/**
 * Adaptor katalog offline → Pustaka untuk indeks(): hanya harga area target
 * yang diterbitkan; alias analisis (id) dan spesifikasi/tanggal ikut sebagai
 * nilai mentah yang dibaca indeks() tanpa mengubah kontrak Pustaka lama.
 * Port fungsi adaptCatalogToPustaka pada adaptor bridge agar jalur TS mandiri
 * terhadap paket katalog tanpa berkas bridge.mjs di aplikasi. Pemetaan proyek
 * tidak dibuat di sini: kunci proyek tetap TRDB:<area>:<hsdId> kecuali
 * pemetaan eksplisit pada pratinjauImporHarga (OpsiImporHarga.pemetaanProyek).
 */
export function adaptKatalogKePustaka(
  katalog: {
    analisis: readonly AnalisisKatalog[];
    resources: readonly ResourceKatalog[];
    hsd: readonly HsdKatalog[];
  },
  opts: OpsiAdaptKatalog,
): Pustaka {
  const area = wajib(opts.area, "area");
  const tanggal = opts.tanggalHarga ?? null;
  const harga: (Pustaka["harga"][number] & { tanggal_harga?: string })[] = [];
  for (const r of katalog.resources) {
    const l = r.links[area];
    if (!l) continue;
    const p = opts.prices.get(l[0]);
    if (typeof p !== "number" || !Number.isFinite(p) || p <= 0) continue;
    harga.push({
      sumber_daya: l[0],
      wilayah: area,
      harga_min: p,
      harga_max: p,
      ...(tanggal ? { tanggal_harga: tanggal } : {}),
    });
  }
  const dedupHarga = [...new Map(harga.map((h) => [h.sumber_daya + "\u0000" + h.harga_min + "\u0000" + h.harga_max, h])).values()];
  const hsd: (Pustaka["hsd"][number] & { spesifikasi?: string })[] = katalog.hsd.map((s) => ({
    id: s.id,
    jenis: s.jenis,
    uraian: s.uraian,
    satuan: s.satuan,
    ...(s.spesifikasi ? { spesifikasi: s.spesifikasi } : {}),
  }));
  return {
    wilayah: [{ kode: area, nama: opts.namaWilayah || area, periode: tanggal ?? "" }],
    hsd,
    harga: dedupHarga,
    ahsp: katalog.analisis.map((a) => ({
      id: a.id ?? a.analysisId,
      kode: a.kode ?? "",
      uraian: a.uraian ?? "",
      satuan: a.satuan ?? "",
      bidang: a.bidang ?? "",
      halaman_pdf: a.halaman_pdf ?? 0,
      komponen: (a.komponen ?? []).map((c) => ({
        jenis: c.jenis ?? "",
        kode: c.kode ?? "",
        uraian: c.uraian ?? "",
        satuan: c.satuan ?? "",
        koefisien: typeof c.koefisien === "number" && Number.isFinite(c.koefisien) ? c.koefisien : null,
      })),
    })),
  };
}

// ---------- S6: manajer HSD studio (hsdManager OPUS primer + panel SONNET) ----------
//
// Sumber primer perilaku (matriks ORDERS-S56 §S6): hsdManager OPUS 5.6
// (zip "estimator-2027-software-development OPUS 5.6.zip" SHA-256
// 874ce9b6f7e78f7a6057613ce73f3bd9f4433fa06314142a1a316c09a81e3d6c;
// src/domain/hsdManager.ts SHA-256 316b71edb6dd69663c710dbee4180775
// c7d8f50831ba17ee1a7d4ca6a5c691d4, identik demo == _upstream).
// UI: HsdStudioPanel/UniversalHsd SONNET 5.6 (zip SHA-256
// 4fa5ecd3193d53507785ec0efc829e7113f19fb914df87f37589ab7d1a64b07c;
// HsdStudioPanel 79f62d4f…, UniversalHsd 2499795f… OPUS==SONNET).
// Manajer diport fungsi-per-fungsi ke berkas domain yang sudah ada
// (rabLink.ts) di atas katalog/rabLink lokal; berkas baru hsdManager.ts
// tidak dibuat agar satu jalur domain (katalog M2.2 + studio) tidak
// bercabang. Panel studio diport sebagai seksi di RabPustaka.tsx;
// panels/UniversalHsd.tsx aplikasi (impor TR-HSD/1, sudah terintegrasi
// di database.tsx dengan perlindungan harga manual TRDB/M2.2)
// TIDAK ditimpa versi demo.
// Perbedaan OPUS vs SONNET hsdManager yang disengaja diikuti dari OPUS:
// (a) applyPriceOvAcrossProject = patch gabung per-sheet (priceOv lama
//     per sheet dipertahankan, hanya perubahan yang ditimpa; sheet
//     snapshotProyek dilewati) — SONNET mengganti priceOv utuh seragam;
// (b) snapshot riwayat membawa sheetOv per sheet dan rollback memulihkan
//     per sheet; (c) setHistoricalLock membekukan/melepas snapshot di
//     SELURUH sheet; (d) total aktif/konsolidasi mengikuti model sheet
//     aktif (diadaptasi ke compute/listSheets lokal, adaptasi 6).
//
// Adaptasi (jangan dianggap paritas harfiah):
// 1. Tipe Project/Resource aplikasi belum mendeklarasikan
//    lockedResources/hsdMeta/hsdHistory/uid/stdCode/spec/aliases/
//    unitConversions/priceStatus (types.ts di luar slot). Semua dibaca
//    defensif lewat ProjectHsd/ResourceHsd lokal di bawah; fungsi
//    mengembalikan ProjectHsd (tetap Project) yang membawa medan aditif
//    tersebut — serialisasi proyek menyebar seluruh objek sehingga medan
//    bertahan di berkas. Integrator dapat mempromosikannya ke types.ts.
// 2. parseHargaImpor lokal menggantikan parseSmartNumber
//    (excelFormulaEngine tidak ada di app): format Indonesia, kosong/
//    tidak sah/<=0 → null (ditolak, bukan Rp0), sama seperti acuan.
// 3. parseHsdXlsxBytes memakai uraiXlsxHarga lokal (direktori pusat ZIP)
//    alih-alih pembaca lokal acuan; sheet pertama menurut nama berkas,
//    bukan sheet bernama HSD — perbedaan dicatat, galat dilempar jelas.
// 4. currentEffectiveResourcePrice mereplikasi urutan effPrice compute.ts
//    lokal: priceOv > snapshot beku > harga master × faktor pin/buku,
//    karena effPriceOfResource acuan tidak diekspor compute lokal.
// 5. sheetModels/totalsFor (projectModel OPUS) tidak ada di app; total
//    aktif memakai compute() atas sheet aktif listSheets dan total
//    konsolidasi menjumlah compute() semua sheet — padanan lokal yang
//    sudah dipakai multiO6xlsx/smartWorkbookXlsx hasil integrasi S5.
// 6. parseHsdXlsxBytes: uraiXlsxHarga lokal memilih sheet pertama
//    menurut nama berkas, bukan sheet bernama HSD seperti OPUS — galat
//    dilempar jelas (adaptasi 3 di atas).
// 7. Kunci manual M2.2 (priceOv/pin di jalur katalog TRDB) TIDAK berubah:
//    pratinjauImporHarga tetap menahan baris manual/pin, dan studio master
//    di bawah memakai kunci eksplisit lockedResources + snapshot proyek.
//    Rollback studio (rollbackHsdSnapshot) melengkapi — bukan menggantikan
//    — rollbackImporHarga yang menolak rollback atas suntingan antara.

export interface HsdDatasetMeta {
  provinsi: string;
  kabupatenKota: string;
  tahun: number;
  periode: string;
  sumberHarga: string;
  versiDatabase: string;
  statusVerifikasi: "terverifikasi-aktual" | "simulasi-demo" | "campuran";
  updatedAt?: string;
}

export interface HsdVersionSnapshot {
  id: string;
  version: string;
  createdAt: string;
  label: string;
  meta: HsdDatasetMeta;
  priceBookId?: string;
  priceOv: Record<string, number>;
  /** OPUS: priceOv per sheet Multi-RAB (termasuk sheet aktif) untuk rollback per sheet. */
  sheetOv?: Record<string, Record<string, number>>;
  lockedResources?: Record<string, true>;
}

/** Proyek dengan medan aditif studio HSD (lihat catatan adaptasi 1). */
export type ProjectHsd = Project & {
  lockedResources?: Record<string, true>;
  hsdMeta?: HsdDatasetMeta;
  hsdHistory?: HsdVersionSnapshot[];
};

/** Resource dengan medan opsional acuan, dibaca defensif (adaptasi 1). */
export type ResourceHsd = Resource & {
  uid?: string;
  stdCode?: string;
  spec?: string;
  aliases?: readonly string[];
  unitConversions?: Record<string, number>;
  priceStatus?: string;
};

export interface HsdImportCandidate {
  rowNumber: number;
  rawCode: string;
  rawName: string;
  rawSpec: string;
  rawUnit: string;
  rawPrice: string;
  parsedPrice: number | null;
  rawSource?: string;
}

export type HsdMatchMethod = "exact-id" | "std-code" | "alias-spec" | "unit-converted" | "unmapped" | "ambiguous" | "invalid-price" | "locked";

export interface HsdMatchedItem {
  rowNumber: number;
  resourceId: string | null;
  resourceUid?: string;
  resourceName: string;
  inputCode: string;
  inputName: string;
  inputUnit: string;
  canonicalUnit: string;
  conversionFactor: number;
  inputPrice: number | null;
  priceBefore: number | null;
  priceAfter: number | null;
  deltaPct: number | null;
  method: HsdMatchMethod;
  affectedAhspCount: number;
  affectedRabItemCount: number;
  warning?: string;
  error?: string;
}

export interface HsdImpactPreview {
  meta: HsdDatasetMeta;
  matched: HsdMatchedItem[];
  acceptedCount: number;
  lockedSkippedCount: number;
  missingPriceWarnings: HsdMatchedItem[];
  unmappedResources: HsdMatchedItem[];
  conflicts: HsdMatchedItem[];
  affectedAhspCodes: string[];
  affectedRabItems: number;
  rabTotalBefore: number;
  rabTotalAfter: number;
  multiRabTotalBefore: number;
  multiRabTotalAfter: number;
  projectHistoricalLocked: boolean;
}

const normTextHsd = (s: string | undefined): string =>
  (s ?? "")
    .toLowerCase()
    .replace(/[×x]/g, "x")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const normUnitHsd = (u: string | undefined): string =>
  (u ?? "")
    .trim()
    .toLowerCase()
    .replace(/m2|m\^2/g, "m²")
    .replace(/m3|m\^3/g, "m³")
    .replace(/m1|m'/g, "m'");

/** Harga efektif satu sumber daya pada proyek saat ini (adaptasi 4). */
export function currentEffectiveResourcePrice(p: Project, r: Resource): number {
  const ov = p.priceOv?.[r.id];
  if (ov !== undefined) return ov;
  const frozen = snapshotPriceOf(p, r.id);
  if (frozen !== undefined) return frozen;
  return r.price * (p.snapshotProyek?.faktorSaatPin ?? priceBook(p.info.priceBookId).factor);
}

/** Total konsolidasi seluruh sheet pada Multi-RAB (atau RAB tunggal). */
export function consolidatedDirectTotal(p: Project): number {
  if (!p.multiRab) return compute(p).total;
  const sheets = listSheets(p);
  if (!sheets.length) return compute(p).total;
  return sheets.reduce((sum, s) => sum + compute(s.project).total, 0);
}

/** Total sheet aktif (padanan lokal OPUS sheetModels().find(active).total; adaptasi 5). */
function activeTotal(p: Project): number {
  if (!p.multiRab) return compute(p).total;
  const aktif = listSheets(p).find((s) => s.node.id === p.multiRab!.activeId);
  return aktif ? compute(aktif.project).total : compute(p).total;
}

/** Parse teks CSV/TSV HSD (pemisah ; , tab; header Indonesia/Inggris). */
export function parseHsdDelimitedText(text: string): HsdImportCandidate[] {
  const lines = String(text ?? "")
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (!lines.length) return [];

  const detectSep = (line: string): string => {
    if (line.includes("\t")) return "\t";
    const semi = (line.match(/;/g) ?? []).length;
    const comma = (line.match(/,/g) ?? []).length;
    return semi >= comma ? ";" : ",";
  };
  const sep = detectSep(lines[0]);

  const splitRow = (line: string): string[] => {
    const out: string[] = [];
    let cur = "";
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQ && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else inQ = !inQ;
      } else if (ch === sep && !inQ) {
        out.push(cur.trim());
        cur = "";
      } else cur += ch;
    }
    out.push(cur.trim());
    return out;
  };

  const rows = lines.map(splitRow);
  const h0 = rows[0].map((x) => normTextHsd(x));
  const hasHeader = h0.some((h) => ["id", "kode", "code", "uraian", "nama", "harga", "price", "satuan", "unit"].includes(h));

  const findIdx = (keys: string[], fallback: number): number => {
    if (!hasHeader) return fallback;
    const idx = h0.findIndex((c) => keys.some((k) => c === k || c.includes(k)));
    return idx >= 0 ? idx : fallback;
  };

  const idxCode = findIdx(["id", "kode", "code"], 0);
  const idxName = findIdx(["uraian", "nama", "name", "sumber daya", "material"], 1);
  const idxSpec = hasHeader ? h0.findIndex((c) => c.includes("spesifikasi") || c === "spec") : -1;
  const idxUnit = findIdx(["satuan", "sat", "unit"], 2);
  const idxPrice = findIdx(["harga", "price", "hsd", "nilai"], 3);
  const idxSrc = hasHeader ? h0.findIndex((c) => c.includes("sumber") || c.includes("source")) : -1;

  const start = hasHeader ? 1 : 0;
  const out: HsdImportCandidate[] = [];
  for (let i = start; i < rows.length; i++) {
    const r = rows[i];
    if (r.every((c) => !c.trim())) continue;
    const rawCode = idxCode >= 0 ? (r[idxCode] ?? "") : "";
    const rawName = idxName >= 0 ? (r[idxName] ?? "") : "";
    const rawSpec = idxSpec >= 0 ? (r[idxSpec] ?? "") : "";
    const rawUnit = idxUnit >= 0 ? (r[idxUnit] ?? "") : "";
    const rawPrice = idxPrice >= 0 ? (r[idxPrice] ?? "") : "";
    const rawSource = idxSrc >= 0 ? (r[idxSrc] ?? "") : undefined;
    // Adaptasi 2: kosong/tidak sah/<=0 → null, tidak pernah Rp0 diam-diam.
    const parsedPrice = rawPrice.trim() === "" ? null : parseHargaImpor(rawPrice);
    out.push({
      rowNumber: i + 1,
      rawCode,
      rawName,
      rawSpec,
      rawUnit,
      rawPrice,
      parsedPrice,
      rawSource,
    });
  }
  return out;
}

/**
 * Baca kandidat HSD dari byte XLSX lewat uraiXlsxHarga lokal (adaptasi 3):
 * baris lembar digabung TSV lalu diurai parseHsdDelimitedText. Galat baca
 * dilempar apa adanya (tidak mengarang baris kosong).
 */
export async function parseHsdXlsxBytes(bytes: Uint8Array): Promise<HsdImportCandidate[]> {
  const rows = await uraiXlsxHarga(bytes);
  const text = rows.map((r) => r.map((c) => String(c ?? "").replace(/[\t\r\n]/g, " ")).join("\t")).join("\n");
  return parseHsdDelimitedText(text);
}

/** Pemakaian setiap sumber daya di seluruh AHSP & RAB proyek (termasuk sheet Multi-RAB). */
function buildResourceUsageMap(p: Project): Map<string, { ahspCodes: Set<string>; rabItems: number }> {
  const map = new Map<string, { ahspCodes: Set<string>; rabItems: number }>();
  const sheetProjects = p.multiRab ? listSheets(p).map((s) => s.project) : [p];
  const ahspByC = new Map<string, Ahsp>();
  for (const sp of [p, ...sheetProjects]) {
    for (const a of projectAhsp(sp)) if (!ahspByC.has(a.code)) ahspByC.set(a.code, a);
  }
  for (const a of ahspByC.values()) {
    for (const [rid] of a.comps) {
      const entry = map.get(rid) ?? { ahspCodes: new Set<string>(), rabItems: 0 };
      entry.ahspCodes.add(a.code);
      map.set(rid, entry);
    }
  }
  for (const sp of sheetProjects) {
    for (const it of sp.items) {
      if (it.type !== "item" || !it.ahsp) continue;
      const a = ahspByC.get(it.ahsp);
      if (!a) continue;
      for (const [rid] of a.comps) {
        const entry = map.get(rid) ?? { ahspCodes: new Set<string>(), rabItems: 0 };
        entry.rabItems += 1;
        map.set(rid, entry);
      }
    }
  }
  return map;
}

/**
 * OPUS applyPriceOvAcrossProject: patch GABUNG per sheet — priceOv lama
 * tiap sheet dipertahankan, hanya `changes` yang ditimpa; sheet yang
 * sudah snapshotProyek dilewati apa adanya. Harga khusus tiap gedung
 * dengan demikian tidak pernah terhapus oleh pembaruan studio.
 */
function applyPriceOvAcrossProject(p: ProjectHsd, changes: Record<string, number>, meta: HsdDatasetMeta): ProjectHsd {
  const sumberHarga = `${meta.sumberHarga} · ${meta.kabupatenKota}, ${meta.provinsi} (${meta.periode} ${meta.tahun})`;
  const patch = (q: Project): Project => (q.snapshotProyek ? q : { ...q, info: { ...q.info, sumberHarga }, priceOv: { ...(q.priceOv ?? {}), ...changes } });
  const next: ProjectHsd = { ...(patch(p) as ProjectHsd), hsdMeta: meta };
  return next.multiRab ? { ...next, multiRab: { ...next.multiRab, sheets: Object.fromEntries(Object.entries(next.multiRab.sheets).map(([id, q]) => [id, patch(q)])) } } : next;
}

/** OPUS setHistoricalLock: bekukan/lepas snapshotProyek di SELURUH sheet; sheet yang sudah terpin tidak dibekukan ulang. */
export function setHistoricalLock(p: Project, freeze: ((q: Project) => Project) | null): ProjectHsd {
  const patch = (q: Project): Project => { if (freeze) return q.snapshotProyek ? q : freeze(q); const n = { ...q }; delete n.snapshotProyek; return n as Project; };
  const next = patch(p) as ProjectHsd;
  return next.multiRab ? { ...next, multiRab: { ...next.multiRab, sheets: Object.fromEntries(Object.entries(next.multiRab.sheets).map(([id, q]) => [id, patch(q)])) } } : next;
}

/** Pratinjau pencocokan & dampak pembaruan HSD sebelum diterapkan ke proyek. */
export function previewHsdUpdate(
  p: Project,
  candidates: readonly HsdImportCandidate[],
  meta: HsdDatasetMeta,
  opts?: { allowOverrideLocked?: boolean },
): HsdImpactPreview {
  const resources = projectResources(p) as ResourceHsd[];
  const byId = new Map<string, ResourceHsd>();
  const byUid = new Map<string, ResourceHsd>();
  const byStdCode = new Map<string, ResourceHsd[]>();
  const byNameOrAlias = new Map<string, ResourceHsd[]>();

  for (const r of resources) {
    byId.set(r.id.toUpperCase(), r);
    if (r.uid) byUid.set(r.uid.toUpperCase(), r);
    if (r.stdCode) {
      const k = r.stdCode.toUpperCase();
      byStdCode.set(k, [...(byStdCode.get(k) ?? []), r]);
    }
    const names = [r.name, r.spec, ...(r.aliases ?? [])];
    for (const nm of names) {
      const nk = normTextHsd(nm);
      if (!nk) continue;
      const arr = byNameOrAlias.get(nk) ?? [];
      if (!arr.some((x) => x.id === r.id)) arr.push(r);
      byNameOrAlias.set(nk, arr);
    }
  }

  const usage = buildResourceUsageMap(p);
  const locked = (p as ProjectHsd).lockedResources ?? {};
  const historicalLocked = !!p.snapshotProyek;
  const matched: HsdMatchedItem[] = [];
  // OPUS: hanya perubahan yang dikumpulkan; applyPriceOvAcrossProject menggabungkannya per sheet.
  const nextOv: Record<string, number> = {};
  const seenResourceRow = new Map<string, number>();

  for (const c of candidates) {
    const codeU = c.rawCode.trim().toUpperCase();
    const nameN = normTextHsd(c.rawName);
    let target: ResourceHsd | null = null;
    let method: HsdMatchMethod = "unmapped";

    if (codeU && byId.has(codeU)) {
      target = byId.get(codeU)!;
      method = "exact-id";
    } else if (codeU && byUid.has(codeU)) {
      target = byUid.get(codeU)!;
      method = "exact-id";
    } else if (codeU && byStdCode.has(codeU)) {
      const hits = byStdCode.get(codeU)!;
      if (hits.length === 1) {
        target = hits[0];
        method = "std-code";
      } else {
        method = "ambiguous";
      }
    } else if (nameN && byNameOrAlias.has(nameN)) {
      const hits = byNameOrAlias.get(nameN)!;
      if (hits.length === 1) {
        target = hits[0];
        method = "alias-spec";
      } else {
        const specHits = c.rawSpec ? hits.filter((h) => normTextHsd(h.spec) === normTextHsd(c.rawSpec)) : [];
        if (specHits.length === 1) {
          target = specHits[0];
          method = "alias-spec";
        } else {
          method = "ambiguous";
        }
      }
    }

    if (!target) {
      matched.push({
        rowNumber: c.rowNumber,
        resourceId: null,
        resourceName: c.rawName || "(tanpa nama)",
        inputCode: c.rawCode,
        inputName: c.rawName,
        inputUnit: c.rawUnit,
        canonicalUnit: "",
        conversionFactor: 1,
        inputPrice: c.parsedPrice,
        priceBefore: null,
        priceAfter: null,
        deltaPct: null,
        method,
        affectedAhspCount: 0,
        affectedRabItemCount: 0,
        warning:
          method === "ambiguous"
            ? ` Baris #${c.rowNumber}: kode/nama "${c.rawCode || c.rawName}" cocok ke lebih dari satu spesifikasi sumber daya — perlu pemetaan manual eksplisit.`
            : ` Baris #${c.rowNumber}: sumber daya "${c.rawCode || c.rawName}" belum terpetakan ke Master Resource Database.`,
      });
      continue;
    }

    const uInfo = usage.get(target.id);
    const affectedAhspCount = uInfo?.ahspCodes.size ?? 0;
    const affectedRabItemCount = uInfo?.rabItems ?? 0;
    const before = currentEffectiveResourcePrice(p, target);

    if (seenResourceRow.has(target.id)) {
      matched.push({
        rowNumber: c.rowNumber,
        resourceId: target.id,
        resourceUid: target.uid,
        resourceName: target.name,
        inputCode: c.rawCode,
        inputName: c.rawName,
        inputUnit: c.rawUnit,
        canonicalUnit: target.unit,
        conversionFactor: 1,
        inputPrice: c.parsedPrice,
        priceBefore: before,
        priceAfter: null,
        deltaPct: null,
        method: "ambiguous",
        affectedAhspCount,
        affectedRabItemCount,
        error: `Konflik duplikasi: sumber daya ${target.id} sudah muncul pada baris #${seenResourceRow.get(target.id)}.`,
      });
      continue;
    }
    seenResourceRow.set(target.id, c.rowNumber);

    if (c.parsedPrice === null || !Number.isFinite(c.parsedPrice) || c.parsedPrice <= 0) {
      matched.push({
        rowNumber: c.rowNumber,
        resourceId: target.id,
        resourceUid: target.uid,
        resourceName: target.name,
        inputCode: c.rawCode,
        inputName: c.rawName,
        inputUnit: c.rawUnit,
        canonicalUnit: target.unit,
        conversionFactor: 1,
        inputPrice: c.parsedPrice,
        priceBefore: before,
        priceAfter: null,
        deltaPct: null,
        method: "invalid-price",
        affectedAhspCount,
        affectedRabItemCount,
        error: `Harga tidak tersedia atau tidak positif ("${c.rawPrice}") untuk ${target.id} (${target.name}) — tidak pernah dianggap Rp0.`,
      });
      continue;
    }

    let convFactor = 1;
    const inUnit = normUnitHsd(c.rawUnit);
    const canUnit = normUnitHsd(target.unit);
    if (inUnit && inUnit !== canUnit) {
      const convMap = target.unitConversions ?? {};
      const convKey = Object.keys(convMap).find((k) => normUnitHsd(k) === inUnit);
      if (convKey && convMap[convKey] > 0) {
        convFactor = 1 / convMap[convKey];
        method = "unit-converted";
      } else {
        matched.push({
          rowNumber: c.rowNumber,
          resourceId: target.id,
          resourceUid: target.uid,
          resourceName: target.name,
          inputCode: c.rawCode,
          inputName: c.rawName,
          inputUnit: c.rawUnit,
          canonicalUnit: target.unit,
          conversionFactor: 1,
          inputPrice: c.parsedPrice,
          priceBefore: before,
          priceAfter: null,
          deltaPct: null,
          method: "ambiguous",
          affectedAhspCount,
          affectedRabItemCount,
          error: `Satuan "${c.rawUnit}" tidak kompatibel dengan satuan master "${target.unit}" untuk ${target.id}.`,
        });
        continue;
      }
    }

    if (historicalLocked || (locked[target.id] && !opts?.allowOverrideLocked)) {
      matched.push({
        rowNumber: c.rowNumber,
        resourceId: target.id,
        resourceUid: target.uid,
        resourceName: target.name,
        inputCode: c.rawCode,
        inputName: c.rawName,
        inputUnit: c.rawUnit || target.unit,
        canonicalUnit: target.unit,
        conversionFactor: convFactor,
        inputPrice: c.parsedPrice,
        priceBefore: before,
        priceAfter: before,
        deltaPct: 0,
        method: "locked",
        affectedAhspCount,
        affectedRabItemCount,
        warning: historicalLocked
          ? `Proyek sedang dikunci historis (snapshot pin aktif) — harga ${target.id} dipertahankan.`
          : `Harga manual ${target.id} terkunci — dilindungi dari pembaruan massal.`,
      });
      continue;
    }

    const after = Math.round(c.parsedPrice * convFactor * 100) / 100;
    nextOv[target.id] = after;
    const deltaPct = before > 0 ? ((after - before) / before) * 100 : null;
    matched.push({
      rowNumber: c.rowNumber,
      resourceId: target.id,
      resourceUid: target.uid,
      resourceName: target.name,
      inputCode: c.rawCode,
      inputName: c.rawName,
      inputUnit: c.rawUnit || target.unit,
      canonicalUnit: target.unit,
      conversionFactor: convFactor,
      inputPrice: c.parsedPrice,
      priceBefore: before,
      priceAfter: after,
      deltaPct,
      method,
      affectedAhspCount,
      affectedRabItemCount,
      ...(method === "unit-converted"
        ? { warning: `Dikonversi otomatis dari ${c.rawUnit} ke ${target.unit} (×${convFactor.toFixed(4)}).` }
        : {}),
    });
  }

  const rabTotalBefore = activeTotal(p);
  const multiRabTotalBefore = consolidatedDirectTotal(p);

  const previewProj = applyPriceOvAcrossProject(p as ProjectHsd, nextOv, meta);
  const rabTotalAfter = activeTotal(previewProj);
  const multiRabTotalAfter = consolidatedDirectTotal(previewProj);

  const affectedAhspSet = new Set<string>();
  let affectedRabItems = 0;
  for (const m of matched) {
    if (m.priceAfter !== null && m.resourceId && m.method !== "locked") {
      const u = usage.get(m.resourceId);
      u?.ahspCodes.forEach((code) => affectedAhspSet.add(code));
      affectedRabItems += m.affectedRabItemCount;
    }
  }

  return {
    meta,
    matched,
    acceptedCount: matched.filter((m) => m.priceAfter !== null && m.method !== "locked").length,
    lockedSkippedCount: matched.filter((m) => m.method === "locked").length,
    missingPriceWarnings: matched.filter((m) => m.method === "invalid-price"),
    unmappedResources: matched.filter((m) => m.method === "unmapped"),
    conflicts: matched.filter((m) => m.method === "ambiguous"),
    affectedAhspCodes: [...affectedAhspSet],
    affectedRabItems,
    rabTotalBefore,
    rabTotalAfter,
    multiRabTotalBefore,
    multiRabTotalAfter,
    projectHistoricalLocked: historicalLocked,
  };
}

/** Terapkan pratinjau pembaruan HSD yang valid sambil menyimpan snapshot riwayat untuk rollback. */
export function applyHsdUpdate(
  p: Project,
  preview: HsdImpactPreview,
  label = `Pembaruan HSD ${preview.meta.kabupatenKota} (${preview.meta.periode})`,
): ProjectHsd {
  const proyek = p as ProjectHsd;
  if (preview.projectHistoricalLocked || preview.acceptedCount === 0) return proyek;

  const nowIso = new Date().toISOString();
  const prevMeta: HsdDatasetMeta = proyek.hsdMeta ?? {
    provinsi: priceBook(p.info.priceBookId).provinsi ?? "Lampung",
    kabupatenKota: priceBook(p.info.priceBookId).kabupatenKota ?? priceBook(p.info.priceBookId).region,
    tahun: p.info.tahun || 2027,
    periode: priceBook(p.info.priceBookId).period,
    sumberHarga: p.info.sumberHarga || priceBook(p.info.priceBookId).source,
    versiDatabase: EMBEDDED_DB_VERSION,
    statusVerifikasi: "simulasi-demo",
  };

  const snap: HsdVersionSnapshot = {
    id: `HSD-SNAP-${Date.now().toString(36).toUpperCase()}`,
    version: `v${(proyek.hsdHistory?.length ?? 0) + 1}`,
    createdAt: nowIso,
    label: `Sebelum: ${label}`,
    meta: prevMeta,
    priceBookId: p.info.priceBookId,
    priceOv: { ...(p.priceOv ?? {}) },
    // OPUS: snapshot priceOv per sheet agar rollback Multi-RAB memulihkan tiap gedung persis.
    ...(p.multiRab ? { sheetOv: { ...Object.fromEntries(Object.entries(p.multiRab.sheets).map(([id, q]) => [id, { ...(q.priceOv ?? {}) }])), [p.multiRab.activeId]: { ...(p.priceOv ?? {}) } } } : {}),
    lockedResources: proyek.lockedResources ? { ...proyek.lockedResources } : undefined,
  };

  const nextOv: Record<string, number> = {};
  const traces: PriceTrace[] = [...(p.priceTraces ?? [])];
  for (const m of preview.matched) {
    if (m.resourceId && m.priceAfter !== null && m.method !== "locked") {
      nextOv[m.resourceId] = m.priceAfter;
      traces.push({
        resourceId: m.resourceId,
        source: preview.meta.sumberHarga,
        period: `${preview.meta.periode} ${preview.meta.tahun}`,
        region: `${preview.meta.kabupatenKota}, ${preview.meta.provinsi}`,
        edition: preview.meta.versiDatabase,
        verificationStatus: preview.meta.statusVerifikasi,
        catalogVersion: preview.meta.versiDatabase,
        unit: m.canonicalUnit,
        effectiveBefore: m.priceBefore,
        effectiveAfter: m.priceAfter,
        origin: "catalog",
        replacedOrigin: p.priceOv?.[m.resourceId] !== undefined ? "manual" : null,
        reason: label,
        decidedAt: nowIso,
        rowIds: [],
      });
    }
  }

  const applied = applyPriceOvAcrossProject(proyek, nextOv, { ...preview.meta, updatedAt: nowIso });
  return {
    ...applied,
    revision: (p.revision ?? 0) + 1,
    priceTraces: traces.slice(-500),
    hsdHistory: [snap, ...(proyek.hsdHistory ?? [])].slice(0, 30),
  };
}

/** Pembaruan massal HSD berdasarkan persentase per kategori, menghormati kunci. */
export function bulkAdjustHsdByFactor(
  p: Project,
  opts: { kind: "all" | "upah" | "bahan" | "alat"; pctChange: number; meta: HsdDatasetMeta },
): HsdImpactPreview {
  const resources = projectResources(p).filter((r) => r.id !== "T01" && (opts.kind === "all" || r.kind === opts.kind));
  const candidates: HsdImportCandidate[] = resources.map((r, i) => {
    const cur = currentEffectiveResourcePrice(p, r);
    const next = Math.round(cur * (1 + opts.pctChange / 100));
    return {
      rowNumber: i + 1,
      rawCode: r.id,
      rawName: r.name,
      rawSpec: (r as ResourceHsd).spec ?? "",
      rawUnit: r.unit,
      rawPrice: String(next),
      parsedPrice: next,
    };
  });
  return previewHsdUpdate(p, candidates, opts.meta);
}

/**
 * Rollback HSD ke snapshot riwayat (studio, OPUS per-sheet); jalur
 * transaksi M2.2 tetap rollbackImporHarga yang menolak rollback atas
 * suntingan antara. Sheet berkunci snapshotProyek tidak disentuh.
 */
export function rollbackHsdSnapshot(p: Project, snapshotId: string): ProjectHsd {
  const proyek = p as ProjectHsd;
  const snap = proyek.hsdHistory?.find((s) => s.id === snapshotId);
  if (!snap) return proyek;
  const restored: ProjectHsd = {
    ...proyek,
    info: { ...p.info, priceBookId: snap.priceBookId, sumberHarga: snap.meta.sumberHarga },
    priceOv: { ...((p.multiRab && snap.sheetOv?.[p.multiRab.activeId]) || snap.priceOv) },
    hsdMeta: snap.meta,
    lockedResources: snap.lockedResources ? { ...snap.lockedResources } : undefined,
    ...(p.multiRab ? { multiRab: { ...p.multiRab, sheets: Object.fromEntries(Object.entries(p.multiRab.sheets).map(([id, q]) => [id, q.snapshotProyek ? q : snap.sheetOv?.[id] ? { ...q, priceOv: { ...snap.sheetOv[id] } } : q])) } } : {}),
  };
  return {
    ...restored,
    revision: (p.revision ?? 0) + 1,
    hsdHistory: (proyek.hsdHistory ?? []).filter((s) => s.id !== snapshotId),
  };
}

/** Toggle kunci perlindungan harga manual pada satu ID sumber daya permanen. */
export function toggleResourceLock(p: Project, resourceId: string): ProjectHsd {
  const proyek = p as ProjectHsd;
  const cur = { ...(proyek.lockedResources ?? {}) };
  if (cur[resourceId]) delete cur[resourceId];
  else cur[resourceId] = true;
  return { ...proyek, lockedResources: cur };
}

/** Laporan diagnostik harga hilang & referensi sumber daya tak terpetakan pada proyek. */
export function diagnoseProjectHsdAndAhsp(p: Project): {
  missingResourceRefs: { ahspCode: string; ahspName: string; resourceId: string }[];
  invalidResourcePrices: { resourceId: string; name: string; price: number }[];
  lockedResourceIds: string[];
  historicalLocked: boolean;
  priceSources: string[];
} {
  const resources = projectResources(p);
  const resMap = new Map(resources.map((r) => [r.id, r]));
  const missingResourceRefs: { ahspCode: string; ahspName: string; resourceId: string }[] = [];
  const invalidResourcePrices: { resourceId: string; name: string; price: number }[] = [];
  const sources = new Set<string>();

  if (p.info.sumberHarga) sources.add(p.info.sumberHarga);
  if ((p as ProjectHsd).hsdMeta?.sumberHarga) sources.add((p as ProjectHsd).hsdMeta!.sumberHarga);
  for (const b of PRICE_BOOKS) sources.add(`${b.region} · ${b.period} (${b.source})`);

  for (const r of resources) {
    const eff = currentEffectiveResourcePrice(p, r);
    if (!(eff > 0) || !Number.isFinite(eff)) {
      invalidResourcePrices.push({ resourceId: r.id, name: r.name, price: eff });
    }
    if (r.source) sources.add(r.source);
  }

  for (const a of projectAhsp(p)) {
    const calc = ahspCalc(a.code, ohpPct(p), p.priceOv, p);
    for (const rid of calc?.missing ?? []) {
      if (!resMap.has(rid)) missingResourceRefs.push({ ahspCode: a.code, ahspName: a.name, resourceId: rid });
    }
  }

  return {
    missingResourceRefs,
    invalidResourcePrices,
    lockedResourceIds: Object.keys((p as ProjectHsd).lockedResources ?? {}),
    historicalLocked: !!p.snapshotProyek,
    priceSources: [...sources],
  };
}
