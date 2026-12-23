# Titik Rancang Estimator • serah terima OpenCode ke Arena

**19 Desember 2026 WIB • kandidat pengembangan, belum lulus P10.** Cabang arena/estimator-op-handoff berisi sumber inti tersaring. Gunakan cabang ini sebagai basis PR. Hindari main versi lama. Jangan merge otomatis.

## Titik lanjut

- Fondasi O untuk proyek multi-gedung, RAB per lembar, HSD bersama, simpan/buka, Navigator, preset, pintasan, panel dan sinkronisasi sudah melalui audit integrasi putaran 19 pada 04.02 WIB. O11 lulus uji simpan desktop pada kandidat terdahulu. Hasil itu tidak menjamin kandidat gabungan.
- OpenCode dihentikan atas permintaan pemilik saat audit regresi putaran 20. A8, A9, A13 menyerahkan hasil. A9 melaporkan 197 lulus dan 1 dilewati. Dua kelompok integritas ID dan boot masih kekurangan referensi lokal. A13 melaporkan 376 tes Node lulus. Jangan jumlahkan suite yang tumpang tindih. Pra-build Rust dihentikan. O20 desktop, O10 proyek dan audit serah belum selesai.
- Modul persiapan volume P ditambahkan pada salinan O dari berkas implementasi P1–P9 dan integrator P12. Tiga registrasi di app/next/src/registry direkonsiliasi dengan patch P12. commands.tsx memakai penggabungan tiga arah untuk mempertahankan perbaikan O terbaru. P resmi belum dimulai. Validasi sambungan UI dan Rust masih perlu dilakukan.
- Sumber publik hanya menyertakan simulasi. Pustaka harga lokal kosong, kode referensi contoh, gambar splash digantikan gradasi. Ikon biner, model, arsip, data aktual, berkas pelanggan, hasil pengujian privat, hasil build dan dependensi lokal tidak disertakan. Tes yang memerlukan aset tersebut perlu fixture sintetis terpisah. Dilarang memakai harga simulasi untuk penawaran.

## Jalankan dari akar cabang

~~~sh
cd app/next
npm ci
npx tsc --noEmit --incremental false
npm run bundle:r2
cd ../..
node P9/run.mjs
~~~

Pengujian lokal menggunakan Node 26 dan dependensi yang sudah terpasang. Bundle antarmuka berhasil. Pada snapshot ini P9 berhasil memeriksa tipe dan mereproduksi 32 lulus, 6 gagal dari 38. Runner menyimpan artefak sintetis di P9/out. Jika sandbox tidak cukup untuk npm ci, jalankan tes P9 lewat instalasi terpisah esbuild 0.25.12, typescript 5.9.3 dan @types/node 22.19.15 di app/next/node_modules. Pisahkan hasil parsial dari pemeriksaan lengkap.

Lanjutkan [roadmap dan kriteria penerimaan](ROADMAP.md). Setiap PR wajib mencatat penyebab, perubahan, perintah, hasil aktual, batasan dan risiko migrasi. Uji Windows wajib sebelum rilis.
