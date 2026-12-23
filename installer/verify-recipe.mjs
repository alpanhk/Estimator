#!/usr/bin/env node
// Verifikasi statis resep installer Titik Rancang.
// Ini memeriksa konsistensi konfigurasi/manifest/dokumen, BUKAN bukti installer
// berhasil dibangun atau dipasang. Tidak pernah memberi PASS produk.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const argv = process.argv.slice(2);
const jsonOut = (() => {
  const i = argv.indexOf("--json");
  return i >= 0 && i + 1 < argv.length ? resolve(argv[i + 1]) : null;
})();

const PASS = "PASS", FAIL = "FAIL", BLOCKED = "BLOCKED", INFO = "INFO";
const results = [];
function add(id, status, detail) {
  results.push({ id, status, detail });
  console.log(`${status.padEnd(7)} ${id} ${detail}`);
}
const abs = (...xs) => join(root, ...xs);
const exists = (rel) => existsSync(abs(rel));
const readText = (rel) => readFileSync(abs(rel), "utf8");
const readJson = (rel) => JSON.parse(readText(rel));

function merge(base, overlay) {
  if (Array.isArray(base) || Array.isArray(overlay)) return overlay;
  if (base && overlay && typeof base === "object" && typeof overlay === "object") {
    const out = { ...base };
    for (const [k, v] of Object.entries(overlay)) out[k] = k in out ? merge(out[k], v) : v;
    return out;
  }
  return overlay;
}
function diffPaths(a, b, prefix = "") {
  const out = [];
  if (a === b) return out;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (JSON.stringify(a) === JSON.stringify(b)) return out;
    out.push(prefix || "<root>");
    return out;
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) out.push(...diffPaths(a[k], b[k], prefix ? `${prefix}.${k}` : k));
    return out;
  }
  out.push(prefix || "<root>");
  return out;
}
function sha256(rel) {
  const bytes = readFileSync(abs(rel));
  return { path: rel, sha256: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length };
}
function cargoPackage(rel) {
  const text = readText(rel);
  const m = text.match(/\[package\]([\s\S]*?)(?:\n\[|$)/);
  if (!m) return {};
  const body = m[1];
  return {
    name: (body.match(/^\s*name\s*=\s*"([^"]+)"/m) || [])[1],
    version: (body.match(/^\s*version\s*=\s*"([^"]+)"/m) || [])[1],
  };
}
function tool(cmd, args) {
  try {
    return execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}
const tools = {
  node: process.version,
  npm: process.platform === "win32" ? tool("cmd.exe", ["/c", "npm", "--version"]) : tool("npm", ["--version"]),
  cargo: tool("cargo", ["--version"]),
  rustc: tool("rustc", ["--version"]),
  git: tool("git", ["--version"]),
  tauri: tool("tauri", ["--version"]) || tool("cargo", ["tauri", "--version"]),
};
const gitHead = tool("git", ["-C", root, "rev-parse", "HEAD"]);

// ---------- M7.3: analisis dampak + manifest cache (mode --modular) ----------
// Read-only terhadap source: membaca git diff/status dan hash lockfile/toolchain,
// lalu menulis impact.json/impact.md/cache-manifest.json ke --out bila diberikan.
// Mode ini TIDAK membangun produk dan tidak memberi PASS produk.
if (argv.includes("--modular")) {
  const outIdx = argv.indexOf("--out");
  const outDir = outIdx >= 0 && argv[outIdx + 1] ? resolve(argv[outIdx + 1]) : null;
  const changedRaw = tool("git", ["-C", root, "diff", "--name-only", "HEAD"]) || "";
  const untrackedRaw = tool("git", ["-C", root, "ls-files", "--others", "--exclude-standard"]) || "";
  const changed = [...new Set([...changedRaw.split(/\r?\n/), ...untrackedRaw.split(/\r?\n/)].map((s) => s.trim()).filter(Boolean))].sort();
  const ruleFor = (rel) => {
    const p = rel.split("\\").join("/");
    if (p === "app/next/src/data/master.ts" || p.startsWith("app/next/src/data/")) return { targets: ["frontend-typecheck", "db-package-validate"], tests: ["typecheck", "db-manifest"] };
    if (p.startsWith("app/next/src/domain/")) return { targets: ["frontend-typecheck"], tests: ["typecheck", "test:domain"] };
    if (/^app\/next\/src\/(panels|state|adapters|shell|app|core|registry|docking|startup)\//.test(p)) return { targets: ["frontend-typecheck"], tests: ["typecheck"] };
    if (p === "app/next/package-lock.json") return { targets: ["frontend-full"], tests: ["typecheck", "full-frontend-gate"], invalidate: ["frontend"] };
    if (p === "app/next/package.json" || p === "app/next/tsconfig.json") return { targets: ["frontend-typecheck"], tests: ["typecheck"], invalidate: ["frontend"] };
    if (p.startsWith("app/studio/next_compute/")) return { targets: ["rust-next_compute"], tests: ["cargo-test-next_compute"] };
    if (p.startsWith("app/studio/next_xlsx/")) return { targets: ["rust-next_xlsx"], tests: ["cargo-test-next_xlsx"] };
    if (p.startsWith("app/studio/next_migrate_copy/")) return { targets: ["rust-next_migrate_copy"], tests: ["cargo-test-next_migrate_copy"] };
    if (p.startsWith("app/studio/src-tauri/")) return { targets: ["rust-src-tauri"], tests: ["cargo-check-src-tauri"] };
    if (p === "app/Cargo.toml" || p === "app/Cargo.lock") return { targets: ["rust-all"], tests: ["cargo-test-all-crates"], invalidate: ["rust"] };
    if (p.startsWith("installer/") || p.startsWith("scripts/")) return { targets: ["recipe-verify"], tests: ["verify-recipe", "check-scripts-parse"] };
    return { targets: ["unknown-full-review"], tests: ["full-gate-review"] };
  };
  const perFile = changed.map((rel) => ({ file: rel.split("\\").join("/"), ...ruleFor(rel) }));
  const targets = [...new Set(perFile.flatMap((x) => x.targets))].sort();
  const tests = [...new Set(perFile.flatMap((x) => x.tests))].sort();
  const invalidate = [...new Set(perFile.flatMap((x) => x.invalidate || []))].sort();
  const lockShas = {};
  for (const rel of ["app/next/package-lock.json", "app/Cargo.lock", "app/studio/src-tauri/Cargo.lock", "app/studio/next_compute/Cargo.lock", "app/studio/next_xlsx/Cargo.lock", "app/studio/next_migrate_copy/Cargo.lock"]) {
    lockShas[rel] = existsSync(abs(rel)) ? sha256(rel).sha256 : null;
  }
  const keyOf = (lines) => createHash("sha256").update(lines.join("\n")).digest("hex");
  const cacheManifest = {
    schema: 1,
    gitHead,
    tools: { node: tools.node, npm: tools.npm, cargo: tools.cargo, rustc: tools.rustc },
    lockfiles: lockShas,
    buildFlags: "modular.cacheValidation=true,modular.impactBuild=true,db.packageExternal=false,update.atomicSynthetic=true",
    frontendKey: keyOf([gitHead || "", `node=${tools.node}`, `npm=${tools.npm}`, lockShas["app/next/package-lock.json"] || "", existsSync(abs("app/next/tsconfig.json")) ? sha256("app/next/tsconfig.json").sha256 : "", existsSync(abs("app/next/package.json")) ? sha256("app/next/package.json").sha256 : ""]),
    rustKey: keyOf([gitHead || "", `cargo=${tools.cargo}`, `rustc=${tools.rustc}`, lockShas["app/Cargo.lock"] || "", lockShas["app/studio/src-tauri/Cargo.lock"] || "", lockShas["app/studio/next_compute/Cargo.lock"] || "", lockShas["app/studio/next_xlsx/Cargo.lock"] || "", lockShas["app/studio/next_migrate_copy/Cargo.lock"] || ""]),
    invalidate,
    note: "Kunci JS mode cepat; alat Python evidence/M7.3 menambahkan hash pohon sumber per target. Lokasi cache permanen: .rust-cache (CARGO_TARGET_DIR, setup-rust-cache.ps1) dan .next frontend; manifest ini tervalidasi bila kunci sama persis.",
  };
  const impact = { schema: 1, gitHead, changed, perFile, targets, tests, invalidate, cache: cacheManifest };
  const md = ["# Analisis dampak perubahan (M7.3)", "", `HEAD: ${gitHead}`, "", "| Berkas | Target | Uji terarah |", "|---|---|---|", ...perFile.map((x) => `| ${x.file} | ${x.targets.join(", ")} | ${x.tests.join(", ")} |`), "", `Target gabungan: ${targets.join(", ") || "(tidak ada perubahan)"}`, `Uji terarah gabungan: ${tests.join(", ") || "(tidak ada)"}`, `Invalidasi cache: ${invalidate.join(", ") || "(tidak ada)"}`, ""].join("\n");
  if (outDir) {
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, "impact.json"), JSON.stringify(impact, null, 2) + "\n", "utf8");
    writeFileSync(join(outDir, "impact.md"), md, "utf8");
    writeFileSync(join(outDir, "cache-manifest.json"), JSON.stringify(cacheManifest, null, 2) + "\n", "utf8");
    console.log(`MODULAR-IMPACT ${join(outDir, "impact.json")}`);
  } else {
    console.log(JSON.stringify(impact, null, 2));
  }
  console.log(`MODULAR changed=${changed.length} targets=${targets.join(",") || "-"} frontendKey=${cacheManifest.frontendKey} rustKey=${cacheManifest.rustKey}`);
  console.log("CATATAN: analisis M7.3 saja; bukan build/PASS produk. Build eksekusi memakai alat modular_update.py pada salinan sintetis.");
  process.exit(0);
}

// ---------- Konfigurasi ----------
let base, online, offline;
try {
  base = readJson("app/studio/src-tauri/tauri.conf.json");
  online = readJson("installer/tauri.bundle.conf.json");
  offline = readJson("installer/tauri.bundle.offline.conf.json");
  add("S01-parse", PASS, "tauri.conf.json dan dua overlay installer valid sebagai JSON");
} catch (error) {
  add("S01-parse", FAIL, `JSON tidak valid: ${error.message}`);
  finish();
}
const merged = merge(base, online);
const mergedOffline = merge(base, offline);

if (merged.bundle?.active === true) add("S02-bundle-aktif", PASS, "overlay mengaktifkan bundle");
else add("S02-bundle-aktif", FAIL, `bundle.active=${merged.bundle?.active}`);

if ((merged.bundle?.targets || []).includes("nsis")) add("S03-target-nsis", PASS, `targets=${JSON.stringify(merged.bundle.targets)}`);
else add("S03-target-nsis", FAIL, `targets=${JSON.stringify(merged.bundle?.targets)}`);

const installMode = merged.bundle?.windows?.nsis?.installMode;
if (installMode === "currentUser") add("S04-install-mode", PASS, "installMode=currentUser (akun standar, tanpa admin)");
else add("S04-install-mode", FAIL, `installMode=${installMode}`);

const rawOverlays = readText("installer/tauri.bundle.conf.json") + readText("installer/tauri.bundle.offline.conf.json");
if (/perMachine/.test(rawOverlays)) add("S05-tanpa-permachine", FAIL, "overlay memuat perMachine");
else add("S05-tanpa-permachine", PASS, "tidak ada perMachine di overlay");

const wvOnline = merged.bundle?.windows?.webviewInstallMode?.type;
const wvOffline = mergedOffline.bundle?.windows?.webviewInstallMode?.type;
if (wvOnline === "embedBootstrapper" && wvOffline === "offlineInstaller") {
  add("S06-webview-mode", PASS, `online=${wvOnline}, offline=${wvOffline}`);
} else {
  add("S06-webview-mode", FAIL, `online=${wvOnline}, offline=${wvOffline}`);
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
if (same(base.productName, merged.productName) && same(base.identifier, merged.identifier) && same(base.version, merged.version)) {
  add("S07-identitas-dipertahankan", PASS, `productName="${merged.productName}", identifier=${merged.identifier}, version=${merged.version}`);
} else {
  add("S07-identitas-dipertahankan", FAIL, "overlay mengubah productName/identifier/version tanpa keputusan pemilik");
}

const gui = cargoPackage("app/studio/src-tauri/Cargo.toml");
if (gui.version && gui.version === base.version) add("S08-versi-gui", PASS, `${gui.name} ${gui.version} = tauri.conf ${base.version}`);
else add("S08-versi-gui", FAIL, `Cargo ${gui.name} ${gui.version} != tauri.conf ${base.version}`);

const cli = cargoPackage("app/Cargo.toml");
if (cli.version === gui.version) {
  add("S09-versi-cli-gui", PASS, `CLI/GUI sama: ${cli.version}`);
} else {
  add("S09-versi-cli-gui", BLOCKED, `CLI ${cli.name} ${cli.version} != GUI ${gui.name} ${gui.version}; butuh keputusan versi produk sebelum rilis`);
}

const ext = merged.bundle?.externalBin || [];
if (ext.includes("binaries/tr_estimator")) add("S10-sidecar", PASS, `externalBin=${JSON.stringify(ext)} (tr_estimator.exe wajib di samping tr_studio.exe)`);
else add("S10-sidecar", FAIL, `externalBin=${JSON.stringify(ext)}; GUI memanggil sibling tr_estimator.exe`);

const iconBase = base.bundle?.icon || [];
const iconMerged = merged.bundle?.icon || [];
if (same(iconBase, iconMerged) && iconMerged.every((x) => x.toLowerCase().endsWith(".ico"))) {
  add("S11-icon-konsisten", PASS, `icon=${JSON.stringify(iconMerged)}`);
} else {
  add("S11-icon-konsisten", FAIL, `base=${JSON.stringify(iconBase)} merged=${JSON.stringify(iconMerged)}`);
}

const srcTauri = abs("app/studio/src-tauri");
const distRaw = merged.build?.frontendDist || "";
const distAbs = resolve(srcTauri, distRaw);
const studioAbs = abs("app/studio");
if (distRaw && distAbs.toLowerCase().startsWith(studioAbs.toLowerCase())) {
  add("S12-frontend-dist", PASS, `frontendDist=${distRaw} -> ${distAbs} (di dalam app/studio)`);
} else {
  add("S12-frontend-dist", FAIL, `frontendDist=${distRaw} -> ${distAbs}`);
}

const onlyWebview = diffPaths(merged, mergedOffline);
if (onlyWebview.length === 1 && onlyWebview[0] === "bundle.windows.webviewInstallMode.type") {
  add("S13-varian-offline-sempit", PASS, `satu-satunya beda: ${onlyWebview[0]}`);
} else {
  add("S13-varian-offline-sempit", FAIL, `beda tak terduga: ${JSON.stringify(onlyWebview)}`);
}

const baseTauri = (() => {
  try {
    const lock = readText("app/studio/src-tauri/Cargo.lock").replace(/\r\n/g, "\n");
    return (lock.match(/\[\[package\]\]\nname = "tauri"\nversion = "([^"]+)"/) || [])[1] || null;
  } catch { return null; }
})();
if (baseTauri && baseTauri.startsWith("2.")) add("S14-tauri-2", PASS, `tauri terkunci ${baseTauri} (Tauri 2)`);
else add("S14-tauri-2", FAIL, `tauri terkunci ${baseTauri}`);

if (base.bundle?.active === false) add("S15-basis-bundle-nonaktif", INFO, "basis tauri.conf.json masih bundle.active=false; overlay installer yang mengaktifkan");
else add("S15-basis-bundle-nonaktif", INFO, `basis bundle.active=${base.bundle?.active}`);

if (same(base.app?.windows, merged.app?.windows) && same(base.app?.security, merged.app?.security)) {
  add("S16-jendela-tidak-diubah", PASS, "overlay tidak mengubah konfigurasi jendela/keamanan aplikasi");
} else {
  add("S16-jendela-tidak-diubah", FAIL, "overlay mengubah app.windows/app.security");
}

// ---------- Dokumen dan skrip ----------
function hasAll(rel, needles) {
  if (!exists(rel)) return { ok: false, detail: `${rel} tidak ada` };
  const text = readText(rel).toLowerCase();
  const missing = needles.filter((n) => !text.includes(n.toLowerCase()));
  return { ok: missing.length === 0, detail: missing.length ? `kurang: ${missing.join(", ")}` : `memuat ${needles.length} penanda` };
}
const doc = hasAll("installer/README-INSTALLER.md", [
  "5.6.0", "%LOCALAPPDATA%", "bersih", "perbaikan", "uninstall", "tidak memberi pass produk", "s18",
]);
add("S17-dokumen", doc.ok ? PASS : FAIL, `README-INSTALLER.md ${doc.detail}`);

const build = hasAll("installer/build-installer.ps1", ["--config", "Get-FileHash", "tauri", "build", "offline"]);
add("S18-skrip-build", build.ok ? PASS : FAIL, `build-installer.ps1 ${build.detail}`);

const scen = hasAll("installer/test-scenarios.ps1", [
  "TR_INSTALLER_TEST_MACHINE", "IAmIsolatedTestMachine", "clean", "repair", "uninstall", "selftest",
]);
add("S19-skrip-skenario", scen.ok ? PASS : FAIL, `test-scenarios.ps1 ${scen.detail}`);

// ---------- Kesiapan lingkungan (BLOCKED, bukan PASS) ----------
const iconRel = iconMerged[0];
if (iconRel && existsSync(resolve(srcTauri, iconRel))) add("R01-icon", PASS, `${iconRel} tersedia`);
else add("R01-icon", BLOCKED, `${iconRel || "icon"} belum ada; hak distribusi ikon belum tersedia`);

if (existsSync(join(distAbs, "index.html"))) add("R02-bundel-web", PASS, "dist-desktop/index.html tersedia");
else add("R02-bundel-web", BLOCKED, `${distRaw}/index.html belum dibangun (butuh npm ci + bundle:r2)`);

if (tools.tauri) add("R03-tauri-cli", PASS, tools.tauri);
else add("R03-tauri-cli", BLOCKED, "tauri-cli 2.x tidak terpasang (cargo install tauri-cli --version ^2 --locked)");

const sidecarDir = abs("app/studio/src-tauri/binaries");
const sidecar = existsSync(sidecarDir)
  ? readdirSync(sidecarDir).filter((n) => /^tr_estimator-.*\.exe$/i.test(n))
  : [];
if (sidecar.length) add("R04-sidecar-biner", PASS, sidecar.join(", "));
else add("R04-sidecar-biner", BLOCKED, "binaries/tr_estimator-<triple>.exe belum ada (bangun dari app/Cargo.toml)");

if (process.env.TR_INSTALLER_TEST_MACHINE === "1") add("R05-mesin-uji", PASS, "TR_INSTALLER_TEST_MACHINE=1");
else add("R05-mesin-uji", BLOCKED, "mesin uji terisolasi belum ditandai; skenario instalasi tidak boleh dijalankan di mesin pemilik");

if (process.env.TR_INSTALLER_CERT_THUMBPRINT) add("R06-tanda-tangan", PASS, "thumbprint sertifikat tersedia dari lingkungan");
else add("R06-tanda-tangan", BLOCKED, "belum ada kebijakan/sertifikat tanda tangan; build internal boleh unsigned, rilis tidak");

const wv = tool("powershell", ["-NoProfile", "-Command", "(Get-ItemProperty 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}' -ErrorAction Stop).pv"]);
add("R07-webview2-host", wv ? INFO : INFO, wv ? `WebView2 ${wv} pada host build` : "WebView2 tidak terdeteksi pada host build (tidak diperlukan untuk build)");

if (merged.productName === "Titik Rancang Studio") {
  add("R08-identitas-produk", BLOCKED, `productName "${merged.productName}" vs identitas rilis "Titik Rancang Estimator 2027" belum diputuskan pemilik`);
} else {
  add("R08-identitas-produk", INFO, `productName "${merged.productName}"`);
}

// ---------- M7.3: manifest DB, versi, feature flags, skrip modular ----------
const masterText = exists("app/next/src/data/master.ts") ? readText("app/next/src/data/master.ts") : "";
if (masterText.includes("DB_PACKAGE_MANIFEST") && masterText.includes("dbPackageCompatible") && masterText.includes("DB_PACKAGE_SUPPORTED_SCHEMAS")) {
  add("S21-db-manifest", PASS, "master.ts memuat DB_PACKAGE_MANIFEST + dbPackageCompatible + skema terdukung");
} else {
  add("S21-db-manifest", FAIL, "manifest paket DB M7.3 tidak ditemukan utuh di master.ts");
}

if (masterText.includes("FEATURE_FLAGS") && masterText.includes("isFeatureEnabled") && masterText.includes('"db.packageExternal": false')) {
  add("S22-feature-flags", PASS, "master.ts memuat FEATURE_FLAGS terpusat; db.packageExternal=false (runtime eksternal belum ada)");
} else {
  add("S22-feature-flags", FAIL, "feature flags M7.3 tidak ditemukan utuh di master.ts");
}

const fmtOf = (rel, re) => {
  try { return (readText(rel).match(re) || [])[1] || null; } catch { return null; }
};
const schemaSingle = fmtOf("app/next/src/state/project.ts", /export const SCHEMA = (\d+);/);
const schemaMulti = fmtOf("app/next/src/domain/multiO.ts", /export const MULTI_SCHEMA = (\d+);/);
const schemaVolume = fmtOf("app/next/src/domain/volumeP1.ts", /export const VOLUME_SCHEMA = (\d+);/);
const appVersionOk = masterText.includes(`APP_VERSION = "${base.version}"`);
const fmtOk = masterText.includes(`single: ${schemaSingle}`) && masterText.includes(`multi: ${schemaMulti}`) && masterText.includes(`volume: ${schemaVolume}`);
if (appVersionOk && fmtOk && schemaSingle && schemaMulti && schemaVolume) {
  add("S23-versi-manifest", PASS, `APP_VERSION=${base.version} cocok tauri.conf; format proyek single=${schemaSingle} multi=${schemaMulti} volume=${schemaVolume}`);
} else {
  add("S23-versi-manifest", FAIL, `APP_VERSION cocok tauri.conf=${appVersionOk}; cermin format single=${schemaSingle} multi=${schemaMulti} volume=${schemaVolume} cocok=${fmtOk}`);
}

try {
  const pkg = readJson("app/next/package.json");
  const ok = pkg.scripts?.["modular:verify"]?.includes("verify-recipe.mjs") && pkg.scripts?.["modular:impact"]?.includes("--modular");
  add("S24-skrip-modular", ok ? PASS : FAIL, `package.json modular:verify/modular:impact (${ok ? "ada" : "kurang"})`);
} catch (error) {
  add("S24-skrip-modular", FAIL, `package.json tidak terbaca: ${error.message}`);
}

// ---------- Hash input ----------
const inputPaths = [
  "app/studio/src-tauri/tauri.conf.json",
  "app/studio/src-tauri/Cargo.toml",
  "app/studio/src-tauri/Cargo.lock",
  "app/Cargo.toml",
  "app/next/package.json",
  "app/next/package-lock.json",
  "installer/tauri.bundle.conf.json",
  "installer/tauri.bundle.offline.conf.json",
  "installer/README-INSTALLER.md",
  "installer/build-installer.ps1",
  "installer/test-scenarios.ps1",
  "installer/verify-recipe.mjs",
  "app/next/src/data/master.ts",
  "scripts/check-windows.ps1",
  "RELEASE-CHECKLIST.md",
];
const inputs = [];
for (const rel of inputPaths) {
  if (!exists(rel)) { add(`HASH-${rel}`, FAIL, "berkas tidak ditemukan"); continue; }
  inputs.push(sha256(rel));
}
add("S20-hash-input", PASS, `${inputs.length} berkas input di-hash SHA-256`);

const fails = results.filter((r) => r.status === FAIL).length;
const blocked = results.filter((r) => r.status === BLOCKED).length;
const verdict = {
  recipe: fails ? "FAIL" : "PASS",
  build: "BELUM_DIJALANKAN",
  install: "BELUM_DIJALANKAN",
  product: "TIDAK_DIBERI_PASS",
  blockedItems: blocked,
};
console.log("");
console.log(`RINGKASAN recipe=${verdict.recipe} build=${verdict.build} install=${verdict.install} product=${verdict.product} blocked=${blocked}`);
console.log("CATATAN: PASS di sini hanya untuk kelengkapan/konsistensi resep persiapan; S18 dan PASS produk tetap terbuka.");

if (jsonOut) {
  const report = {
    generatedAt: new Date().toISOString(),
    root,
    gitHead,
    tools,
    verdict,
    results,
    inputs,
  };
  mkdirSync(dirname(jsonOut), { recursive: true });
  writeFileSync(jsonOut, JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log(`LAPORAN_JSON ${jsonOut}`);
}
process.exit(fails ? 2 : 0);

function finish() {
  process.exit(2);
}
