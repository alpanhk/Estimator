# Persetujuan beta

Persetujuan beta adalah pernyataan pemilik yang berwenang bahwa kandidat tertentu
boleh diuji oleh penguji tertentu. Berkas persetujuan yang ditulis worker sendiri
**tidak sah** dan tidak pernah membuka beta.

## Bentuk persetujuan yang sah

Satu persetujuan sah memuat seluruhnya:

| Medan | Isi wajib |
|---|---|
| `status` | `DISETUJUI` (hanya untuk persetujuan nyata) |
| `kandidat.versi` | versi aplikasi kandidat |
| `kandidat.commit` | 40 karakter hex commit sumber |
| `kandidat.buildId` | label build installer |
| `kandidat.sha256Installer` | SHA-256 installer, 64 karakter hex |
| `persetujuan.oleh` | nama/identitas pemilik yang berwenang |
| `persetujuan.peran` | `pemilik` |
| `persetujuan.sumber` | `eksternal` (pernyataan datang dari luar paket ini) |
| `persetujuan.waktu` | waktu persetujuan |
| `persetujuan.tandaTangan` | tanda tangan/referensi berkas bertanda tangan |
| `lingkup.skenario` | S1-S4 yang diizinkan |
| `lingkup.lingkungan` | lingkungan yang disetujui |
| `penguji[]` | penguji yang diotorisasi |

Skema mesin: [forms/persetujuan.schema.json](forms/persetujuan.schema.json).

## Apa yang tidak sah

- Berkas contoh `forms/persetujuan-contoh-TIDAK-SAH.json` (status
  `CONTOH-TIDAK-SAH`, dibuat worker).
- Berkas berstatus `DISETUJUI` tetapi `dibuatOleh: worker` atau ditulis oleh
  koordinator/penguji tanpa kewenangan pemilik.
- Persetujuan dengan hash installer atau commit yang berbeda dari kandidat.
- Persetujuan tanpa tanda tangan atau tanpa sumber eksternal.
- Pesan chat tanpa lampiran yang dapat diverifikasi, bila pemilik belum
  mengonfirmasi.

Pemeriksa `tools/check-beta-pack.mjs` menguji gerbang ini: contoh ditolak, klaim
worker ditolak, hash salah ditolak, tanpa tanda tangan ditolak, dan persetujuan
pemilik yang lengkap untuk hash yang sama diterima.

## Prosedur

1. Koordinator membekukan kandidat dan mengisi [KANDIDAT-BETA.md](KANDIDAT-BETA.md)
   dengan versi, commit, build dan SHA-256 installer.
2. Koordinator mengirim identitas itu kepada pemilik melalui kanal resmi.
3. Pemilik menjawab dengan persetujuan/penolakan tertulis dan menandatanganinya.
4. Koordinator menyimpan persetujuan asli (bukan tulisannya sendiri) di
   direktori bukti beta dan menyalin ringkasannya ke formulir.
5. Bila kandidat berubah, ulangi langkah 1-4. Persetujuan lama gugur.

## Pencabutan

Pemilik dapat mencabut persetujuan kapan saja (status `DICABUT`). Beta berhenti
pada sesi berikutnya; hasil yang sudah ada tetap disimpan dengan catatan
pencabutan.
