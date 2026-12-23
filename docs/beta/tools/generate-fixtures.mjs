#!/usr/bin/env node
/**
 * Generator proyek sintetis beta (MC4 BETA_PLAN).
 *
 * Menulis empat berkas proyek JSON sintetis ke docs/beta/fixtures/:
 *   B01-gedung-tunggal.json
 *   B02-multi-gedung-struktur-arsitektur-mep.json
 *   B03-harga-langsung.json
 *   B04-proyek-besar.json
 *
 * Deterministik: waktu ekspor tetap, tanpa Math.random/Date.now, urutan stabil.
 * Mode --check menghitung ulang di memori dan membandingkan byte-per-byte dengan
 * berkas yang sudah ada (exit 1 bila berbeda), tanpa menulis apa pun.
 *
 * Bentuk berkas mengikuti format ekspor aplikasi (lihat
 * app/next/src/state/project.ts, serializeProjectPayload) TANPA mengimpor kode
 * aplikasi: artefak persiapan ini terisolasi dan tidak boleh mengubah produk.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const fixturesDir = join(here, "..", "fixtures");
const checkOnly = process.argv.includes("--check");

/** Waktu ekspor tetap agar hash berkas dapat direproduksi di mesin mana pun. */
const EXPORTED_AT = "2026-12-19T00:00:00.000Z";
const OWNER = "SINTETIS - bukan data pelanggan";

// ---------- pembangun proyek ----------

function makeInfo(name, opts = {}) {
  const { lokasi = "Lokasi sintetis", lantai = 2, durasi = 28, schema = 6 } = opts;
  return {
    schema,
    name: `[SINTETIS] ${name}`,
    lokasi,
    tahun: 2026,
    pemilik: OWNER,
    sumberHarga: "Data simulasi beta MC4 - bukan harga pasar",
    acuan: "Beta pack BETA_PLAN (MC4)",
    overhead: 5,
    profit: 10,
    ppn: 11,
    durasi,
    minggu: 0,
    luas: 0,
    lantai,
  };
}

function makeProject(id, name, items, opts = {}) {
  const { fields = {}, info = {} } = opts;
  return {
    id,
    info: makeInfo(name, info),
    items,
    notes: {},
    sched: {},
    prog: {},
    act: {},
    hasModel: false,
    ...fields,
  };
}

function envelope(project, schema) {
  return {
    app: "Titik Rancang Estimator NEXT",
    schema,
    exportedAt: EXPORTED_AT,
    generator: "beta-fixture-generator (MC4 BETA_PLAN)",
    note: `Proyek SINTETIS untuk beta - bukan data pelanggan (skema ${schema})`,
    project,
  };
}

/** Pembuat baris dengan urutan ID stabil per proyek/sheet. */
function itemFactory(prefix) {
  let seq = 0;
  const next = () => String(++seq).padStart(3, "0");
  const G = (level, name) => ({ id: `${prefix}-G${next()}`, level, type: "group", name });
  const I = (level, name, unit, extra = {}) => ({ id: `${prefix}-I${next()}`, level, type: "item", name, unit, ...extra });
  return { G, I };
}

const rP = (id, ket, n, p) => ({ id, ket, kind: "p", n, p });
const rPL = (id, ket, n, p, l) => ({ id, ket, kind: "pl", n, p, l });
const rPLT = (id, ket, n, p, l, t) => ({ id, ket, kind: "plt", n, p, l, t });

// ---------- skenario S1: satu gedung ----------

function fixtureB01() {
  const { G, I } = itemFactory("S1");
  const gPersiapan = G(0, "PEKERJAAN PERSIAPAN");
  const gStruktur = G(0, "PEKERJAAN STRUKTUR LANTAI 1");
  const gKolom = G(1, "Kolom K1 30×30");
  const gBalok = G(1, "Balok B1 25×40");
  const gPelat = G(1, "Pelat lantai t=12 cm");
  const gArsitektur = G(0, "PEKERJAAN ARSITEKTUR");
  const gMep = G(0, "PEKERJAAN MEP");
  const gLain = G(0, "PEKERJAAN LAIN-LAIN");
  const items = [
    gPersiapan,
    I(1, "Pembersihan lapangan dan perataan", "m2", { ahsp: "T.01", vol: [rPL("S1-V001", "Luas lahan kerja", 1, 30, 22)] }),
    I(1, "Pengukuran dan pemasangan bouwplank", "m'", { ahsp: "T.02", vol: [rP("S1-V002", "Keliling lahan", 2, 56)] }),
    I(1, "Direksi keet, gudang dan los kerja", "m2", { price: 1450000, vol: [rPL("S1-V003", "Direksi keet", 1, 6, 4)] }),
    I(1, "Papan nama proyek", "ls", { price: 1250000, qty: 1 }),
    gStruktur,
    gKolom,
    I(2, "Beton kolom K1", "m3", { ahsp: "B.02", vol: [rPLT("S1-V004", "12 kolom 30×30×4 m", 12, 0.3, 0.3, 4)] }),
    I(2, "Bekisting kolom K1", "m2", { ahsp: "B.05", vol: [rPL("S1-V005", "Keliling 1,2 m × 4 m × 12", 12, 1.2, 4)] }),
    I(2, "Pembesian kolom K1", "kg", { ahsp: "B.03", qty: 640.8 }),
    gBalok,
    I(2, "Beton balok B1", "m3", { ahsp: "B.02", vol: [rPLT("S1-V006", "8 balok 25×40×6 m", 8, 0.25, 0.4, 6)] }),
    I(2, "Bekisting balok B1", "m2", { ahsp: "B.05", vol: [rPL("S1-V007", "8 balok keliling 1,05 m × 6 m", 8, 1.05, 6)] }),
    I(2, "Pembesian balok B1", "kg", { ahsp: "B.03", qty: 480 }),
    gPelat,
    I(2, "Beton pelat lantai", "m3", { ahsp: "B.02", vol: [rPLT("S1-V008", "Pelat 24×15×0,12 m", 1, 24, 15, 0.12)] }),
    I(2, "Bekisting pelat lantai", "m2", { ahsp: "B.07", vol: [rPL("S1-V009", "Pelat 24×15 m", 1, 24, 15)] }),
    I(2, "Pembesian pelat lantai", "kg", { ahsp: "B.03", qty: 4320 }),
    gArsitektur,
    I(1, "Pasangan dinding bata ringan", "m2", { ahsp: "D.01", vol: [rPL("S1-V010", "2 lantai dinding 120×3,5", 2, 120, 3.5), rP("S1-V011", "Dikurangi bukaan", -1, 96)] }),
    I(1, "Plesteran dinding", "m2", { ahsp: "D.02", vol: [rPL("S1-V012", "Dua sisi", 2, 240, 3.5)] }),
    I(1, "Acian dinding", "m2", { ahsp: "D.03", vol: [rPL("S1-V013", "Dua sisi", 2, 240, 3.5)] }),
    I(1, "Pasangan lantai keramik", "m2", { ahsp: "F.02", vol: [rPL("S1-V014", "Lantai dasar", 1, 24, 15)] }),
    I(1, "Pengecatan dinding interior", "m2", { ahsp: "C.01", vol: [rP("S1-V015", "Luas cat dinding", 1, 744)] }),
    gMep,
    I(1, "Instalasi titik lampu", "ttk", { ahsp: "E.01", qty: 24 }),
    I(1, "Instalasi titik stop kontak", "ttk", { ahsp: "E.02", qty: 18 }),
    I(1, "Instalasi pipa air bersih", "m'", { ahsp: "M.01", vol: [rP("S1-V016", "Panjang pipa", 1, 85)] }),
    I(1, "Pemasangan kloset duduk", "unit", { ahsp: "M.03", qty: 4 }),
    gLain,
    I(1, "Pekerjaan bebas tanpa AHSP", "ls", { price: 750000, qty: 1, source: "[NONPPN]" }),
    I(1, "Jasa pengujian peralatan", "jam", { price: 30000, priceExpr: "=2*15000", qty: 2 }),
  ];
  const papanNama = items.find((it) => it.name === "Papan nama proyek");
  return makeProject("BETA-S1-GEDUNG-TUNGGAL", "Gedung kantor dua lantai", items, {
    fields: {
      notes: { [papanNama.id]: "Catatan sintetis: periksa keberadaan setelah buka ulang." },
      sched: { [gPersiapan.id]: { start: 0, dur: 2 }, [gStruktur.id]: { start: 2, dur: 10 }, [gArsitektur.id]: { start: 12, dur: 9 }, [gMep.id]: { start: 14, dur: 7 } },
    },
    info: { lokasi: "Sintetis - Kota Contoh", lantai: 2, durasi: 56 },
  });
}

// ---------- skenario S2: multi-gedung struktur/arsitektur/MEP ----------

function sheetStrukturA() {
  const { G, I } = itemFactory("ASTR");
  return makeProject("BETA-S2-MULTI", "", [
    G(0, "PEKERJAAN STRUKTUR GEDUNG A"),
    G(1, "Kolom K-A1 35×35"),
    I(2, "Beton kolom K-A1", "m3", { ahsp: "B.02", vol: [rPLT("ASTR-V01", "16 kolom 35×35×4 m", 16, 0.35, 0.35, 4)] }),
    I(2, "Bekisting kolom K-A1", "m2", { ahsp: "B.05", vol: [rPL("ASTR-V02", "Keliling 1,4 m × 4 m × 16", 16, 1.4, 4)] }),
    I(2, "Pembesian kolom K-A1", "kg", { ahsp: "B.03", qty: 980 }),
    G(1, "Balok B-A1 30×50"),
    I(2, "Beton balok B-A1", "m3", { ahsp: "B.02", vol: [rPLT("ASTR-V03", "10 balok 30×50×6 m", 10, 0.3, 0.5, 6)] }),
    I(2, "Bekisting balok B-A1", "m2", { ahsp: "B.05", vol: [rPL("ASTR-V04", "10 balok keliling 1,3 m × 6 m", 10, 1.3, 6)] }),
    I(2, "Pembesian balok B-A1", "kg", { ahsp: "B.03", qty: 760 }),
    G(1, "Pelat lantai L-A1 t=12 cm"),
    I(2, "Beton pelat L-A1", "m3", { ahsp: "B.02", vol: [rPLT("ASTR-V05", "Pelat 20×12×0,12 m", 1, 20, 12, 0.12)] }),
    I(2, "Bekisting pelat L-A1", "m2", { ahsp: "B.07", vol: [rPL("ASTR-V06", "Pelat 20×12 m", 1, 20, 12)] }),
    I(2, "Pembesian pelat L-A1", "kg", { ahsp: "B.03", qty: 2880 }),
  ]);
}

function sheetArsitekturA() {
  const { G, I } = itemFactory("AARS");
  return makeProject("BETA-S2-MULTI", "", [
    G(0, "PEKERJAAN ARSITEKTUR GEDUNG A"),
    I(1, "Pasangan dinding bata ringan", "m2", { ahsp: "D.01", vol: [rPL("AARS-V01", "2 lantai dinding 90×3,5", 2, 90, 3.5)] }),
    I(1, "Plesteran dinding", "m2", { ahsp: "D.02", vol: [rPL("AARS-V02", "Dua sisi", 2, 180, 3.5)] }),
    I(1, "Pasangan lantai keramik", "m2", { ahsp: "F.02", vol: [rPL("AARS-V03", "Lantai", 1, 20, 12)] }),
    I(1, "Pengecatan dinding interior", "m2", { ahsp: "C.01", vol: [rP("AARS-V04", "Luas cat", 1, 630)] }),
    I(1, "Plafon gypsum", "m2", { ahsp: "P.01", vol: [rPL("AARS-V05", "Plafon", 1, 20, 12)] }),
  ]);
}

function sheetMepA() {
  const { G, I } = itemFactory("AMEP");
  return makeProject("BETA-S2-MULTI", "", [
    G(0, "PEKERJAAN MEP GEDUNG A"),
    I(1, "Instalasi titik lampu", "ttk", { ahsp: "E.01", qty: 20 }),
    I(1, "Instalasi titik stop kontak", "ttk", { ahsp: "E.02", qty: 14 }),
    I(1, "Instalasi pipa air bersih", "m'", { ahsp: "M.01", vol: [rP("AMEP-V01", "Panjang pipa", 1, 60)] }),
    I(1, "Pemasangan kloset duduk", "unit", { ahsp: "M.03", qty: 3 }),
    I(1, "Pemasangan AC split 1 PK", "unit", { ahsp: "H.01", qty: 2 }),
  ]);
}

function sheetStrukturB() {
  const { G, I } = itemFactory("BSTR");
  return makeProject("BETA-S2-MULTI", "", [
    G(0, "PEKERJAAN STRUKTUR GEDUNG B"),
    I(1, "Beton kolom gudang", "m3", { ahsp: "B.02", vol: [rPLT("BSTR-V01", "8 kolom 30×30×5 m", 8, 0.3, 0.3, 5)] }),
    I(1, "Bekisting kolom gudang", "m2", { ahsp: "B.05", vol: [rPL("BSTR-V02", "Keliling 1,2 m × 5 m × 8", 8, 1.2, 5)] }),
    I(1, "Pembesian kolom gudang", "kg", { ahsp: "B.03", qty: 420 }),
    I(1, "Beton pelat gudang", "m3", { ahsp: "B.02", vol: [rPLT("BSTR-V03", "Pelat 18×10×0,12 m", 1, 18, 10, 0.12)] }),
    I(1, "Bekisting pelat gudang", "m2", { ahsp: "B.07", vol: [rPL("BSTR-V04", "Pelat 18×10 m", 1, 18, 10)] }),
  ]);
}

function sheetArsitekturB() {
  const { G, I } = itemFactory("BARS");
  return makeProject("BETA-S2-MULTI", "", [
    G(0, "PEKERJAAN ARSITEKTUR GEDUNG B"),
    I(1, "Pasangan dinding gudang", "m2", { ahsp: "D.01", vol: [rPL("BARS-V01", "Dinding 80×4", 1, 80, 4)] }),
    I(1, "Pengecatan dinding eksterior", "m2", { ahsp: "C.02", vol: [rP("BARS-V02", "Luas cat", 1, 320)] }),
    I(1, "Pasangan lantai keramik", "m2", { ahsp: "F.02", vol: [rPL("BARS-V03", "Lantai", 1, 18, 10)] }),
  ]);
}

function sheetMepB() {
  const { G, I } = itemFactory("BMEP");
  return makeProject("BETA-S2-MULTI", "", [
    G(0, "PEKERJAAN MEP GEDUNG B"),
    I(1, "Pemasangan lampu LED", "unit", { ahsp: "E.03", qty: 12 }),
    I(1, "Instalasi pipa air kotor", "m'", { ahsp: "M.02", vol: [rP("BMEP-V01", "Panjang pipa", 1, 40)] }),
    I(1, "Instalasi pipa refrigerant", "m'", { ahsp: "H.02", vol: [rP("BMEP-V02", "Panjang pipa", 1, 25)] }),
  ]);
}

function fixtureB02() {
  const active = sheetStrukturA();
  const sheets = {
    "R-A-ARS": sheetArsitekturA(),
    "R-A-MEP": sheetMepA(),
    "R-B-STR": sheetStrukturB(),
    "R-B-ARS": sheetArsitekturB(),
    "R-B-MEP": sheetMepB(),
  };
  const nodes = [
    { id: "L-01", parentId: null, kind: "lokasi", name: "Lokasi Bandung", area: "3273" },
    { id: "L-02", parentId: null, kind: "lokasi", name: "Lokasi Surabaya", area: "3578" },
    { id: "G-A", parentId: "L-01", kind: "gedung", name: "Gedung A - Kantor" },
    { id: "G-B", parentId: "L-02", kind: "gedung", name: "Gedung B - Gudang" },
    { id: "R-A-STR", parentId: "G-A", kind: "rab", name: "Struktur" },
    { id: "R-A-ARS", parentId: "G-A", kind: "rab", name: "Arsitektur" },
    { id: "R-A-MEP", parentId: "G-A", kind: "rab", name: "MEP" },
    { id: "R-B-STR", parentId: "G-B", kind: "rab", name: "Struktur" },
    { id: "R-B-ARS", parentId: "G-B", kind: "rab", name: "Arsitektur" },
    { id: "R-B-MEP", parentId: "G-B", kind: "rab", name: "MEP" },
  ];
  const name = "Multi gedung A+B - 6 RAB";
  const normalized = {};
  for (const [key, sheet] of Object.entries(sheets)) {
    normalized[key] = { ...sheet, info: { ...sheet.info, name: `[SINTETIS] ${name}`, schema: 7 } };
  }
  active.info = { ...active.info, schema: 7 };
  active.multiRab = { version: 1, activeId: "R-A-STR", nodes, sheets: normalized };
  return active;
}

// ---------- skenario S3: harga langsung ----------

function fixtureB03() {
  const { G, I } = itemFactory("S3");
  const items = [
    G(0, "PEKERJAAN HARGA LANGSUNG"),
    I(1, "Galian tanah manual", "m3", { price: 85000, vol: [rPLT("S3-V01", "Galian 2 titik 1,5×1,2×1", 2, 1.5, 1.2, 1)] }),
    I(1, "Urugan pasir padat", "m3", { price: 120000, qty: 12.5 }),
    I(1, "Beton non-struktural", "m3", { price: 950000, vol: [rPLT("S3-V02", "Pelat 4×3×0,1", 1, 4, 3, 0.1)] }),
    I(1, "Pekerjaan bebas PPN", "ls", { price: 500000, qty: 2, source: "[NONPPN]" }),
    I(1, "Sewa alat bantu", "jam", { price: 30000, priceExpr: "=2*15000", qty: 8 }),
    I(1, "Bekisting dikurangi bukaan", "m2", { price: 150000, vol: [rPL("S3-V03", "Bekisting penuh", 1, 10, 3), rPL("S3-V04", "Dikurangi bukaan", -1, 2, 1.5)] }),
  ];
  return makeProject("BETA-S3-HARGA-LANGSUNG", "Pekerjaan harga langsung", items, {
    info: { lokasi: "Sintetis - tanpa katalog", lantai: 1, durasi: 14 },
  });
}

// ---------- skenario S4: proyek besar ----------

function fixtureB04() {
  const items = [];
  let seq = 0;
  const id = () => `BIG-${String(++seq).padStart(5, "0")}`;
  let seed = 20261219;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const units = ["m3", "m2", "kg", "m'"];
  const total = 750;
  const perBab = 94;
  let made = 0;
  for (let b = 0; made < total; b++) {
    items.push({ id: id(), level: 0, type: "group", name: `PEKERJAAN BESAR ${String(b + 1).padStart(2, "0")}` });
    for (let i = 0; i < perBab && made < total; i++, made++) {
      const qty = Math.round((0.5 + rnd() * 30) * 4) / 4;
      const price = Math.round(120000 * (0.5 + rnd() * 20));
      if (made % 10 === 0) {
        items.push({ id: id(), level: 1, type: "item", name: `[SINTETIS] Pekerjaan besar ${made + 1} - bervolume`, unit: units[made % 4], price, vol: [rPL(`BIG-V${String(made + 1).padStart(4, "0")}`, "Dimensi sintetis", 1, 2 + (made % 9), 1 + (made % 5))] });
      } else {
        items.push({ id: id(), level: 1, type: "item", name: `[SINTETIS] Pekerjaan besar ${made + 1}`, unit: units[made % 4], qty, price });
      }
    }
  }
  return makeProject("BETA-S4-PROYEK-BESAR", "Proyek besar 750 pekerjaan", items, {
    info: { lokasi: "Sintetis - skala besar", lantai: 5, durasi: 180 },
  });
}

// ---------- ringkasan hasil (dipakai manifest & pemeriksa) ----------

const shapeVolume = (r) => {
  switch (r.kind) {
    case "n":
      return r.n;
    case "p":
      return r.n * (r.p ?? 0);
    case "pl":
      return r.n * (r.p ?? 0) * (r.l ?? 0);
    case "plt":
      return r.n * (r.p ?? 0) * (r.l ?? 0) * (r.t ?? 0);
    default:
      throw new Error(`jenis baris ${String(r.kind)} tidak didukung generator`);
  }
};

const round6 = (x) => Math.round(x * 1e6) / 1e6;

function summarizeProject(project) {
  let items = 0;
  let groups = 0;
  let volumeItems = 0;
  let totalVolume = 0;
  let totalHargaLangsung = 0;
  for (const it of project.items) {
    if (it.type === "group") {
      groups++;
      continue;
    }
    items++;
    const volume = Array.isArray(it.vol) && it.vol.length ? it.vol.reduce((s, r) => s + shapeVolume(r), 0) : typeof it.qty === "number" ? it.qty : 0;
    if (Array.isArray(it.vol) && it.vol.length) {
      volumeItems++;
      totalVolume += volume;
    }
    if (typeof it.price === "number") totalHargaLangsung += volume * it.price;
  }
  return { items, groups, volumeItems, totalVolume: round6(totalVolume), totalHargaLangsung: round6(totalHargaLangsung) };
}

// ---------- daftar berkas ----------

function entries() {
  const list = [];
  const add = (file, skenario, envelopeJson) => {
    const project = envelopeJson.project;
    const ringkasan = summarizeProject(project);
    if (project.multiRab) {
      ringkasan.sheets = {};
      for (const [key, sheet] of Object.entries(project.multiRab.sheets)) ringkasan.sheets[key] = summarizeProject(sheet);
    }
    list.push({ file, skenario, schema: envelopeJson.schema, ringkasan, payload: envelopeJson });
  };
  add("B01-gedung-tunggal.json", "S1", envelope(fixtureB01(), 6));
  add("B02-multi-gedung-struktur-arsitektur-mep.json", "S2", envelope(fixtureB02(), 7));
  add("B03-harga-langsung.json", "S3", envelope(fixtureB03(), 6));
  add("B04-proyek-besar.json", "S4", envelope(fixtureB04(), 6));
  return list;
}

// ---------- utama ----------

const list = entries();
let failed = 0;
if (!checkOnly) mkdirSync(fixturesDir, { recursive: true });
for (const e of list) {
  const text = JSON.stringify(e.payload, null, 1);
  const path = join(fixturesDir, e.file);
  if (checkOnly) {
    let current = null;
    try {
      current = readFileSync(path, "utf8");
    } catch {
      console.error(`[generate] HILANG ${e.file}`);
      failed++;
      continue;
    }
    if (current !== text) {
      console.error(`[generate] BERBEDA ${e.file} - jalankan ulang tanpa --check`);
      failed++;
    } else {
      console.log(`[generate] OK ${e.file} (${text.length} byte)`);
    }
  } else {
    writeFileSync(path, text, "utf8");
    console.log(`[generate] TULIS ${e.file} (${text.length} byte)`);
  }
}
if (failed) {
  console.error(`[generate] ${failed} berkas tidak cocok`);
  process.exit(1);
}
