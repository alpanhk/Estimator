# SWARM status — checkpoint implementasi

Kapasitas terukur: **2 CPU, RAM 3,8 GiB, tanpa swap**. Satu agen penulis; tidak ada fasilitas sub-agent. Dua slot shell digunakan untuk pekerjaan/modul dan suite independen; **0 worker aktif** saat checkpoint. Pemilik file dipisah: slot kalkulasi `volumeP4/P7` dan P9; slot data `store/project` dan tes rollback/storage. Tidak ada klaim percepatan 1000×; P9 ~5–8 detik, tes terarah terakhir ~3 detik, typecheck + lint ~41 detik pada sandbox ini. Belum cukup data untuk memperbarui estimasi total secara andal; 26–42 hari kerja tetap kisaran perencanaan awal, belum memasukkan perluasan konflik dan jadwal.

## Graf dependensi dan jalur kritis

- **A/F/Q1** (alamat, range, evaluator, presisi) → **G/Q7** (08/09, ekspor + baca balik) → **J/Q10** (paritas TS/Rust + angka fisik) → **K/Q10** (kandidat rilis).
- **F/H/Q2** (worksheet/fokus) → **C/Q3** (Multi-RAB) → **C/H/Q4** (dock/jendela/DPI) → J/K. **E/Q5** (identitas harga, override, satuan) + C → **F/Q6** (rekonsiliasi lintas sheet) dan **D** (jadwal/bobot/kalender/29) → G/J.
- **B/Q9** (konflik, simpan, migrasi, rollback) independen dari pekerjaan evaluator; B → J/K. **I/Q8** dapat mengukur baseline sekarang; optimasi akhir bergantung A/F/G dan harus menjaga hasil. J mengeksekusi tes segera per modul; K frontend/CI independen, Windows/Rust/packaging menunggu environment dan aset yang sah.
- Jalur kritis: P0 angka, penyelesaian konflik penyimpanan simultan, cakupan Kurva S, kemudian pembuktian Windows/berkas fisik. Jangan menunggu validasi harga aktual untuk fixture sintetis.

## Lima belas temuan (ID dari LAPORAN-AUDIT.md)

| ID | Status checkpoint |
|---|---|
| P0-01 | Terbuka: A1/range saat reorder dan preferensi. |
| P0-02 | T5 tabel tanpa referensi graf diperbaiki dan berkas 35 diverifikasi; tabel graf/cadangan/paritas belum ditutup. Tes bukti historis 999 tetap utuh dan sekarang gagal sesuai konflik ekspektasi. |
| P0-03 | T3 lintas gedung diperbaiki dan diuji; T2 siklus A1 masih terbuka. |
| P0-04 | Guard snapshot tertinggal memblokir reproduksi dua tab sekuensial; revisi simultan belum aman secara atomik, tetap P0. |
| P0-05 | Terbuka: cakupan Kurva S pekerjaan bebas. |
| G0-01 | Terhambat: tidak ada Windows native/Cargo dalam sandbox. |
| P1-01 | Terbuka: Jadwal/29 masih per sheet dan cakupan belum eksplisit. |
| P1-02 | Terbuka: isolasi cetak dan pembaca PDF dalam QA. |
| P1-03 | Rollback undo/redo diperbaiki; penyajian status cadangan otomatis belum ditinjau. |
| P1-04 | Terbuka: aturan identitas M01/override. |
| P1-05 | Terbuka: empat aturan aksesibilitas. |
| P1-06 | Terbuka: bahasa internal Dokumen 09. |
| P1-07 | Terbuka: struktur suite/CI/fixture, termasuk keputusan menjalankan tes BUKTI secara terpisah. |
| P1-08 | Terhambat sebagian: installer, aset, native; bundel web berhasil. |
| P2-01 | Terbuka: kontrak versi masa depan tertinggal. |

## Hasil dan checkpoint Git

- P9 **37/41**, empat gagal: dua T1, satu kontrak T2 dan satu tes `BUKTI` historis T5; **tidak ada ekspektasi asli diubah**. T3, T4, kontrak T5 dan kedua regresi baru lulus. P9 mentah belum hijau.
- Tes terarah: P4 **11/11**, P7 **25/25**, P8 **17/17**, rollback **1/1**, snapshot **1/1**. Typecheck dan lint lulus. Browser dua tab: snapshot tetap 2, UI tab lain memuat edit lokal dan melaporkan kegagalan simpan. Bukan tes simultan atau native.
- Recovery: tes rollback awal memperlihatkan properti opsional `filePaths: undefined` dan timer store terbuka. Verifikasi diarahkan ke nilai sesi yang relevan dan interval fixture tidak menahan proses; undo/redo benar-benar dipanggil. Probe browser lama menunggu hasil hilang data; diganti probe yang memeriksa konflik dan data selamat.
- Commit implementasi: `e6e15d8` T3, `a19e3eb` T5, `d010afb` rollback impor, **`d13bc06`** guard browser. Commit dokumentasi menyusul pada PR yang sama.
- Berikutnya: T1/T2 dengan satu evaluator bersama dan range stabil; transaksi lintas tab yang benar-benar atomik; cakupan Jadwal/Kurva S; lalu gerbang Q2–Q10. Belum ada kelulusan akhir atau merge.

## Pembaruan putaran berikutnya

Checkpoint kode **`ee8006d`**; lihat status mutakhir [STATUS-AUDIT.md](STATUS-AUDIT.md), ringkasan terstruktur [SWARM-STATUS.json](SWARM-STATUS.json), dan [TEST-RESULTS.md](TEST-RESULTS.md). Dua slot shell dipakai paralel untuk kalkulasi, jadwal, tes browser, schema dan build; tidak ada sub-agent/worker tersisa. P9 penerimaan **41/41**, dua bukti lama lulus pada revisi historis dan gagal bila dipaksa terhadap kode baru. Jadwal cakupan, bahasa laporan, dan sebagian ARIA diverifikasi; rilis masih tertahan oleh Q9 simultan, referensi eksplisit, cakupan ekspor dan Windows. Tidak ada estimasi baru yang terukur untuk total pekerjaan.

## Checkpoint lanjutan cetak/jadwal

Dua jalur shell dipakai untuk typecheck/regresi dan Chromium. E2E 23/23 pada rerun setelah kegagalan snapshot save-before-reload diperjelas; tidak ada pekerja aktif. P1-02 lulus untuk skenario Chromium, P1-01 parsial melalui Dokumen 29 aktif/gabungan. Jalur kritis kini transaksi browser simultan, jadwal pekerjaan bebas, graph P4 dan Windows. Lihat TEST-RESULTS.md untuk bukti dan batasan.

Cakupan Dokumen 29 diperluas pada `63d3cc8`; dua slot shell dipakai pada verifikasi integrasi. Kendali 25/25, termasuk baca balik XLSX. Berikutnya: jadwal pekerjaan bebas, PDF fisik/E2E pemilih, lalu transaksi browser simultan dan Windows. Tidak ada worker aktif.
