# Proyek sintetis beta

Empat berkas proyek JSON pada `fixtures/` disiapkan untuk skenario beta. Semuanya
**sintetis**: nama bertanda `[SINTETIS]`, pemilik "SINTETIS - bukan data pelanggan", tanpa data pengguna nyata, tanpa harga pasar nyata. Jangan memakai
harga di dalamnya untuk penawaran.

## Daftar

| Berkas | Skenario | Skema | Isi |
|---|---|---|---|
| `B01-gedung-tunggal.json` | S1 | 6 | Gedung kantor dua lantai: AHSP, harga langsung, rincian volume, jadwal, catatan |
| `B02-multi-gedung-struktur-arsitektur-mep.json` | S2 | 7 | Dua lokasi (Bandung, Surabaya), dua gedung, enam RAB: struktur/arsitektur/MEP per gedung |
| `B03-harga-langsung.json` | S3 | 6 | Semua pekerjaan berharga langsung; `[NONPPN]`, rumus harga, baris pengurang |
| `B04-proyek-besar.json` | S4 | 6 | 750 pekerjaan + grup, untuk mengukur waktu impor, gulir, pindah sheet, ekspor |

Ringkasan jumlah pekerjaan, volume, dan harga langsung per berkas dicatat pada
[MANIFEST.json](MANIFEST.json) (`fixtures[].ringkasan`) dan dihitung ulang oleh
pemeriksa.

## Bentuk berkas

Amplop mengikuti format ekspor aplikasi:

```json
{
  "app": "Titik Rancang Estimator NEXT",
  "schema": 6,
  "exportedAt": "2026-12-19T00:00:00.000Z",
  "generator": "beta-fixture-generator (MC4 BETA_PLAN)",
  "note": "Proyek SINTETIS ...",
  "project": { "id": "...", "info": { "...": "..." }, "items": [ "..." ] }
}
```

- `schema` 6 untuk proyek tunggal, 7 untuk multi-RAB (tanpa data tabel volume P).
- Multi-RAB menggunakan pohon `multiRab` (lokasi → gedung → RAB); sheet aktif ada
  di root, sheet lain di `multiRab.sheets`.
- Hanya jenis baris volume sederhana (`n`, `p`, `pl`, `plt`) yang dipakai agar
  makna hitungannya dapat diperiksa manual.

## Regenerasi dan pemeriksaan

```sh
node docs/beta/tools/generate-fixtures.mjs            # tulis ulang berkas
node docs/beta/tools/generate-fixtures.mjs --check    # bandingkan tanpa menulis
node docs/beta/tools/stamp-manifest.mjs               # perbarui hash manifest
node docs/beta/tools/check-beta-pack.mjs              # periksa seluruh paket
```

Generator deterministik: waktu ekspor tetap, tanpa `Math.random`/`Date.now`.
Berkas yang dihasilkan harus byte-identik setiap kali.

## Batas

- Belum divalidasi melalui mesin impor aplikasi pada lingkungan ini karena
  `app/next/node_modules` tidak tersedia (esbuild tidak ada). Pemeriksa memeriksa
  struktur, penanda, invarian multi, dan menghitung ulang volume/harga secara
  independen dengan rumus bentuk yang sama; itu bukan bukti paritas dengan
  `compute()` aplikasi.
- Validasi penuh melalui impor aplikasi wajib dilakukan pada lingkungan dengan
  dependensi terpasang sebelum beta dimulai; catat hasilnya.
- Fixture tidak boleh dipakai untuk menilai harga atau menyusun penawaran.
