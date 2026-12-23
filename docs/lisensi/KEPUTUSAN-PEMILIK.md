# Keputusan Lisensi yang Menunggu Pemilik (R2)

> Worker tidak menetapkan kebijakan komersial. Selama keputusan belum ada, implementasi
> memakai **default aman**: trial 14 hari, lisensi lifetime, tanpa pembatasan fitur baru,
> tanpa data perangkat, tanpa kunci uji di aplikasi distribusi. Dokumen ini mengajukan
> keputusan secara terpadu, bukan menetapkannya.

| ID | Keputusan | Pilihan yang diajukan | Default aman sekarang | Pemutus |
|---|---|---|---|---|
| **K1** | Pemegang kunci privat penerbit | (a) pemilik menyimpan di perangkat terpisah; (b) petugas rilis terpercaya; (c) HSM/layanan tanda tangan berbayar | Tidak ada kunci privat di repo/paket; penerbitan ditahan | Pemilik |
| **K2** | Jumlah perangkat per lisensi | (a) 1 perangkat; (b) 2; (c) 3; (d) tanpa batas per organisasi; (e) per-user | Payload mendukung `seats`, tetapi aplikasi offline belum dapat menegakkannya; tidak ada pembatasan implementasi | Pemilik |
| **K3** | Perpindahan lisensi ke perangkat baru | (a) impor ulang bebas (kepercayaan); (b) deaktivasi berkas + aktivasi; (c) kebijakan dukungan manual; (d) kunci ke perangkat | Berkas lisensi dapat diimpor ulang; tidak ada penguncian perangkat | Pemilik |
| **K4** | Cakupan pembaruan lisensi lifetime | (a) semua versi selamanya; (b) mayor tertentu; (c) 12 bulan pembaruan lalu tetap berjalan | Payload tidak membatasi versi; aplikasi menerima semua | Pemilik |
| **K5** | Hak setelah trial berakhir | (a) status saja (sekarang); (b) blok edit baru, proyek tetap dapat dibuka/ekspor; (c) blok semua kecuali ekspor; (d) read-only | **Tidak ada pembatasan baru**; hanya status/panel. Data tidak pernah dikunci | Pemutus: Pemilik |
| **K6** | Panjang trial resmi | (a) 14 hari (sekarang); (b) 7; (c) 30; (d) hari kalender vs 24 jam | 14 × 24 jam penuh | Pemilik |
| **K7** | Lokasi alat penerbit internal | (a) repo privat terpisah; (b) paket privat; (c) mesin penerbit saja | Alat tidak di-commit; contoh ada di area bukti privat, bukan repo | Pemilik |
| **K8** | Ekstensi & penamaan berkas lisensi | (a) `*.trlic.json` (sekarang); (b) `*.lic`; (c) nama lain | `*.trlic.json` agar dapat dibaca dialog JSON yang ada | Pemilik |
| **K9** | Kunci demo/uji di build distribusi | (a) tidak pernah (sekarang); (b) khusus build demo; (c) tidak ada build demo | Tidak ada kunci uji tertanam | Pemilik |
| **K10** | Pengikatan perangkat / sidik jari | (a) tanpa data perangkat (sekarang); (b) hash perangkat anonim; (c) TPM | Tanpa data perangkat | Pemilik + penasihat privasi |
| **K11** | Retensi & dukungan data lisensi | (a) lokal saja (sekarang); (b) sinkronisasi aktivasi; (c) portal dukungan | Lokal saja; tidak ada telemetri | Pemilik |
| **K12** | Teks EULA/hak pelanggan | (a) proprietary EULA; (b) open source; (c) source-available | Semua hak ditahan sampai pernyataan tertulis | Pemilik + penasihat hukum |

## Catatan

- **K5** adalah satu-satunya keputusan yang langsung mengubah perilaku produk: saat ini
  aplikasi menampilkan status dan pemandu, tanpa memblokir pekerjaan. Menegakkan pembatasan
  tanpa keputusan pemilik akan melanggar mandat “jangan menetapkan kebijakan komersial diam-diam”.
- **K2/K3/K10** saling terkait: penegakan jumlah perangkat offline yang jujur umumnya
  membutuhkan pengikatan perangkat, yang menimbulkan keputusan privasi.
- Lisensi lifetime pada implementasi ini **tidak kedaluwarsa oleh waktu**, tetapi dapat
  ditolak bila produk/jenisnya tidak didukung versi aplikasi yang lebih baru (K4).
- Setiap persetujuan sebaiknya menyebut ID keputusan, kebijakan, dan bila relevan hash
  berkas/kunci yang disetujui agar tidak dapat disalahartikan.
