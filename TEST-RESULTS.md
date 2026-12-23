# Hasil tes checkpoint ee8006d

- Sebelum perubahan, P9 mentah 37/41. Sesudah: `node P9/run.mjs` **41/41** penerimaan (36 skenario asli penerimaan + 5 tambahan sejak basis; dua bukti historis terpisah). `--include-historical` **41/43**, dua kegagalan yang sengaja mendokumentasikan perilaku lama. Pada arsip `aac304f`, runner mode `--historical` pada berkas T2/T5 **2/2** dengan assertion asli.
- `npm run typecheck`, `npm run lint`, `npm run bundle:r2`, `npm run bundle:desktop` berhasil. `test:domain` 44/44; tes TS `tests/volumeP*` 212/212; Kendali 22/22 dan kontrak UI 1/1; N6 31/31; `p2-e-1` 4/4. Suite tumpang tindih, jangan dijumlahkan.
- Chromium Linux, IPC sintetis, `EDGE_PATH=<exe> node tests/run-report-group.mjs tests/r2/qa-e2e.test.ts`: 20/21 cek. X15 gagal; PyMuPDF satu halaman menemukan 790.000,00 **dan Navigator**. Verifikator angka salah negatif, kebocoran tampilan nyata. Axe setelah patch: 3 aturan/11 kemunculan. Reload, kuota, retry Chromium tetap lulus pada skenario sebelumnya.
- `test:desktop` 5/10: lima kontrak historis meminta `app/next/src-tauri`. `test:r2` berhenti `qa-p04` karena `p2-parity.json` tidak tersedia. Klasifikasi: shell/fixture historis dan runtime native, bukan hasil negatif build Windows. Seluruh tes profesional Q10 belum lulus.

## Checkpoint cetak dan Kurva S

- E2E Chromium `EDGE_PATH=<browser> PYTHONPATH=<direktori PyMuPDF> node tests/run-report-group.mjs tests/r2/qa-e2e.test.ts`: **23/23 cek**. PDF native-media 1 halaman, stress 5 halaman, tombol 1 halaman: angka Rp790.000,00 ada dan tidak ada penanda UI/halaman kosong. Dialog OS digantikan stub untuk tes tombol; tidak membuktikan Windows.
- Saat dijalankan serentak dengan build berat, sebuah percobaan mengulang sebelum snapshot katalog terakhir benar-benar tersimpan dan gagal dari X13. Runner kini menunggu nilai harga dan revisi pada snapshot tersimpan sebelum reload dan tetap gagal bila prasyarat tidak tercapai; rerun terisolasi 23/23. Ini tidak menutup konkurensi penyimpanan.
- `print-l6-a15` 15/15, Kendali 23/23, G4 14/14, P9 41/41. Typecheck dan kedua bundel berhasil. Tes native masih belum dijalankan.

## Cakupan gedung Dokumen 29

Kendali **25/25**, termasuk gedung aktif/terpilih, pergantian sheet aktif, referensi cakupan hilang, dan pembacaan kembali OOXML dengan pembaca independen. Kasus gedung B mulai 12 Januari dibanding A 5 Januari, B sendiri 50% pada minggu ke-2. G4 14/14, Kendali UI 1/1, P9 41/41 pada putaran integrasi. Typecheck dan kedua bundel lulus pada implementasi akhir. Tidak ada klaim PDF Dokumen 29, E2E UI cakupan, atau Windows pada putaran ini.

## Attempt P1-07-att4-60b9de (HEAD c73601a)

- Reproduktif: `npm ci` 361 paket dari lockfile; `node P9/run.mjs` **70/70** (exit 0); `scripts/run-ci.ps1 -Mode fast -SkipInstall` **8/8 langkah exit 0** (typecheck, lint, domain 44/44, lisensi, P9, bundle:r2, bundle:desktop, hash); `report-fixture/run.mjs` **15/15**.
- Bukti historis: `--include-historical` 72 tes, 70 lulus, **2 gagal** persis dua `BUKTI` lama T2/T5 (`--historical` juga exit 1 dengan dua kegagalan itu). Nama dan assertion tidak diubah sejak `aac304f`.
- Traceability: 39/39 nama skenario P9 asli dari `aac304f` masih ada di HEAD (72 tes). Perubahan `P9/` sejak `aac304f` tidak menghapus assertion: berkas tes hanya bertambah, dua baris `run.mjs` diganti untuk mode historis.
- Pemisahan fixture privat: `qa-p04` 8 lulus + 1 skip `MISSING_FIXTURE` (QA-F8b); `p2-qa-shell` 3 skip `MISSING_FIXTURE`. Assertion tetap utuh bila arsip `koordinasi/` tersedia.
- Masih merah terklasifikasi: `test:desktop` exit 1, 5/10 - lima kontrak menunjuk shell historis `app/next/src-tauri` (P1-08).

## Checkpoint P1-02: isolasi cetak dan ekspor dokumen

- E2E Chromium `node tools/qa/e2e-panel.mjs`: **25/25 cek**. X15 print-media 1 halaman, X15b stress 4 halaman, X15c tombol 1 halaman, X15d ekspor PDF 1 halaman, X15e ekspor Excel. Semua PDF dibaca PyMuPDF: Rp790.000,00 ada, tanpa halaman kosong, tanpa penanda UI, dan tanpa satu pun baris di luar teks `.paper` asli.
- `node --test tests/print-l6-a15.test.mjs`: **19/19**. Termasuk A15-P6 (PDF offline dibaca ulang pembaca independen: semua halaman, Rp790.000,00, tanpa penanda UI), A15-P7 (glyph di luar WinAnsi dipetakan, bukan `?`), A15-X1/X2 (XLSX dibaca ulang: semua sheet, 790.000, formula cocok, tanpa chrome).
- `export-print-l96` 11/11; Dokumen60 XLSX 3/3; Multi O6 PDF 5/5; typecheck dan lint lulus.
- Batas: dialog cetak native Windows/WebView2 dan Excel asli belum diuji; bukti Chromium memakai Edge headless dan fixture IPC sintetis.
