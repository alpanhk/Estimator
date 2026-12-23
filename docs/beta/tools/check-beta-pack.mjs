#!/usr/bin/env node
/**
 * Pemeriksa paket persiapan beta (MC4 BETA_PLAN).
 *
 * Memeriksa, tanpa dependensi luar:
 *  1. integritas MANIFEST: setiap berkas ada, ukuran dan SHA-256 cocok, tidak ada
 *     berkas baru yang belum distempel;
 *  2. proyek sintetis: amplop JSON, penanda SINTETIS, invarian baris, aturan multi,
 *     dan hitung ulang volume/harga langsung dibandingkan dengan manifest;
 *  3. formulir: skema persetujuan dan hasil, gerbang persetujuan (contoh ditolak,
 *     klaim worker ditolak, hash salah ditolak, pemilik lengkap diterima), CSV
 *     tidak boleh memuat keputusan PASS;
 *  4. penjaga cakupan: dokumen menyatakan bahwa ini bukan PASS produk dan beta
 *     manusia tidak digantikan otomatis.
 *
 * Keluar 0 hanya bila semua pemeriksaan lulus. Ini TIDAK memberi PASS produk.
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const readText = (p) => readFileSync(join(root, p), "utf8");
const readJson = (p) => JSON.parse(readText(p));
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

let checks = 0;
const failures = [];
function ok(cond, msg) {
  checks++;
  if (!cond && failures.length < 40) failures.push(msg);
  return Boolean(cond);
}
function eq(actual, expected, msg) {
  const same = Object.is(actual, expected) || (typeof actual === "number" && typeof expected === "number" && Math.abs(actual - expected) < 1e-9);
  return ok(same, `${msg} (dapat ${JSON.stringify(actual)}, harus ${JSON.stringify(expected)})`);
}
function near(actual, expected, msg) {
  return ok(typeof actual === "number" && typeof expected === "number" && Math.abs(actual - expected) < 1e-6, `${msg} (dapat ${actual}, harus ${expected})`);
}
function section(title) {
  console.log(`\n== ${title} ==`);
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

// ---------- 1. integritas manifest ----------

section("Integritas berkas (MANIFEST)");
const manifest = readJson("MANIFEST.json");
ok(manifest.version === 1, "manifest versi 1");
ok(manifest.pack === "BETA_PLAN", "manifest untuk paket BETA_PLAN");
ok(String(manifest.keterangan ?? "").includes("bukan kelulusan produk"), "manifest menyatakan hash bukan kelulusan produk");
ok(Array.isArray(manifest.files) && manifest.files.length > 0, "manifest berisi daftar berkas");

const actualFiles = walk(root)
  .filter((f) => f !== join(root, "MANIFEST.json"))
  .map((f) => relative(root, f).split(sep).join("/"))
  .sort();
const manifestFiles = new Map((manifest.files ?? []).map((f) => [f.path, f]));
ok(manifestFiles.size === (manifest.files ?? []).length, "tidak ada entri manifest ganda");

for (const [path, entry] of manifestFiles) {
  let buf = null;
  try {
    buf = readFileSync(join(root, path));
  } catch {
    /* dilaporkan di bawah */
  }
  if (!ok(buf !== null, `berkas ada: ${path}`)) continue;
  eq(buf.length, entry.bytes, `ukuran ${path}`);
  eq(sha256(buf), entry.sha256, `sha256 ${path}`);
}
for (const path of actualFiles) ok(manifestFiles.has(path), `berkas baru tanpa stempel: ${path} (jalankan stamp-manifest.mjs)`);
for (const path of manifestFiles.keys()) ok(actualFiles.includes(path), `entri manifest tanpa berkas: ${path}`);
console.log(`  ${manifestFiles.size} berkas distempel, ${actualFiles.length} berkas nyata.`);

// ---------- 2. proyek sintetis ----------

section("Proyek sintetis");
const shapeVolume = (r) => {
  const p = r.p ?? 0;
  const l = r.l ?? 0;
  const t = r.t ?? 0;
  if (r.kind === "n") return r.n;
  if (r.kind === "p") return r.n * p;
  if (r.kind === "pl") return r.n * p * l;
  if (r.kind === "plt") return r.n * p * l * t;
  throw new Error(`jenis baris ${String(r.kind)} tidak dikenal pemeriksa`);
};
const round6 = (x) => Math.round(x * 1e6) / 1e6;

function ringkas(project) {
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

function bandingRingkasan(actual, expected, label) {
  near(actual.items, expected.items, `${label}: jumlah pekerjaan`);
  near(actual.groups, expected.groups, `${label}: jumlah grup`);
  near(actual.volumeItems, expected.volumeItems, `${label}: pekerjaan bervolume`);
  near(actual.totalVolume, expected.totalVolume, `${label}: total volume`);
  near(actual.totalHargaLangsung, expected.totalHargaLangsung, `${label}: total harga langsung`);
  const sa = actual.sheets ?? {};
  const se = expected.sheets ?? {};
  eq(Object.keys(sa).sort().join(","), Object.keys(se).sort().join(","), `${label}: daftar sheet ringkasan`);
  for (const key of Object.keys(se)) bandingRingkasan(sa[key] ?? {}, se[key], `${label}/${key}`);
}

const KIND = new Set(["n", "p", "pl", "plt"]);
function periksaBarisProject(project, label) {
  const ids = new Set();
  let items = 0;
  let groups = 0;
  for (const it of project.items) {
    ok(typeof it.id === "string" && it.id.length > 0, `${label}: id baris`);
    if (ids.has(it.id)) ok(false, `${label}: id ganda ${it.id}`);
    ids.add(it.id);
    ok(it.type === "group" || it.type === "item", `${label}: jenis baris ${it.id}`);
    ok(Number.isInteger(it.level) && it.level >= 0 && it.level <= 9, `${label}: level ${it.id}`);
    ok(typeof it.name === "string" && it.name.length > 0, `${label}: nama ${it.id}`);
    if (it.type === "group") {
      groups++;
      ok(it.price === undefined && it.ahsp === undefined && it.vol === undefined, `${label}: grup tanpa harga/volume ${it.id}`);
      continue;
    }
    items++;
    if (it.vol !== undefined) {
      ok(Array.isArray(it.vol) && it.vol.length > 0, `${label}: vol ${it.id}`);
      for (const r of it.vol ?? []) {
        ok(KIND.has(r.kind), `${label}: jenis baris ${it.id}/${r.id}`);
        ok(Number.isFinite(r.n) && r.n !== 0, `${label}: n ${it.id}/${r.id}`);
        for (const k of ["p", "l", "t"]) if (r[k] !== undefined) ok(Number.isFinite(r[k]) && r[k] >= 0, `${label}: ${k} ${it.id}/${r.id}`);
      }
    }
    if (it.qty !== undefined) ok(Number.isFinite(it.qty) && it.qty >= 0, `${label}: qty ${it.id}`);
    if (it.price !== undefined) ok(Number.isFinite(it.price) && it.price >= 0, `${label}: harga ${it.id}`);
    if (it.priceExpr !== undefined) ok(typeof it.priceExpr === "string" && it.priceExpr.startsWith("="), `${label}: priceExpr ${it.id}`);
  }
  eq(items, project.items.filter((i) => i.type === "item").length, `${label}: hitungan pekerjaan konsisten`);
  return { items, groups };
}

function periksaMulti(p, label) {
  const m = p.multiRab;
  if (!ok(m && typeof m === "object", `${label}: multiRab ada`)) return;
  eq(m.version, 1, `${label}: versi multi`);
  const byId = new Map(m.nodes.map((n) => [n.id, n]));
  eq(byId.size, m.nodes.length, `${label}: id node unik`);
  const rabNodes = [...byId.values()].filter((n) => n.kind === "rab").map((n) => n.id).sort();
  for (const n of byId.values()) {
    ok(["lokasi", "gedung", "rab"].includes(n.kind), `${label}: jenis node ${n.id}`);
    ok(n.parentId === null || byId.has(n.parentId), `${label}: induk node ${n.id} ada`);
    if (n.area !== undefined) ok(/^\d{4}$/.test(n.area), `${label}: area node ${n.id}`);
    if (n.parentId) ok(byId.get(n.parentId).kind !== "rab", `${label}: RAB tidak beranak ${n.id}`);
  }
  const active = byId.get(m.activeId);
  ok(active?.kind === "rab", `${label}: activeId menunjuk RAB`);
  eq(Object.keys(m.sheets).sort().join(","), rabNodes.filter((id) => id !== m.activeId).join(","), `${label}: semua RAB nonaktif tersimpan sebagai sheet`);
  for (const [key, sheet] of Object.entries(m.sheets)) {
    ok(byId.get(key)?.kind === "rab", `${label}: sheet ${key} punya node RAB`);
    ok(Array.isArray(sheet.items) && sheet.items.length > 0, `${label}: sheet ${key} berisi pekerjaan`);
    ok(sheet.multiRab === undefined, `${label}: sheet ${key} tanpa multi bersarang`);
    ok(String(sheet.info?.name ?? "").startsWith("[SINTETIS]"), `${label}: sheet ${key} bertanda SINTETIS`);
    periksaBarisProject(sheet, `${label}/${key}`);
  }
}

const fixtures = manifest.fixtures ?? [];
eq(fixtures.length, 4, "ada empat proyek sintetis");
const skenario = new Set(fixtures.map((f) => f.skenario));
for (const s of ["S1", "S2", "S3", "S4"]) ok(skenario.has(s), `skenario ${s} tersedia`);

for (const entry of fixtures) {
  const payload = readJson(entry.path);
  const p = payload.project;
  ok(payload.app === "Titik Rancang Estimator NEXT", `${entry.path}: identitas aplikasi`);
  ok(String(payload.generator ?? "").includes("BETA_PLAN"), `${entry.path}: generator ditandai`);
  eq(payload.exportedAt, "2026-12-19T00:00:00.000Z", `${entry.path}: waktu ekspor tetap (deterministik)`);
  ok(typeof payload.note === "string" && payload.note.includes("SINTETIS"), `${entry.path}: catatan sintetis`);
  ok(p && typeof p === "object", `${entry.path}: berisi project`);
  if (!p) continue;
  eq(payload.schema, entry.schema, `${entry.path}: skema amplop = manifest`);
  ok(String(p.info?.name ?? "").startsWith("[SINTETIS] "), `${entry.path}: nama proyek bertanda SINTETIS`);
  ok(String(p.info?.pemilik ?? "").includes("SINTETIS"), `${entry.path}: pemilik bertanda SINTETIS`);
  ok(!String(p.info?.name ?? "").includes("CONTOH-PELANGGAN"), `${entry.path}: bukan nama pelanggan contoh`);
  periksaBarisProject(p, entry.path);
  const hitung = ringkas(p);
  if (p.multiRab) {
    hitung.sheets = {};
    for (const [key, sheet] of Object.entries(p.multiRab.sheets)) hitung.sheets[key] = ringkas(sheet);
  }
  bandingRingkasan(hitung, entry.ringkasan, `${entry.path}: hitung ulang manifest`);

  if (entry.skenario === "S1") {
    eq(payload.schema, 6, `${entry.path}: skema tunggal`);
    ok(!p.multiRab, `${entry.path}: tanpa multiRab`);
    ok(p.items.some((i) => i.ahsp), `${entry.path}: ada pekerjaan ber-AHSP`);
    ok(p.items.some((i) => typeof i.price === "number"), `${entry.path}: ada harga langsung`);
    ok(p.items.some((i) => Array.isArray(i.vol) && i.vol.length), `${entry.path}: ada rincian volume`);
  } else if (entry.skenario === "S2") {
    eq(payload.schema, 7, `${entry.path}: skema multi`);
    periksaMulti(p, entry.path);
  } else if (entry.skenario === "S3") {
    eq(payload.schema, 6, `${entry.path}: skema tunggal`);
    ok(p.items.filter((i) => i.type === "item").every((i) => typeof i.price === "number"), `${entry.path}: semua pekerjaan berharga langsung`);
    ok(p.items.every((i) => i.ahsp === undefined), `${entry.path}: tanpa AHSP`);
  } else if (entry.skenario === "S4") {
    ok((entry.ringkasan.items ?? 0) >= 500, `${entry.path}: skala besar (>=500 pekerjaan)`);
    ok((manifestFiles.get(entry.path)?.bytes ?? 0) >= 100000, `${entry.path}: berkas besar (>=100 kB)`);
  }
}

// ---------- 3. formulir dan gerbang persetujuan ----------

section("Formulir dan gerbang persetujuan");
const approvalSchema = readJson("forms/persetujuan.schema.json");
for (const key of ["status", "kandidat", "persetujuan", "lingkup", "penguji"]) ok((approvalSchema.required ?? []).includes(key), `skema persetujuan mewajibkan ${key}`);
ok((approvalSchema.properties?.persetujuan?.properties?.peran?.enum ?? []).includes("pemilik"), "skema persetujuan: peran pemilik");
ok((approvalSchema.properties?.persetujuan?.properties?.sumber?.enum ?? []).includes("eksternal"), "skema persetujuan: sumber eksternal");

const resultSchema = readJson("forms/hasil-beta.schema.json");
for (const key of ["sesiId", "pengujiId", "kandidat", "lingkungan", "skenario", "hasil", "keputusanPemilik"]) ok((resultSchema.required ?? []).includes(key), `skema hasil mewajibkan ${key}`);
ok((resultSchema.properties?.keputusanPemilik?.enum ?? [])[0] === "BELUM-DIPUTUSKAN", "skema hasil: keputusan awal BELUM-DIPUTUSKAN");

/**
 * Gerbang persetujuan: hanya persetujuan pemilik yang menyebut hash kandidat
 * secara eksternal yang dihitung. Berkas yang ditulis worker tidak pernah sah.
 */
function evaluateApproval(a, candidate) {
  const reasons = [];
  if (!a || typeof a !== "object") return { ok: false, reasons: ["persetujuan bukan objek"] };
  if (a.status !== "DISETUJUI") reasons.push("status bukan DISETUJUI");
  if (a.dibuatOleh === "worker") reasons.push("pernyataan ditulis worker, bukan pemilik");
  const k = a.kandidat ?? {};
  if (!candidate || k.sha256Installer !== candidate.sha256Installer) reasons.push("hash installer tidak cocok kandidat");
  if (!candidate || k.commit !== candidate.commit) reasons.push("commit tidak cocok kandidat");
  const s = a.persetujuan ?? {};
  if (s.oleh !== "pemilik") reasons.push("bukan persetujuan pemilik");
  if (s.sumber !== "eksternal") reasons.push("sumber bukan eksternal");
  if (typeof s.tandaTangan !== "string" || s.tandaTangan.length < 8) reasons.push("tanpa tanda tangan");
  return { ok: reasons.length === 0, reasons };
}

const contoh = readJson("forms/persetujuan-contoh-TIDAK-SAH.json");
const kandidat = { commit: "a".repeat(40), sha256Installer: "b".repeat(64) };
ok(!evaluateApproval(contoh, kandidat).ok, "contoh persetujuan TIDAK SAH ditolak");
const forged = { status: "DISETUJUI", dibuatOleh: "worker", kandidat, persetujuan: { oleh: "pemilik", sumber: "eksternal", tandaTangan: "PALSU-WORKER" } };
ok(!evaluateApproval(forged, kandidat).ok, "klaim DISETUJUI yang ditulis worker tetap ditolak");
const wrongHash = { status: "DISETUJUI", dibuatOleh: "pemilik", kandidat: { ...kandidat, sha256Installer: "c".repeat(64) }, persetujuan: { oleh: "pemilik", sumber: "eksternal", tandaTangan: "TTD-PEMILIK-1" } };
ok(!evaluateApproval(wrongHash, kandidat).ok, "persetujuan untuk hash lain ditolak");
const noSig = { status: "DISETUJUI", dibuatOleh: "pemilik", kandidat, persetujuan: { oleh: "pemilik", sumber: "eksternal", tandaTangan: "" } };
ok(!evaluateApproval(noSig, kandidat).ok, "persetujuan tanpa tanda tangan ditolak");
const valid = { status: "DISETUJUI", dibuatOleh: "pemilik", kandidat, persetujuan: { oleh: "pemilik", sumber: "eksternal", tandaTangan: "TTD-PEMILIK-1" } };
ok(evaluateApproval(valid, kandidat).ok, "persetujuan pemilik lengkap untuk hash yang sama diterima");

const csvLines = readText("forms/hasil-beta-template.csv").split(/\r?\n/).filter((l) => l.length > 0);
const header = csvLines[0].split(",");
for (const col of ["sesi_id", "penguji_id", "build_id", "versi", "commit", "sha256_installer", "skenario", "tugas_id", "status", "tingkat", "bukti", "keputusan_pemilik"]) ok(header.includes(col), `CSV kolom ${col}`);
for (const line of csvLines.slice(1)) {
  const cells = line.split(",");
  eq(cells[header.indexOf("keputusan_pemilik")], "BELUM-DIPUTUSKAN", "baris CSV tidak boleh memuat keputusan akhir");
  eq(cells[header.indexOf("sesi_id")], "CONTOH-TIDAK-SAH", "baris CSV contoh ditandai tidak sah");
  ok(["LULUS", "GAGAL", "TERHAMBAT", "TIDAK-DIJALANKAN"].includes(cells[header.indexOf("status")]), "status baris CSV memakai nilai yang dikenal");
}
ok(csvLines.length >= 2, "CSV berisi baris contoh");

// ---------- 4. penjaga cakupan ----------

section("Penjaga cakupan");
ok(readText("README.md").includes("TIDAK memberi PASS produk"), "README: tidak memberi PASS produk");
ok(readText("PROTOKOL-BETA.md").includes("tidak menggantikan penerimaan manusia"), "protokol: beta manusia tidak digantikan uji otomatis");
ok(readText("PROYEK-SINTETIS.md").includes("bukan data pelanggan"), "proyek sintetis: bukan data pelanggan");
ok(readText("FORMULIR-HASIL-BETA.md").includes("BELUM-DIPUTUSKAN"), "formulir hasil: keputusan pemilik awal BELUM-DIPUTUSKAN");
ok(readText("KANDIDAT-BETA.md").includes("BELUM-DIISI"), "kandidat: identitas belum diisi (bukan kandidat nyata)");
ok(readText("PERSETUJUAN-BETA.md").includes("tidak sah"), "persetujuan: aturan penolakan dijelaskan");

// ---------- ringkasan ----------

console.log(`\n[check-beta-pack] ${checks - failures.length}/${checks} pemeriksaan lulus`);
if (failures.length) {
  console.error(`[check-beta-pack] GAGAL ${failures.length}${checks > failures.length ? "" : ""}:`);
  for (const f of failures) console.error(` - ${f}`);
  process.exit(1);
}
console.log("[check-beta-pack] SELESAI: paket konsisten. Ini bukan PASS produk.");
