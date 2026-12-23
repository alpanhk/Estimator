#!/usr/bin/env node
/**
 * Stempel integritas paket beta (MC4 BETA_PLAN).
 *
 * Menulis docs/beta/MANIFEST.json berisi SHA-256 dan ukuran setiap berkas paket
 * (kecuali MANIFEST.json sendiri), ditambah ringkasan proyek sintetis. Jalankan
 * setiap kali isi docs/beta berubah:
 *
 *   node docs/beta/tools/stamp-manifest.mjs
 *
 * Pemeriksa (check-beta-pack.mjs) menolak paket bila hash tidak cocok, ada
 * berkas hilang, atau ada berkas baru yang belum distempel.
 */
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const manifestPath = join(root, "MANIFEST.json");

function walk(dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

function baseSha() {
  try {
    return execSync("git rev-parse HEAD", { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "TIDAK-TERSEDIA";
  }
}

// Ringkasan independen dari isi berkas fixture (bukan memanggil generator).
const shapeVolume = (r) => {
  const p = r.p ?? 0;
  const l = r.l ?? 0;
  const t = r.t ?? 0;
  if (r.kind === "n") return r.n;
  if (r.kind === "p") return r.n * p;
  if (r.kind === "pl") return r.n * p * l;
  if (r.kind === "plt") return r.n * p * l * t;
  throw new Error(`jenis baris ${String(r.kind)} tidak dikenal`);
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

const files = walk(root)
  .filter((f) => f !== manifestPath)
  .map((f) => {
    const buf = readFileSync(f);
    return { path: relative(root, f).split(sep).join("/"), sha256: sha256(buf), bytes: buf.length };
  });

const fixtures = files
  .filter((f) => f.path.startsWith("fixtures/") && f.path.endsWith(".json"))
  .map((f) => {
    const payload = JSON.parse(readFileSync(join(root, f.path), "utf8"));
    const project = payload.project;
    const ringkasan = ringkas(project);
    if (project.multiRab) {
      ringkasan.sheets = {};
      for (const [key, sheet] of Object.entries(project.multiRab.sheets)) ringkasan.sheets[key] = ringkas(sheet);
    }
    return {
      path: f.path,
      skenario: { "B01": "S1", "B02": "S2", "B03": "S3", "B04": "S4" }[f.path.slice(9, 12)] ?? "TIDAK-DIKENAL",
      schema: payload.schema,
      sha256: f.sha256,
      ringkasan,
    };
  });

const manifest = {
  version: 1,
  pack: "BETA_PLAN",
  preparedAt: "2026-12-19",
  baseSha: baseSha(),
  node: process.version,
  keterangan: "Paket persiapan beta. Hash hanya membuktikan integritas berkas, bukan kelulusan produk.",
  files,
  fixtures,
};

writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 1)}\n`, "utf8");
console.log(`[stamp] ${files.length} berkas distempel, ${fixtures.length} proyek sintetis. Basis ${manifest.baseSha}.`);
