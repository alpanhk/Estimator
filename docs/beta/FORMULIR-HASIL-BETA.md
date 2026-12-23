# Formulir pencatatan hasil beta

Formulir ini mencatat satu sesi beta oleh satu penguji pada satu kandidat. Isinya
bukti, bukan keputusan rilis: `keputusanPemilik` selalu mulai dari
`BELUM-DIPUTUSKAN` dan hanya pemilik yang boleh mengubahnya.

## Kepala sesi (wajib)

- `sesiId`: unik, mis. `BETA-2026-12-19-01`
- `pengujiId`: identitas semu, mis. `BETA-01` (jangan data pribadi)
- `waktu`: tanggal/waktu mulai, zona waktu
- `kandidat`: `versi`, `commit` (40 hex), `buildId`, `sha256Installer` (64 hex)
  - seluruhnya harus sama dengan [KANDIDAT-BETA.md](KANDIDAT-BETA.md)
- `lingkungan`: `os`, `arsitektur`, `webview2`, `ram`, `layar`, `dpi`
- `skenario`: `S1` | `S2` | `S3` | `S4`

## Tabel tugas

Satu baris per tugas (ID dari [PROTOKOL-BETA.md](PROTOKOL-BETA.md) §7):

| Medan | Keterangan |
|---|---|
| `tugasId` | mis. `S1-T3` |
| `status` | `LULUS`, `GAGAL`, `TERHAMBAT`, `TIDAK-DIJALANKAN` |
| `mulai`, `selesai`, `menit` | waktu nyata, bukan perkiraan |
| `temuan[].temuanId` | mis. `BETA-F-001` |
| `temuan[].tingkat` | `KRITIS`, `TINGGI`, `SEDANG`, `RENDAH` |
| `temuan[].uraian` | apa yang terjadi, pesan persis |
| `temuan[].langkahReproduksi` | langkah minimal |
| `temuan[].diperbaiki` | `true` hanya bila ada bukti konfirmasi ulang |
| `temuan[].bukti` | nama berkas bukti |
| `bukti` | minimal satu berkas per tugas (tangkapan layar/ekspor/proyek) |
| `catatan` | hal lain yang diamati |

Status `LULUS` hanya untuk tugas yang seluruh harapannya terpenuhi. Jangan
menghitung `TERHAMBAT` sebagai lulus.

## Ringkasan sesi

- `tugasLulus`, `tugasGagal`, `temuanKritis`, `temuanTinggi`
- `keputusanPemilik`: `BELUM-DIPUTUSKAN` (awal) | `DITERIMA` | `DITOLAK` | `DITARIK`
- `catatanPemilik`: alasan keputusan pemilik

## Format berkas

- JSON sesi: [forms/hasil-beta.schema.json](forms/hasil-beta.schema.json)
- CSV ringkas: [forms/hasil-beta-template.csv](forms/hasil-beta-template.csv)
  (satu baris contoh yang ditandai `CONTOH-TIDAK-SAH`; hapus sebelum mengisi)

Nama bukti yang disarankan:

```
BETA-<sesi>-<tugas>-<urut>.<ext>
contoh: BETA-2026-12-19-01-S1-T5-01.pdf
```

Sertakan hash berkas bukti (SHA-256) pada `bukti` bila memungkinkan, mis.
`BETA-2026-12-19-01-S1-T5-01.pdf (sha256:…)`.

## Aturan pengisian

1. Isi saat kejadian, jangan mengandalkan ingatan.
2. Jangan mengubah status setelah sesi ditutup; koreksi memakai catatan tambahan.
3. Temuan KRITIS menghentikan tugas dan dicatat seketika.
4. Jangan menyalin hasil dari sesi/build lain.
5. Simpan formulir di direktori bukti beta; jangan di repositori produk.
