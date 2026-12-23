# Roadmap penyelesaian

## Q1 • Dahulukan enam kegagalan P9

Reproduksi dengan node P9/run.mjs. Baca P9/tests dan P9/support. Sumber domain berada di app/next/src/domain. Telusuri volumeP1, volumeP3, volumeP4, volumeP7, volumeP8, volumeP9 dan volumeA12 sesuai jalur gejala. Pertahankan kontrak lama dan tes asli.

1. T1 tinggi, dua tes. Memindahkan kolom langsung atau memulihkan preferensi lewat applyPrefsToTable menggeser rujukan A1 antarbaris. Pertahankan identitas kolom dan arti referensi, hasil harus tetap 84,8. Uji simpan ulang, hide, undo dan urutan berbeda.
2. T5 tinggi, satu tes. Dokumen menampilkan cache 999 ketika perhitungan mutakhir 35. RAB, backup volume, PDF dan XLSX harus memakai nilai dari revisi yang sama. Verifikasi angka dalam berkas hasil.
3. T2 satu tes. Siklus A1=B1 dan B1=A1 wajib memunculkan kesalahan yang jelas, tanpa mengembalikan cache.
4. T3 satu tes. refIssues dan resolver wajib sepakat untuk siklus lintas gedung melalui node pekerjaan.
5. T4 satu tes. reconcileWithRab harus menggunakan lembar sumber yang tepat, contoh IA-4 bernilai 2,5 dan bukan 1.

Target minimal 38/38, tambahkan regresi baru tanpa menghapus, melemahkan atau melewati tes. Periksa input angka Indonesia, fungsi, rentang, nol vs kosong, unit, pembulatan dan kesetaraan TS dengan Rust. Rumus adalah data. Jangan gunakan eval.

## Q2–Q10 • Urutan setelah perbaikan integritas data

| Fase | Pekerjaan dan syarat lulus |
|---|---|
| Q2 | Pertahankan ribbon dan worksheet. Uji Enter, Tab, fokus, formula bebas, tambah parameter, kolom pilihan, hide, reorder, undo dan preset opsional. |
| Q3 | Multi-RAB per lokasi, gedung dan sheet. Uji edit dua lembar, sinkronisasi, rollback, tutup-buka, konflik dan perubahan harga bersama tanpa duplikasi. |
| Q4 | Navigator dan Database dapat dilipat. Verifikasi split, jendela native, detach, reattach, DPI, monitor kedua dilepas dan pemulihan tata letak pada Windows. |
| Q5 | Gunakan ID dan kode AHSP/HSD yang ada. Pekerjaan bebas tanpa AHSP tetap valid. Uji impor sintetis, wilayah, satuan, dampak harga, override manual dan undo. Jangan menunggu validasi harga aktual. |
| Q6 | Rekonsiliasi tabel volume dan RAB. Uji 12 × 3,5 − 2,1 − 3,6 = 36,3 m², ubah 2,1 ke 2,4 menjadi 36,0 m². Menyembunyikan kolom tidak membuang data. |
| Q7 | Dokumen 08/09, PDF dan Excel. Standar memuat NO, URAIAN PEKERJAAN, KET, PJG, LBR, TINGGI, LUAS/ISI, JML, KOEFISIEN, ISI, VOLUME, SAT. Format kustom dapat memilih kolom parameter. Pertahankan identitas, hasil dan satuan. Periksa subtotal, sumber rumus dan halaman. |
| Q8 | Ukur waktu input, pindah sheet dan ekspor pada proyek sintetis besar. Bandingkan sebelum/sesudah dan periksa akurasi. |
| Q9 | Periksa migrasi lama, skema 6/7/8, simpan atomik, Save As, jurnal, gagal tulis, pemulihan dan buka ulang. Tolak versi tak didukung tanpa merusak berkas. |
| Q10 | Selesaikan regresi O dan P, uji desktop nyata, build CLI dan GUI, hash, instalasi, input manual lintas gedung sampai cetak. Gunakan proyek sintetis di Arena. Pemilik memverifikasi data asli secara lokal. Dokumentasikan yang tertahan dan minta review. |

Jangan klaim uji native dari simulasi web. Jangan mengganti aset produksi dengan simulasi ketika mengintegrasikan kembali. Setiap perbaikan yang memengaruhi data wajib diuji ulang pada versi lengkap sebelum rilis.

## Checkpoint implementasi dan gerbang tersisa

Status kini di [STATUS-AUDIT.md](STATUS-AUDIT.md) dan [SWARM-STATUS.md](SWARM-STATUS.md). P9 penerimaan 41/41; bukti historis dua tes dipertahankan terpisah. Ini bukan penyelesaian seluruh Q1–Q10; lanjutkan [CONTINUE.md](CONTINUE.md), dan jangan rilis sebelum [RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md) dibuktikan.
