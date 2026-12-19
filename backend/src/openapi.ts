/**
 * Spesifikasi OpenAPI 3.0 disusun dari tabel rute ringkas supaya mudah dirawat.
 * Daftar ini HARUS selaras dengan router di src/modules/** (diuji di tests/openapi.test.ts).
 */
type Method = "get" | "post" | "put" | "patch" | "delete";
type Row = [method: Method, path: string, summary: string, opts?: { auth?: boolean; body?: string; ok?: number }];

const A = "/auth", U = "/users", C = "/contacts", V = "/conversations", M = "/messages";

export const routeTable: Record<string, Row[]> = {
  Auth: [
    ["post", `${A}/register`, "Daftar akun baru", { auth: false, body: "email, username, displayName, password", ok: 201 }],
    ["post", `${A}/login`, "Login (refresh token dikirim sebagai cookie httpOnly)", { auth: false, body: "email, password" }],
    ["post", `${A}/refresh`, "Rotasi refresh token (cookie) → access token baru", { auth: false }],
    ["post", `${A}/logout`, "Logout sesi ini", { auth: false, ok: 204 }],
    ["post", `${A}/logout-all`, "Logout semua perangkat", { ok: 204 }],
    ["get", `${A}/me`, "Profil akun yang sedang login"],
    ["get", `${A}/sessions`, "Daftar sesi aktif"],
    ["delete", `${A}/sessions/{id}`, "Cabut satu sesi", { ok: 204 }],
    ["post", `${A}/verify-email`, "Verifikasi email dengan token", { auth: false, body: "token" }],
    ["post", `${A}/resend-verification`, "Kirim ulang email verifikasi", { auth: false, body: "email" }],
    ["post", `${A}/forgot-password`, "Minta tautan reset password", { auth: false, body: "email" }],
    ["post", `${A}/reset-password`, "Reset password", { auth: false, body: "token, password" }],
  ],
  Users: [
    ["get", `${U}/me`, "Profil sendiri"],
    ["patch", `${U}/me`, "Ubah profil (displayName, bio, phone, avatarKey)", { body: "displayName?, bio?, phone?, avatarKey?" }],
    ["get", `${U}/search`, "Cari pengguna (?q=)"],
    ["get", `${U}/blocked`, "Daftar pengguna yang diblokir"],
    ["post", `${U}/me/password`, "Ganti password", { body: "currentPassword, newPassword", ok: 204 }],
    ["post", `${U}/me/email`, "Minta ganti email (butuh password; tautan konfirmasi dikirim ke email baru)", { body: "newEmail, password" }],
    ["post", `${U}/me/email/confirm`, "Konfirmasi email baru dengan token (sesi lain dicabut)", { body: "token" }],
    ["get", `${U}/me/export`, "Ekspor semua data pribadi sebagai JSON (maks 3x/jam)"],
    ["delete", `${U}/me`, "Hapus akun (soft delete + anonimisasi)", { body: "password", ok: 204 }],
    ["get", `${U}/{id}`, "Profil publik pengguna"],
    ["post", `${U}/{id}/block`, "Blokir pengguna", { ok: 204 }],
    ["delete", `${U}/{id}/block`, "Buka blokir", { ok: 204 }],
  ],
  Contacts: [
    ["get", `${C}`, "Daftar kontak (?q=)"],
    ["delete", `${C}/{id}`, "Hapus kontak", { ok: 204 }],
    ["get", `${C}/requests`, "Permintaan kontak (?direction=incoming|outgoing)"],
    ["post", `${C}/requests`, "Kirim permintaan kontak", { body: "userId", ok: 201 }],
    ["post", `${C}/requests/{id}/accept`, "Terima permintaan"],
    ["post", `${C}/requests/{id}/reject`, "Tolak permintaan"],
    ["delete", `${C}/requests/{id}`, "Batalkan permintaan yang dikirim", { ok: 204 }],
  ],
  Conversations: [
    ["get", `${V}`, "Daftar percakapan (?archived=, ?q=)"],
    ["post", `${V}/direct`, "Buka/buat chat 1-on-1", { body: "userId" }],
    ["post", `${V}/groups`, "Buat grup", { body: "name, description?, memberIds[]", ok: 201 }],
    ["get", `${V}/bookmarks`, "Pesan yang di-bookmark (cursor)"],
    ["get", `${V}/search/messages`, "Cari pesan (?q=, ?conversationId=, cursor)"],
    ["get", `${V}/sync`, "Catch-up setelah reconnect (?since=ISO)"],
    ["get", `${V}/{id}`, "Detail percakapan"],
    ["get", `${V}/{id}/messages`, "Riwayat pesan (cursor, terbaru dulu)"],
    ["post", `${V}/{id}/messages`, "Kirim pesan (idempoten via clientId)", { body: "type, content?, clientId?, replyToId?, attachments?", ok: 201 }],
    ["post", `${V}/{id}/read`, "Tandai dibaca", { body: "upToMessageId?" }],
    ["get", `${V}/{id}/pinned`, "Pesan tersemat"],
    ["patch", `${V}/{id}/settings`, "Mute / arsip / sematkan / draft", { body: "muted?, archived?, pinned?, draft?" }],
    ["get", `${V}/{id}/members`, "Anggota percakapan"],
    ["patch", `${V}/{id}`, "Ubah info grup", { body: "name?, description?, avatarKey?, announcementOnly?, membersCanInvite?" }],
    ["post", `${V}/{id}/members`, "Tambah anggota grup", { body: "userIds[]" }],
    ["patch", `${V}/{id}/members/{userId}`, "Ubah peran anggota (pemilik)", { body: "role" }],
    ["delete", `${V}/{id}/members/{userId}`, "Keluarkan anggota / keluar (userId=me)", { ok: 204 }],
  ],
  Messages: [
    ["patch", `${M}/{id}`, "Edit pesan", { body: "content" }],
    ["delete", `${M}/{id}`, "Hapus pesan", { ok: 204 }],
    ["post", `${M}/{id}/reactions`, "Toggle reaksi", { body: "emoji" }],
    ["put", `${M}/{id}/pin`, "Sematkan pesan", { ok: 204 }],
    ["delete", `${M}/{id}/pin`, "Lepas sematan", { ok: 204 }],
    ["post", `${M}/{id}/bookmark`, "Toggle bookmark"],
    ["post", `${M}/{id}/forward`, "Teruskan pesan", { body: "conversationIds[]" }],
    ["get", `${M}/{id}/receipts`, "Rincian terkirim/dibaca per penerima (hanya pengirim)"],
  ],
  Uploads: [
    ["post", "/uploads/presign", "POST policy bertanda tangan untuk upload langsung ke S3/MinIO", { body: "purpose, mimeType, size" }],
    ["get", "/uploads/download", "URL unduh sementara (?key=)"],
    ["get", "/links/preview", "Link preview (?url=) — dilindungi dari SSRF"],
  ],
  Notifications: [
    ["get", "/notifications", "Riwayat notifikasi (cursor, ?unread, ?category)"],
    ["get", "/notifications/unread-count", "Jumlah belum dibaca"],
    ["post", "/notifications/read-all", "Tandai semua dibaca"],
    ["post", "/notifications/{id}/read", "Tandai dibaca", { ok: 204 }],
    ["delete", "/notifications/{id}", "Hapus notifikasi", { ok: 204 }],
    ["get", "/notifications/preferences", "Preferensi notifikasi"],
    ["patch", "/notifications/preferences", "Ubah preferensi", { body: "inApp?, push?, sound?, soundName?, mutedTypes?" }],
    ["get", "/notifications/push/public-key", "VAPID public key"],
    ["post", "/notifications/push/subscribe", "Daftarkan Web Push", { body: "endpoint, keys{p256dh, auth}", ok: 204 }],
    ["post", "/notifications/push/unsubscribe", "Hentikan Web Push", { body: "endpoint", ok: 204 }],
    ["post", "/notifications/broadcast", "Pengumuman sistem (notifications:broadcast)", { body: "title, body?" }],
  ],
  Tracking: [
    ["get", "/tracking", "Daftar sesi tracking milik/terkait saya"],
    ["post", "/tracking", "Buat sesi (menunggu consent bila melacak orang lain)", { body: "title, orderRef?, vehicleType?, trackedUserId?, destination?, viewerIds?", ok: 201 }],
    ["get", "/tracking/{id}", "Detail sesi"],
    ["post", "/tracking/{id}/consent", "Orang yang dilacak: setujui & mulai berbagi lokasi"],
    ["post", "/tracking/{id}/decline", "Orang yang dilacak: tolak"],
    ["post", "/tracking/{id}/stop", "Hentikan berbagi lokasi"],
    ["patch", "/tracking/{id}/delivery-status", "Ubah status pengiriman", { body: "status" }],
    ["post", "/tracking/{id}/locations", "Kirim lokasi via REST (alternatif socket)", { body: "lat, lng, accuracyM?, speedMps?, headingDeg?, recordedAt?" }],
    ["get", "/tracking/{id}/history", "Riwayat lokasi + rute"],
    ["get", "/tracking/{id}/timeline", "Timeline event"],
    ["post", "/tracking/{id}/viewers", "Undang viewer", { body: "userIds[]" }],
    ["delete", "/tracking/{id}/viewers/{userId}", "Hapus viewer", { ok: 204 }],
    ["post", "/tracking/{id}/share-link", "Buat tautan berbagi bertenggat (hanya orang yang dilacak)", { body: "ttlMinutes?", ok: 201 }],
    ["delete", "/tracking/{id}/share-link", "Cabut tautan berbagi", { ok: 204 }],
    ["get", "/tracking/share/{token}", "Tampilan publik terbatas via tautan", { auth: false }],
    ["get", "/tracking/fleet", "Peta armada: posisi terakhir semua sesi aktif yang boleh dilihat"],
    ["get", "/tracking/{id}/geofences", "Daftar geofence tambahan sesi"],
    ["post", "/tracking/{id}/geofences", "Tambah geofence (pembuat sesi; maks 10)", { body: "name, lat, lng, radiusM, notifyOnEnter?, notifyOnExit?", ok: 201 }],
    ["delete", "/tracking/{id}/geofences/{fenceId}", "Hapus geofence", { ok: 204 }],
  ],
  Groups: [
    ["get", "/groups/invites/{token}", "Pratinjau grup dari tautan undangan"],
    ["post", "/groups/invites/{token}/join", "Gabung grup lewat tautan undangan"],
    ["post", "/groups/{id}/invites", "Buat tautan undangan (token ditampilkan sekali)", { body: "expiresInHours?, maxUses?", ok: 201 }],
    ["get", "/groups/{id}/invites", "Daftar tautan undangan aktif (admin grup)"],
    ["delete", "/groups/{id}/invites/{inviteId}", "Cabut tautan undangan", { ok: 204 }],
  ],
  Settings: [
    ["get", "/settings/public", "Status platform (maintenance, registrasi) tanpa login", { auth: false }],
    ["get", "/settings", "Pengaturan privasi & preferensi saya"],
    ["patch", "/settings", "Ubah pengaturan (lastSeenVisibility, showOnline, readReceipts, allowContactRequests, language, timezone)", { body: "salah satu atau lebih field pengaturan" }],
  ],
  Reports: [
    ["post", "/reports", "Laporkan pesan/pengguna/percakapan (maks 10/jam)", { body: "targetType, targetId, reason, details?", ok: 201 }],
    ["get", "/reports/mine", "Laporan yang saya kirim (hanya status)"],
  ],
  Dashboard: [
    ["get", "/dashboard/stats", "Statistik live (dashboard:view)"],
    ["get", "/dashboard/health", "Kesehatan sistem"],
    ["get", "/dashboard/activities", "Aktivitas terbaru"],
    ["get", "/dashboard/active-tracking", "Sesi tracking aktif"],
    ["get", "/analytics/messages", "Pesan per hari (?from,&to atau ?days)"],
    ["get", "/analytics/active-users", "Pengguna aktif per hari"],
    ["get", "/analytics/conversations", "Aktivitas percakapan teratas"],
    ["get", "/analytics/notifications", "Statistik notifikasi"],
    ["get", "/analytics/deliveries", "Statistik pengiriman"],
    ["get", "/analytics/export.csv", "Ekspor CSV (?dataset=)"],
    ["get", "/activity", "Activity feed (cursor, ?type, ?unread)"],
    ["post", "/activity/{id}/read", "Tandai aktivitas dibaca", { ok: 204 }],
    ["post", "/activity/read-all", "Tandai semua aktivitas dibaca"],
  ],
  Insights: [
    ["get", "/insights/csrf", "Terbitkan token CSRF (cookie httpOnly + token di body) untuk endpoint mutasi insights"],
    ["get", "/insights/overview", "Ringkasan statistik workspace pengguna (?days=1..90)"],
    ["get", "/insights/search", "Pencarian fuzzy multi-bidang (?q, ?types, ?page, ?pageSize, ?sort, ?from, ?to, ?unread, ?conversationId)"],
    ["get", "/insights/media", "Katalog metadata media + ringkasan (?kind, ?mime, ?minSize, ?maxSize, ?q, ?page, ?pageSize, ?sort, ?from, ?to, ?conversationId)"],
    ["post", "/insights/exports", "Ekspor data workspace JSON/CSV (wajib header x-csrf-token; tercatat di audit)", { body: "format: json|csv, scope: all|media|notifications|activity|conversations, from?, to?" }],
  ],
  Admin: [
    ["get", "/admin/users", "Daftar pengguna (users:read_all)"],
    ["get", "/admin/users/export.csv", "Ekspor pengguna"],
    ["post", "/admin/users/{id}/suspend", "Tangguhkan (wajib alasan)", { body: "reason", ok: 204 }],
    ["post", "/admin/users/{id}/unsuspend", "Aktifkan kembali", { ok: 204 }],
    ["patch", "/admin/users/{id}/role", "Ubah role", { body: "role" }],
    ["post", "/admin/users/{id}/force-logout", "Paksa logout", { ok: 204 }],
    ["get", "/admin/roles", "Role & izinnya"],
    ["get", "/admin/permissions", "Daftar izin"],
    ["get", "/admin/conversations", "Daftar percakapan (moderasi)"],
    ["get", "/admin/conversations/{id}/messages", "Baca pesan (wajib ?reason, tercatat di audit)"],
    ["delete", "/admin/messages/{id}", "Hapus pesan (moderasi)", { body: "reason", ok: 204 }],
    ["delete", "/admin/conversations/{id}", "Hapus grup", { body: "reason", ok: 204 }],
    ["get", "/admin/tracking", "Semua sesi tracking"],
    ["post", "/admin/tracking/{id}/stop", "Hentikan sesi tracking", { ok: 204 }],
    ["get", "/admin/notifications", "Riwayat pengumuman sistem"],
    ["get", "/admin/audit-logs", "Audit log (audit:view)"],
    ["get", "/admin/audit-logs/export.csv", "Ekspor audit log CSV (tercatat di audit)"],
    ["get", "/admin/users/{id}", "Detail & ringkasan pengguna (tercatat di audit)"],
    ["get", "/admin/reports", "Daftar laporan (?status=&targetType=)"],
    ["patch", "/admin/reports/{id}", "Tinjau/selesaikan laporan", { body: "status, resolution?, deleteMessage?" }],
    ["put", "/admin/roles/{name}/permissions", "Ubah izin role (SUPER_ADMIN saja)", { body: "permissions[]" }],
    ["get", "/admin/db-stats", "Statistik database"],
    ["get", "/admin/settings", "Pengaturan sistem (settings:manage)"],
    ["put", "/admin/settings/{key}", "Ubah satu pengaturan", { body: "value" }],
  ],
};

export function buildOpenApi() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const [tag, rows] of Object.entries(routeTable)) {
    for (const [method, path, summary, opts] of rows) {
      const params = [...path.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: "path", required: true, schema: { type: "string" } }));
      const status = String(opts?.ok ?? 200);
      (paths[path] ??= {})[method] = {
        tags: [tag],
        summary,
        ...(opts?.auth === false ? { security: [] } : {}),
        ...(params.length ? { parameters: params } : {}),
        ...(opts?.body
          ? { requestBody: { required: true, content: { "application/json": { schema: { type: "object", description: opts.body } } } } }
          : {}),
        responses: {
          [status]: { description: "Berhasil", ...(status !== "204" ? { content: { "application/json": { schema: { $ref: "#/components/schemas/Envelope" } } } } : {}) },
          "400": { $ref: "#/components/responses/Error" },
          ...(opts?.auth === false ? {} : { "401": { $ref: "#/components/responses/Error" }, "403": { $ref: "#/components/responses/Error" } }),
          "404": { $ref: "#/components/responses/Error" },
          "429": { $ref: "#/components/responses/Error" },
        },
      };
    }
  }
  paths["/health"] = { get: { tags: ["System"], summary: "Liveness", security: [], responses: { "200": { description: "OK" } } } };
  paths["/ready"] = { get: { tags: ["System"], summary: "Readiness (DB + Redis)", security: [], responses: { "200": { description: "Siap" }, "503": { description: "Belum siap" } } } };

  return {
    openapi: "3.0.3",
    info: {
      title: "RealTime Platform API",
      version: "0.1.0",
      description:
        "REST API. Format sukses: `{success:true,data,meta?}`. Format gagal: `{success:false,error:{code,message,details?}}`.\n\n" +
        "Realtime via Socket.IO (path `/socket.io`, `auth: { token }`): lihat README bagian *Socket events*.",
    },
    servers: [{ url: "/api/v1" }],
    security: [{ bearerAuth: [] }],
    tags: Object.keys(routeTable).concat("System").map((name) => ({ name })),
    paths,
    components: {
      securitySchemes: { bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" } },
      schemas: {
        Envelope: {
          type: "object",
          properties: { success: { type: "boolean" }, data: {}, meta: { type: "object", properties: { nextCursor: { type: "string", nullable: true }, hasMore: { type: "boolean" }, page: { type: "integer" }, pageSize: { type: "integer" }, total: { type: "integer" } } } },
        },
        Error: {
          type: "object",
          properties: { success: { type: "boolean", example: false }, error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" }, details: {} } } },
        },
      },
      responses: { Error: { description: "Error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } } },
    },
  };
}
