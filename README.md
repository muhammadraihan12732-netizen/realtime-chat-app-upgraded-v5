# RealTime — Chat, Live Tracking & Dashboard

Platform komunikasi realtime: chat 1-on-1 & grup, notifikasi, live tracking dengan persetujuan eksplisit, dashboard, dan admin panel.

```
.
├── src/                  Frontend — Next.js 14 + TypeScript + Tailwind (mode demo / mode live, lihat "Menyambungkan frontend")
├── backend/              API — Express + Socket.IO + Prisma + Redis
│   ├── prisma/           schema.prisma, seed.ts, sql/search_indexes.sql
│   ├── src/modules/      auth · users · contacts · conversations · groups · settings · reports · notifications · tracking · dashboard · admin · uploads · links
│   ├── src/sockets/      server Socket.IO (auth, rooms, ack, rate limit, presence)
│   └── tests/            unit/ + integration/
├── nginx/                nginx.conf (HTTP) · nginx.tls.conf (HTTPS)
├── infra/                postgresql.conf · redis.conf
├── docker-compose.yml    postgres · redis · minio · migrate · api · web · nginx
└── .env.example
```

## Status — baca ini dulu

Yang **sudah diverifikasi** (di lingkungan pembuatan, tanpa internet/instal paket):

| Pengecekan | Hasil |
|---|---|
| Sintaks TypeScript semua file (162 file, frontend + backend) | ✅ 0 error |
| Impor `@/…` & nama yang diimpor ↔ diekspor di frontend (80 file) + semua paket impor ada di `package.json` | ✅ 0 masalah |
| Logika murni frontend (`npx tsx scripts/check-lib.ts`: aturan password/email/username, anti open-redirect, waktu relatif) | ✅ lulus |
| Impor relatif & nama yang diimpor ↔ yang diekspor (78 file backend) | ✅ 0 masalah |
| Struktur relasi `schema.prisma` (tiap relasi punya sisi balik, tipe dikenal) | ✅ 0 masalah |
| 65 tes unit murni (geo, **geofence**, text, rbac, **rbac editable**, **privasi**, **aturan laporan/undangan/retensi/sidik-error**, http/cursor, csv, openapi, **settings**) | ✅ lulus* |
| Dokumentasi Swagger ↔ rute di kode | ✅ 136 rute cocok persis |

\* dijalankan dengan shim `vitest` mini karena paket tidak bisa dipasang. Tes `settings` memakai **stub zod** (bukan zod asli); `crypto.test.ts` tidak bisa dijalankan di sana (butuh `jsonwebtoken`). Jalankan `npm test` untuk hasil resmi.

Yang **belum pernah dijalankan** — jalankan sendiri sebelum percaya:

- `npm install`, `prisma generate`, **`tsc --noEmit` (type-check penuh)**: belum, jadi masih mungkin ada error tipe.
- **Tes integrasi** (`backend/tests/integration/*`: auth, IDOR, consent tracking, socket, dan **`features.test.ts`** untuk fitur lanjutan): sudah ditulis, belum dijalankan.
- **Skema baru** (UserSettings, GroupInvite, Report, TrackingGeofence, EMAIL_CHANGE) belum pernah divalidasi oleh Prisma CLI — hanya dicek strukturnya dengan skrip.
- **Animasi frontend** (Framer Motion) hanya diperiksa sintaksnya dan dibaca ulang; belum pernah dilihat di browser, jadi nuansa/kecepatan gerak belum dinilai.
- `docker compose up`: belum dicoba. Dockerfile & compose ditulis dengan hati-hati tapi tidak diuji build.
- **Migrasi Prisma belum dibuat** (butuh Prisma CLI + Postgres). Lihat langkah #2 di bawah.
- **Frontend ↔ backend (v3) belum pernah dijalankan bersama.** Klien API, auth, socket, dan halaman baru hanya diperiksa sintaks/impornya dan dibaca ulang; `socket.io-client` belum terpasang di lingkungan pembuatan sehingga tidak ada type-check maupun uji jalan. Alur login → refresh token → socket belum pernah dicoba end-to-end.
- **Yang masih data contoh di mode live:** halaman Chat (percakapan & pesan), Contacts, Groups, Tracking (kurir simulasi), Analytics, grafik/daftar di Dashboard, dan tabel pengguna di Admin. Yang **sudah memakai API** (bila `NEXT_PUBLIC_API_URL` diisi): login/daftar/lupa & reset password/verifikasi email, penjaga login + refresh otomatis, notifikasi (daftar, tandai dibaca, hapus, realtime), kartu statistik Dashboard, Pengaturan (profil, notifikasi, privasi, ganti password/email, sesi login, ekspor data, hapus akun), tab Laporan di Admin, `/join/:token`, `/confirm-email-change`, dan `/track/:token` (peta publik + socket `/public`).
- Tombol **Laporkan** di chat hanya tampil di mode demo, karena pesan di halaman chat masih data contoh (id-nya tidak ada di backend). Komponen `ReportModal` sudah siap dipakai begitu chat tersambung.
- Tes frontend/E2E (Playwright) belum ditulis.

## Beranda: animasi scroll-linked parallax (v4)

Halaman **Dashboard** (beranda, `/dashboard`) sekarang punya rangkaian animasi yang bergerak mengikuti scroll. Kartu statistik, grafik, dan aktivitas yang lama tetap ada di tempatnya; bagian baru dipasang di atas dan di bawahnya. Gayanya memakai token yang sama dengan app (warna brand, `.card`, variabel `--bg/--card/--border`, mode terang & gelap).

| Bagian | Efek |
|---|---|
| Hero | 6 kartu melayang di 4 lapis kedalaman: parallax scroll + parallax mouse + animasi masuk + melayang pelan; teks memudar saat digulir |
| Teks menyala | Kata-kata menyala satu per satu mengikuti scroll |
| Modul (fan-out) | 11 kartu modul "mekar" membentuk kipas melengkung (panel sticky), bisa diklik untuk membuka halamannya |
| Fitur | Kartu menumpuk (sticky stack) dan mengecil saat tertimpa kartu berikutnya |
| Antarmuka | 3 baris mockup dalam perspektif 3D, bergerak berlawanan arah, miring mengikuti kecepatan scroll; klik kartu → modal pratinjau |
| Perjalanan pesan | Scroll vertikal diubah jadi gerak horizontal; garis progres terisi dan "paket pesan" berjalan di atasnya |
| Arsitektur | Garis antar-kartu dihitung dari posisi kartu sebenarnya, digambar saat di-scroll, sorot jalur saat hover/fokus, ada paket data yang mengalir |
| Teknologi | Dua baris marquee yang makin cepat saat scroll cepat dan berbalik arah saat scroll ke atas |
| Penutup | Kartu membesar, sudut melembut, bola cahaya bergeser berlawanan; tombol magnetik |
| Pelengkap | Garis progres scroll di atas, titik navigasi section (layar lebar), tombol kembali ke atas, label kursor `data-cursor` |

**Struktur kode** — semuanya di `src/components/parallax/`:

- `ScrollRoot.tsx` — `AppMain` menggantikan `<main>` di `(app)/layout.tsx`. Area scroll app ini adalah `<main>` (bukan `window`), jadi satu listener scroll dibagi ke semua animasi lewat hook `useElementProgress` dan `usePane`.
- `content.ts` — semua teks/data bagian ini (ubah di sini untuk mengganti isi kartu, langkah, dan node arsitektur).
- `mockups.tsx` — visual mini untuk kartu mockup.
- Satu file per bagian (`ParallaxHero`, `FanOutCards`, `StackedFeatures`, `ParallaxRows`, `MessageJourney`, `ArchitectureFlow`, `VelocityMarquee`, `ClosingCta`, dst.), diekspor lewat `index.ts`.

Berkas lain yang diubah: `(app)/dashboard/page.tsx` (menyisipkan komponen), `(app)/layout.tsx` (`AppMain`), `tailwind.config.ts` (animasi `float`, `cue`), `globals.css` (`.glass`, `.grid-bg`, `.dash-flow`, dan aturan reduce-motion). Tidak ada dependensi baru.

**Aksesibilitas:** bila OS memakai "Reduce motion", semua bagian jadi statis (kipas langsung terbuka, baris diam, marquee berhenti, tanpa kursor kustom). Kartu mockup bisa dioperasikan dengan keyboard (Enter/Spasi).

**Status verifikasi (jujur):** seperti animasi sebelumnya, bagian ini **belum pernah dijalankan di browser** dan `next build` belum dicoba karena paket tidak bisa dipasang di lingkungan pembuatan. Yang sudah dicek: type-check semua file baru dengan stub tipe React/framer-motion (0 error; pengecekan dibuktikan menangkap error yang sengaja disisipkan). Yang belum: kecepatan/nuansa gerak, posisi kartu melayang di berbagai lebar layar, dan performa di perangkat lemah. Jalankan `npm install && npm run dev`, buka `/dashboard`, lalu gulir.

## Menjalankan (development)

Prasyarat: Node 20+, Docker.

```bash
# 1. infrastruktur
cp .env.example .env            # isi nilai CHANGE_ME
docker compose up -d postgres redis minio minio-init

# 2. backend
cd backend
cp .env.example .env            # DATABASE_URL & REDIS_URL sesuaikan dgn password di atas
npm install
npx prisma generate
npm run migrate:dev -- --name init      # ← membuat prisma/migrations (commit hasilnya!)
npx prisma db execute --file prisma/sql/search_indexes.sql --schema prisma/schema.prisma
npm run seed
npm run dev                             # API di :4000, Swagger di :4000/docs

# 3. frontend (terminal lain, dari root)
npm install && npm run dev              # :3000
```

Akun hasil seed (hanya non-production): `admin@example.com` (password dari `SEED_ADMIN_PASSWORD`), serta `alice|bob|carol|staff|kurir@example.com` dengan password `Password123!`.

## Production (Docker Compose)

```bash
cp .env.example .env     # isi SEMUA nilai; compose menolak start bila ada yang kosong
docker compose up -d --build
docker compose up -d --scale api=3      # horizontal scaling
```

Service `migrate` berjalan sekali: `prisma migrate deploy` → index pencarian → seed. Bila `prisma/migrations/` belum ada, ia memakai `db push` dan mencetak peringatan — **buat dan commit migrasi dulu untuk production**.

**HTTPS:** taruh `fullchain.pem` & `privkey.pem` di `nginx/certs/`, set `NGINX_CONF=nginx.tls.conf`, `COOKIE_SECURE=true`, `APP_URL`/`CORS_ORIGINS` ke `https://domainmu`.

**Storage:** `S3_PUBLIC_ENDPOINT` harus alamat yang bisa dijangkau **browser** (upload/download memakai URL bertanda tangan). Di production, pakai S3/R2 sungguhan atau subdomain khusus MinIO — jangan proxy lewat sub-path (tanda tangan SigV4 akan tidak cocok).

**Skala:** Redis adapter menyatukan Socket.IO antar instance. Klien **wajib** `transports: ["websocket"]` bila API > 1 instance (long-polling butuh sticky session). Job berkala (statistik dashboard, auto-stop tracking) memakai kunci Redis sehingga hanya satu instance yang menjalankannya.

## Arsitektur singkat

- **REST** `/api/v1/*` untuk operasi & data; **Socket.IO** untuk event realtime. Pola: REST/Socket menyimpan ke PostgreSQL dulu → baru emit event.
- Respons seragam: `{success:true,data,meta?}` / `{success:false,error:{code,message,details?}}`.
- Pagination: **cursor** (keyset) untuk pesan/notifikasi/aktivitas, **halaman** untuk daftar admin.
- Pesan idempoten via `clientId` (kirim ulang saat reconnect tidak menggandakan). Catch-up setelah reconnect: `GET /conversations/sync?since=`.
- Presence multi-perangkat di Redis (set per user + TTL + heartbeat).
- Unread dihitung dengan satu query agregat (bukan N+1). Index trigram untuk pencarian (`sql/search_indexes.sql`).

### Socket events

Koneksi: `io(url, { auth: { token: <accessToken> }, transports: ["websocket"] })`, lalu tunggu event **`ready`**. Semua event klien→server memakai **ack** `{ok:true,data}` / `{ok:false,error:{code,message}}`; semuanya divalidasi zod dan dibatasi rate-limit.

| Klien → Server | Keterangan |
|---|---|
| `message:send` `message:edit` `message:delete` `message:reaction` | chat |
| `message:read` `message:delivered` | receipt |
| `message:typing` `message:stop-typing` | hanya bila anggota room |
| `conversation:join` | hanya bila anggota (DB) |
| `tracking:join` `tracking:leave` | langganan; wajib berwenang |
| `tracking:start` | **persetujuan** orang yang dilacak + mulai berbagi |
| `tracking:stop` `tracking:location-update` | |
| `dashboard:subscribe` `dashboard:unsubscribe` | izin `dashboard:view` |
| `auth:refresh` | kirim access token baru tanpa putus koneksi |

| Server → Klien | Keterangan |
|---|---|
| `ready` | room sudah dimasuki |
| `user:online` `user:offline` | hanya ke kontak & lawan DM |
| `message:new` `message:edit` `message:delete` `message:reaction` `message:pin` | room percakapan |
| `message:delivered` `message:read` | hanya ke pengirim |
| `message:typing` `message:stop-typing` | |
| `conversation:new` `conversation:updated` `conversation:removed` `conversation:read` | sinkron daftar chat |
| `notification:new` `notification:read` `notification:read-all` `system:announcement` | |
| `tracking:location-changed` `tracking:status-changed` `tracking:stopped` `tracking:consent-requested` `tracking:geofence` | |
| `settings:updated` | pengaturan privasi berubah (sinkron antar perangkat milik user yang sama) |
| `dashboard:stats` `dashboard:update` `activity:new` | |
| `auth:expired` `auth:revoked` | token habis / akun dicabut aksesnya |

Namespace `/public` (hanya-baca, tanpa login) untuk tautan berbagi tracking: `io(url + "/public", { auth: { token: <shareToken> } })`.

## Keamanan

| Area | Implementasi |
|---|---|
| Password | bcrypt (cost 12), kebijakan kompleksitas, waktu respons login konstan (anti user-enumeration) |
| Token | JWT akses 15 menit; refresh token acak, **hanya hash** disimpan, dikirim lewat cookie `httpOnly` + `SameSite=Strict` + path terbatas |
| Rotasi refresh | sekali pakai; **pemakaian ulang token lama mematikan seluruh keluarga token** |
| Pencabutan | suspend / ganti role / reset password / logout-all → semua access token lama langsung tidak berlaku (REST **dan** socket) |
| CSRF | cookie SameSite=Strict + cek `Origin` di endpoint ber-cookie; access token via header (bukan cookie) |
| IDOR | bukan anggota percakapan / bukan pihak sesi tracking → **404** (bukan 403) agar keberadaan data tidak bocor; key file wajib berada di folder milik user |
| Mass assignment | semua body zod `.strict()` + hasil parse menggantikan `req.body` |
| RBAC | izin di `config/rbac.ts` (sumber tunggal); admin hanya bisa mengelola role **lebih rendah**, tidak bisa menaikkan siapa pun ke level ≥ dirinya |
| Upload | POST policy S3 yang memaksa `Content-Type` & batas ukuran di sisi S3; server `HeadObject` memverifikasi file sungguh ada; daftar MIME putih |
| SSRF | link preview memblokir IP privat/loopback/link-local, tidak mengikuti redirect, batas waktu & ukuran |
| Lainnya | Helmet + CSP, CORS daftar putih, rate-limit Redis (HTTP & socket), CSV-injection guard, log menyamarkan kredensial, audit log |

### Model privasi live tracking

1. Sesi lahir **`PENDING_CONSENT`** — tidak ada koordinat yang diterima/disimpan.
2. **Hanya orang yang dilacak** yang bisa menyetujui (`tracking:start` / `POST /tracking/:id/consent`). Pembuat sesi tidak bisa menyetujui atas namanya.
3. Koordinat hanya diterima dari orang itu selama `ACTIVE`; backend memvalidasi pengirim, status, rentang koordinat, timestamp, rate (1/detik), dan lompatan mustahil (>200 m/s).
4. Ia bisa **berhenti kapan saja** (`tracking:stop`); setelahnya koordinat baru ditolak. Sesi tanpa update 15 menit **dihentikan otomatis** dan ia diberi tahu.
5. Hanya pelacak, yang dilacak, viewer undangan, dan admin berizin yang bisa melihat; sisanya 404 dan tidak bisa join room. Akses admin **tercatat di audit log**.
6. Tautan berbagi hanya bisa dibuat oleh orang yang dilacak, bertenggat, bisa dicabut; tampilan publik hanya posisi + status (tanpa identitas, akurasi, kecepatan, riwayat).
7. Akun yang ditangguhkan/dihapus otomatis menghentikan berbagi lokasinya.

## Menyambungkan frontend ke backend

Frontend punya dua mode, ditentukan saat **build** oleh `NEXT_PUBLIC_API_URL`:

| Mode | Syarat | Perilaku |
|---|---|---|
| **Demo** | `NEXT_PUBLIC_API_URL` kosong/tidak diisi (default `npm run dev`) | Tidak ada request jaringan; login menerima isian apa saja, data contoh dipakai. |
| **Live** | mis. `NEXT_PUBLIC_API_URL=/api/v1` | Login sungguhan, token akses hanya di memori, refresh lewat cookie httpOnly (satu refresh bersama untuk banyak 401), Socket.IO (hanya websocket). |

Docker Compose membangun image web dengan `NEXT_PUBLIC_API_URL=/api/v1` (satu origin lewat nginx). Untuk dev lokal dengan API di `:4000`: buat `.env.local` berisi `NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1` dan `NEXT_PUBLIC_SOCKET_URL=http://localhost:4000`, serta tambahkan `http://localhost:3000` ke `CORS_ORIGINS` backend. Catatan: cookie refresh `SameSite=Strict` berarti origin berbeda (3000 ↔ 4000) paling aman dihindari — pakai nginx/satu origin.

Peta file: `src/lib/{config,api,socket}.ts` (klien), `src/store/{auth,notifications,toast}.ts`, `src/components/{AuthGate,RealtimeBridge,Overlays}.tsx`, `src/components/settings/*`, `src/components/admin/ReportsPanel.tsx`.

Halaman baru: `/forgot-password`, `/reset-password?token=`, `/verify-email?token=`, `/confirm-email-change?token=`, `/join/:token`, `/track/:token` (tanpa login).

## Animasi frontend

Framer Motion v11 dengan `MotionConfig reducedMotion="user"` (menghormati pengaturan "kurangi gerakan" OS) plus blok `prefers-reduced-motion` di CSS. Isi: transisi halaman, stagger kartu/daftar/tabel, hitung-naik angka dashboard, skeleton shimmer, pill navigasi yang meluncur (`layoutId`), drawer sidebar berpegas, pesan chat masuk berpegas + centang yang bertransisi + indikator mengetik, shake pada pesan error form, dan marker peta live yang bergerak mulus (interpolasi rAF 1,2 dtk, bukan melompat). Preset ada di `src/components/motion/`.

Tambahan v3: **toast** bertumpuk (masuk/keluar berpegas, `aria-live`), **modal** (backdrop + panel naik, Escape/klik luar, fokus dikembalikan), **tab** dengan garis bawah meluncur, **progress bar rute**, **empty state** (ikon membal + melayang), tombol dengan **spinner** masuk-keluar, daftar syarat password dengan centang membal, **reaksi pesan** (palet hover, chip membal, angka berganti), badge notifikasi yang berdenyut saat bertambah, cincin berdenyut pada marker peta publik, dan layar pemuatan saat sesi dipulihkan. Semua tunduk pada `reducedMotion`.

## Fitur lanjutan (backend)

| Fitur | Endpoint / perilaku | Catatan penting |
|---|---|---|
| **Pengaturan sistem ditegakkan** | `registration.enabled` (daftar → 403), `maintenance.*` (503 untuk non-admin, REST **dan** koneksi socket; admin & `/auth/login`/`refresh`/`logout`/`/settings/public` tetap lolos), `chat.max_group_size`, `tracking.auto_stop_minutes` | Sebelumnya hanya disimpan, tidak dipakai. Cache 5 dtk per instance. Nilai rusak di DB diabaikan → default. |
| **Retensi data** | job `cleanup` tiap 6 jam: sesi login kedaluwarsa >7 hari, token verifikasi, jejak lokasi sesi **selesai** (`tracking.location_retention_days`, default 30), notifikasi **terbaca** (`notifications.retention_days`, default 90) | Sesi tracking yang masih berjalan tidak pernah disentuh. |
| **Privasi presence** | `GET/PATCH /settings`: `lastSeenVisibility` (EVERYONE/CONTACTS/NOBODY), `showOnline`, `readReceipts`, `allowContactRequests`, `language`, `timezone` | `showOnline=false` menyembunyikan online **dan** terakhir dilihat (kalau tidak, bisa disimpulkan). Berlaku di profil, daftar chat, anggota grup, kontak, dan siaran socket `user:online/offline`. |
| **Tanda dibaca opsional** | `readReceipts=false` → `readAt` tidak diisi & pengirim tidak menerima `message:read`; badge unread pembaca tetap turun | Satu arah: tidak ada resiprositas (tidak ikut kehilangan tanda dibaca orang lain). |
| **Rincian receipt** | `GET /messages/:id/receipts` | Hanya pengirim pesan. |
| **Undangan grup** | `POST/GET /groups/:id/invites`, `DELETE …/:inviteId`, `GET /groups/invites/:token`, `POST /groups/invites/:token/join` | Token mentah tampil **sekali**, DB hanya menyimpan hash. Kuota pemakaian dikonsumsi **atomik** (UPDATE bersyarat dalam transaksi). Maks 10 tautan aktif/grup. |
| **Laporan & moderasi** | `POST /reports`, `GET /reports/mine`; admin: `GET /admin/reports`, `PATCH /admin/reports/:id` | Snapshot bukti disimpan; laporan ganda aktif ditolak; status akhir tidak bisa dibuka lagi; opsi `deleteMessage`. |
| **Ekspor data pribadi** | `GET /users/me/export` (JSON, 3×/jam, `no-store`, tercatat di audit) | Tanpa hash password/token & tanpa data orang lain. Dibatasi per kategori; yang terpotong ditandai di `truncated`. |
| **Ganti email** | `POST /users/me/email` (butuh password) → tautan ke email baru + pemberitahuan ke email lama; `POST /users/me/email/confirm` | Respons sama bila email sudah dipakai (anti-enumerasi). Konfirmasi mencabut sesi di perangkat lain. |
| **Geofence tambahan** | `GET/POST /tracking/:id/geofences`, `DELETE …/:fenceId` (maks 10/sesi) | Histeresis keluar (radius +10%, min 10 m) mencegah notifikasi palsu dari GPS bergoyang. Yang dilacak boleh **melihat** daftar (transparansi), hanya pembuat sesi yang mengelola. |
| **Peta armada** | `GET /tracking/fleet` | Posisi terakhir semua sesi aktif ber-consent yang boleh dilihat; akses admin dicatat sebagai satu entri audit per panggilan. |
| **RBAC bisa diedit** | `PUT /admin/roles/:name/permissions` (hanya SUPER_ADMIN) | Izin disimpan di DB dan dimuat ke cache (≤30 dtk antar-instance; instance penulis langsung). SUPER_ADMIN tak bisa dikurangi; `settings:manage` tak bisa diberikan ke role lain. **Seed tidak lagi menimpa** izin role yang sudah ada. |
| **Detail user & ekspor audit** | `GET /admin/users/:id`, `GET /admin/audit-logs/export.csv` | Keduanya tercatat di audit log. |
| **Pemantauan error** | env `ERROR_WEBHOOK_URL` (opsional) | Error 500 & `unhandledRejection` dikirim ke webhook (kompatibel Slack/Discord), maks 1×/5 menit per sidik error dan 20/menit total; tanpa body/header/cookie. |

Perbaikan bug ditemukan saat pengembangan: "tambah anggota" pada anggota yang sudah aktif me-reset perannya — admin bisa menurunkan **pemilik grup** menjadi MEMBER. Kini anggota aktif dilewati.

## Pengujian

```bash
cd backend
npm test                       # unit (tanpa dependensi eksternal)
npm run test:integration       # butuh Postgres + Redis + MinIO hidup & .env terisi; NODE_ENV=test menonaktifkan rate limit
```

Tes integrasi mencakup: format error, cookie httpOnly, anti-enumeration, deteksi reuse refresh token, CSRF Origin, pencabutan sesi, privilege escalation, IDOR chat & lampiran, idempotensi pesan, isolasi event socket, read receipt, blokir, serta seluruh alur consent/geofence/tautan berbagi/stop pada tracking.

## Keterbatasan yang diketahui

- Hash password memakai **bcryptjs**, bukan Argon2 (lebih mudah dipasang di Alpine; ganti bila perlu).
- Membuat grup & mengelola anggota tetap di `/conversations/groups` & `/conversations/:id/members`; `/groups` hanya untuk tautan undangan. Edit izin role tersedia lewat **API** (belum ada UI-nya). Geofence, peta armada, dan pembuatan tautan undangan juga baru lewat API (belum ada UI-nya).
- Mode maintenance tidak memutus socket yang **sudah** tersambung (hanya koneksi baru ditolak); REST langsung kena.
- Kapasitas grup tidak anti-balapan sempurna: dua join bersamaan di ambang batas bisa melampaui `chat.max_group_size` sebesar beberapa anggota.
- Perubahan akses (mis. pencabutan izin) di instance lain butuh hingga 30 dtk untuk berlaku.
- Pesan audio disimpan sebagai lampiran `AUDIO` apa adanya (tanpa transkoding/waveform).
- Link preview: IP divalidasi saat pre-check; celah DNS-rebinding teoretis tetap ada — untuk lingkungan berisiko tinggi, jalankan lewat egress proxy.
- "Error monitoring" = log terstruktur (pino) + `X-Request-Id` + webhook opsional; belum ada integrasi Sentry/APM penuh.
- Tanpa kompresi/transkode gambar; ukuran dibatasi saja.
- Frontend memakai Next.js (sesuai permintaan), bukan Vite; tanpa TanStack Query / React Hook Form / shadcn.

## Langkah berikutnya

1. Jalankan `npm install`, `tsc --noEmit`, `npm test`, `npm run test:integration` dan perbaiki temuan.
2. Buat & commit migrasi Prisma.
3. Jalankan frontend + backend bersama (mode live) dan uji alur login/refresh/socket/notifikasi secara manual.
4. Sambungkan sisa halaman ke API: Chat (REST + event `message:*`), Contacts, Groups (+ UI tautan undangan), Tracking (+ geofence & peta armada), Analytics, tabel pengguna Admin.
5. Tes E2E Playwright.

## Upgrade aditif v5 — Insights Workspace

Lapisan v5 ditambahkan secara aditif di atas proyek ini tanpa menghapus atau mengubah perilaku lama: halaman `/insights` (Cari fuzzy lintas data, galeri Media + lightbox, Ekspor JSON/CSV, Panduan), endpoint `/api/v1/insights/*`, hardening middleware, dan pengalaman global `.rtu-*` (command palette `Ctrl/Cmd+K`, scroll reveal, toast kanan atas). Lihat rincian lengkap, daftar berkas, dan hasil verifikasi di [`UPGRADE-V5.md`](./UPGRADE-V5.md). Semua kontrol v4 (tema Light/Dark/Auto, scroll progress, back-to-top, `MediaGallery`) tetap utuh.

