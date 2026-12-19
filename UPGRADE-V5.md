# Upgrade Aditif v5 — Insights Workspace & Modern Experience Layer

Dokumen ini merangkum lapisan **v5** yang ditambahkan di atas proyek v4 tanpa menghapus,
mengurangi, atau menimpa kode, rute, variabel, komentar, maupun aset yang sudah ada.
Seluruh fungsi lama tetap utuh; v5 hanya menambah modul, endpoint, komponen, dan
stylesheet baru dengan namespace sendiri (`/api/v1/insights`, `.rtu-*`, `data-rtu-*`).

## 1. Ringkasan sebelum → sesudah

| Aspek | Sebelum (baseline + v4) | Sesudah (+ v5) |
|---|---|---|
| Backend API | Auth, chat, kontak, grup, notifikasi, tracking, laporan, admin, settings, diagnostics v4 | + 5 endpoint `/api/v1/insights/*` (CSRF, overview, search, media, exports) dan `GET /diagnostics/queues` |
| Pencarian | Pencarian per halaman / topbar | Pencarian fuzzy multi-bidang lintas pengguna, kontak, percakapan, pesan, notifikasi; filter tipe, urutan, tanggal, belum dibaca; paginasi; sorotan kecocokan aman (`<mark>` dari teks polos); cache TTL |
| Media | `MediaGallery` v4 | + Katalog media dengan filter jenis/MIME/ukuran/tanggal/urutan, paginasi, metadata ringkas; galeri lazy-resolve + lightbox zoom 100–400%, pan, pinch, swipe, filmstrip, keyboard |
| Ekspor | Ekspor data pribadi lama | + Ekspor workspace JSON/CSV (media, notifikasi, aktivitas, percakapan) dengan validasi rentang 366 hari, CSRF token ganda, rate limit 12/jam, audit `insights.export`, event queue |
| Keamanan | Middleware v4 | + `upgradeSecurityHeaders`, `requestGuard` (proteksi payload dalam/besar), `csrfGuard`, sanitasi teks, skema Zod `.strict()` |
| Observabilitas | `/diagnostics/live`, `/diagnostics/metrics` (v4) | + `/diagnostics/queues` (statistik queue & cache insights, tanpa PII) |
| UI global | Tema terang/gelap/auto, scroll progress, back-to-top, `/` search focus, toast bawah (`Toaster`) v4 | + Namespace `.rtu-*`: aurora background, scroll reveal, ripple, toast stack kanan atas, command palette `Ctrl/Cmd+K`, parallax orb hero, micro-interactions |
| Halaman baru | — | `/insights` — Insights Workspace (tab Cari, Media, Ekspor, Panduan) dengan bar aksi mobile + drawer geser |
| Data klien | Semua halaman lama | + `src/lib/insights.ts` (tipe, formatter, API, fixture demo deterministik dengan 6 poster SVG) |
| Tes | 12 file unit / 70 tes backend | + 8 file unit / 41 tes → total 20 file / 111 tes backend |

## 2. Backend — file baru

Semua berada di `backend/src/`:

- `helpers/fuzzySearch.ts` — skor fuzzy (substring, awalan kata, typo tolerance), ekstraksi kecocokan, batas hasil.
- `helpers/queryHelpers.ts` — normalisasi query pencarian/media, parsing tanggal, pengurutan, pembentukan meta paginasi.
- `middleware/requestGuard.ts` — menolak body/query terlalu dalam, terlalu banyak kunci, string/array berlebih; pelacakan pelanggaran per request.
- `middleware/securityHeaders.ts` — header aditif: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Resource-Policy`, `X-DNS-Prefetch-Control`, `X-Permitted-Cross-Domain-Policies`.
- `middleware/csrfGuard.ts` — token CSRF acak 32 byte, cookie `httpOnly` + `SameSite=Lax`, perbandingan timing-safe, TTL, validasi header `x-csrf-token` untuk mutasi.
- `utils/sanitize.ts` — sanitasi string tunggal/bersarang, penghapusan karakter kontrol & pola berbahaya, pendeteksian kunci `$`/prototype pollution, validasi URL aman.
- `validators/insights.schemas.ts` — skema Zod ketat (`.strict()`) untuk query overview/search/media dan body export; validasi rentang tanggal maks. 366 hari; CSV + scope `all` ditolak.
- `services/insightsCache.ts` — cache TTL proses-lokal berbatas untuk overview & hasil pencarian.
- `services/eventQueue.ts` — antrean event ringan in-process untuk `insights.export` dan event insights lain, dengan statistik untuk diagnostics.
- `modules/insights/insights.service.ts` — agregasi overview, pencarian fuzzy lintas 5 sumber (users, contacts, conversations, messages, notifications), katalog media + ringkasan per jenis, pembatasan akses pada percakapan pengguna.
- `modules/insights/insights.export.service.ts` — penyusun ekspor JSON/CSV per cakupan, escaping CSV, penamaan berkas `realtime-insights-<scope|all>-<tanggal>.(json|csv)`.
- `modules/insights/insights.routes.ts` — router `/api/v1/insights` dengan autentikasi, `Cache-Control: no-store`, rate limit berlapis, validasi, audit, queue, dan pengiriman attachment.

Tes unit baru di `backend/tests/unit/`: `fuzzySearch.test.ts`, `sanitize.test.ts`, `eventQueue.test.ts`, `csrf.test.ts`, `insightsSchemas.test.ts`, `insightsHelpers.test.ts`, `requestGuard.test.ts`, `insightsRoutes.test.ts`.

## 3. Backend — file lama yang diperluas (tanpa hapus)

| File | Perubahan aditif |
|---|---|
| `backend/src/app.ts` | Import + pasang `upgradeSecurityHeaders` sebelum CORS; mount `v1.use("/insights", insightsRouter)` |
| `backend/src/openapi.ts` | Tambah grup `Insights` di `routeTable` (5 rute) agar tes sinkronisasi OpenAPI tetap lulus |
| `backend/src/modules/diagnostics/diagnostics.routes.ts` | Tambah `GET /queues` (statistik queue insights + info cache) |
| `backend/src/utils/http.ts` | Tambah index signature pada `PageMeta` agar field meta tambahan (`totalPages`, `cacheHit`, `tookMs`) dapat diketik |
| `backend/tests/unit/openapi.test.ts` | Daftarkan `insightsRouter` di `MOUNT` dan `FILES` |

## 4. API baru

Prefix: `/api/v1` (semua butuh login; `Cache-Control: no-store`).

| Method & path | Guna | Catatan |
|---|---|---|
| `GET /insights/csrf` | Terbitkan token CSRF | Mengirim cookie httpOnly + `{ token, header: "x-csrf-token", expiresInSeconds, ttlSeconds }` |
| `GET /insights/overview?days=1..90` | Ringkasan workspace | Jumlah pengguna/kontak/percakapan/pesan/notifikasi/media/byte per jenis; cache TTL |
| `GET /insights/search` | Pencarian fuzzy multi-bidang | `q` (1..120), `types` (CSV/`all`, default 5 sumber), `page` (1..10000), `pageSize` (1..50), `sort` (`relevance\|recent\|oldest`), `from`, `to`, `unread` (`true\|false\|1\|0`), `conversationId`; meta `total`, `totalPages`, `tookMs`, `cacheHit` |
| `GET /insights/media` | Katalog metadata media | `q` (≤100), `kind` (`all\|image\|video\|audio\|document`), `mime`, `minSize`/`maxSize` (0..100.000.000), `page`, `pageSize` (1..60), `sort` (`recent\|oldest\|largest\|smallest`), `from`, `to`, `conversationId`; data `{ items, summary }` |
| `POST /insights/exports` | Ekspor JSON/CSV | Wajib `x-csrf-token`; body `{ format, scope, from?, to? }`; rate limit 12/jam/user; audit + queue; balasan attachment |
| `GET /diagnostics/queues` | Diagnostik internal | Ditambahkan ke router diagnostics v4 yang sudah ada; tidak berisi data pribadi/query pengguna |

Tidak ada perubahan skema Prisma; seluruh query insights memakai model yang sudah ada.

## 5. Frontend — file baru

- `src/lib/insights.ts` — tipe, konstanta label, formatter (`formatNumber`, `formatBytes`, `formatDateTime`, `formatRelativeTime`, `highlightParts`, dll.), klien API (`fetchInsightsOverview`, `searchInsights`, `fetchMediaCatalog`, `resolveMediaDownloadUrl`, `fetchInsightsCsrfToken`, `exportInsights`), dan fixture mode demo (`createDemoMediaItems` berisi 10 item: 6 gambar poster SVG data-URI, 2 dokumen, 1 video, 1 audio).
- `src/lib/upgradeToast.ts` — pub/sub toast ringan untuk lapisan v5 (`success`, `error`, `info`, `warning`).
- `src/styles/upgrade-modern.css` — stylesheet aditif ±1.575 baris berprefiks `.rtu-*` / `html.dark .rtu-*` dan `prefers-reduced-motion` / `prefers-contrast`.
- `src/components/upgrade/primitives.tsx` — `Reveal`, `Tooltip`, `AnimatedTabs` (pil framer-motion + navigasi panah/Home/End), `Accordion`, `QuickViewModal` (focus trap, Esc, scroll lock), `StatGridSkeleton`, `ResultListSkeleton`, `GallerySkeleton`.
- `src/components/upgrade/UpgradeExperience.tsx` — lapisan pengalaman global: aurora/mesh background, parallax orb hero via `--rtu-parallax-y`, scroll reveal dengan IntersectionObserver + MutationObserver + failsafe, ripple pointerdown pasif, toast stack kanan atas (maks 4), notifikasi online/offline, command palette (`Ctrl/Cmd+K`) berisi navigasi + aksi Insights + 3 mode tema, pintasan `/` dan `Esc` dengan penjaga modal.
- `src/components/upgrade/AdvancedMediaGallery.tsx` — galeri media dengan lazy-load via IntersectionObserver, spinner/fallback/retry, lightbox layar penuh: zoom 100–400% (wheel non-passive, tombol, keyboard, cubit), pan saat zoom, double-click toggle zoom, swipe kiri/kanan, tombol panah, filmstrip, caption, kunci scroll `body` + `#app-scroll`, pemulihan fokus, panel fallback untuk video/audio/dokumen.
- `src/components/upgrade/InsightsWorkbench.tsx` — halaman kerja `/insights`:
  - Hero dengan badge mode Demo/Live, periode, waktu pembaruan relatif, dan pintasan.
  - Kartu ringkasan workspace (6 kartu) dengan periode 7/30/90 hari, skeleton, error + retry, tombol segarkan bertooltip, reveal bertahap.
  - Tab `Cari`: input debounce 300 ms + abort, chip tipe (Semua/pengguna/kontak/percakapan/pesan/notifikasi), urutan, filter belum dibaca khusus notifikasi, rentang tanggal dengan validasi klien, ukuran halaman, reset, skeleton, empty/error state, daftar hasil dengan sorotan `<mark>` aman, badge bidang cocok, paginasi, panel samping saran + ringkasan aktif, quick-view modal dengan metadata & salin JSON.
  - Tab `Media`: chip jenis dengan jumlah & ukuran, pencarian nama berkas (debounce 320 ms), urutan, MIME, ukuran minimum, rentang tanggal, ukuran halaman, reset, galeri `AdvancedMediaGallery`, paginasi, state kosong/error.
  - Tab `Ekspor`: pilihan format JSON/CSV, cakupan (opsi `Semua data` otomatis nonaktif pada CSV; CSV + Semua disesuaikan ke Media dengan toast info), rentang tanggal dengan validasi, tombol ekspor dengan spinner + pembatalan via `AbortController`, unduhan object URL + pembersihan, toast sukses/gagal, ringkasan ekspor, catatan CSRF/rate limit.
  - Tab `Panduan`: accordion 5 topik (pencarian fuzzy, galeri/lightbox, ekspor, pintasan keyboard, keamanan/privasi/mode demo) + tombol aksi cepat.
  - Bar aksi mobile (Cari/Media/Ekspor/Aksi, target ≥44 px) + drawer aksi dengan drag-to-close (pointer events + `touch-action`), fokus awal ke tombol tutup, Esc, kunci scroll, pemulihan fokus.
  - Sinkronisasi event global (`rtu:refresh-insights`, `rtu:request-search-focus`, `rtu:set-tab`) dan parameter `?tab=media|export|guide`.
- `src/app/(app)/insights/page.tsx` — halaman App Router dengan metadata, merender `InsightsWorkbench`.

## 6. Frontend — file lama yang diperluas (tanpa hapus)

| File | Perubahan aditif |
|---|---|
| `src/app/layout.tsx` | Import `@/styles/upgrade-modern.css`; mount `<UpgradeExperience />` setelah `<ExperienceEnhancer />` |
| `src/components/layout/nav.ts` | Import ikon `Sparkles`; tambah item `{ href: "/insights", label: "Insights", icon: Sparkles }` sebelum Admin Panel |
| `src/components/ui/SubmitButton.tsx` | Perbaikan tipe agar proyek lulus `tsc`: `style?: React.CSSProperties` diteruskan sebagai `MotionStyle`; perilaku lama tetap sama |
| `README.md` | Penambahan bagian "Upgrade aditif v5 — Insights Workspace" di akhir dokumen yang menautkan `UPGRADE-V5.md`; isi lama tidak diubah |

Kontrol v4 lama (tombol tema `.rt-theme-control`, scroll progress `.rt-scroll-progress`, back-to-top `.rt-back-top`, `Toaster` bawah, `ExperienceEnhancer`, `MediaGallery` v4) **tidak diubah dan tidak diduplikasi**. Aksi tema di command palette v5 mengklik tombol tema v4 agar state dan persistensi `realtime-theme-mode` tetap sinkron. Bar mobile memberi ruang pada back-to-top v4 lewat aturan CSS aditif `body:has(.rtu-mobile-bar) .rt-back-top`.

## 7. Mode Demo vs Mode Live

- **Demo** (`NEXT_PUBLIC_API_URL` kosong): `/insights` sepenuhnya berjalan lokal tanpa request jaringan. Pencarian fuzzy, filter, paginasi, katalog media, lightbox, ekspor JSON/CSV, validasi rentang, dan toast memakai fixture deterministik. Berkas ekspor dibangun di browser dan diunduh via object URL.
- **Live** (`NEXT_PUBLIC_API_URL` terisi): memakai `apiFull`/`api` dan alur CSRF (`GET /insights/csrf` → `POST /insights/exports` dengan `x-csrf-token` + `credentials: "include"`), retry 401 via `refreshSession()`, retry 403 dengan token CSRF baru. Katalog media memakai `resolveSrc` malas ke `/uploads/download` (URL bertanda tangan) saat kartu terlihat/lightbox dibuka.

## 8. Verifikasi yang dijalankan

| Pemeriksaan | Hasil |
|---|---|
| Backend `npm run typecheck` | Lulus |
| Backend `npm run build` | Lulus |
| Backend `npx vitest run tests/unit` | 20 file, **111 tes lulus** (70 tes baseline + 41 tes baru) |
| Frontend `npx tsc --noEmit` | Lulus |
| Frontend `npm run build` | Lulus; 20 rute termasuk `/insights` (37,4 kB, 165 kB First Load JS) |
| Smoke headless Chrome `/insights` mode demo (desktop 1366 px, mobile 375 px & 320 px) | **43/43 cek lulus**: kartu & ringkasan, pencarian fuzzy + `<mark>` aman, quick-view + Esc + scroll lock, lightbox gambar termuat + zoom/double-click/panah + Esc, fallback video, ekspor JSON + validasi rentang, CSV memaksa cakupan Media, command palette, `/`, accordion, bar mobile 44 px, drawer + Esc, tanpa overflow horizontal, tanpa error konsol/runtime |
| Smoke halaman lama (`/dashboard` + status rute lama) | **8/8 cek lulus**: rute lama tanpa 404/5xx, kontrol v4 utuh, palette & sinkronisasi tema bekerja, tanpa error runtime |
| Audit aditif vs ZIP asli | 216 file asli: **0 hilang**, 207 tidak berubah, 9 diperluas secara aditif (8 kode + `README.md`); +28 file sumber baru (±9.619 baris) + `UPGRADE-V5.md` |

Catatan: `npm run lint` di repo asli memanggil `next lint` yang membuka prompt interaktif karena belum ada konfigurasi ESLint; tidak dijalankan non-interaktif. `next build` tetap menjalankan tahap "Linting and checking validity of types" dan lulus. `npm test`/tes integrasi backend yang membutuhkan PostgreSQL/Redis tidak dijalankan di lingkungan ini (tidak ada DB/Redis). `favicon.ico` yang 404 adalah kondisi lama proyek (tidak ada file favicon di baseline).

## 9. Cara mencoba

```bash
# root (mode demo — tanpa backend)
npm install
npm run dev            # buka http://localhost:3000/insights

# backend (jika ingin mode live)
cd backend
npm install
npm run typecheck
npx vitest run tests/unit
npm run build
```

Untuk mode live setel `NEXT_PUBLIC_API_URL=/api/v1` (atau URL API lengkap) di `.env.local`, jalankan backend dengan PostgreSQL/Redis sesuai README utama, lalu login dan buka `/insights`.
