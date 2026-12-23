# Protokol beta tertutup

Status: **persiapan**. Dokumen ini menyiapkan beta manusia untuk Titik Rancang
Estimator 2027. Dokumen ini bukan kelulusan produk dan tidak memberi PASS produk.
Beta manusia wajib dilakukan oleh penguji yang berwenang setelah pemilik memberi
persetujuan nyata; uji otomatis boleh mempersiapkan beta, tetapi tidak menggantikan penerimaan manusia.

Mandat: MC4 `BETA_PLAN` (QA), turunan R9 "Beta tertutup dan penerimaan profesi"
pada `MEGA-COOKING-4.0.txt`. Referensi produk: `docs/panduan/`, `RELEASE-CHECKLIST.md`,
`STATUS-AUDIT.md`, `TEST-RESULTS.md` pada commit kandidat.

## 1. Tujuan dan batas

Beta tertutup menjawab pertanyaan: *dapatkah pengguna terlatih menyelesaikan alur
kerja nyata dari proyek kosong sampai dokumen cetak dan buka ulang, pada build
kandidat yang dibekukan, tanpa kehilangan data?*

Beta **tidak** membuktikan:

- paritas nilai dengan AHSP/harga resmi (fixture memakai data simulasi),
- kelayakan komersial, hak aset, atau legalitas distribusi,
- performa di luar lingkungan yang dicatat,
- bahwa temuan yang belum diuji tidak ada.

Semua hasil beta adalah masukan bagi keputusan pemilik, bukan keputusan itu
sendiri.

## 2. Peran dan kewenangan

| Peran | Kewenangan |
|---|---|
| Pemilik produk | Satu-satunya yang boleh menyetujui dimulainya beta, menetapkan lingkup, dan menutup beta. |
| Koordinator beta | Menyiapkan kandidat, lingkungan, proyek sintetis, jadwal, dan menerima catatan hasil. Tidak boleh menyetujui kandidatnya sendiri. |
| Penguji | Menjalankan tugas sesuai protokol, mencatat hasil apa adanya, tidak memperbaiki kode saat sesi. |
| QA independen | Memeriksa kelengkapan catatan, konsistensi hash, dan klasifikasi temuan. Tidak boleh menguji dirinya sendiri sebagai satu-satunya penguji. |

Aturan pemisahan: pembuat perubahan tidak boleh menjadi satu-satunya pemeriksa
hasilnya. Bila hanya satu orang tersedia, hasil ditandai "belum ada pengakuan
independen".

## 3. Kandidat yang boleh diuji

Satu kandidat didefinisikan oleh **seluruh** identitas berikut, dan seluruhnya
harus sama pada setiap catatan hasil:

- versi aplikasi (dari `app/studio/src-tauri/tauri.conf.json` pada commit kandidat),
- commit sumber `(40 karakter hex)`,
- `buildId` (label build installer),
- SHA-256 berkas installer.

Identitas diisi pada [KANDIDAT-BETA.md](KANDIDAT-BETA.md). Selama salah satu
medan "BELUM-DIISI", beta **tidak boleh** dimulai.

Gerbang persetujuan ([PERSETUJUAN-BETA.md](PERSETUJUAN-BETA.md),
[forms/persetujuan.schema.json](forms/persetujuan.schema.json)):

1. Persetujuan harus berasal dari pemilik yang berwenang, di luar paket ini, dan
   menyebut hash kandidat di atas.
2. Berkas yang ditulis worker, contoh di repositori, atau pernyataan tanpa tanda
   tangan **tidak sah** walaupun statusnya bertulis "DISETUJUI".
3. Persetujuan untuk hash lain tidak berlaku untuk kandidat ini.
4. Bila kandidat berubah (satu commit, satu build, satu byte installer berbeda),
   persetujuan lama gugur dan harus diperbarui.

## 4. Prasyarat lingkungan

Minimal satu sesi harus memenuhi:

- Windows yang didukung sesuai keputusan pemilik (versi dan arsitektur dicatat),
- akun pengguna standar (bukan administrator harian), WebView2 tersedia atau
  ketiadaannya diuji terpisah,
- installer kandidat yang telah diverifikasi hash-nya,
- layar 1 dan sesi layar 2 (multi-monitor), DPI berbeda bila tersedia,
- koneksi internet boleh dicabut untuk skenario offline,
- ruang disk cukup dan cadangan data penguji sudah dibuat.

Simpan proyek penguji nyata hanya bila izin dan caranya jelas; selain itu gunakan
proyek sintetis pada [PROYEK-SINTETIS.md](PROYEK-SINTETIS.md).

## 5. Perlindungan data

- Jangan mengunggah proyek pengguna ke mana pun tanpa izin tertulis.
- Jangan menghubungi pihak luar atas nama proyek.
- Catatan hasil memakai identitas semu penguji (mis. `BETA-01`), bukan data
  pribadi.
- Diagnostik yang diekspor harus tersaring: tanpa isi proyek, identitas
  pelanggan, atau kunci lisensi.
- Proyek sintetis ditandai `[SINTETIS]` pada nama dan pemiliknya; jangan
  mengganti penanda itu.

## 6. Proyek sintetis

Empat proyek pada `docs/beta/fixtures/` (lihat [PROYEK-SINTETIS.md](PROYEK-SINTETIS.md)):

| Skenario | Berkas | Isi |
|---|---|---|
| S1 | `B01-gedung-tunggal.json` | Gedung kantor dua lantai: AHSP, harga langsung, rincian volume, jadwal, catatan |
| S2 | `B02-multi-gedung-struktur-arsitektur-mep.json` | Dua lokasi, dua gedung, enam RAB (struktur/arsitektur/MEP per gedung) |
| S3 | `B03-harga-langsung.json` | Pekerjaan tanpa AHSP, `[NONPPN]`, rumus harga, baris pengurang |
| S4 | `B04-proyek-besar.json` | 750 pekerjaan untuk mengukur waktu input, pindah sheet, dan ekspor |

Impor melalui menu impor proyek aplikasi. Jangan mengedit fixture saat sesi;
bila ada masalah, catat dan laporkan, jangan diperbaiki diam-diam.

## 7. Skenario dan tugas

Setiap tugas dicatat dengan status `LULUS`, `GAGAL`, `TERHAMBAT`, atau
`TIDAK-DIJALANKAN`, waktu mulai/selesai, dan bukti.

### S1 - Gedung tunggal (B01)

| ID | Tugas | Hasil yang diharapkan |
|---|---|---|
| S1-T1 | Impor B01, buka proyek | Nama `[SINTETIS]` terlihat; tidak ada peringatan yang tidak dipahami penguji |
| S1-T2 | Periksa satu pekerjaan AHSP dan satu harga langsung | Nilai satuan dan total konsisten dengan panel harga; tidak berubah setelah pindah sheet dan kembali |
| S1-T3 | Ubah satu dimensi rincian volume, lalu undo | Volume kembali ke nilai semula; tidak ada sisa perubahan |
| S1-T4 | Tambah satu baris volume dan satu parameter | Baris baru dihitung; parameter tampil pada tabel |
| S1-T5 | Ekspor PDF dan XLSX Dokumen 08/09 | Angka pada berkas terbaca ulang sama dengan layar; semua halaman ada |
| S1-T6 | Simpan, tutup aplikasi, buka ulang | Seluruh pekerjaan, jadwal, dan catatan kembali; hash berkas proyek setelah simpan konsisten |
| S1-T7 | Save As ke lokasi lain, lalu ubah proyek asal | Salinan dan asal tidak saling menimpa |

### S2 - Multi-gedung struktur/arsitektur/MEP (B02)

| ID | Tugas | Hasil yang diharapkan |
|---|---|---|
| S2-T1 | Impor B02, buka Navigator | Dua lokasi, dua gedung, enam RAB tersedia; sheet aktif `Struktur` gedung A |
| S2-T2 | Pindah antar enam RAB | Judul dan isi sesuai node; tidak ada pekerjaan dari sheet lain bocor |
| S2-T3 | Ubah harga bersama pada satu sumber daya di dua RAB | Kedua sheet memakai perubahan yang sama; tidak ada duplikasi harga |
| S2-T2b | Edit dua sheet bergantian lalu undo | Undo hanya membatalkan perubahan terakhir sheet aktif |
| S2-T4 | Ekspor dari sheet MEP gedung B | Isi laporan milik sheet itu, bukan sheet aktif sebelumnya |
| S2-T5 | Tutup tanpa simpan setelah beberapa edit, lalu buka draf | Draf atau konfirmasi muncul; tidak ada perubahan hilang diam-diam |

### S3 - Harga langsung (B03)

| ID | Tugas | Hasil yang diharapkan |
|---|---|---|
| S3-T1 | Impor B03 | Semua pekerjaan memiliki harga langsung; tidak ada kode AHSP |
| S3-T2 | Periksa pekerjaan `[NONPPN]` | Dikeluarkan dari dasar PPN sesuai aturan, tidak diubah diam-diam |
| S3-T3 | Periksa item dengan rumus harga dan baris pengurang | Hasil sama dengan hitungan manual penguji (catat hitungannya) |
| S3-T4 | Ekspor XLSX lalu baca ulang | Total sama dengan layar |

### S4 - Proyek besar (B04)

| ID | Tugas | Hasil yang diharapkan |
|---|---|---|
| S4-T1 | Impor B04, catat waktu impor | Waktu dicatat; aplikasi tetap responsif |
| S4-T2 | Gulir dan buka satu BAB, catat waktu | Tidak ada macet atau data hilang |
| S4-T3 | Pindah sheet dan hitung ulang, catat waktu | Selesai dalam anggaran yang dicatat sebelum tes |
| S4-T4 | Ekspor XLSX dan PDF, catat waktu dan ukuran | Berkas lengkap; angka terbaca ulang sama |
| S4-T5 | Simpan dan buka ulang | Jumlah pekerjaan dan total sama |

Anggaran waktu harus dicatat **sebelum** tes. Jangan mengubah anggaran setelah
melihat hasil.

## 8. Prosedur sesi

1. Verifikasi hash installer terhadap [KANDIDAT-BETA.md](KANDIDAT-BETA.md) dan
   pastikan persetujuan sah ada.
2. Pasang installer pada lingkungan yang dicatat. Jangan gunakan build lain.
3. Buat cadangan data penguji.
4. Isi kepala sesi pada [FORMULIR-HASIL-BETA.md](FORMULIR-HASIL-BETA.md)
   (JSON atau CSV): penguji, waktu, kandidat, lingkungan.
5. Jalankan skenario berurutan. Catat waktu bila diminta.
6. Setiap temuan dicatat dengan langkah reproduksi dan bukti; temuan kritis
   menghentikan tugas itu.
7. Ekspor bukti (tangkapan layar dari build yang disebut, PDF/XLSX, proyek hasil
   buka ulang) dan beri nama yang jelas.
8. Tutup sesi dengan ringkasan; `keputusanPemilik` tetap `BELUM-DIPUTUSKAN`
   sampai pemilik mengisinya.
9. Koordinator memeriksa kelengkapan catatan dalam 1 hari kerja.

## 9. Bukti yang dikumpulkan

- Catatan hasil sesi (JSON sesuai
  [forms/hasil-beta.schema.json](forms/hasil-beta.schema.json) dan/atau CSV).
- Tangkapan layar yang jelas milik build yang disebut (bukan build lain).
- Hasil ekspor PDF/XLSX beserta hash bila memungkinkan.
- Berkas proyek setelah simpan/buka ulang beserta hash.
- Catatan kesalahan: pesan persis, langkah reproduksi, waktu, perkiraan dampak.
- Untuk temuan yang diperbaiki: bukti konfirmasi ulang pada build yang sama
  atau build lanjutan yang disebut.

Bukti disimpan di direktori bukti tugas, bukan di repositori produk. Jangan
menyimpan proyek penguji nyata di repositori.

## 10. Klasifikasi temuan dan aturan berhenti

| Tingkat | Definisi | Tindakan |
|---|---|---|
| KRITIS | Kehilangan/kerusakan data, crash saat simpan, angka salah tanpa peringatan pada dokumen resmi, kebocoran data. | Hentikan skenario, catat, jangan lanjutkan tugas yang sama. |
| TINGGI | Hasil salah yang terlihat pengguna, blokir alur utama, kegagalan buka ulang. | Selesaikan tugas lain yang aman; laporkan segera. |
| SEDANG | Kesalahan tampilan/istilah, alur tertahan tetapi ada jalan lain. | Catat; lanjutkan. |
| RENDAH | Kosmetik, saran perbaikan. | Catat; lanjutkan. |

Aturan berhenti tambahan: bila proyek penguji berisiko rusak, hentikan seluruh
sesi dan selamatkan salinan. Bila kandidat berubah di tengah beta, hentikan dan
mulai sesi baru dengan hash baru.

## 11. Kriteria keluar beta

Beta boleh ditutup hanya bila seluruh syarat ini terpenuhi dan dicatat:

- Semua skenario S1-S4 dijalankan minimal sekali pada kandidat yang sama oleh
  penguji yang sah, kecuali yang dinyatakan `TERHAMBAT` dengan alasan yang
  diterima pemilik.
- Tidak ada temuan KRITIS terbuka; temuan TINGGI yang tersisa diputuskan pemilik.
- Bukti simpan/buka ulang dan ekspor/baca ulang tersedia untuk setiap skenario.
- Hash kandidat pada semua catatan hasil sama dengan installer yang diuji.
- Pemilik menulis keputusan akhir (`DITERIMA`, `DITOLAK`, atau `DITARIK`) pada
  catatan hasil; penguji tidak menulis keputusan itu.
- Catatan beta diserahkan ke pemilik beserta ringkasan temuan.

Kriteria ini tidak mengubah `RELEASE-CHECKLIST.md` atau rubrik S01-S20; skor rilis
tetap dinilai terpisah.

## 12. Berkas terkait

- [README.md](README.md) - indeks paket
- [KANDIDAT-BETA.md](KANDIDAT-BETA.md) - identitas kandidat
- [PERSETUJUAN-BETA.md](PERSETUJUAN-BETA.md) - aturan persetujuan
- [FORMULIR-HASIL-BETA.md](FORMULIR-HASIL-BETA.md) - formulir hasil
- [PROYEK-SINTETIS.md](PROYEK-SINTETIS.md) - proyek sintetis
- [MANIFEST.json](MANIFEST.json) - hash artefak paket
- `tools/check-beta-pack.mjs` - pemeriksa paket

## 13. Yang tidak boleh diklaim

- Jangan menyatakan beta sudah dilakukan sebelum ada catatan penguji manusia
  yang lengkap.
- Jangan menyatakan produk PASS atau siap rilis dari paket persiapan ini.
- Jangan menyatakan Windows, installer, atau hak aset terverifikasi bila belum.
- Jangan menyalin status `LULUS` satu tugas menjadi kelulusan skenario lain.
