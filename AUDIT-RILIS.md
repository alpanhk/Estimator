# Audit kesiapan rilis Titik Rancang Estimator

**Keputusan: jangan publikasikan sebagai estimator produksi.** Pratinjau sintetis layak untuk umpan balik, bukan penawaran. Kesalahan diam-diam pada volume lebih mendesak daripada desain baru.

## Cakupan dan bukti

Snapshot lokal yang tersedia: basis `1d083e0` dengan patch Q1/T4 pada working tree (PR #1 sudah memuat commit `113bd5e`). Tidak ada lampiran lain yang teridentifikasi pada pesan ini; hasil tidak mencakup berkas yang hanya tersedia di perangkat pemilik. Tidak ada pengubahan ekspektasi tes. Angka di bawah tidak dijumlahkan antar-suite karena tumpang tindih.

| Pemeriksaan | Hasil |
|---|---|
| `node P9/run.mjs` dari akar | 34/39; lima gagal. T4 dan regresi tambahan lulus. |
| `npm run check:r2` dari `app/next` | TypeScript, lint, domain lulus; berhenti pada kontrak desktop. |
| `npm run test:domain` | 44/44. |
| `npm run test:desktop` | 5/10; lima memerlukan shell/berkas historis `app/next/src-tauri`, tidak tersedia. Tes adapter/mock bukan bukti desktop. `app/studio/src-tauri` ada; pastikan target rilis kanonis sebelum memindahkan kontrak. |
| `npm run test:r2` | Berhenti di `qa-p04` (8/9): bukti PDF/XLSX native `p2-parity.json` tidak tersedia. Ini tidak membuktikan paritas native salah maupun benar. |
| `node tests/run-report-group.mjs tests/r2/qa-e2e.test.ts` | 0/1, Edge/Chrome tidak ditemukan; skenario interaktif belum berjalan. |
| `node tools/qa/run-p1p2.mjs` | 133/169 dalam subtes yang dilaporkan; 36 gagal, campuran kontrak, berkas aktual/privat yang tidak disertakan, browser, dan bukti native. Bukan 36 bug produk yang terbukti. |
| `node --test tests/{n3-parity,wiring-l91,excel-save-pick,export-print-l96,legacy-unification-l95,lint-compute-l113}.test.mjs` (ekspansi Bash) | 62/64; `next/src-tauri/src/security.rs` dan `studio/public/fonts/dm.woff2` tidak tersedia. |
| `npm run bundle:desktop` | Bundel HTML/CSS/JS berhasil (~1,84 MB), tanpa `src/href` eksternal dan `_next` menurut bundler. Bukan build EXE atau tes runtime. |

## Temuan berurutan

| Prioritas | Temuan | Tindakan dan kriteria selesai |
|---|---|---|
| P0 | T1: reorder langsung dan pemulihan preferensi mengubah arti A1; satu skenario menghasilkan 37,15 dari seharusnya 84,8. | Pertahankan identitas sasaran referensi; regresi lintas baris, range, hide, reorder berulang, undo dan simpan-buka. |
| P0 | T5: RAB 35, laporan 999. | Satu hasil evaluasi untuk revisi yang sama; baca balik angka PDF/XLSX dan cadangan volume, bukan hanya cek berkas dibuat. |
| P0 | T2/T3: siklus sel dapat terlihat sah dari cache; diagnostik lintas gedung tidak sepakat dengan resolver. | Deteksi jalur yang sama di resolver dan diagnostik, uji propagasi galat, hindari mencetak cache sebagai hasil valid. |
| P0 gerbang desktop | Belum ada bukti installer, migrasi 6/7/8, rollback saat disk penuh, pemulihan crash, maupun buka ulang nyata di Windows. | Jalankan uji salinan sintetis di Windows, verifikasi berkas induk tidak berubah saat gagal, baca balik dan catat hash. Audit DPI, detach/reattach dan pencabutan monitor. |
| P1 | `p2-aktual-2`: mapping M01 eksplisit gagal karena selisih nama; skenario manual tidak mencapai pesan perlindungan override yang diharapkan. | Pastikan aturan identitas, alias dan satuan dengan pemilik; jangan melonggarkan validasi hanya demi tes. Tambah kasus eksplisit/manual dengan fixture sintetis. |
| P1 | `p2-e-1`: Dokumen 09 menampilkan `compute()`/`wiring A12` dan deskripsi lama. | Tulis catatan pengguna berdasarkan sumber volume yang benar; simpan rincian teknis hanya di jejak audit. |
| P1 | CI mencampur regresi kode dengan arsip lama, harga privat, bukti native dan runtime yang tidak tersedia. Tes `BUKTI` untuk T2/T5 juga bertentangan dengan kontrak perbaikan. | Pisahkan suite sintetis wajib, suite rilis native wajib, dan bukti historis yang dipertahankan tanpa edit. Jangan menyamakan bukti historis dengan penerimaan; sepakati perubahan struktur suite sebelum T2/T5 ditutup. |
| P1 | Pratinjau Next dev terdahulu memblokir aset pada origin Arena; bundel statis menghindari jalur itu, tetapi HTTP 200 bukan uji alur kerja. | Browser E2E: mulai proyek, edit, undo, reload, buka, ekspor. Uji Chrome/Edge dan catat galat konsol. |

## Penilaian berbobot: 41/100 untuk kesiapan rilis snapshot ini

| Dimensi | Skor | Dasar |
|---|---:|---|
| Integritas hitung dan Multi-RAB | 12/25 | Fondasi dan T4 terbukti; lima regresi P9 masih gagal. |
| Dokumen dan ekspor | 9/20 | Jalur sintetis sebagian lulus; ada cache basi dan paritas native belum terbukti. |
| Simpan, migrasi dan pemulihan | 7/20 | Mock dan beberapa kontrak lulus; belum ada uji disk/Windows yang memadai. |
| UX, aksesibilitas dan kinerja | 6/15 | Bundel berhasil, tetapi alur interaktif utama belum terverifikasi pada lingkungan audit. |
| CI, instalasi dan distribusi | 7/20 | Typecheck/lint/domain baik; suite rilis merah dan installer belum terbukti. |

Skor menilai kekuatan bukti, bukan persentase fitur yang sudah dibuat. Satu P0 terbuka tetap menghentikan rilis sekalipun skornya naik.

## Roadmap operasional menuju rilis

Perkiraan **26–42 hari kerja satu pengembang**, ditambah antrean review, akses Windows, dan validasi lokal pemilik. Ini rentang perencanaan, bukan tanggal rilis. Jangan menunggu data harga aktual untuk membenahi mesin atau menguji fixture sintetis.

| Tahap | Estimasi | Bukti keluar |
|---|---:|---|
| Q1 integritas volume | 4–6 hari | Lima kegagalan tersisa diselesaikan; suite penerimaan hijau dan bukti historis terpisah dengan persetujuan. |
| Q2–Q4 worksheet, Multi-RAB, jendela | 5–8 hari | Alur keyboard/fokus/undo, edit dua lembar, konflik, shared HSD, simpan-buka, dan matriks jendela Windows lulus. |
| Q5–Q7 harga, volume, dokumen | 6–9 hari | Mapping sintetis, override, pekerjaan bebas, 36,3→36,0 m², 12 kolom dan pilihan kustom; angka serta subtotal diverifikasi dari berkas fisik. |
| Q8 performa | 2–4 hari | Baseline vs hasil pada fixture besar; ukur p95 input, pindah sheet, ekspor, memori; verifikasi akurasi tidak mundur. |
| Q9 penyimpanan | 4–7 hari | Skema lama, Save As, jurnal, disk penuh, buka ulang, tolak versi asing tanpa menimpa. |
| Q10 kandidat rilis | 5–8 hari | CI bersih, build CLI/GUI dari checkout bersih, installer + hash, uji Edge dan Windows nyata, review pemilik dan uji pemulihan. |

Ubah “100× lebih baik” menjadi target yang dapat diperiksa: nol P0 terbuka, nol perbedaan angka yang tak dijelaskan antara layar dan ekspor, seluruh alur kritis lulus, dan rollback terbukti. Sasaran awal untuk dibakukan setelah baseline: p95 respons edit ≤100 ms, pindah sheet ≤300 ms pada perangkat referensi, dan ekspor proyek sintetis besar ≤5 detik. Jangan mengklaim kelipatan peningkatan tanpa pengukuran. Sebelum publikasi, cek lisensi aset, tanda tangan installer, privasi, dukungan, aksesibilitas keyboard/kontras, dan petunjuk backup. Belum ada audit menyeluruh untuk area itu.

## Audit lanjutan — Chromium nyata, suite O/P diperluas

Tidak ada perubahan kode produk pada putaran audit ini. Temuan berikut memperbarui batasan browser di atas: Chromium Linux berhasil dijalankan dengan paket sementara `@sparticuz/chromium` dan runtime pustaka NSS yang ikut paket, di luar repo. Tidak memakai data proyek asli.

| Pemeriksaan tambahan | Bukti |
|---|---|
| 67 berkas `*.test.ts` non-R2, dijalankan terpisah lewat `tests/run-report-group.mjs` | **728/731**; perincian tiga kegagalan di bawah. Cakupan meliputi domain, Multi-RAB, volume, dokumen, format proyek dan integrasi. Tidak dijumlahkan dengan audit pertama. |
| 11 berkas `*.test.tsx` lewat `tests/multiO/2-run.mjs` | **63/63**; kontrak komponen, bukan 63 alur browser. |
| `EDGE_PATH=<wrapper Chromium> node tests/startup-2027-headless.mjs` | Lulus; kemajuan 0→20→40→60→80→100, overlay dilepas setelah siap, `.app` terpasang, nol galat konsol. |
| `node tests/run-report-group.mjs tests/r2/qa-e2e.test.ts` dengan jalur browser QA diarahkan sementara ke Chromium | **20/21 cek internal**; wrapper TAP asli tetap gagal pada X15. Pencarian katalog, pilih cakupan, pratinjau dan batal, apply, fokus, undo/redo, reload, override, dan filter wilayah lulus dengan fixture IPC. Bukan engine Rust atau simpan disk native. |
| Baca ulang PDF X15 dengan PyMuPDF | Satu halaman; angka target **790.000,00** ditemukan pada subtotal dan total akhir. Checker zlib lama tidak menemukannya: negatif palsu untuk angka pada Chromium ini. Namun PDF print-media halaman utama **juga memuat ribbon, Navigator, Properties, serta status internal**; ini temuan terpisah. Jalur popup cetak terisolasi perlu diuji sendiri sebelum menyimpulkan semua ekspor bocor. |
| `tests/multiO/8-bench-full.test.ts` | Fixture 100.000 item: lookup/pindah berbasis indeks p95 **0,772 ms** vs **91,33 ms** tanpa indeks (~118×) pada benchmark ini; bukan kecepatan UI keseluruhan atau peningkatan dari patch audit. |
| `npm audit --json` | Registry melaporkan nol advisori pada dependensi npm saat diperiksa; tidak mencakup Rust, aplikasi, atau konfigurasi desktop. |

### Temuan tambahan dan urutan tindak lanjut

1. **P1 — Isolasi cetak.** PDF via Chromium print-media halaman utama memuat chrome aplikasi bersama dokumen. Uji Ctrl+P dan tombol Cetak/PDF secara terpisah; keluaran pelanggan hanya boleh berisi dokumen yang dipilih. Tambah regresi PDF yang memastikan angka target ada dan penanda ribbon/internal tidak ada.
2. **P1 — Verifikator PDF rapuh.** X15 mencari angka lewat jalur zlib; parser PDF independen membuktikan angka ada. Ganti verifikasi berbasis isi halaman, bukan longgarkan kontrak. Jangan menutup temuan kebocoran UI hanya karena angka benar.
3. **P1 — Gerbang paket desktop.** `app/studio/src-tauri` tersedia, tetapi konfigurasi menetapkan `bundle.active=false`, mendeklarasikan `icons/icon.ico` yang tidak ada di snapshot, dan menunjuk `../dist-desktop` (dibuat melalui `npm run bundle:r2`, bukan `bundle:desktop`). Tidak ada Cargo pada sandbox. Ini penghambat/batasan reproduksi rilis, bukan hasil percobaan build Windows.
4. **P1 — QA browser bergantung jalur Windows.** Runner E2E mencari executable pada lokasi hard-coded. Startup sudah mendukung `EDGE_PATH`, E2E perlu pilihan serupa supaya CI Linux bisa menguji alur yang sama tanpa symlink sementara.
5. **P1 — Cakupan shared HSD dengan pustaka lengkap belum terbukti.** `3-hsd-bersama` gagal karena wilayah 3374 tidak ada (nol wilayah); `5-window-o16-sync` gagal sebelum skenario konflik karena tidak ada mapping referensi universal tunggal. Tambah fixture sintetis mandiri yang mencapai skenario undo/redo dan konflik. Jangan labeli sebagai bug sinkronisasi native yang sudah terbukti.
6. **P2 — Tes versi proyek tertinggal.** `N6-A04` memakai `SCHEMA + 1` (7) sebagai versi masa depan. Skema 7 kini dikenal tetapi berkas tanpa `multiRab` ditolak secara tepat. Uji versi masa depan terhadap versi maksimum yang didukung, dan pertahankan regresi khusus skema 7 tanpa `multiRab`. Temuan ini bukan penerimaan berkas cacat.
7. **P1 — Gerbang distribusi belum terlihat dalam checkout.** Tidak ditemukan workflow `.github` atau berkas `LICENSE` terlacak. Verifikasi pipeline rilis dan hak distribusi aset dengan pemilik, jangan menyimpulkan proyek tidak berlisensi hanya dari snapshot.

Penilaian rilis tidak dinaikkan hanya karena cakupan tes lebih luas: P0 integritas tetap terbuka. Windows native, uji kegagalan disk, build installer bertanda tangan, alur desktop lintas monitor, aksesibilitas menyeluruh, dan validasi katalog pemilik masih belum diuji. Perbaikan pertama tetap Q1, kemudian isolasi cetak dan gerbang browser/desktop di atas. Artefak sintetis besar tidak ditambahkan ke Git.

## Verifikasi lanjutan — kegagalan simpan web dan aksesibilitas

Lingkungan: Chromium Linux, bundel `npm run bundle:desktop` disajikan lewat HTTP lokal, profil browser baru, viewport 1366×900, data sintetis. Audit dengan Puppeteer dan axe-core sementara; kode produksi tidak diubah. Uji browser ini tidak menyentuh berkas estimator milik pengguna.

| Skenario | Status | Bukti dan batasan |
|---|---|---|
| Tambah pekerjaan → simpan otomatis → muat ulang | **Lulus** | Satu pekerjaan ada di proyek aktif dalam `tr.project.v1` dan bertahan setelah muat ulang. Dialog `beforeunload` muncul dan dikonfirmasi. Ini penyimpanan browser, bukan Save As ke berkas. |
| Injeksi `QuotaExceededError` pada `Storage.prototype.setItem` khusus kunci proyek | **Lulus** | Setelah pekerjaan kedua ditambahkan, UI menampilkan `Gagal simpan`, dua pekerjaan tetap terlihat, dan string snapshot lama identik byte demi byte. Hanya penulisan kunci proyek yang diinjeksi; bukan uji disk fisik. |
| Pulihkan penulis storage → `Ctrl+S` | **Lulus** | Dua pekerjaan terbaca kembali dari penyimpanan browser setelah mencoba simpan ulang; tidak ada galat JavaScript runtime pada alur ini. |
| Permintaan jaringan saat boot dan mutasi RAB | **Lulus terbatas** | Tercatat hanya `/`, `/app.js`, dan `/app.css` ke origin lokal pada alur ini; bukan audit privasi/telemetri seluruh fitur. |
| Axe WCAG 2.0/2.1 A dan AA pada worksheet awal | **Gagal** | Empat aturan, 13 kemunculan node lintas aturan; bukan 13 bug unik dan bukan audit screen reader lengkap. |

### Aksesibilitas: empat temuan baru

| Temuan | Dampak axe / kemunculan | Tindak lanjut |
|---|---|---|
| Struktur ARIA tidak memiliki anak dengan role yang diwajibkan, contoh `.rb-tabs` | Kritis / 2 | Cocokkan struktur tab dengan role aktual; uji fokus keyboard dan relasi tab-panel. |
| Nilai atribut ARIA tidak valid pada `#multi-open` | Kritis / 1 | Pastikan state dan relasi ARIA valid untuk kondisi tertutup dan terbuka. |
| Label visual tidak cocok dengan nama aksesibel, contoh tombol `rab.up` | Serius / 5 | Sertakan teks visual pada nama aksesibel agar navigasi suara dapat merujuk ke label yang terlihat. |
| Elemen interaktif bersarang, contoh `.doc` | Serius / 5 | Pisahkan target interaksi dan pastikan urutan fokus tidak melewati kontrol. |

### Matriks penutupan audit rilis

- **Gagal / P0:** integritas referensi dan siklus, kesetaraan RAB–laporan untuk cache basi. Jalankan P9 lagi setelah perbaikan kode; jangan ubah ekspektasi kontrak.
- **Gagal / P1:** isolasi print-media halaman utama, empat aturan aksesibilitas, dan suite CI rilis yang masih bergantung pada bukti historis. Ulangi PDF dengan pembaca independen dan uji tombol cetak/popup tersendiri, lalu ulangi axe dan validasi manual keyboard/screen reader pada panel kritis.
- **Lulus terbatas:** browser startup, edit/autosave/reload, simulasi kuota dan retry, E2E katalog dengan IPC tiruan, serta benchmark domain. Tidak menutup gerbang native.
- **Belum diuji:** build bersih dan instalasi Windows, simpan atomik/disk penuh/crash, round-trip skema lama pada berkas native, paritas TS–Rust dengan PDF/XLSX fisik, DPI/detach/monitor kedua, aksesibilitas screen reader, privasi lintas fitur, dan lisensi distribusi. Tetapkan mesin Windows dengan WebView2, toolchain Rust/Tauri, aset yang berhak didistribusikan, dan fixture sintetis sebelum eksekusi gerbang ini. Nilai rilis tetap sementara.

## Audit konkurensi dan rollback impor — dua cacat baru

**P0 — Dua tab browser dapat menimpa perubahan secara diam-diam.** Direproduksi dengan Puppeteer pada bundel web, dua tab dalam profil/asal HTTP yang sama dan proyek sintetis kosong. Kedua tab dibuka sebelum ada perubahan. Tab A menambah dua pekerjaan dan menyimpannya; tab B membaca snapshot storage berisi dua pekerjaan, tetapi worksheet-nya masih kosong. Tab B kemudian menambah satu pekerjaan. Snapshot proyek yang dipakai saat muat ulang turun dari **2 ke 1**; tab A masih menampilkan 2, tab B menampilkan 1. Ini bukan simulasi IPC: Chromium menggunakan `localStorage` asli. Status verifikasi baca-balik hanya memastikan tulisan sendiri tersimpan, bukan memastikan revisi lain tidak tertimpa. **Mitigasi sementara:** gunakan satu tab per profil/origin; buat cadangan berkas sebelum berpindah sesi. **Kriteria perbaikan:** edit dari snapshot lama harus ditolak atau digabung secara eksplisit, bukan menimpa; uji autosave, Ctrl+S, dan muat ulang dengan dua tab. Jangan mengandalkan pemeriksaan baca-lalu-tulis tanpa jaminan atomis untuk konflik simultan.

**P1 — Impor yang dibatalkan menghapus riwayat undo/redo proyek aktif.** Direproduksi dengan probe domain sintetis lewat `node tests/run-report-group.mjs`: buat proyek, tambah dua pekerjaan, undo sekali (undo=1, redo=1), lalu impor payload proyek yang valid dengan `QuotaExceededError` yang hanya memblokir penulisan `tr.project.v1`. Impor mengembalikan `ok:false` dan menyatakan “tidak ada yang berubah”. Daftar proyek dan snapshot tersimpan tetap sama, tetapi undo/redo turun ke **0/0** dan satu cadangan tambahan tertinggal. Probe mencapai semua assertion dan mencetak hasil sebelum runner diterminasi karena masih ada handle terbuka; bukan suite lulus bersih. Cabang rollback `importProjectText` memang mengisi `undo: [], redo: []`. **Kriteria perbaikan:** pertahankan riwayat sesi dan jelaskan hasil cadangan saat transaksi impor gagal; uji undo dan redo benar-benar berfungsi sesudah gagal impor. Jangan mengubah data/proyek asal untuk membuktikan skenario ini.

Temuan ini menambah gerbang rilis web: selain Q1, konflik antar-tab harus dicegah sebelum menyarankan penggunaan untuk proyek nyata. Windows native tidak dicakup oleh kedua uji di atas.

## Audit Kurva S — cakupan gedung dan pekerjaan

Tiga reproduksi sintetis ditambahkan pada `app/next/tests/multiO/7-kendali.test.ts`, tanpa mengubah kode aplikasi atau assertion lama. Jalankan `cd app/next && node tests/run-report-group.mjs tests/multiO/7-kendali.test.ts && npm run typecheck`: **21/21**, tiga di antaranya mendokumentasikan perilaku sekarang, bukan kelulusan perbaikan.

| Temuan | Data dan hasil |
|---|---|
| **P1 — Jadwal dan Dokumen 29 tidak menggabungkan gedung.** `JadwalDoc` memanggil `activities(p)`/`sCurve(p)` pada RAB aktif, Dokumen 29 menghitung dari `ctx.p`. | A Rp100.000, durasi 2 minggu; B Rp300.000, durasi 4 minggu. Minggu 2: Jadwal A 100%, Jadwal B 50%, **Multi-RAB → Kendali 62,5%** tanpa berubah saat sheet aktif ditukar. PV akhir Dokumen 29 berubah Rp100.000→Rp300.000 saat tab diganti; Kendali tetap Rp400.000. Beri label cakupan eksplisit dan sediakan keluaran gabungan, bukan mengganti semua laporan per-sheet diam-diam. |
| **P0 — Pekerjaan bebas dapat hilang tanpa peringatan cakupan.** `createSchedule` membuat kegiatan dari bab daun; `activities` hanya membaca baris grup. | RAB Rp400.000 berisi bab terjadwal Rp100.000 dan pekerjaan bebas Rp300.000 di luar bab. Jadwal tampil **100%**, tetapi PV akhir Kendali hanya **Rp100.000**. Tidak ada peringatan `tanpa-jadwal` karena sheet sudah mempunyai satu aktivitas. Jangan paksa pekerjaan bebas masuk AHSP/bab; dukung pemetaan kegiatan yang eksplisit dan cegah klaim cakupan penuh. |
| **P1 — Gedung tanpa jadwal tidak menambah kurva.** | Dua gedung, total Rp400.000, hanya A Rp100.000 yang terjadwal. Kendali berhenti di **25%** dengan PV Rp100.000 dan peringatan `tanpa-jadwal` untuk B. Ini bukan alasan membuat jadwal otomatis tanpa keputusan pengguna; tampilkan pekerjaan dan nilai yang belum masuk grafik. |

Kriteria perbaikan: pilih lingkup RAB/gedung/semua gedung dengan jelas; agregasi hanya sekali per identitas sheet, selaraskan tanggal mulai, dan tampilkan cakupan jadwal (nilai terjadwal, nilai belum terjadwal, alasan, dan daftar pekerjaan). Cegah penghitungan ganda jika satu pekerjaan dapat dipetakan ke aktivitas sendiri atau bab. Uji pertukaran sheet aktif, gedung belum dijadwalkan, pekerjaan bebas, nilai nol, tanggal mulai berbeda, dan kesamaan tampilan dengan PV pada PDF/XLSX. Jangan mengubah makna progres aktual atau menebak durasi. Belum ada audit terhadap berkas proyek pengguna atau tampilan Windows.
