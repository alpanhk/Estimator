# Laporan keseluruhan audit — Titik Rancang Estimator

**Keputusan: belum layak dirilis untuk estimasi atau penawaran produksi.** Gunakan pratinjau hanya dengan data sintetis. Skor awal **41/100** adalah penilaian kesiapan rilis, bukan persentase fitur selesai; audit lanjutan memperluas bukti tetapi tidak menutup masalah prioritas tertinggi.

**Cakupan:** cabang `arena/feffce3f-titik-rancang-estimator`, audit hingga commit `aac304f`. Berkas proyek pengguna dan runtime Windows tidak diuji. Dokumen ini adalah daftar kerja untuk ditinjau; [AUDIT-RILIS.md](AUDIT-RILIS.md) memuat detail reproduksi, metode, dan batasan. Tanda centang diberikan hanya jika perbaikan *dan* verifikasinya selesai.

## 1. Penghambat rilis — perbaiki terlebih dahulu

| ID | Status | Masalah dan bukti | Syarat penutupan |
|---|---|---|---|
| P0-01 | ☐ Terbukti | **Memindahkan kolom mengubah volume.** Rumus A1 menghasilkan **37,15**, bukan **84,8**; juga gagal saat susunan preferensi diterapkan. | Geser kolom dan pulihkan preferensi tanpa mengubah sasaran A1/range; uji lintas baris, hide, undo, simpan-buka. |
| P0-02 | ☐ Terbukti | **Cache basi ikut laporan.** RAB **35**; dokumen volume, PDF dan XLSX mereproduksi **999**. | Satu revisi evaluasi untuk layar, dokumen, cadangan volume, PDF/XLSX; baca balik berkas, termasuk nol vs kosong. |
| P0-03 | ☐ Terbukti | **Siklus rumus tidak konsisten.** Siklus dua sel terlihat sah dari cache; diagnostik siklus lintas gedung tidak sepakat dengan resolver. | Tandai jalur siklus dan dependennya; jangan tampilkan cache sebagai angka sah. Uji siklus sel dan item lintas gedung. |
| P0-04 | ☐ Terbukti | **Dua tab dapat menimpa pekerjaan.** Tab A menyimpan dua pekerjaan; tab B yang tertinggal menyimpan satu; snapshot turun **2→1** tanpa peringatan. | Tolak atau selesaikan konflik revisi sebelum menimpa. Uji dua tab serentak, autosave, Ctrl+S, dan muat ulang. |
| P0-05 | ☐ Terbukti | **Kurva S dapat mencapai 100% meski pekerjaan bebas belum masuk.** RAB **Rp400.000**, tetapi PV akhir hanya **Rp100.000**. Tidak ada peringatan `tanpa-jadwal` jika masih ada bab lain yang terjadwal. | Inventaris semua pekerjaan; tampilkan nilai terjadwal/belum terjadwal dan alasannya. Dukung pekerjaan bebas tanpa AHSP/bab, jangan menebak durasi, cegah hitung ganda. |
| G0-01 | ☐ Belum terverifikasi | **Keselamatan data Windows.** Simpan atomik, Save As, gagal tulis, jurnal, pemulihan crash, dan buka ulang belum dibuktikan pada Windows. | Uji file sintetis di Windows nyata; kegagalan tidak mengubah berkas induk, pemulihan dan baca balik terverifikasi. |

## 2. Prioritas berikutnya

| ID | Status | Yang harus diperbaiki | Syarat penutupan |
|---|---|---|---|
| P1-01 | ☐ Terbukti | **Cakupan Kurva S tidak jelas.** Jadwal/Dokumen 29 mengikuti RAB aktif. Fixture dua gedung: minggu ke-2 **100%** untuk A, **50%** untuk B, dan **62,5%** di Kendali gabungan. Gedung tanpa jadwal tidak menambah PV dan perlu terlihat jelas. | Pilihan **RAB aktif / gedung / semua gedung**; cakupan dan pengecualian tampil di layar/ekspor. Uji penggantian sheet, tanggal mulai berbeda, gedung belum terjadwal dan nilai nol. |
| P1-02 | ☐ Terbukti | **PDF print-media halaman utama memuat antarmuka** (ribbon, Navigator, Properties, status). Verifikasi zlib lama juga salah melaporkan angka **Rp790.000,00** tidak ada; PyMuPDF menemukannya. | Uji Ctrl+P dan tombol cetak/popup terpisah. Parser PDF memeriksa angka, seluruh halaman, dan ketiadaan elemen UI. Tidak menyimpulkan jalur popup rusak tanpa tes. |
| P1-03 | ☐ Terbukti | **Impor gagal menghapus undo/redo.** Penulisan gagal karena kuota; proyek lama tetap sama, tetapi riwayat **1/1→0/0** walau pesan menyatakan tidak ada perubahan. | Rollback memulihkan riwayat dan keadaan sesi. Uji undo/redo setelah gagal impor, serta status cadangan yang jujur. |
| P1-04 | ☐ Kontrak gagal | **Pemetaan harga M01** berbeda nama; dua tes berhenti sebelum perlindungan override manual teruji. | Sepakati aturan ID/alias/satuan; uji impor sintetis, override, wilayah dan undo. Jangan melonggarkan validasi hanya demi tes. |
| P1-05 | ☐ Terbukti | **Aksesibilitas worksheet:** 4 aturan axe, 13 kemunculan lintas aturan. Struktur tab dan nilai ARIA bermasalah; beberapa label serta kontrol bersarang tidak sesuai. | Perbaiki role, relasi dan nama; ulangi axe, navigasi keyboard, fokus dialog, kontras dan uji pembaca layar. |
| P1-06 | ☐ Terbukti | **Dokumen 09 masih menampilkan `compute()`/`wiring A12` dan deskripsi usang.** | Gunakan bahasa pengguna; simpan istilah teknis di jejak audit, bukan laporan pelanggan. |
| P1-07 | ☐ Bukti kurang | **QA sulit direproduksi.** Ada runner browser yang mengunci jalur Windows; suite bercampur dengan arsip native dan katalog yang tidak tersedia. Dua tes `BUKTI` mengharuskan perilaku T2/T5 yang salah. | Suite sintetis wajib di CI, suite native wajib sebelum rilis, tes bukti historis tetap utuh dan dipisahkan setelah disepakati. Ukur shared HSD dan konflik dengan fixture mandiri. |
| P1-08 | ☐ Bukti kurang | **Paket desktop belum dapat direproduksi dari snapshot.** `bundle.active=false`, ikon deklaratif tidak tersedia, sebagian kontrak menunjuk shell historis, dan tooling Rust tidak tersedia dalam audit. | Tetapkan target Studio/Tauri yang kanonis; build bersih CLI/GUI, uji installer dan hash, periksa hak distribusi dan tanda tangan. |
| P2-01 | ☐ Kontrak uji tertinggal | **N6-A04** memakai skema 7 sebagai versi masa depan. Validator menolak skema 7 tanpa `multiRab`, tetapi dengan alasan berbeda. | Uji versi di atas maksimum yang didukung dan skema 7 tak lengkap sebagai dua skenario terpisah; jangan ubah proteksi untuk melewati tes. |

## 3. Yang sudah lulus — sesuai batas pengujian

| Area | Bukti |
|---|---|
| **T4 rekonsiliasi Multi-RAB** | Diperbaiki. IA-4 cocok **2,5** walau sheet lain aktif. P9 dari **32/38** menjadi **34/39** (33 tes asli + 1 regresi baru lulus); **5 gagal** masih terbuka. |
| **Analisis statis/domain** | TypeScript dan lint lulus pada audit dasar; domain **44/44**. Audit diperluas: **728/731** tes TypeScript non-R2 dan **63/63** tes komponen. Suite tumpang tindih; jangan dijumlahkan. |
| **Kurva S Kendali** | **21/21**, termasuk tiga tes yang mendokumentasikan gejala saat ini, **bukan bukti perbaikan Kurva S**. |
| **Chromium Linux** | Startup lulus, E2E katalog dengan IPC tiruan **20/21 cek**; satu cek PDF merah seperti dijelaskan di atas. Tambah pekerjaan, autosave, reload, simulasi kuota dan retry berhasil pada satu tab. Bukan penyimpanan berkas desktop. |
| **Benchmark sintetis** | 100.000 item: p95 operasi berbasis indeks **0,772 ms** vs **91,33 ms** tanpa indeks. Ini bukan pengukuran respons UI menyeluruh dan bukan hasil optimasi dari audit ini. |
| **Bundel web dan npm** | Bundel HTML/CSS/JS berhasil dibuat; `npm audit` melaporkan nol advisori saat diperiksa. Bukan audit keamanan seluruh aplikasi atau dependensi Rust. |

## 4. Urutan kerja dan cara memeriksa hasil

1. **Kunci integritas angka (Q1).** Tutup P0-01–03 dan pertahankan regresi T4. Periksa rumus Indonesia, range, nol/kosong, unit dan pembulatan; verifikasi angka pada PDF/XLSX, bukan hanya keberadaan berkas.
2. **Cegah data tertimpa dan jadwal kurang cakupan.** Tutup P0-04–05 dan P1-01/P1-03. Demonstrasikan dua tab dengan konflik yang terlihat, dua gedung dengan tanggal mulai berbeda, serta pekerjaan bebas yang terjadwal atau ditandai belum terjadwal secara eksplisit.
3. **Perbaiki pengalaman dan dokumen.** Tutup P1-02/04/05/06. Audit kembali keyboard/fokus, Multi-RAB, shared HSD, harga manual, dan dokumen volume standar 12 kolom serta format kustom.
4. **Validasi proyek besar dan penyimpanan.** Catat p95 edit/pindah sheet, waktu ekspor dan memori. Uji skema 6/7/8, penolakan versi asing, Save As, jurnal, gagal tulis, pemulihan dan buka ulang.
5. **Tutup gerbang rilis.** CI lulus dari checkout bersih; bandingkan TS/Rust dan ekspor fisik; uji Windows/WebView2, DPI, detach/reattach, monitor kedua, dan installer. Verifikasi aksesibilitas, lisensi aset, privasi lintas fitur, dan petunjuk pemulihan.

**Estimasi awal roadmap Q1–Q10: 26–42 hari kerja untuk satu pengembang**, belum memasukkan pengukuran ulang cakupan perbaikan konflik antar-tab dan Kurva S, serta di luar waktu tunggu lingkungan Windows dan review. Ini **bukan** komitmen tanggal rilis. Perbarui estimasi setelah kontrak konflik dan cakupan jadwal disepakati. Perbaikan dan pengujian sintetis tidak perlu menunggu harga aktual.

### Perintah uji yang bisa diulang

```sh
cd app/next
npm ci
npm run typecheck
npm run lint
npm run test:domain
npm run test:desktop
npm run test:r2
node tests/run-report-group.mjs tests/multiO/7-kendali.test.ts
npm run bundle:desktop
cd ../..
node P9/run.mjs
```

Suite desktop/R2 diketahui belum hijau pada snapshot ini. Rincian Chromium, fixture, dan pembacaan PDF ada di [AUDIT-RILIS.md](AUDIT-RILIS.md). Selama P0 terbuka, gunakan **satu tab per profil browser**, ekspor cadangan sebelum impor/perubahan besar, dan jangan jadikan angka Kurva S atau ekspor sebagai dasar penawaran tanpa verifikasi independen.
