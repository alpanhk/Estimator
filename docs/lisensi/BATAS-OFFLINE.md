# Batas jaminan waktu lisensi offline (R2)

Dokumen ini menyatakan apa yang **dijamin** dan apa yang **tidak** dapat dijamin oleh
pemeriksaan lisensi di perangkat tanpa jaringan. Tidak ada klaim yang lebih kuat dari bukti.

## Yang dijamin oleh implementasi

1. **Tanda tangan**: berkas lisensi hanya dianggap sah bila tanda tangan Ed25519 cocok dengan
   kunci publik yang dibundel, produk cocok, dan jenisnya didukung. Payload yang diubah,
   kunci asing, produk lain, dan berkas rusak ditolak tanpa mengubah status sebelumnya.
2. **Trial 14 hari tanpa perpanjangan lewat jam mundur**: sisa waktu dihitung dari
   `max(jam sekarang, waktu tertinggi yang pernah tercatat)`. Memundurkan jam tidak menambah
   sisa hari; selisih di luar 1 jam dilaporkan sebagai anomali.
3. **Batas 24 jam penuh**: tepat pada 14 × 24 jam trial berakhir; sesaat sebelumnya masih aktif.
4. **Restart/update**: rekaman tersimpan di perangkat dan bertahan saat aplikasi ditutup,
   dibuka kembali, atau diperbarui.
5. **Pemulihan**: satu salinan rusak dipulihkan dari cadangan; kedua salinan rusak tidak
   memulai trial baru diam-diam.
6. **Lisensi lifetime tidak bergantung waktu**: jam maju/mundur tidak mencabut lisensi.
7. **Data pengguna aman**: tidak ada jalur lisensi yang menghapus proyek, cadangan, atau
   berkas lisensi asli di disk.

## Yang TIDAK dapat dijamin offline

- **Bukti waktu kriptografis**: tanpa server/TPM/secure time, aplikasi hanya dapat memercayai
  jam sistem dan catatan lokal. Jam yang dimajukan lalu dimundurkan dapat mengakhiri trial
  lebih cepat; ini sengaja *fail-closed*, bukan bug.
- **Penghapusan data aplikasi**: bila data webview/profil dihapus, catatan trial hilang dan
  trial dapat dimulai ulang. Ini batas inheren lisensi offline tanpa perangkat keras aman;
  lisensi lifetime tetap dapat diimpor ulang dari berkas.
- **Jam yang salah sejak awal**: perangkat dengan jam jauh di masa depan dapat mengakhiri
  trial seketika. Perbaiki jam sistem lalu impor lisensi; trial tidak dipulihkan otomatis.
- **Salinan cadangan satu generasi**: bila salinan utama rusak tepat setelah tulisan,
  cadangan berisi nilai sebelumnya (maksimum satu peluncuran lebih lama).

## Sikap aplikasi saat lisensi bermasalah

- Trial berakhir atau lisensi rusak **tidak** mengunci proyek: buka, simpan, ekspor dan cetak
  tetap mempertahankan data pengguna. Pembatasan fitur setelah trial adalah **kebijakan
  komersial** yang menunggu keputusan pemilik (lihat `KEPUTUSAN-PEMILIK.md`).
- Pengguna selalu melihat status yang dapat dibaca, ID trial/lisensi, dan langkah berikutnya
  (impor lisensi atau hubungi dukungan).
