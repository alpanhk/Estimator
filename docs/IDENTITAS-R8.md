# Identitas Titik Rancang Estimator 2027 (R8)

Status: **sebagian terverifikasi, sebagian terhambat hak aset dan keputusan pemilik.**
Dokumen ini adalah register bukti R8, bukan penetapan nama atau lisensi produk.

## 1. Mandat yang diperiksa

> R8 - Identitas Titik Rancang Estimator 2027: Gunakan nama, ikon dan loading screen asli
> yang disetujui pada paket privat bila haknya tersedia. Pastikan splash mengikuti peristiwa
> pemuatan aktual, tidak mencapai 100% sebelum siap, memberi umpan balik saat gagal serta
> berfungsi offline dan pada DPI berbeda. Jangan mengganti aset yang disetujui dengan
> rekonstruksi baru. Tandai placeholder di versi publik dan cegah placeholder masuk paket
> komersial.

## 2. Hasil ringkas

| Butir mandat | Status | Bukti / alasan |
|---|---|---|
| Nama asli yang disetujui dipakai | **MENUNGGU PEMILIK** | Beberapa nama aktif bersamaan (bagian 3); tidak ada satu nama resmi yang ditetapkan. |
| Ikon asli berhak distribusi | **TERHAMBAT** | `app/studio/src-tauri/icons/icon.ico` tidak ada di checkout publik, tetapi dirujuk `tauri.conf.json` dan `installer/tauri.bundle.conf.json`. Hak aset belum diverifikasi pemilik. |
| Loading screen asli | **TERHAMBAT HAK** | Aset asli (PNG 1568x1003, SHA-256 `e288dc9e…c984360`) hanya ada di paket privat; publik memakai placeholder bertanda. |
| Splash mengikuti peristiwa pemuatan aktual | **TERVERIFIKASI** | `STARTUP-2027-06`, `-09`: persen = unit selesai/total, tanpa timer; 1 unit = 1 impor/mount/frame nyata. |
| Tidak mencapai 100% sebelum siap | **TERVERIFIKASI** | `STARTUP-2027-06`, `-08b`, headless: urutan 0→20→40→60→80→100, 100 hanya setelah semua unit. |
| Umpan balik saat gagal + coba lagi | **TERVERIFIKASI** | `STARTUP-2027-08`, `-08b`: fase `failed`, pesan galat, retry melanjutkan dari unit gagal. |
| Berfungsi offline | **TERVERIFIKASI** | Bundel split `file://`, nol permintaan `http(s)`, nol galat konsol (`startup-2027-dpi.mjs`). |
| Berfungsi pada DPI berbeda | **TERVERIFIKASI** | `startup-2027-dpi.mjs`: 100/125/150/200% (1366x768) dan 125% (1920x1080); splash tidak terpotong, rel progres di dalam splash. |
| Placeholder ditandai di versi publik | **TERVERIFIKASI** | Komentar `PLACEHOLDER` pada CSS splash + atribut DOM `data-identity-placeholder` pada overlay startup. |
| Placeholder dicegah masuk paket komersial | **TERVERIFIKASI MEKANIS** | `scripts/identity/identity.mjs --release <dir>` menolak penanda/gradasi placeholder dan mewajibkan PNG resmi; dipanggil langkah `1c-identitas-rilis` di `installer/build-installer.ps1`. |

Tidak ada aset identitas yang direkonstruksi: `EstimatorSplash.tsx` identik dengan paket asli,
dan `EstimatorSplash.css` hanya berbeda pada baris gambar (gradasi placeholder, ditandai).

## 3. Peta string identitas teramati

| String | Lokasi sumber | Konteks |
|---|---|---|
| `Titik Rancang Estimator NEXT` | `app/next/src/app/layout.tsx`, `app/next/src/shell/AppShell.tsx` | Judul aplikasi web dan shell |
| `Titik Rancang Studio` | `app/studio/src-tauri/tauri.conf.json` | `productName` Tauri |
| `Titik Rancang Studio.` | `app/next/src/startup/EstimatorSplash.tsx` | Merek pada splash |
| `Titik Rancang Estimator` | `app/src/main.rs` | Judul jendela pendamping |
| `Titik Rancang Estimator untuk …` | `installer/tauri.bundle.conf.json` | Deskripsi installer |
| `Versi 2027` | `app/next/src/startup/EstimatorSplash.tsx` | Label versi splash |
| `5.6.0` | `app/studio/src-tauri/tauri.conf.json` | Versi GUI Tauri |
| `4.0.0` | `app/Cargo.toml` | Versi pendamping `tr_estimator` |
| `id.titikrancang.studio` | `app/studio/src-tauri/tauri.conf.json` | Identifier aplikasi |

Nama tugas `Titik Rancang Estimator 2027` berasal dari mandat R8, bukan string yang diputuskan
di sini. Register mesin: `docs/identitas-produk.json`; gerbang memeriksa setiap string di atas
masih ada pada berkas sumbernya.

## 4. Aset identitas

### Loading screen

- Aset resmi: `estimator-2027.png`, 1568x1003, 2.236.361 byte,
  SHA-256 `e288dc9ef8128c7d08583584d140ec67801af4766ba23d6d0b3a00165c984360`.
- Lokasi paket privat yang diharapkan: `koordinasi/mandat/loading-2027/asli/assets/estimator-2027.png`
  (tidak terlacak git, tidak ada di checkout publik ini).
- Versi publik: `app/next/src/startup/EstimatorSplash.css` memakai gradasi placeholder
  `linear-gradient(110deg,#fff3ed,#edb595)` untuk `.es-art`, `.es-model::before`, `.es-brand`.
- Hak distribusi: **belum diverifikasi pemilik**. Jangan menyalin PNG ke repo publik sebelum
  pemilik menyetujui.

### Ikon

- Dirujuk: `app/studio/src-tauri/tauri.conf.json` (`icons/icon.ico`) dan
  `installer/tauri.bundle.conf.json` (ikon aplikasi + installer).
- Berkas tidak ada di checkout publik; tidak ada aset gambar terlacak git.
- Diperlukan ikon asli berhak distribusi dari pemilik; jangan membuat ikon pengganti.

## 5. Kebijakan placeholder

Penanda yang dipakai bersama oleh kode, dokumen dan gerbang:

- Komentar `PLACEHOLDER` pada `EstimatorSplash.css` di baris gradasi.
- Atribut DOM `data-identity-placeholder="true"` pada overlay `.tr-startup`.
- Gradasi `linear-gradient(110deg,#fff3ed,#edb595)`.

Gerbang `scripts/identity/identity.mjs`:

```powershell
node scripts/identity/identity.mjs            # register vs sumber nyata
node scripts/identity/identity.mjs --release <dir-bundel>   # paket komersial
```

`--release` gagal bila paket memuat penanda/gradasi placeholder **atau** tidak memuat PNG
dengan SHA-256 resmi. Setelah pemilik menyediakan aset berhak:

1. Letakkan `estimator-2027.png` resmi di `app/next/src/startup/assets/`.
2. Pulihkan baris gambar CSS dari paket asli (`url("./assets/estimator-2027.png")`).
3. Hapus penanda `data-identity-placeholder` dari `StartupGate.tsx`.
4. Jalankan `node scripts/identity/identity.mjs` lalu bangun paket komersial.

Gerbang yang sama dipasang sebagai langkah `1c-identitas-rilis` pada
`installer/build-installer.ps1` sebelum build Tauri.

## 6. Keputusan pemilik yang diminta

1. Nama produk resmi dan konsistensinya di GUI, CLI, installer, dan dokumen.
2. Penyatuan versi: splash 2027 vs GUI 5.6.0 vs pendamping 4.0.0.
3. Hak distribusi loading screen dan ikon, serta izin memuatnya di paket publik/komersial.
4. Apakah identifier `id.titikrancang.studio` dipertahankan untuk produk Estimator.

## 7. Bukti eksekusi

Lihat `agent-result.json` attempt ini. Perintah inti:

```powershell
node --test scripts/identity/identity.test.mjs
node scripts/identity/identity.mjs
node --test --test-name-pattern "STARTUP-2027-0[3-9]|STARTUP-2027-10" app/next/tests/startup-2027.test.mjs
node app/next/tests/startup-2027-headless.mjs
node app/next/tests/startup-2027-dpi.mjs
```

## 8. Batasan

- `STARTUP-2027-01`, `-02`, `-11` memerlukan paket asli privat (PNG dan CSS asli) dan **tidak
  lulus pada checkout publik** karena splash publik sengaja memakai placeholder; tes itu
  dipertahankan apa adanya, bukan dilemahkan.
- Uji DPI memakai Edge headless dengan emulasi viewport/DPR, bukan monitor fisik Windows.
  WebView2/Tauri native, multi-monitor, dan DPI aktual perangkat belum diuji.
- Persetujuan visual atas splash dan ikon final hanya dapat diberikan pemilik.
