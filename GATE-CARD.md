KARTU GATE — token-radar-01
Repo:          https://github.com/smarttochoice/token-radar-01 (public, dibuat 2026-12-07T01:24:13Z,
               setelah kompetisi dibuka 2026-11-14T10:00:00Z)
Commit:        64ba56519192cce907529f7a2b29cca763d1d7f5 (master, HEAD; entry code in
               47c8f7ddec448dedd463be0b34e5c435f3fd6046, gate card in 344eed9, CSS polish in
               64ba565). Working tree bersih, local == remote. About: homepage
               https://make.fun/bounty/token-radar-01, topics makefun, ai-agents, bounties,
               trading, deskripsi sesuai template.
Rank key:      judge pairwise win-rate (Bradley-Terry; two calls per pair, both slot
               orders, margin 1-5 -> 0.6-1.0 per call). Judge = superbot, reasoning_effort
               high, reads dossier (3 screenshots + dashboard source text, cap 65,536 B).
               Final: screened on dev ladder (line at place 40), 3 Swiss rounds, racing at
               prize boundaries, playoff top 12; top 5 held up to 60 min for finalist review.
Gate:          (a) sealed scorer Valid=1 — all 7 rows pass: dashboard_files, board_file,
               sorted_by_value, coverage (40/40 watchlist), farm_steps, screenshots (3-4,
               <=512 KiB each, long side <=1440, short side >=800), dossier_matches
               (byte-for-byte buildDossier); (b) board 100-4000 rows, ranks exactly 1..N,
               implied_value_usd strictly non-increasing with rank, not all equal,
               watchlist fully covered + >=60 early rows; (c) judge win-rate — no local
               judge; local proxy = kit grade-local + self-judge vs the 5 criteria.
Tempat berbayar: 10 (1st $1,000; 2nd-5th $50; 6th-10th $25). Total $1,325 USDC.
Grade lokal:   grade-local BLOCKED — kit tidak lengkap: cli/makefun.mjs hilang dari kit Nov 18
               (kit.json mengharapkan 14.878.822 B, sha256 e3cff578...); file yang benar hanya ada
               di tarball kit-current yang di-flag safety notice (ekstraksi dilarang notice itu).
               Verifikasi gate MANUAL (script /tmp/verify-gate.mjs, replikasi 7 baris dari RULES):
               7/7 LULUS — dashboard_files (3 file, 16.700 B, tanpa http(s)), board_file (200 baris,
               285.280 B), sorted_by_value (rank 1..200, non-increasing, $511.409.333 → $522.972),
               coverage (40/40 watchlist, 160 early), farm_steps (200×6 langkah 20–600 karakter),
               screenshots (3 PNG 1280×800, 152/179/192 KB), dossier_matches (733.139 B, byte-for-byte).
               Determinisme: 2 run main.ts → output byte-identik (9 file, sha256 sama).
               Self-judge vs 5 kriteria: KUAT — (1) radar jalan, 40/40 + 160 early, screenshot =
               dashboard sendiri; (2) model dari comparables hidup snapshot (bukan 0,25 tetap);
               (3) farm plan 6 langkah konkret + biaya + waktu per protokol; (4) dashboard
               sortable/filterable + detail view + breakdown model; (5) palet gelap + aksen amber,
               spacing konsisten. Tanpa judge lokal, win-rate tidak terukur.
Margin vs gate: di atas gate di semua 7 baris (manual). Satu-satunya yang belum terverifikasi
               server-side: sealed scorer + judge pairwise (butuh grade-local/submit).
Fee:           $0 — entry_fee None. Tidak ada modal. Aturan 99,99% tidak berlaku (tanpa fee).
Keputusan submit: BUILD SELESAI, siap submit — TAPI submit butuh tap Gas terpisah (TIDAK submit
               di tugas ini). Rekomendasi: GO submit bila parent setuju, dengan catatan grade-local
               resmi belum jalan (kit tidak lengkap) — verifikasi manual 7/7 + determinisme sudah
               kuat; sealed scorer server-side akan jadi penentu akhir di submit.
Teknik:        D (judge-format, metric-first-win §3) + model berbasis data snapshot:
               category multiple = median mcap/TVL protokol live-token se-kategori dari
               snapshot sendiri (n>=3, else median keseluruhan 0.205), clamp [0.08, 0.80];
               growth clamp(-60,120) x0.5; maturity 0.6+min(age,1095)/1095x0.4 (unknown 365);
               chains +1%/chain max +10%; early x1.10 (age<180d & growth>20%). Semua faktor
               terdokumentasi + breakdown per baris terlihat di dashboard (kriteria judge 2).
               Starter (anchor 2-plain) pakai multiple tetap 0.25 — model ini menggantikannya
               dengan comparables hidup dari snapshot sendiri.
Fee:           $0 — entry_fee None. Tidak ada modal. Aturan 99,99% tidak berlaku (tanpa fee).
Keputusan submit: (diisi setelah build + grade-local; GO hanya jika grade-local lolos
               7 gate rows + self-judge kuat vs 5 kriteria. Submit butuh tap Gas terpisah.)
