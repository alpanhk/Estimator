# Paket persiapan beta (MC4 BETA_PLAN)

Status: **persiapan**. Paket ini menyiapkan protokol, proyek sintetis, gerbang
persetujuan, dan formulir pencatatan hasil beta untuk Titik Rancang Estimator
2027. Paket ini **TIDAK memberi PASS produk** dan bukan bukti beta sudah
dijalankan.

- Tugas: MC4 `BETA_PLAN` (QA), turunan R9 pada `MEGA-COOKING-4.0.txt`.
- Dasar: worktree `BETA_PLAN-65cc36`, commit basis tercatat di
  [MANIFEST.json](MANIFEST.json).
- Ruang lingkup tulis: hanya direktori `docs/beta/` (terisolasi dari kode produk).

## Isi

| Berkas | Isi |
|---|---|
| [PROTOKOL-BETA.md](PROTOKOL-BETA.md) | Peran, kandidat, lingkungan, skenario S1-S4, prosedur, klasifikasi temuan, kriteria keluar |
| [PROYEK-SINTETIS.md](PROYEK-SINTETIS.md) | Empat proyek sintetis dan cara regenerasi |
| [PERSETUJUAN-BETA.md](PERSETUJUAN-BETA.md) | Aturan persetujuan pemilik dan penolakan klaim worker |
| [FORMULIR-HASIL-BETA.md](FORMULIR-HASIL-BETA.md) | Formulir hasil sesi beta |
| [KANDIDAT-BETA.md](KANDIDAT-BETA.md) | Identitas kandidat (masih BELUM-DIISI) |
| [MANIFEST.json](MANIFEST.json) | SHA-256 dan ukuran setiap berkas paket + ringkasan fixture |
| `fixtures/` | Proyek sintetis B01-B04 |
| `forms/` | Skema JSON persetujuan/hasil, contoh persetujuan tidak sah, templat CSV |
| `tools/` | Generator fixture, penstempel manifest, pemeriksa paket |

## Menjalankan pemeriksaan

```sh
node docs/beta/tools/generate-fixtures.mjs --check
node docs/beta/tools/check-beta-pack.mjs
```

Keduanya harus keluar dengan kode 0. Pemeriksa memeriksa hash manifest, penanda
SINTETIS, invarian baris dan multi-RAB, hitung ulang volume/harga, gerbang
persetujuan, dan penjaga cakupan. Ia tidak menguji aplikasi.

## Yang belum dilakukan

- Beta manusia belum dilakukan; tidak ada penguji manusia pada paket ini.
- Kandidat (versi/commit/build/SHA-256 installer) belum dibekukan; lihat
  [KANDIDAT-BETA.md](KANDIDAT-BETA.md).
- Persetujuan pemilik belum ada; berkas contoh di `forms/` sengaja tidak sah.
- Validasi fixture melalui mesin impor aplikasi belum dijalankan pada lingkungan
  ini (dependensi `app/next/node_modules` tidak tersedia). Wajib diulang sebelum
  beta.

## Aturan singkat

1. Jangan memberi PASS produk dari paket ini.
2. Jangan membuka beta tanpa persetujuan pemilik yang terikat pada hash kandidat.
3. Jangan mengunggah proyek pengguna atau menghubungi pihak luar tanpa izin.
4. Uji otomatis boleh mempersiapkan beta, tetapi tidak menggantikan penerimaan
   manusia.
