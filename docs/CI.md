# CI dan pengujian Windows terisolasi

Status attempt `PIPE-att1-ed937d` pada HEAD `0e933f7` (19 Desember 2026). Dokumen ini
mencatat apa yang disiapkan, apa yang benar-benar dijalankan, dan apa yang masih
terbuka. Bukti mentah berada di luar repo:
`E:\TITIK RANCANG\outputs\MC4-Control\evidence\PIPE\PIPE-att1-ed937d`.

## Berkas

| Berkas | Fungsi |
|---|---|
| `.github/workflows/ci.yml` | CI sintetis cepat pada Ubuntu: typecheck, lint, domain, P9, kedua bundel, hash + unggah artefak |
| `.github/workflows/windows-native.yml` | Runner Windows terisolasi: `scripts/run-ci.ps1 -Mode full`, drill profil sandbox native, unggah bukti |
| `scripts/run-ci.ps1` | Padanan lokal kedua pipeline; satu log per langkah, klasifikasi kegagalan, `summary.json` |

## Batas yang jujur

- **Workflow belum pernah dieksekusi di GitHub Actions.** Worker tidak boleh
  mendorong ke remote, jadi CI sesungguhnya belum berjalan. Padanan lokal
  dijalankan penuh dan buktinya dilampirkan. CI nyata wajib pada gerbang akhir.
- Runner `windows-latest` bersifat sementara (ephemeral), tetapi drill native
  hanya mengalihkan variabel lingkungan profil ke sandbox; itu bukan sandbox
  tingkat OS. Drill tidak membuka GUI dan tidak memberi PASS produk.
- Workflow tidak memuat rahasia, tidak memakai token tulis, dan hanya memberi
  `permissions: contents: read`.

## Pemicu dan izin

| Workflow | Pemicu |
|---|---|
| CI sintetis | push ke `main`/`mc4/**` (abaikan perubahan `*.md`), pull request ke `main`, manual |
| Windows native | manual (`workflow_dispatch`, input `jalankan-harness`), push ke `main` untuk perubahan `app/**`, `scripts/native-harness/**`, `scripts/run-ci.ps1`, atau workflow itu sendiri |

Cache dikunci pada isi lockfile: `actions/setup-node` memakai
`app/next/package-lock.json`; cache registry Cargo memakai hash
`app/Cargo.lock` + `app/studio/src-tauri/Cargo.lock`. Tidak ada layanan berbayar
yang diaktifkan.

## Peta langkah

Job Ubuntu (`ci.yml`): `npm ci` → `typecheck` → `lint` → `test:domain` →
`node P9/run.mjs` → `bundle:r2` → `bundle:desktop` → hash SHA-256 → unggah artefak.

Job Windows (`windows-native.yml`):

1. `scripts/run-ci.ps1 -Mode full` — langkah yang sama seperti Ubuntu ditambah
   `cargo check --locked` untuk `app/Cargo.toml` dan `app/studio/src-tauri/Cargo.toml`;
2. `scripts/native-harness/run-native-harness.ps1 -Online` — build dan tes
   biner Rust dari salinan sumber di sandbox profil, dengan fixture sintetis
   untuk aset privat;
3. unggah direktori bukti (`if: always()`).

## Perintah lokal

~~~powershell
# CI cepat (padanan job Ubuntu)
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-ci.ps1 `
  -Mode fast -EvidenceDir 'E:\...\evidence\PIPE\PIPE-att1-ed937d\ci-lokal'

# Setelah npm ci pertama, lewati pemasangan ulang
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-ci.ps1 `
  -Mode fast -SkipInstall -EvidenceDir 'E:\...\evidence\PIPE\PIPE-att1-ed937d\ci-lokal'

# Gerbang Windows + suite report-only + drill native sandbox
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-ci.ps1 `
  -Mode full -SkipInstall -ReportOnly -NativeHarness `
  -EvidenceDir 'E:\...\evidence\PIPE\PIPE-att1-ed937d\ci-full'
~~~

`cargo check` pada checkout publik gagal karena aset privat
`app/src/booklet.ps1` tidak disertakan. Langkah itu karena itu report-only
(`MISSING_FIXTURE`) kecuali `-CargoRequired` diberikan pada mesin yang memiliki
aset privat. Drill native menyubstitusi fixture di sandbox dan menjadi gerbang
Rust yang didukung.

## Hasil eksekusi lokal attempt ini

| Bukti | Hasil |
|---|---|
| `ci-lokal-rerun\summary.json` | 7/7 langkah wajib exit 0: typecheck, lint, domain **44/44**, P9 **62/62**, `bundle:r2`, `bundle:desktop`, hash bundel |
| `ci-full-rerun\summary.json` | 9 langkah, 0 wajib gagal; `cargo check` app dan studio report-only exit 101 `MISSING_FIXTURE` (hanya `include_str!("booklet.ps1")`) |
| `native-harness-rerun\` | **16/16 langkah, 6/6 pemeriksaan isolasi**; tes lib 82 lulus, 2 `#[ignore]`, 2 tes fixture privat disaring dengan klasifikasi `MISSING_FIXTURE` |
| `report-only-test-desktop.log` | `test:desktop` 10 tes: **5 lulus, 5 gagal** (kontrak menunjuk shell historis `app/next/src-tauri`, sedangkan shell kanonis `app/studio/src-tauri`; P1-08) |
| `npm-ci.log` | `npm ci` 361 paket, exit 0 |

Catatan: percobaan drill native pertama gagal karena rustc kehabisan memori
(`memory allocation ... failed`) saat mesin sibuk; ulangan dengan
`CARGO_BUILD_JOBS=1` lulus. Itu `ENVIRONMENT_LIMITATION`, bukan kesimpulan produk.

## Yang belum masuk pipeline wajib

- `test:r2` penuh: butuh browser (`EDGE_PATH`), PyMuPDF, dan fixture native
  (`p2-parity.json`); belum dijalankan pada attempt ini.
- E2E Chromium dan uji panel RAB.
- `installer/test-scenarios.ps1`: hanya pada VM uji terisolasi bertanda.
- Uji GUI Windows manual (DPI, dua monitor, dialog, installer) —
  [RELEASE-CHECKLIST.md](../RELEASE-CHECKLIST.md).

Semua kegagalan di atas harus diklasifikasikan (`PRODUCT_DEFECT`,
`INTEGRATION_DEFECT`, `REGRESSION`, `TEST_CONTRACT_DEFECT`,
`ENVIRONMENT_LIMITATION`, `MISSING_DEPENDENCY`, `MISSING_FIXTURE`,
`NATIVE_RUNTIME_LIMITATION`) dan tidak pernah dihitung lulus. Lihat
[STATUS-AUDIT.md](../STATUS-AUDIT.md) untuk P1-07/P1-08.
