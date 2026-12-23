# Lanjut tanpa mengulang audit

Gunakan cabang Arena saat ini, PR #1 ke `arena/estimator-op-handoff`; jangan merge. Checkpoint kode `ee8006d`. Baca [STATUS-AUDIT.md](STATUS-AUDIT.md) dan [HANDOFF.md](HANDOFF.md); bukti lengkap [TEST-RESULTS.md](TEST-RESULTS.md).

1. Jalur cetak: `app/next/src/panels/printDoc.ts`, `globals.css`, dan `tools/qa/e2e-panel.mjs` X15. Gunakan EDGE_PATH Chromium dan PyMuPDF; 790.000,00 benar, tetapi Navigator ikut tercetak. Uji tombol cetak dan Ctrl+P terpisah.
2. Paralel jika sumber daya cukup, desain transaksi revision-safe di `src/core/store.ts` dan `src/state/project.ts`: guard lama tidak atomik. Inventaris pemanggil `flush` sync termasuk Ctrl+S, autosave, impor, unload dan Tauri; jangan diam-diam menganggap Promise tersimpan. Pertahankan draf saat konflik.
3. `scheduleCoverage.ts` hanya menginventarisasi pekerjaan; lanjut pemetaan aktivitas independen, multi gedung, kalender dan Dokumen 29. Jangan buat durasi otomatis. Tetap uji 400k/100k/300k/25% dan 62,5%.
4. `volumeA12` evaluator biasa, `volumeP4` resolver referensi eksplisit; satukan revisi dan propagasi galat tanpa menghubungkan stub Rust. Audit round-trip slot A1 pada Windows dan versi lama sebelum rilis.
5. Jalankan gerbang `scripts/check-windows.ps1` pada Windows, lalu uji manual [RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md). Tidak ada native pass dari putaran ini.
