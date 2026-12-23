# R3 — Aset, lisensi komponen dan keterbukaan kode

Status: **inventaris dan pemberitahuan pihak ketiga tersedia; hak akhir belum dapat disahkan tanpa pemilik berwenang.**

Dokumen ini memenuhi mandat R3 (MEGA-COOKING-4.0 bagian 07) sejauh yang dapat dibuktikan dari
checkout publik: mencatat pemilik, izin, bukti, kewajiban atribusi dan tindakan untuk lisensi
yang belum jelas. Pemeriksaan hak akhir dan keputusan lisensi produk tetap berada pada pemilik.

- Worktree: `E:\TITIK RANCANG\outputs\MC4-Control\worktrees\R3-b5faf2`
- Basis: `d7e8d3d7edc05c048c516429966e8d69ddd85527` (HEAD sebelum perubahan R3)
- Bukti eksekusi: `E:\TITIK RANCANG\outputs\MC4-Control\evidence\R3\R3-att3-b5faf2`

## 1. Hasil inventaris

Dibangkitkan oleh `node scripts/license/inventory.mjs --write` dari manifest dan lockfile
yang di-commit, target platform `x86_64-pc-windows-msvc`:

| Kategori | Jumlah | Sumber |
|---|---:|---|
| Komponen pihak ketiga (unik) | 380 | `docs/lisensi-inventaris.json` |
| Rust/cargo | 323 | 6 `Cargo.lock` + `cargo metadata` offline |
| npm | 55 | `app/next/package-lock.json`, closure dependensi runtime |
| Installer (non-Rust/npm) | 2 | WebView2, NSIS |
| Ekspresi lisensi berbeda | 35 | `THIRD-PARTY-NOTICES.md` |
| Komponen wajib atribusi | 378 | WebView2 proprietari diperiksa terpisah |
| Komponen perlu tindakan | 1 | WebView2 (istilah lisensi Microsoft) |
| Aset biner/gambar/font/DLL terlacak | 0 | `git ls-files` |
| Aset yang dirujuk tetapi tidak tersedia | 2 | ikon installer, `dm.woff2` |

Kelompok lisensi terbesar: `MIT OR Apache-2.0` (161), `MIT` (71), `Apache-2.0` (25),
`Apache-2.0 OR MIT` (25), `Unicode-3.0` (18), `LGPL-3.0-or-later` (10, semuanya binari
opsional `@img/sharp-libvips-*`), `MPL-2.0` (5), `ISC` (4), `BSD-3-Clause` (3).

## 2. Komponen yang perlu perhatian

| Komponen | Lisensi | Mengapa penting | Tindakan |
|---|---|---|---|
| Microsoft Edge WebView2 Runtime | Proprietary-Microsoft | Disematkan installer (bootstrapper online / offline). | Sertakan istilah lisensi Microsoft pada installer dan notices; pemilik menyetujui varian distribusi. |
| `@img/sharp-libvips-*` (10 paket) | LGPL-3.0-or-later | LGPL menuntut kemampuan relink dan penawaran sumber **bila didistribusikan**. | Tidak masuk bundel desktop terukur (lihat §4). Bila aplikasi web Next didistribusikan, penuhi kewajiban LGPL atau jangan sertakan. |
| `caniuse-lite` | CC-BY-4.0 | Atribusi wajib bila didistribusikan. | Tidak masuk bundel desktop; tetap tercatat di notices. |
| `cssparser`, `selectors`, `dtoa-short`, `option-ext` | MPL-2.0 | Copyleft tingkat berkas; modifikasi berkas MPL wajib dibuka. | Tidak dimodifikasi; sertakan teks MPL dan sumber saat rilis. |
| `epaint_default_fonts` | (MIT OR Apache-2.0) AND OFL-1.1 AND Ubuntu-font-1.0 | Font tertanam di UI Rust; OFL punya aturan nama font. | Sertakan teks OFL/Ubuntu dan jangan menjual font secara terpisah. |
| `encoding_rs` | (Apache-2.0 OR MIT) AND BSD-3-Clause | Campuran lisensi. | Teks lisensi ketiganya pada rilis. |
| `unicode-ident`, `icu_*`, `yoke`, dll. | Unicode-3.0 | Atribusi data Unicode. | Sertakan pemberitahuan Unicode. |

Tidak ada komponen dengan lisensi `UNKNOWN` pada manifest yang di-commit: semua 380 entri
punya ekspresi lisensi. `--check` akan menolak komponen berlisensi tidak jelas yang ditandai `OK`.
Lisensi proprietari/`LicenseRef-*` selalu ditandai `PERLU_TINDAKAN`.

## 3. Aset, katalog dan template

- **Font:** tidak ada berkas font terlacak dan tidak ada `@font-face`. CSS memakai font sistem
  (`Arial`, `Consolas`, `ui-monospace`) yang tidak didistribusikan. `app/studio/public/fonts/dm.woff2`
  dirujuk tes lama tetapi tidak ada di checkout publik; bila kelak disertakan, lisensi font wajib dicatat.
- **Gambar/ikon:** tidak ada PNG/JPG/SVG/ICO terlacak. Splash memakai gradasi CSS. `app/studio/src-tauri/icons/icon.ico`
  dirujuk konfigurasi Tauri/installer tetapi **tidak ada**; pemilik harus menyediakan ikon yang hak distribusinya jelas.
- **Katalog:** `app/next/src/data/master.ts`, `sample.ts`, `ahspUniversal.json` adalah data sintetis
  milik proyek ("bukan harga resmi"), bukan katalog harga aktual atau data pelanggan.
- **Template:** laporan dibangun dari kode (`app/next/src/domain/reports/*`, `app/src/reports/*`),
  bukan templat pihak ketiga.
- **DLL/biner:** tidak ada DLL terlacak. SQLite ikut terkompilasi lewat `rusqlite`/`libsqlite3-sys`
  (SQLite: public domain); kewajiban lisensi Rust di atas berlaku untuk biner hasil build.

## 4. Isi installer yang didistribusikan

Menurut `installer/README-INSTALLER.md` dan overlay Tauri:

- `tr_studio.exe` (GUI Tauri) dan sidecar `tr_estimator.exe`.
- Payload frontend `dist-desktop` hasil `npm run bundle:r2`.
- WebView2 bootstrapper (online) atau WebView2 offline installer, plus mekanisme NSIS.
- Ikon installer (belum tersedia) dan sertifikat tanda tangan (belum tersedia, keputusan pemilik).

Pengukuran isi bundel desktop dengan metafile esbuild pada commit ini menemukan hanya empat paket
npm yang benar-benar masuk payload: `lucide-react`, `react`, `react-dom`, `scheduler`. `next`
tidak ikut. Notices sengaja tetap memuat seluruh closure runtime (konservatif); ini tidak menyatakan
seluruhnya didistribusikan. LGPL `sharp-libvips` dan `caniuse-lite` **tidak** ada di payload desktop.

## 5. Keterbukaan kode dan pemisahan modul

- Repo publik memang bertujuan menyertakan simulasi saja. `README.md` menyatakan ikon biner, model,
  arsip, data aktual, berkas pelanggan, hasil pengujian privat, hasil build dan dependensi lokal
  tidak disertakan.
- Jalur privat/eksklusif yang teridentifikasi tidak terlacak di repo publik: `app/src/booklet.ps1`,
  `app/studio/public/fonts/dm.woff2`, `installer/out/`. Divalidasi otomatis oleh `--check`
  (`checkOpenness`).
- Alat penerbit lisensi dan modul eksklusif dipegang di lingkungan pemilik, bukan GitHub publik.
  Tidak ada pemindahan, penerbitan, atau perubahan visibilitas repo yang dilakukan worker ini.
- Kontrak integrasi diuji dengan fixture sintetis (`scripts/license/inventory.test.mjs`), termasuk
  simulasi komponen `LicenseRef-TR-Exclusive` dan konflik lisensi antar-lockfile.
- Kode dan aset desktop tetap dapat disalin/didekompilasi secara teknis. Perlindungan bergantung pada
  lisensi, kontrak, tanda tangan artefak dan kebijakan pemilik; tidak ada klaim proteksi teknis mutlak.

## 6. Kewajiban atribusi dan tindakan terbuka

1. **Teks lisensi lengkap dan baris hak cipta per komponen belum dibundel.** Notices saat ini memuat
   daftar komponen + ekspresi SPDX. Sebelum rilis, kumpulkan teks `LICENSE`, `NOTICE` dan copyright
   dari registry crates/npm untuk 378 komponen wajib atribusi, lalu masukkan ke paket installer.
2. **WebView2:** sertakan istilah lisensi Microsoft dan sumber resmi pada installer/about.
3. **Ikon produk:** belum ada ikon berhak distribusi; bundling installer belum bisa dibangun.
4. **Lisensi produk:** belum ada berkas `LICENSE`. Pemilihan lisensi (proprietari/komersial atau lainnya)
   adalah keputusan pemilik; worker tidak menetapkannya.
5. **Identitas produk:** `app/next/package.json` masih bernama `nextjs-postgresql-template`; versi
   `tr_estimator` 4.0.0 dan `tr_studio` 5.6.0 belum disatukan; nama "Titik Rancang Studio" vs
   "Titik Rancang Estimator 2027" belum diputuskan (beririsan dengan R8).
6. **Font `dm.woff2`:** bila disertakan pada rilis, lisensi font wajib dicatat.
7. **Teks lisensi MPL/OFL/Unicode/Apache NOTICE** wajib untuk biner Rust yang memuatnya.

## 7. Hambatan yang tersisa (tidak dapat ditutup di sini)

- **Hak akhir memerlukan pemilik berwenang** (mandat R3). Tidak ada persetujuan lisensi produk,
  ikon, katalog aktual, atau varian WebView2 dalam bukti ini.
- **Aset privat tidak tersedia** di checkout publik (`booklet.ps1`, `dm.woff2`, ikon, katalog aktual),
  sehingga inventaris aset hanya dapat memverifikasi apa yang benar-benar ada.
- **Installer bertanda tangan belum dibangun**, sehingga isi paket final belum dapat diaudit fisik.
- **LGPL/MPL/OFL/Unicode** memerlukan keputusan distribusi dan penyiapan teks lisensi sebelum rilis.
- `npm ci` di mesin ini berhasil (361 paket, 0 kerentanan), tetapi registry eksternal tidak diaudit ulang
  dalam tugas ini (`npm audit` bukan bagian bukti R3).

## 8. Bukti dan cara menjalankan ulang

```powershell
# gerbang cepat (tanpa cargo/npm install): hash sumber, aset, keterbukaan, notices, snapshot
node scripts/license/inventory.mjs --check

# suite kontrak sintetis + verifikasi snapshot nyata
node --test scripts/license/inventory.test.mjs

# bangkitkan ulang setelah manifest/lockfile berubah (perlu cargo offline)
node scripts/license/inventory.mjs --write
```

Berkas yang dipertahankan:

| Berkas | Isi |
|---|---|
| `docs/lisensi-inventaris.json` | Daftar komponen, sumber, hash lockfile, aset, keterbukaan, ringkasan |
| `THIRD-PARTY-NOTICES.md` | Pemberitahuan pihak ketiga yang dibangkitkan |
| `scripts/license/inventory.mjs` | Pembangkit, validator, dan gerbang `--check` |
| `scripts/license/inventory.test.mjs` | 14 tes kontrak (fixture sintetis + snapshot nyata) |
| `docs/LISENSI-R3.md` | Register ini |

Hasil eksekusi aktual (exit code dan log) dicatat pada `agent-result.json` di direktori bukti.
