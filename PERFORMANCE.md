# Kinerja

Benchmark historis 100.000 item: p95 operasi domain berbasis indeks 0,772 ms vs 91,33 ms tanpa indeks. Bukan angka latensi UI atau klaim percepatan putaran ini. Evaluator tabel baru membangun peta sel sekali per tabel; belum ada benchmark sebelum/sesudah untuk rumus, penggunaan memori, loading UI atau ekspor fisik. Ukur Q8 pada 50/500/1.000/10.000/100.000 item sebelum memberi target kinerja rilis.

## Q8 (attempt `Q8-att2-fcae9e`, 20 Desember 2026)

Harness: `app/next/bench` (`node bench/run.mjs --mode=all --out=<bukti>`; mode `scale`, `multi`, `export`, `micro`, `table`). Anggaran performa ditetapkan sebelum pengukuran di `app/next/bench/budget.json` (BENCH0). Bukti mentah: `outputs/MC4-Control/evidence/Q8/Q8-att2-fcae9e/`.

### Optimasi evaluator tabel volume

Evaluator tabel dipakai layar worksheet, RAB, dokumen dan konteks rumus baris fokus:

- `evaluateTableA12`/`tableFormulaContextA12` (volumeA12): urutan kolom logis, huruf alamat A1 dan kunci parameter dihitung sekali per tabel, bukan dibangun ulang per sel/baris (sebelumnya O(baris × kolom²) peta).
- Lexer rumus (volumeP3): set nama "dikenal" huruf kecil di-cache per identitas konteks dan peta alias, tidak lagi di-`toLowerCase` untuk setiap evaluasi sel.
- Hasil evaluasi tabel dan peta sel konteks di-memo per identitas objek tabel. Tabel tidak pernah diubah di tempat di repo ini; memo gugur bila `rows`/`columns` diganti. Asumsi imutabilitas sama dengan memo `compute`/`summarize` yang sudah ada.

### Sebelum → sesudah (p50; dua sampel tiap sisi, mesin 8 vCPU dipakai bersama)

| Ukuran tabel | eval dingin sebelum (ms) | eval dingin sesudah (ms) | konteks p95 sebelum (ms) | konteks p95 sesudah (ms) |
|---|---|---|---|---|
| 1.000 baris × 12 kolom | 206 / 271 | 83 / 122 | 11,9 / 6,9 | 0,005 / 0,004 |
| 5.000 baris × 12 kolom | 740 / 832 | 350 / 432 | 47,2 / 48,4 | 0,005 / 0,006 |

Evaluasi ulang tabel yang sama: ~190 ms → ~0,001 ms (memo). Angka bergantung beban mesin; arah perbaikan konsisten di semua sampel.

Akurasi: keluaran numerik identik pada setiap ukuran sebelum dan sesudah (1.000 baris = 104.931,49; 5.000 baris = 525.542,01; jumlah baris terisi sama).

### Status anggaran (run `final`, semua mode)

| Metrik | Aktual | Target | Status |
|---|---|---|---|
| switch.p95 | 0,598 ms | ≤ 200 ms | DALAM ANGGARAN |
| hsd.edit.p95 | 1,115 ms | ≤ 1.000 ms | DALAM ANGGARAN |
| search100.p95 | 0,521 ms | ≤ 300 ms | DALAM ANGGARAN |
| paste100.ms | 1,858 ms | ≤ 2.000 ms | DALAM ANGGARAN |
| compute100.ms | 0,447 ms | ≤ 2.000 ms | DALAM ANGGARAN |
| multi.project.mib | 15,103 MiB | ≤ 64 MiB | DALAM ANGGARAN |

Metrik tabel (eval/konteks) masih `BELUM ADA ANGGARAN`: angka baseline sebelum/sesudah, bukan klaim lulus rilis.

Tidak terukur di lingkungan headless ini: startup dingin/hangat aplikasi, latensi UI interaktif, dan native Windows/DPI/installer (lihat `budget.json` → `unavailable`). Regresi terkait: P9 70/70, domain 44/44, ref rumus 4/4, worksheet volume 13/13, Q6 7/7, O8-B1 benchmark penuh lulus.
