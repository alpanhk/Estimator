# Identitas kandidat beta

Status: **BELUM-DIISI**. Selama ada medan `BELUM-DIISI`, beta tidak boleh dimulai
(lihat [PROTOKOL-BETA.md](PROTOKOL-BETA.md) §3).

## Kandidat

| Medan | Nilai |
|---|---|
| Versi aplikasi | BELUM-DIISI |
| Commit sumber (40 hex) | BELUM-DIISI |
| Build ID | BELUM-DIISI |
| SHA-256 installer | BELUM-DIISI |
| Nama berkas installer | BELUM-DIISI |
| Tanggal beku kandidat | BELUM-DIISI |
| Disetujui pemilik | BELUM-DIISI (lihat [PERSETUJUAN-BETA.md](PERSETUJUAN-BETA.md)) |

## Catatan sumber saat persiapan (bukan kandidat)

Disalin dari worktree persiapan pada commit yang dicatat di `MANIFEST.json`:

- `app/studio/src-tauri/tauri.conf.json`: `productName` "Titik Rancang Studio",
  `version` "5.6.0", `bundle.active` false.
- Karena bundling masih nonaktif dan ikon/hak distribusi belum selesai, installer
  kandidat belum dapat dibekukan dari commit ini. Angka versi di atas adalah
  keadaan sumber, bukan identitas kandidat beta.

## Cara mengisi (koordinator)

```sh
git rev-parse HEAD
node -e "console.log(require('./app/studio/src-tauri/tauri.conf.json').version)"
Get-FileHash -Algorithm SHA256 -Path "<installer>.exe"
```

Salin hasil sebenarnya. Jangan menebak hash. Setelah terisi, kirim ke pemilik
untuk persetujuan tertulis; jangan mengisi kolom persetujuan sendiri.
