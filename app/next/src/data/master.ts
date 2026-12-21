// DATA PROVIDER — Database master simulasi (harga dasar & AHSP). Data sintetis yang realistis, bukan harga resmi.
import type { Ahsp, Resource } from "@/domain/types";

type RT = [string, string, string, number];
const mk = (kind: Resource["kind"], rows: RT[]): Resource[] => rows.map(([id, name, unit, price]) => ({ id, kind, name, unit, price }));

export const PRICE_SOURCE = "Survei harga simulasi · Kota Semarang · Semester II 2026";

export const RESOURCES: Resource[] = [
  ...mk("upah", [
    ["L01", "Pekerja", "OH", 110000],
    ["L02", "Tukang batu", "OH", 140000],
    ["L03", "Tukang kayu", "OH", 140000],
    ["L04", "Tukang besi", "OH", 140000],
    ["L05", "Tukang cat", "OH", 135000],
    ["L06", "Kepala tukang", "OH", 155000],
    ["L07", "Mandor", "OH", 165000],
    ["L08", "Tukang listrik", "OH", 150000],
    ["L09", "Tukang pipa", "OH", 145000],
    ["L10", "Tukang aluminium", "OH", 150000],
  ]),
  ...mk("bahan", [
    ["M01", "Semen Portland", "kg", 1500],
    ["M02", "Pasir beton", "m³", 320000],
    ["M03", "Kerikil / split 2–3 cm", "m³", 345000],
    ["M04", "Pasir pasang", "m³", 290000],
    ["M05", "Pasir urug", "m³", 215000],
    ["M06", "Beton ready mix fc' 25 MPa", "m³", 1050000],
    ["M07", "Besi beton ulir BjTS 420", "kg", 12500],
    ["M08", "Kawat beton", "kg", 22000],
    ["M09", "Multiplek 12 mm", "lbr", 185000],
    ["M10", "Kayu kaso 5/7", "m³", 3800000],
    ["M11", "Paku 5–12 cm", "kg", 20000],
    ["M12", "Minyak bekisting", "L", 15000],
    ["M13", "Bata ringan AAC t=10 cm", "m³", 780000],
    ["M14", "Mortar perekat bata ringan", "kg", 2400],
    ["M15", "Mortar plester", "kg", 1900],
    ["M16", "Mortar acian", "kg", 3200],
    ["M17", "Granit 60×60 polished", "m²", 185000],
    ["M18", "Keramik lantai 30×30 anti-slip", "m²", 85000],
    ["M19", "Keramik dinding 30×60", "m²", 115000],
    ["M20", "Semen nat", "kg", 12000],
    ["M21", "Rangka hollow galvalum 40×40", "m'", 14500],
    ["M22", "Gypsum board 9 mm", "lbr", 72000],
    ["M23", "Compound gypsum", "kg", 9000],
    ["M24", "Cat tembok interior", "kg", 48000],
    ["M25", "Cat tembok eksterior", "kg", 82000],
    ["M26", "Plamir tembok", "kg", 18000],
    ["M27", "Cat dasar alkali sealer", "kg", 42000],
    ["M28", "Waterproofing membrane bakar 3 mm", "m²", 98000],
    ["M29", "Baja ringan kanal C75", "m'", 22000],
    ["M30", "Reng baja ringan", "m'", 11000],
    ["M31", "Genteng metal pasir", "m²", 68000],
    ["M32", "Pipa PVC AW 3/4\"", "m'", 9500],
    ["M33", "Pipa PVC D 4\"", "m'", 42000],
    ["M34", "Kloset duduk + aksesoris", "unit", 2350000],
    ["M35", "Wastafel + kran", "unit", 950000],
    ["M36", "Kabel NYM 3×2,5 mm²", "m'", 16500],
    ["M37", "Pipa conduit 20 mm", "m'", 6000],
    ["M38", "Lampu LED panel 18 W", "unit", 165000],
    ["M39", "Stop kontak / saklar", "unit", 38000],
    ["M40", "Profil kusen aluminium 4\"", "m'", 135000],
    ["M41", "Kaca bening 6 mm", "m²", 175000],
    ["M42", "Daun pintu engineering door", "unit", 1650000],
    ["M43", "Paving block K-300 t=6 cm", "m²", 95000],
    ["M44", "Tanah urug", "m³", 165000],
    ["M45", "Seng gelombang BJLS 20", "lbr", 62000],
    ["M46", "Kayu dolken D 8–10 cm", "btg", 18000],
    ["M47", "Unit AC split 1 PK inverter", "unit", 4200000],
    ["M48", "Pipa refrigerant + insulasi", "m'", 85000],
    ["M49", "Aksesoris / fitting / sekrup", "set", 10000],
    ["M50", "Kran air 1/2\"", "unit", 65000],
    ["M51", "Floor drain stainless", "unit", 55000],
    ["M52", "Kunci tanam + engsel", "set", 385000],
  ]),
  ...mk("alat", [
    ["E01", "Concrete pump", "jam", 550000],
    ["E02", "Concrete vibrator", "jam", 45000],
    ["E03", "Stamper", "jam", 60000],
    ["E05", "Dump truck 5 m³", "jam", 320000],
    ["E06", "Scaffolding (sewa)", "set-hr", 3500],
    ["E07", "Bar cutter & bender", "jam", 55000],
    ["E08", "Molen 0,35 m³", "jam", 70000],
  ]),
  ...mk("alat", [
    ["T01", "Sumber daya uji T01 (data pengujian)", "unit", 1000000],
  ]),
];

export const RES_MAP = new Map(RESOURCES.map((r) => [r.id, r]));

// Format ringkas: "ID koef" dipisah spasi-ganda.
const A = (code: string, name: string, unit: string, c: string): Ahsp => ({
  code,
  name,
  unit,
  comps: c.split(",").map((s) => {
    const [id, k] = s.trim().split(" ");
    return [id, Number(k)] as [string, number];
  }),
});

export const AHSP_LIST: Ahsp[] = [
  A("T.01", "Pembersihan lapangan dan perataan", "m²", "L01 0.05, L07 0.005"),
  A("T.02", "Pengukuran dan pemasangan bouwplank", "m'", "L03 0.1, L01 0.1, L06 0.01, L07 0.005, M10 0.012, M11 0.02"),
  A("T.03", "Pagar sementara seng gelombang t=2 m", "m'", "L03 0.2, L01 0.4, L06 0.02, L07 0.02, M46 1.25, M45 1.2, M10 0.01, M11 0.06"),
  A("T.04", "Galian tanah biasa kedalaman ≤ 1 m", "m³", "L01 0.75, L07 0.025"),
  A("T.05", "Galian tanah biasa kedalaman 1–2 m", "m³", "L01 0.9, L07 0.045"),
  A("T.06", "Urugan tanah kembali", "m³", "L01 0.5, L07 0.05"),
  A("T.07", "Urugan pasir", "m³", "M05 1.2, L01 0.3, L07 0.01"),
  A("T.08", "Urugan tanah + pemadatan per 20 cm", "m³", "M44 1.2, L01 0.3, L07 0.01, E03 0.05"),
  A("T.09", "Pembuangan tanah sisa (≤ 5 km)", "m³", "L01 0.2, L07 0.01, E05 0.08"),
  A("B.01", "Lantai kerja beton fc' 7,4 MPa", "m³", "M01 230, M02 0.56, M03 0.73, L01 1.2, L02 0.2, L06 0.02, L07 0.06, E08 0.25"),
  A("B.02", "Beton ready mix fc' 25 MPa (K-300)", "m³", "M06 1.02, L01 1, L02 0.25, L06 0.025, L07 0.1, E01 0.12, E02 0.4"),
  A("B.03", "Pembesian besi beton ulir", "kg", "M07 1.05, M08 0.015, L01 0.007, L04 0.007, L06 0.0007, L07 0.0004, E07 0.002"),
  A("B.04", "Bekisting pondasi dan sloof", "m²", "M09 0.2, M10 0.012, M11 0.3, M12 0.1, L01 0.52, L03 0.26, L06 0.026, L07 0.026"),
  A("B.05", "Bekisting kolom (2× pakai)", "m²", "M09 0.35, M10 0.015, M11 0.4, M12 0.2, L01 0.66, L03 0.33, L06 0.033, L07 0.033, E06 1.5"),
  A("B.06", "Bekisting balok (2× pakai)", "m²", "M09 0.35, M10 0.018, M11 0.4, M12 0.2, L01 0.66, L03 0.33, L06 0.033, L07 0.033, E06 2"),
  A("B.07", "Bekisting pelat lantai (2× pakai)", "m²", "M09 0.35, M10 0.015, M11 0.4, M12 0.2, L01 0.66, L03 0.33, L06 0.033, L07 0.033, E06 2.5"),
  A("D.01", "Pasangan dinding bata ringan t=10 cm", "m²", "M13 0.105, M14 3.5, L01 0.3, L02 0.1, L06 0.01, L07 0.015"),
  A("D.02", "Plesteran mortar t=15 mm", "m²", "M15 22, L01 0.3, L02 0.15, L06 0.015, L07 0.015"),
  A("D.03", "Acian dinding", "m²", "M16 3, L01 0.2, L02 0.1, L06 0.01, L07 0.01"),
  A("F.01", "Pasangan lantai granit 60×60", "m²", "M17 1.05, M01 10, M04 0.045, M20 0.15, L01 0.35, L02 0.35, L06 0.035, L07 0.035"),
  A("F.02", "Pasangan lantai keramik 30×30", "m²", "M18 1.05, M01 10, M04 0.045, M20 0.3, L01 0.35, L02 0.35, L06 0.035, L07 0.035"),
  A("F.03", "Pasangan dinding keramik 30×60", "m²", "M19 1.05, M01 9.3, M04 0.018, M20 0.2, L01 0.45, L02 0.45, L06 0.045, L07 0.045"),
  A("F.04", "Pasangan plint granit 10×60", "m'", "M17 0.11, M01 1.14, M04 0.003, L01 0.09, L02 0.09, L06 0.009, L07 0.009"),
  A("F.05", "Screed lantai t=3 cm", "m²", "M01 9, M04 0.03, L01 0.2, L02 0.1, L06 0.01, L07 0.01"),
  A("P.01", "Plafon gypsum 9 mm rangka hollow", "m²", "M21 4.2, M22 0.37, M23 0.3, M49 0.5, L01 0.1, L03 0.15, L06 0.015, L07 0.005"),
  A("P.02", "List plafon gypsum", "m'", "M23 0.1, M49 1.2, L03 0.05, L01 0.05, L07 0.003"),
  A("C.01", "Pengecatan dinding interior (plamir, sealer, 2× cat)", "m²", "M26 0.1, M27 0.1, M24 0.26, L01 0.02, L05 0.063, L06 0.0063, L07 0.003"),
  A("C.02", "Pengecatan dinding eksterior (sealer, 2× cat)", "m²", "M27 0.12, M25 0.3, L01 0.028, L05 0.07, L06 0.007, L07 0.003, E06 0.5"),
  A("C.03", "Pengecatan plafon", "m²", "M26 0.1, M24 0.26, L01 0.025, L05 0.07, L06 0.007, L07 0.003"),
  A("A.01", "Waterproofing membrane bakar", "m²", "M28 1.15, L01 0.1, L02 0.1, L07 0.01"),
  A("A.02", "Rangka atap baja ringan", "m²", "M29 4.5, M30 5.2, M49 1.5, L01 0.25, L03 0.25, L06 0.025, L07 0.0125"),
  A("A.03", "Penutup atap genteng metal pasir", "m²", "M31 1.1, M49 0.6, L01 0.1, L03 0.1, L07 0.005"),
  A("K.01", "Kusen aluminium 4\"", "m'", "M40 1.1, M49 1.2, L10 0.043, L01 0.043, L06 0.0043, L07 0.002"),
  A("K.02", "Pemasangan kaca bening 6 mm", "m²", "M41 1.1, M49 1, L10 0.15, L01 0.015, L07 0.001"),
  A("K.03", "Daun pintu engineering + kunci", "unit", "M42 1, M52 1, L03 1, L01 0.5, L06 0.1, L07 0.025"),
  A("M.01", "Instalasi pipa PVC 3/4\"", "m'", "M32 1.2, M49 0.35, L09 0.054, L01 0.036, L06 0.0054, L07 0.0018"),
  A("M.02", "Instalasi pipa PVC 4\"", "m'", "M33 1.2, M49 1.4, L09 0.135, L01 0.081, L06 0.0135, L07 0.004"),
  A("M.03", "Pemasangan kloset duduk", "unit", "M34 1, M49 5, L09 1.5, L01 1, L06 0.15, L07 0.16"),
  A("M.04", "Pemasangan wastafel", "unit", "M35 1, M49 4, L09 1.2, L01 0.6, L06 0.12, L07 0.1"),
  A("M.05", "Pemasangan kran air 1/2\"", "unit", "M50 1, L09 0.1, L01 0.01"),
  A("M.06", "Pemasangan floor drain", "unit", "M51 1, L09 0.1, L01 0.01"),
  A("E.01", "Instalasi titik lampu", "ttk", "M36 12, M37 8, M49 2.5, L08 0.5, L01 0.3, L06 0.05, L07 0.015"),
  A("E.02", "Instalasi titik stop kontak", "ttk", "M36 10, M37 7, M39 1, M49 2, L08 0.5, L01 0.3, L06 0.05, L07 0.015"),
  A("E.03", "Pemasangan lampu LED panel 18 W", "unit", "M38 1, L08 0.1, L01 0.05"),
  A("E.04", "Pemasangan saklar", "unit", "M39 1, L08 0.08"),
  A("H.01", "Pemasangan AC split 1 PK", "unit", "M47 1, M49 25, L08 1, L01 1, L06 0.1, L07 0.05"),
  A("H.02", "Instalasi pipa refrigerant", "m'", "M48 1.05, L09 0.1, L01 0.1, L07 0.005"),
  A("L.01", "Pasangan paving block t=6 cm", "m²", "M43 1.01, M05 0.06, L01 0.25, L02 0.25, L06 0.025, L07 0.0125, E03 0.02"),
  A("TST.01", "AHSP Uji Regresi (1 × sumber daya uji T01 — untuk pengujian, bukan harga pasar)", "unit", "T01 1"),
];

export const AHSP_MAP = new Map(AHSP_LIST.map((a) => [a.code, a]));

export const TEMPLATE_BAB = [
  "PEKERJAAN PERSIAPAN",
  "PEKERJAAN TANAH",
  "PEKERJAAN PONDASI",
  "PEKERJAAN STRUKTUR BETON",
  "PEKERJAAN DINDING DAN PLESTERAN",
  "PEKERJAAN LANTAI",
  "PEKERJAAN PLAFON",
  "PEKERJAAN PINTU DAN JENDELA",
  "PEKERJAAN ATAP",
  "PEKERJAAN PENGECATAN",
  "PEKERJAAN PLUMBING",
  "PEKERJAAN ELEKTRIKAL",
];

export interface PriceBook { id:string; region:string; period:string; source:string; factor:number }
export const PRICE_BOOKS: PriceBook[] = [
  { id:"SMG-2026-S2", region:"Kota Semarang", period:"Semester II 2026", source:"Survei harga simulasi", factor:1 },
  { id:"SMG-2026-S1", region:"Kota Semarang", period:"Semester I 2026", source:"Survei harga simulasi", factor:.97 },
  { id:"JKT-2026-S2", region:"DKI Jakarta", period:"Semester II 2026", source:"Indeks wilayah simulasi", factor:1.13 },
  { id:"SBY-2026-S2", region:"Kota Surabaya", period:"Semester II 2026", source:"Indeks wilayah simulasi", factor:1.05 },
  { id:"YGY-2026-S2", region:"DI Yogyakarta", period:"Semester II 2026", source:"Indeks wilayah simulasi", factor:.94 },
  { id:"MKS-2026-S2", region:"Kota Makassar", period:"Semester II 2026", source:"Indeks wilayah simulasi", factor:1.09 },
];
export const priceBook = (id?:string) => PRICE_BOOKS.find(x=>x.id===id) ?? PRICE_BOOKS[0];
