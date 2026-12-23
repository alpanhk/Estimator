# Lisensi Titik Rancang Estimator (R2)

Status: **implementasi kontrak + bukti uji sintetis**. Bukan penerbitan lisensi pelanggan,
bukan keputusan komersial final, dan bukan pengakuan hak distribusi.

## Bentuk yang dipakai

- **Trial 14 hari** (24 jam penuh per hari) dimulai saat aplikasi pertama dijalankan.
- **Lisensi lifetime** = berkas JSON bertanda tangan Ed25519 (`*.trlic.json`).
- **Aktivasi sepenuhnya offline**: berkas dibaca dari disk, tanda tangan diverifikasi lokal
  dengan kunci publik yang dibundel. Tidak ada server, tidak ada jaringan.
- **Kunci privat tidak pernah ada di repo ini.** Alat penerbit dan kunci privat berada di
  area privat terpisah (lihat `KEPUTUSAN-PEMILIK.md`, butir K1/K7).

## Format berkas lisensi

```json
{
  "format": "tr-license/1",
  "keyId": "<id kunci verifikasi>",
  "payload": "<base64url JSON kanonik>",
  "signature": "<base64url 64 byte Ed25519>"
}
```

Isi payload yang ditandatangani (JSON kanonik: kunci terurut, tanpa spasi):

```json
{
  "v": 1,
  "product": "titik-rancang-estimator",
  "kind": "lifetime",
  "licenseId": "TR-LIF-2027-0001",
  "issuedAt": "2026-12-19T00:00:00.000Z",
  "customer": { "name": "Nama", "organization": "Organisasi" },
  "seats": 1
}
```

Verifikasi berurutan: struktur amplop → payload → **tanda tangan** → produk → jenis lisensi.
Klaim di dalam payload tidak pernah dipercaya sebelum tanda tangan terbukti.

## Kode

| Lokasi | Isi |
|---|---|
| `app/next/src/domain/license/` | domain murni: format, verifikasi, trial, penyimpanan berlapis, layanan |
| `app/next/src/state/license.ts` | penghubung React (localStorage, jam sistem, registry kunci) |
| `app/next/src/panels/Lisensi.tsx` | panel status + impor + hapus lisensi |
| `app/next/tests/license/` | uji format, trial, layanan, dan bukti offline |

Menambah kunci verifikasi produksi: satu entri di `KNOWN_KEYS` pada `keys.ts` (material
publik saja; entri selain `purpose: "production"` disaring dari build distribusi).
Menguji:

```powershell
cd app/next
npm run test:lisensi
npm run typecheck
```

## Batas waktu pada perangkat offline

Lihat [BATAS-OFFLINE.md](BATAS-OFFLINE.md). Ringkas: waktu tidak dapat dibuktikan secara
kriptografis tanpa jaringan; jam mundur tidak memperpanjang trial, tetapi penghapusan data
aplikasi atau jam maju dapat memperpendek/mengulang masa uji. Lisensi lifetime tidak
bergantung waktu dan dapat diimpor ulang kapan saja.

## Perlindungan data pengguna

Kegagalan lisensi apa pun **tidak** menghapus, memindahkan, atau menimpa proyek dan cadangan.
Modul lisensi hanya memakai kunci penyimpanannya sendiri (`tr.license.v1`, `tr.trial.v1`).
Proyek tetap dapat dibuka/diekspor saat trial berakhir atau berkas lisensi rusak.
