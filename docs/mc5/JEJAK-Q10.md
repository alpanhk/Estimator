# JEJAK-Q10 • Indeks klarifikasi enam rujukan bukti

Status: **indeks dokumentasi**. Bukan bukti eksekusi, bukan ledger, bukan PASS produk.
Konteks: misi MC5, tugas `Q10-JEJAK`, worktree `Q10-JEJAK-969f7b62d3`.
Lingkup tulisan: `docs/mc5/` saja (berkas ini). Tidak ada berkas MC4 yang ditulis atau diubah.

## 0. Batas dan aturan

1. Dokumen ini hanya **mengindeks dan mengklarifikasi** rujukan bukti. Dokumen ini tidak
   mencatat riwayat berjalan dan tidak menggantikan ledger misi.
2. Enam rujukan diambil dari **enam butir gerbang Q10 yang belum dicentang** di
   [RELEASE-CHECKLIST.md](../../RELEASE-CHECKLIST.md). Checklist itu adalah daftar
   persyaratan, bukan bukti. Indeks ini memetakan tiap butir ke bukti yang diminta,
   kandidat yang sudah ada, dan alasan kandidat itu **bukan pengganti**.
3. **Calon pembanding tidak pernah dihitung sebagai pengganti.** Kandidat hanya boleh
   menjelaskan sebagian gejala; kandidat tidak boleh menutup butir, menaikkan status,
   atau dijumlahkan dengan bukti lain.
4. Tidak ada jalur eksternal yang dibuka. Bukti mentah MC4 di luar workspace tidak
   diverifikasi di sini dan tidak dipakai sebagai bukti MC5.
5. Tidak ada perintah, uji, build, atau instalasi yang dijalankan. Semua angka yang
   dikutip adalah **klaim dokumen** di workspace, bukan hasil pengukuran ulang.

## 1. Dasar pemilihan enam rujukan

| ID | Butir checklist Q10 | Jenis bukti yang dirujuk |
|---|---|---|
| R1 | Tutup semua P0 dan paritas RAB–PDF/XLSX, termasuk referensi graf dan transaksi simultan | Bukti integritas angka dan ekspor fisik |
| R2 | `scripts/check-windows.ps1 -Build` pada Windows dengan Rust, Node, MSVC, WebView2; ikon dan hak distribusi | Bukti build Windows |
| R3 | Proyek baru dua gedung/dua RAB di Windows: edit, simpan, Save As, bandingkan setelah buka ulang | Bukti alur manual Windows |
| R4 | Drill kegagalan pada salinan sintetis: batal Save As, akses ditolak, gagal tulis, crash, hash, pemulihan, asal tidak tertimpa, file terpotong, skema 6/7/8 dan versi masa depan | Bukti ketahanan dan pemulihan |
| R5 | Jendela kedua, DPI, detach/reattach, cabut monitor; keyboard dan pembaca layar; cetak bersih semua halaman | Bukti native/aksesibilitas/cetak |
| R6 | Installer bertanda tangan, versi/commit dan SHA-256, acceptance Q10, review pemilik | Bukti paket dan keputusan |

Sumber baris: `RELEASE-CHECKLIST.md` (enam kotak centang, semuanya belum tercentang).
Rujukan pendukung: `ROADMAP.md` baris Q10, `RELEASE-SCORE.json` kontrol S14 dan S18,
`STATUS-AUDIT.md`, `TEST-RESULTS.md`, `HANDOFF.md`, `docs/TESTING.md`, `docs/CI.md`.

## 2. Ringkasan

| ID | Status | Bukti utama yang belum ada | Kandidat terdekat di workspace | Pengganti? |
|---|---|---|---|---|
| R1 | TERBUKA-SEBAGIAN | Penutupan seluruh P0 + paritas RAB–PDF/XLSX | P9 penerimaan hijau; T4 = 2,5; baca ulang PDF/XLSX = 35 pada satu fixture | Tidak |
| R2 | TERTAHAN | Build Windows bersih CLI + GUI | `bundle:r2`/`bundle:desktop`; `ci-full` lokal; drill native sandbox | Tidak |
| R3 | TERTAHAN | Alur manual Windows dua gedung/dua RAB sampai cetak | E2E Chromium dengan IPC tiruan; tes domain | Tidak |
| R4 | TERTAHAN | Drill kegagalan disk/crash + pemulihan pada Windows | Injeksi kuota browser; tes rollback impor; guard tab tertinggal; N6 31/31 | Tidak |
| R5 | TERTAHAN | DPI/monitor/keyboard/pembaca layar/dialog cetak native | Harness window-plan; axe 3 aturan/11 kemunculan; PDF Chromium | Tidak |
| R6 | TERTAHAN | Installer bertanda tangan + acceptance Q10 + review pemilik | Resep installer + verifikasi statis; hash bundel | Tidak |

Arti status:
- **TERBUKA-SEBAGIAN** — ada kandidat bukti di workspace, tetapi butir tetap terbuka.
- **TERTAHAN** — butir tidak dapat dibuktikan di workspace ini karena lingkungan,
  aset, atau keputusan pemilik; belum ada bukti yang sah.

## 3. Indeks klarifikasi

### R1 • Penutupan P0 dan paritas RAB–PDF/XLSX

**Rujukan.** `RELEASE-CHECKLIST.md` butir 1; `ROADMAP.md` Q10; `STATUS-AUDIT.md`
P0-01…P0-05; `RELEASE-SCORE.json` S01–S05.

**Bukti yang diminta.** Semua P0 tertutup menurut kriteria [LAPORAN-AUDIT.md](../../LAPORAN-AUDIT.md),
termasuk referensi graf eksplisit P4 dan transaksi simultan; angka RAB, dokumen, PDF,
XLSX, dan cadangan volume berasal dari satu revisi evaluasi yang sama.

**Yang ada sekarang (dibaca statis).** `STATUS-AUDIT.md` menyatakan P0-01, P0-02,
P0-03, P0-04, dan P0-05 masih **parsial**; hanya kontrak T1, T5, T2/T3 yang hijau
sebagian. `RELEASE-SCORE.json` S01–S05 berstatus `FAIL` dengan `evidence: []`.
`TEST-RESULTS.md` mencatat P9 penerimaan hijau pada checkpoint tertentu
(41/41 pada `ee8006d`; 70/70 pada basis `c73601a`) dan menegaskan ini bukan
penyelesaian Q10.

**Kandidat pembanding yang tersedia.**
- P9 penerimaan hijau (`node P9/run.mjs`).
- T4 rekonsiliasi Multi-RAB, IA-4 = 2,5.
- Baca ulang PDF/XLSX = 35 pada fixture P0-02.
- Mode historis `--include-historical` (mis. 41/43 pada satu checkpoint; 70/72 pada
  basis lain) dengan dua kegagalan yang mendokumentasikan bug lama.

**Mengapa bukan pengganti.**
- P9 default sengaja **mengecualikan dua tes `BUKTI` historis**; menjalankan
  `--include-historical` tidak mengubahnya menjadi penerimaan.
- P9 hijau tidak menutup P0-04: compare-and-write simultan belum atomik menurut
  `STATUS-AUDIT.md` dan `AUDIT-RILIS.md`; ini bukan hal yang dibuktikan oleh suite unit.
- Satu fixture 35 bukan bukti seluruh dokumen memakai satu revisi.
- T4 adalah satu kontrak, bukan penutupan P0-01…P0-05.

**Klarifikasi.** "P9 hijau" berarti suite penerimaan sintetis pada checkpoint itu
lulus. "P0 tertutup" adalah klaim terpisah yang harus dinilai dari kriteria temuan,
termasuk kasus yang tidak dicakup P9. "Paritas satu fixture" bukan "satu revisi
seluruh dokumen". Kandidat di atas boleh dirujuk sebagai gejala yang sudah diuji,
tetapi tidak boleh dipakai untuk mencentang butir 1.

**Status.** TERBUKA-SEBAGIAN. Penutup: semua P0 tertutup sesuai kriteria + paritas
fisik RAB–PDF/XLSX + transaksi simultan terbukti.

### R2 • Build Windows `scripts/check-windows.ps1 -Build`

**Rujukan.** `RELEASE-CHECKLIST.md` butir 2; `scripts/check-windows.ps1`;
`installer/README-INSTALLER.md`; `docs/CI.md`.

**Bukti yang diminta.** Eksekusi nyata pada Windows dengan Rust, Node, toolchain
MSVC, dan WebView2; kedua manifest Cargo (`app/Cargo.toml` dan
`app/studio/src-tauri/Cargo.toml`) berhasil diperiksa dan dibangun; ikon serta hak
distribusi selesai sebelum packaging.

**Yang ada sekarang (dibaca statis).** Skrip `check-windows.ps1` ada, tetapi
header-nya sendiri menyatakan: "Pemeriksaan build lokal; bukan bukti pengujian UI
atau installer." Skrip menolak OS non-Windows. `docs/CI.md` mencatat workflow
**belum pernah dieksekusi di GitHub Actions**; padanan lokal `ci-full` memiliki
9 langkah dengan 0 wajib gagal, sementara `cargo check` app dan studio bersifat
report-only `MISSING_FIXTURE` (exit 101). `installer/README-INSTALLER.md`
mencatat ikon `icons/icon.ico` belum tersedia, `dist-desktop` belum dibangun pada
snapshot itu, dan `tauri-cli` 2.x belum terpasang.

**Kandidat pembanding yang tersedia.**
- `npm run bundle:r2` dan `bundle:desktop` berhasil.
- `ci-fast` lokal 8/8; `ci-full` lokal 9 langkah tanpa kegagalan wajib.
- Drill `native-harness` 16/16 langkah dan 6/6 pemeriksaan isolasi (klaim `docs/CI.md`).

**Mengapa bukan pengganti.**
- Bundel HTML/CSS/JS bukan EXE/GUI Windows dan tidak membuktikan kompilasi Tauri.
- `cargo check` report-only `MISSING_FIXTURE` adalah klasifikasi aset privat hilang,
  bukan build berhasil.
- Drill native adalah sandbox profil yang **tidak membuka GUI** dan tidak memberi
  PASS produk; README-nya menyatakan bukan sandbox tingkat OS dan bukan pengganti
  uji GUI/installer.
- `ci-full` lokal berjalan di sandbox, bukan checkout bersih pada Windows nyata.

**Klarifikasi.** "Build CLI dan GUI" menuntut dua manifest, bukan satu. "Cargo check
report-only" bukan "build lulus". Ketiadaan ikon adalah penghambat packaging, bukan
hasil build negatif. Kandidat tersebut tidak boleh mencentang butir 2.

**Status.** TERTAHAN (Windows, Rust/MSVC, WebView2, ikon, hak distribusi).

### R3 • Alur manual Windows dua gedung/dua RAB

**Rujukan.** `RELEASE-CHECKLIST.md` butir 3; `ROADMAP.md` Q10; `docs/panduan/README.md`.

**Bukti yang diminta.** Proyek baru di Windows: dua gedung, dua RAB; edit formula,
HSD, dan harga manual; simpan dan Save As; setelah buka ulang bandingkan ID, volume,
markup, pajak, catatan, dan hash berkas. Ditambah input manual lintas gedung sampai
cetak menurut `ROADMAP.md` Q10.

**Yang ada sekarang (dibaca statis).** E2E Chromium ada dengan IPC tiruan dan
beberapa angka berbeda per checkpoint (20/21, 23/23, 25/25) yang **tidak boleh
dijumlahkan**. Tes domain dan P9 menguji logika volume. `docs/panduan/README.md`
menyatakan tidak ada tangkapan layar dari build ini (`SIAP: 0`) dan panduan belum
diuji pengguna baru. Dialog cetak native Windows belum diuji menurut
`STATUS-AUDIT.md` P1-02.

**Kandidat pembanding yang tersedia.**
- E2E Chromium headless dengan fixture IPC.
- P9 dan tes domain Multi-RAB.
- Startup headless dengan overlay progres.
- Panduan pengguna berlabel `KODE`/`TES` (belum ada `BUKTI-BUILD`).

**Mengapa bukan pengganti.**
- E2E memakai IPC tiruan dan tidak menyentuh simpan berkas native, Save As, atau
  dialog OS Windows. Ini bukan uji desktop nyata.
- Tes domain tidak membuktikan round-trip berkas proyek di disk Windows.
- Panduan berlabel `KODE`/`TES` bukan bukti eksekusi pada build yang sama.
- Startup headless bukan alur kerja pengguna.

**Klarifikasi.** "Uji desktop nyata" berarti manusia menjalankan aplikasi Windows,
bukan Chromium headless. "Bandingkan setelah buka ulang" menuntut hash dan nilai
yang sama dari berkas, bukan hanya tampilan sebelum simpan. Data proyek asli hanya
diverifikasi pemilik secara lokal; indeks ini tidak membukanya.

**Status.** TERTAHAN (Windows native, aset, interaksi manusia).

### R4 • Drill kegagalan dan pemulihan

**Rujukan.** `RELEASE-CHECKLIST.md` butir 4; `installer/README-INSTALLER.md`
bagian skenario; `docs/TESTING.md`; `STATUS-AUDIT.md` P0-04/P1-03.

**Bukti yang diminta.** Pada **salinan sintetis terpisah**: batalkan Save As;
simulasikan akses ditolak, gagal tulis, dan crash; hash sebelum/sesudah; pemulihan;
bukti berkas asal tidak tertimpa. Tambahan: file terpotong, skema 6/7/8, dan
penolakan versi masa depan.

**Yang ada sekarang (dibaca statis).** `installer/test-scenarios.ps1` ada dan
memerlukan VM uji bertanda (`IAmIsolatedTestMachine`), belum dijalankan. Tes impor
rollback dan guard tab tertinggal tercatat di `STATUS-AUDIT.md` P1-03/P0-04, tetapi
P0-04 menyatakan compare-and-write simultan belum atomik. N6 31/31 adalah hasil tes
sintetis skema. Injeksi `QuotaExceededError` pernah dilakukan pada storage browser.

**Kandidat pembanding yang tersedia.**
- Injeksi kuota pada `Storage.prototype.setItem`.
- Tes unit rollback impor (undo/redo dipulihkan).
- Guard tab tertinggal sekuensial.
- N6 31/31 untuk skema 6/7/8 dan versi masa depan.

**Mengapa bukan pengganti.**
- Injeksi kuota browser bukan disk penuh, akses ditolak, atau crash proses.
- Tes unit rollback bukan pemulihan setelah crash; belum ada bukti jurnal dan buka ulang.
- Guard sekuensial bukan transaksi simultan; P0-04 tetap terbuka.
- Tes skema sintetis tidak membuktikan berkas terpotong di disk Windows atau
  bahwa berkas asal tidak berubah.
- Skenario installer membutuhkan VM Windows bersih; belum ada hasil.
- `STATUS-AUDIT.md` masih menyatakan P1-03 **parsial**: status cadangan dan semua
  tipe kegagalan belum ditutup.

**Klarifikasi.** "Batal Save As" harus membuktikan berkas asal tidak berubah
(hash sebelum/sesudah), bukan hanya UI kembali normal. "Pemulihan" harus dari
salinan sintetis, bukan data pemilik. "Versi masa depan" diuji terhadap versi
maksimum yang didukung, bukan angka skema yang kebetulan berikutnya. Kandidat
tidak boleh mencentang butir 4.

**Status.** TERTAHAN (VM Windows, crash drill, sertifikat/lingkungan).

### R5 • Jendela, DPI, monitor, aksesibilitas, cetak

**Rujukan.** `RELEASE-CHECKLIST.md` butir 5; `scripts/window-plan/`;
`STATUS-AUDIT.md` P1-02/P1-05; `AUDIT-RILIS.md`.

**Bukti yang diminta.** Jendela kedua, DPI berbeda, detach/reattach, cabut monitor;
navigasi keyboard dan pembaca layar; cetak bersih semua halaman (tanpa chrome UI).

**Yang ada sekarang (dibaca statis).** Harness window-plan bersifat sintetis dan
secara eksplisit tidak memberi PASS produk. Axe terbaru: 3 aturan/11 kemunculan
(bukan nol, dan bukan uji pembaca layar). Jalur cetak Chromium diuji dengan PyMuPDF
pada beberapa checkpoint; dialog cetak native Windows belum diuji. Panduan pengguna
belum diuji pengguna baru.

**Kandidat pembanding yang tersedia.**
- Harness window-plan dan `win-matrix.ps1`.
- Axe-core pada worksheet awal.
- PDF Chromium yang dibaca PyMuPDF.
- E2E cetak headless dengan stub dialog OS.

**Mengapa bukan pengganti.**
- Harness sintetis tidak membuktikan perilaku native DPI/monitor; README-nya sendiri
  menyatakan bukan PASS.
- Axe bukan pembaca layar dan bukan navigasi keyboard manual.
- Stub dialog OS bukan dialog cetak Windows.
- Pembacaan PDF membuktikan isi berkas, bukan alur cetak native.
- Detach/reattach dan cabut monitor membutuhkan perangkat/lingkungan nyata.

**Klarifikasi.** "Cetak bersih" berarti setiap halaman bebas penanda UI dan angka
target dapat dibaca pembaca independen; ini pernah gagal dan harus diuji ulang
pada kandidat. "Keyboard dan pembaca layar" adalah uji manual, bukan skor axe.
Kandidat tidak boleh mencentang butir 5.

**Status.** TERTAHAN (perangkat native, pembaca layar, manusia).

### R6 • Installer bertanda tangan, hash, acceptance Q10, review pemilik

**Rujukan.** `RELEASE-CHECKLIST.md` butir 6; `installer/README-INSTALLER.md`;
`RELEASE-SCORE.json` S14/S18.

**Bukti yang diminta.** Installer bertanda tangan; versi/commit dan SHA-256
tercatat; acceptance Q10 dijalankan; review pemilik.

**Yang ada sekarang (dibaca statis).** Resep installer, overlay konfigurasi, dan
verifier statis ada, tetapi README menyatakan persiapan, **bukan kelulusan**, dan
S18 tetap belum terbukti. `RELEASE-SCORE.json` S14 `FAIL` (P1-07/Q10 parsial,
`evidence: []`), S18 `BLOCKED`. Belum ada bukti installer bertanda tangan di
workspace; sertifikat dan mesin uji terisolasi belum tersedia.

**Kandidat pembanding yang tersedia.**
- `verify-recipe.mjs` (pemeriksaan statis).
- Dry-run `build-installer.ps1` (hanya mencetak perintah).
- Hash bundel web.
- Manifest installer dari attempt lain (bila ada di luar workspace; tidak dibuka).

**Mengapa bukan pengganti.**
- Verifikasi resep statis tidak membangun atau menginstal apa pun.
- Dry-run bukan artefak.
- Hash bundel bukan hash installer, dan hash bukan tanda tangan.
- Acceptance Q10 bukan P9; ia mencakup enam butir ini.
- Review pemilik adalah keputusan pemilik dan tidak dapat didelegasikan ke agen
  atau disimpulkan dari skor.

**Klarifikasi.** "Hash" tanpa tanda tangan dan perbandingan manifest belum cukup.
"Acceptance Q10" berarti keenam butir, bukan satu suite. "Review pemilik" tidak
boleh digantikan oleh `RELEASE-SCORE.json`; JSON itu sendiri menyatakan skor tidak
menggantikan keputusan pemilik.

**Status.** TERTAHAN (sertifikat, VM uji, acceptance lengkap, pemilik).

## 4. Daftar calon pembanding yang ditolak sebagai pengganti

| Kandidat | Boleh menjelaskan | Tidak boleh menggantikan |
|---|---|---|
| P9 penerimaan hijau | Regresi sintetis O/P | P0 tertutup, paritas fisik, acceptance Q10 |
| Dua tes `BUKTI` historis | Perilaku lama yang didokumentasikan | Kontrak penerimaan positif |
| T4 IA-4 = 2,5 | Satu kontrak rekonsiliasi | Seluruh P0 dan Q10 |
| Baca ulang PDF/XLSX = 35 | Satu fixture P0-02 | Seluruh dokumen satu revisi |
| E2E Chromium (20/21, 23/23, 25/25) | Jalur UI dengan IPC tiruan | Uji desktop Windows, simpan/print native |
| `bundle:r2`/`bundle:desktop` | Bundel web berhasil | Build EXE/GUI Windows |
| `cargo check` report-only | Klasifikasi aset privat hilang | Build Windows lulus |
| Native harness sandbox | Isolasi profil dan tes unit native | GUI, installer, DPI, dialog OS |
| Axe-core | Sebagian masalah ARIA | Pembaca layar dan keyboard manual |
| PDF Chromium + PyMuPDF | Isi dan penanda UI pada berkas | Dialog cetak native Windows |
| Injeksi kuota / rollback unit | Sebagian jalur gagal | Disk penuh, akses ditolak, crash, jurnal |
| N6 31/31 | Kontrak skema sintetis | Berkas terpotong/disk Windows |
| Resep installer + verifier statis | Kesiapan bahan | Installer bertanda tangan dan terpasang |
| Hash artefak | Identitas berkas | Tanda tangan, acceptance, review pemilik |
| `RELEASE-SCORE.json` | Penilaian kontrol | Keputusan pemilik |

Aturan: kandidat tidak dijumlahkan, tidak dirata-ratakan, dan tidak menaikkan status
butir mana pun.

## 5. Risiko tersisa

1. **Angka bisa basi.** `RELEASE-SCORE.json` diperbarui 2026-12-19; `TEST-RESULTS.md`
   memuat beberapa checkpoint (`ee8006d`, `c73601a`, dan pembaruan cetak/Kurva S);
   `docs/TESTING.md` berbasis `c73601a`. Angka P9 berbeda antar-checkpoint
   (41/41 vs 70/70) karena basis berbeda, bukan karena salah satu pasti keliru.
2. **Dokumen bukan pengukuran.** Tanpa menjalankan uji, saya tidak dapat memastikan
   angka dokumen masih berlaku pada HEAD ini. Indeks ini sengaja tidak mengklaim
   pengukuran ulang.
3. **Enam butir checklist dapat berubah.** Bila `RELEASE-CHECKLIST.md` diubah,
   indeks ini harus dipetakan ulang; indeks tidak otomatis mengikuti.
4. **Lingkungan tidak tersedia.** Windows native, Rust/MSVC, WebView2, VM uji
   installer, sertifikat tanda tangan, perangkat DPI/monitor, pembaca layar, aset
   privat, dan data pemilik tidak ada di workspace ini. R2–R6 tidak dapat ditutup
   di sini.
5. **Bukti eksternal tidak diperiksa.** Jalur bukti MC4 di luar workspace tidak
   dibuka; klaim attempt MC4 tidak diverifikasi dan tidak dihitung sebagai bukti MC5.
6. **Risiko terbesar adalah substitusi diam-diam.** Bahaya utamanya bukan angka
   merah, melainkan kandidat hijau yang dianggap menutup butir native. Aturan
   non-substitusi di atas harus dipertahankan pada review Q10.

## 6. Batas verifikasi

- Hanya membaca berkas di workspace (antara lain): `AGENTS.md`,
  `RELEASE-CHECKLIST.md`, `ROADMAP.md`, `RELEASE-SCORE.json`, `STATUS-AUDIT.md`,
  `TEST-RESULTS.md`, `HANDOFF.md`, `SWARM-STATUS.md`, `AUDIT-RILIS.md`,
  `LAPORAN-AUDIT.md`, `PERFORMANCE.md`, `docs/TESTING.md`, `docs/CI.md`,
  `installer/README-INSTALLER.md`, `scripts/native-harness/README.md`,
  `scripts/check-windows.ps1`, `P9/run.mjs`, `P9/tests/`, `P9/support/`,
  `docs/panduan/README.md`.
- Tidak ada perintah, uji, build, atau instalasi yang dijalankan.
- Tidak ada berkas di luar `docs/mc5/` yang ditulis.
