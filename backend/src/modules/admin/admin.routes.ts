import { Router } from "express";
import { z } from "zod";
import { Prisma, UserStatus } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { PERMISSIONS, ROLES, SUPER_ONLY_PERMISSIONS, getEffectivePermissions, roleLevel, type PermissionKey } from "../../config/rbac";
import { refreshPermissions } from "../../services/rbacStore";
import { authenticate, me, requirePermission, revokeAccessTokens } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler, noContent, ok, pageParams } from "../../utils/http";
import { badRequest, conflict, forbidden, notFound } from "../../utils/errors";
import { idParam } from "../auth/auth.schemas";
import { audit } from "../../services/audit";
import { emitToUser, getIO } from "../../services/io";
import { notify } from "../../services/notify";
import { onlineSet } from "../../services/presence";
import { SETTING_SCHEMAS, invalidateSettingsCache, isSettingKey, resolveSettings } from "../../services/settings";
import { miniUserSelect, presentMini } from "../../services/present";
import { softDeleteMessage, serializeMessage, messageInclude } from "../conversations/chat.service";
import * as tracking from "../tracking/tracking.service";
import * as reports from "../reports/reports.service";
import { toCsv } from "../dashboard/dashboard.service";

export const adminRouter = Router();
adminRouter.use(authenticate);

const pageQ = z.object({ page: z.coerce.number().optional(), pageSize: z.coerce.number().optional(), q: z.string().trim().max(80).optional() });

/** Admin hanya boleh mengelola user yang levelnya LEBIH RENDAH dari dirinya (Super Admin = pengecualian untuk dirinya sendiri tidak berlaku). */
async function loadManageable(actor: { id: string; role: string }, targetId: string) {
  const t = await prisma.user.findUnique({ where: { id: targetId }, include: { role: true, profile: true } });
  if (!t) throw notFound("Pengguna tidak ditemukan");
  if (t.id === actor.id) throw forbidden("Tidak bisa mengubah akun sendiri lewat panel admin");
  if (roleLevel(t.role.name) <= roleLevel(actor.role)) throw forbidden("Tidak bisa mengelola pengguna dengan role setara atau lebih tinggi");
  return t;
}

// ───────────────────────── Pengguna ─────────────────────────

adminRouter.get(
  "/users",
  requirePermission("users:read_all"),
  validate({
    query: pageQ.extend({
      status: z.nativeEnum(UserStatus).optional(),
      role: z.enum(ROLES).optional(),
      sort: z.enum(["createdAt", "username", "lastSeenAt"]).default("createdAt"),
      order: z.enum(["asc", "desc"]).default("desc"),
    }),
  }),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as { q?: string; status?: UserStatus; role?: string; sort: "createdAt" | "username" | "lastSeenAt"; order: "asc" | "desc"; page?: number; pageSize?: number };
    const { page, pageSize, skip, take } = pageParams(q);
    const where: Prisma.UserWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.role ? { role: { name: q.role } } : {}),
      ...(q.q ? { OR: [{ email: { contains: q.q, mode: "insensitive" } }, { username: { contains: q.q, mode: "insensitive" } }, { profile: { displayName: { contains: q.q, mode: "insensitive" } } }] } : {}),
    };
    const [total, rows] = await prisma.$transaction([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where, skip, take,
        orderBy: { [q.sort]: q.order },
        select: { id: true, email: true, username: true, status: true, lastSeenAt: true, createdAt: true, role: { select: { name: true } }, profile: { select: { displayName: true } } },
      }),
    ]);
    const online = await onlineSet(rows.map((r) => r.id));
    ok(res, rows.map((r) => ({ id: r.id, email: r.email, username: r.username, displayName: r.profile?.displayName, status: r.status, role: r.role.name, online: online.has(r.id), lastSeenAt: r.lastSeenAt, createdAt: r.createdAt })), { page, pageSize, total, hasMore: skip + rows.length < total });
  })
);

adminRouter.get(
  "/users/export.csv",
  requirePermission("users:read_all"),
  asyncHandler(async (req, res) => {
    const rows = await prisma.user.findMany({ take: 10_000, orderBy: { createdAt: "desc" }, select: { id: true, email: true, username: true, status: true, createdAt: true, role: { select: { name: true } } } });
    await audit({ req, action: "admin.users_export", entity: "User", metadata: { rows: rows.length } });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="users.csv"');
    res.send(toCsv(rows.map((r) => ({ id: r.id, email: r.email, username: r.username, status: r.status, role: r.role.name, createdAt: r.createdAt }))));
  })
);

adminRouter.post(
  "/users/:id/suspend",
  requirePermission("users:suspend"),
  validate({ params: idParam, body: z.object({ reason: z.string().trim().min(3).max(300) }).strict() }),
  asyncHandler(async (req, res) => {
    const actor = me(req);
    const t = await loadManageable(actor, req.params.id);
    await prisma.$transaction([
      prisma.user.update({ where: { id: t.id }, data: { status: "SUSPENDED" } }),
      prisma.session.updateMany({ where: { userId: t.id, revokedAt: null }, data: { revokedAt: new Date() } }),
      // lokasi tidak boleh terus dibagikan oleh akun yang ditangguhkan
      prisma.trackingSession.updateMany({ where: { trackedUserId: t.id, status: { in: ["ACTIVE", "PENDING_CONSENT"] } }, data: { status: "STOPPED", endedAt: new Date() } }),
    ]);
    await revokeAccessTokens(t.id, env.ACCESS_TOKEN_TTL_SECONDS);
    emitToUser(t.id, "auth:revoked", { reason: "suspended" });
    getIO()?.in(`user:${t.id}`).disconnectSockets(true);
    await audit({ req, action: "user.suspend", entity: "User", entityId: t.id, metadata: { reason: req.body.reason } });
    noContent(res);
  })
);

adminRouter.post(
  "/users/:id/unsuspend",
  requirePermission("users:suspend"),
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const t = await loadManageable(me(req), req.params.id);
    if (t.status !== "SUSPENDED") throw badRequest("Akun tidak sedang ditangguhkan");
    await prisma.user.update({ where: { id: t.id }, data: { status: "ACTIVE" } });
    await audit({ req, action: "user.unsuspend", entity: "User", entityId: t.id });
    noContent(res);
  })
);

adminRouter.patch(
  "/users/:id/role",
  requirePermission("users:manage_roles"),
  validate({ params: idParam, body: z.object({ role: z.enum(ROLES) }).strict() }),
  asyncHandler(async (req, res) => {
    const actor = me(req);
    const t = await loadManageable(actor, req.params.id);
    // tidak boleh memberi role yang setara/lebih tinggi dari dirinya (anti privilege escalation)
    if (roleLevel(req.body.role) <= roleLevel(actor.role)) throw forbidden("Tidak bisa memberikan role setara atau lebih tinggi dari role kamu");
    const role = await prisma.role.findUnique({ where: { name: req.body.role } });
    if (!role) throw notFound("Role tidak ditemukan");
    await prisma.user.update({ where: { id: t.id }, data: { roleId: role.id } });
    // JWT lama masih membawa role lama → dicabut agar efek langsung
    await revokeAccessTokens(t.id, env.ACCESS_TOKEN_TTL_SECONDS);
    emitToUser(t.id, "auth:revoked", { reason: "role_changed" });
    await audit({ req, action: "user.role_change", entity: "User", entityId: t.id, metadata: { from: t.role.name, to: req.body.role } });
    ok(res, { id: t.id, role: req.body.role });
  })
);

adminRouter.post(
  "/users/:id/force-logout",
  requirePermission("users:suspend"),
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const t = await loadManageable(me(req), req.params.id);
    await prisma.session.updateMany({ where: { userId: t.id, revokedAt: null }, data: { revokedAt: new Date() } });
    await revokeAccessTokens(t.id, env.ACCESS_TOKEN_TTL_SECONDS);
    getIO()?.in(`user:${t.id}`).disconnectSockets(true);
    await audit({ req, action: "user.force_logout", entity: "User", entityId: t.id });
    noContent(res);
  })
);

// ───────────────────────── Role & izin ─────────────────────────

adminRouter.get(
  "/roles",
  requirePermission("users:manage_roles"),
  asyncHandler(async (_req, res) => {
    // Izin per role didefinisikan di kode (config/rbac.ts) agar tidak bisa menyimpang dari yang ditegakkan.
    const counts = await prisma.user.groupBy({ by: ["roleId"], _count: true });
    const roles = await prisma.role.findMany({ select: { id: true, name: true } });
    const byId = new Map(counts.map((c) => [c.roleId, c._count]));
    ok(res, ROLES.map((name) => {
      const r = roles.find((x) => x.name === name);
      return { name, level: roleLevel(name), users: r ? byId.get(r.id) ?? 0 : 0, permissions: getEffectivePermissions(name) };
    }));
  })
);

adminRouter.put(
  "/roles/:name/permissions",
  requirePermission("settings:manage"), // hanya SUPER_ADMIN
  validate({ params: z.object({ name: z.enum(ROLES) }), body: z.object({ permissions: z.array(z.string().max(60)).max(50) }).strict() }),
  asyncHandler(async (req, res) => {
    const name = req.params.name as (typeof ROLES)[number];
    const requested = req.body.permissions as string[];
    if (name === "SUPER_ADMIN") throw forbidden("Izin SUPER_ADMIN tidak bisa diubah");
    const unknown = requested.filter((p) => !(p in PERMISSIONS));
    if (unknown.length) throw badRequest(`Izin tidak dikenal: ${unknown.join(", ")}`);
    const superOnly = requested.filter((p) => SUPER_ONLY_PERMISSIONS.includes(p as PermissionKey));
    if (superOnly.length) throw badRequest(`Izin khusus SUPER_ADMIN tidak bisa diberikan ke role lain: ${superOnly.join(", ")}`);

    const keys = [...new Set(requested)];
    const before = getEffectivePermissions(name);
    await prisma.role.update({ where: { name }, data: { permissions: { set: keys.map((key) => ({ key })) } } });
    await refreshPermissions(); // berlaku seketika di instance ini; instance lain ≤ 30 detik
    await audit({ req, action: "role.permissions_update", entity: "Role", entityId: name, metadata: { before, after: keys } });
    ok(res, { name, permissions: getEffectivePermissions(name) });
  })
);

adminRouter.get("/permissions", requirePermission("users:manage_roles"), (_req, res) => ok(res, Object.entries(PERMISSIONS).map(([key, description]) => ({ key, description }))));

// ───────────────────────── Moderasi percakapan & grup ─────────────────────────

adminRouter.get(
  "/conversations",
  requirePermission("conversations:moderate"),
  validate({ query: pageQ.extend({ type: z.enum(["DIRECT", "GROUP"]).optional() }) }),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as { q?: string; type?: "DIRECT" | "GROUP"; page?: number; pageSize?: number };
    const { page, pageSize, skip, take } = pageParams(q);
    const where: Prisma.ConversationWhereInput = { deletedAt: null, ...(q.type ? { type: q.type } : {}), ...(q.q ? { name: { contains: q.q, mode: "insensitive" } } : {}) };
    const [total, rows] = await prisma.$transaction([
      prisma.conversation.count({ where }),
      prisma.conversation.findMany({ where, skip, take, orderBy: { lastMessageAt: "desc" }, select: { id: true, type: true, name: true, lastMessageAt: true, createdAt: true, _count: { select: { members: { where: { leftAt: null } }, messages: true } } } }),
    ]);
    ok(res, rows.map((r) => ({ id: r.id, type: r.type, name: r.name, members: r._count.members, messages: r._count.messages, lastMessageAt: r.lastMessageAt, createdAt: r.createdAt })), { page, pageSize, total, hasMore: skip + rows.length < total });
  })
);

/**
 * Membaca isi percakapan oleh moderator adalah tindakan sensitif → WAJIB menyertakan alasan,
 * dan SELALU tercatat di audit log (siapa, percakapan apa, kenapa).
 */
adminRouter.get(
  "/conversations/:id/messages",
  requirePermission("conversations:moderate"),
  validate({ params: idParam, query: z.object({ reason: z.string().trim().min(5).max(300), limit: z.coerce.number().int().min(1).max(100).default(50) }) }),
  asyncHandler(async (req, res) => {
    const { reason, limit } = req.query as unknown as { reason: string; limit: number };
    const conv = await prisma.conversation.findFirst({ where: { id: req.params.id, deletedAt: null }, select: { id: true } });
    if (!conv) throw notFound("Percakapan tidak ditemukan");
    await audit({ req, action: "moderation.read_messages", entity: "Conversation", entityId: conv.id, metadata: { reason } });
    const rows = await prisma.message.findMany({ where: { conversationId: conv.id }, orderBy: { createdAt: "desc" }, take: limit, include: messageInclude });
    ok(res, await Promise.all(rows.map((m) => serializeMessage(m, null))));
  })
);

adminRouter.delete(
  "/messages/:id",
  requirePermission("conversations:moderate"),
  validate({ params: idParam, body: z.object({ reason: z.string().trim().min(3).max(300) }).strict() }),
  asyncHandler(async (req, res) => {
    const m = await prisma.message.findUnique({ where: { id: req.params.id }, select: { id: true, conversationId: true, senderId: true, deletedAt: true } });
    if (!m) throw notFound("Pesan tidak ditemukan");
    if (!m.deletedAt) await softDeleteMessage(m.id, m.conversationId, me(req).id);
    await audit({ req, action: "moderation.delete_message", entity: "Message", entityId: m.id, metadata: { reason: req.body.reason, conversationId: m.conversationId, senderId: m.senderId } });
    noContent(res);
  })
);

adminRouter.delete(
  "/conversations/:id",
  requirePermission("groups:manage_all"),
  validate({ params: idParam, body: z.object({ reason: z.string().trim().min(3).max(300) }).strict() }),
  asyncHandler(async (req, res) => {
    const c = await prisma.conversation.findFirst({ where: { id: req.params.id, deletedAt: null, type: "GROUP" }, select: { id: true, name: true } });
    if (!c) throw notFound("Grup tidak ditemukan");
    const members = await prisma.conversationMember.findMany({ where: { conversationId: c.id, leftAt: null }, select: { userId: true } });
    await prisma.conversation.update({ where: { id: c.id }, data: { deletedAt: new Date() } });
    for (const m of members) emitToUser(m.userId, "conversation:removed", { conversationId: c.id });
    await audit({ req, action: "group.delete", entity: "Conversation", entityId: c.id, metadata: { reason: req.body.reason, name: c.name } });
    noContent(res);
  })
);

// ───────────────────────── Notifikasi & tracking ─────────────────────────

adminRouter.get(
  "/tracking",
  requirePermission("tracking:view_all"),
  validate({ query: pageQ.extend({ status: z.string().max(30).optional() }) }),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as { q?: string; status?: string; page?: number; pageSize?: number };
    const { page, pageSize } = pageParams(q);
    const r = await tracking.listSessions({ id: me(req).id, role: me(req).role }, { status: q.status, role: "all", q: q.q, page, pageSize, sort: "recent" });
    ok(res, r.items, { page, pageSize, total: r.total, hasMore: page * pageSize < r.total });
  })
);

adminRouter.post(
  "/tracking/:id/stop",
  requirePermission("tracking:view_all"),
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    await tracking.stopSession({ id: me(req).id, role: me(req).role }, req.params.id);
    await audit({ req, action: "tracking.admin_stop", entity: "TrackingSession", entityId: req.params.id });
    noContent(res);
  })
);

adminRouter.get(
  "/notifications",
  requirePermission("notifications:broadcast"),
  validate({ query: pageQ }),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as { page?: number; pageSize?: number };
    const { page, pageSize, skip, take } = pageParams(q);
    const where = { type: "SYSTEM" as const, deletedAt: null };
    const [total, rows] = await prisma.$transaction([
      prisma.notification.count({ where }),
      prisma.notification.findMany({ where, skip, take, orderBy: { createdAt: "desc" }, select: { id: true, title: true, body: true, createdAt: true, readAt: true } }),
    ]);
    ok(res, rows, { page, pageSize, total, hasMore: skip + rows.length < total });
  })
);

// ───────────────────────── Audit log ─────────────────────────

interface AuditQuery { action?: string; actorId?: string; entity?: string; from?: Date; to?: Date }
const auditFilter = z.object({ action: z.string().max(60).optional(), actorId: z.string().max(40).optional(), entity: z.string().max(40).optional(), from: z.coerce.date().optional(), to: z.coerce.date().optional() });
const auditWhere = (q: AuditQuery): Prisma.AuditLogWhereInput => ({
  ...(q.action ? { action: { startsWith: q.action } } : {}),
  ...(q.actorId ? { actorId: q.actorId } : {}),
  ...(q.entity ? { entity: q.entity } : {}),
  ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {}),
});

adminRouter.get(
  "/audit-logs/export.csv",
  requirePermission("audit:view"),
  validate({ query: auditFilter }),
  asyncHandler(async (req, res) => {
    const rows = await prisma.auditLog.findMany({ where: auditWhere(req.query as unknown as AuditQuery), orderBy: { createdAt: "desc" }, take: 10_000, include: { actor: { select: { username: true } } } });
    // mengekspor audit log pun dicatat — siapa menarik data audit juga harus bisa diaudit
    await audit({ req, action: "admin.audit_export", entity: "AuditLog", metadata: { rows: rows.length } });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="audit-logs.csv"');
    res.send(toCsv(rows.map((r) => ({ createdAt: r.createdAt, actor: r.actor?.username ?? "", action: r.action, entity: r.entity, entityId: r.entityId ?? "", ip: r.ip ?? "", metadata: r.metadata ? JSON.stringify(r.metadata) : "" }))));
  })
);

adminRouter.get(
  "/audit-logs",
  requirePermission("audit:view"),
  validate({
    query: pageQ.merge(auditFilter),
  }),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as AuditQuery & { page?: number; pageSize?: number };
    const { page, pageSize, skip, take } = pageParams(q);
    const where = auditWhere(q);
    const [total, rows] = await prisma.$transaction([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({ where, skip, take, orderBy: { createdAt: "desc" }, include: { actor: { select: miniUserSelect } } }),
    ]);
    ok(res, rows.map((r) => ({ id: r.id, action: r.action, entity: r.entity, entityId: r.entityId, metadata: r.metadata, ip: r.ip, actor: presentMini(r.actor), createdAt: r.createdAt })), { page, pageSize, total, hasMore: skip + rows.length < total });
  })
);

// ───────────────────────── Detail pengguna & laporan ─────────────────────────

adminRouter.get(
  "/users/:id",
  requirePermission("users:read_all"),
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const u = await prisma.user.findUnique({
      where: { id: req.params.id },
      include: { role: { select: { name: true } }, profile: true, settings: true },
    });
    if (!u) throw notFound("Pengguna tidak ditemukan");
    const [sessions, reportsAgainst, reportsMade, trackingSessions, messages, online] = await Promise.all([
      prisma.session.count({ where: { userId: u.id, revokedAt: null, expiresAt: { gt: new Date() } } }),
      prisma.report.count({ where: { targetType: "USER", targetId: u.id } }),
      prisma.report.count({ where: { reporterId: u.id } }),
      prisma.trackingSession.count({ where: { trackedUserId: u.id } }),
      prisma.message.count({ where: { senderId: u.id } }),
      onlineSet([u.id]),
    ]);
    // Admin tidak melihat isi pesan/lokasi di sini — hanya ringkasan. Hash password & token tidak pernah dikirim.
    await audit({ req, action: "admin.user_view", entity: "User", entityId: u.id });
    ok(res, {
      id: u.id, email: u.email, username: u.username, displayName: u.profile?.displayName ?? null, status: u.status, role: u.role.name,
      emailVerified: !!u.emailVerifiedAt, online: online.has(u.id), lastSeenAt: u.lastSeenAt, createdAt: u.createdAt,
      stats: { activeSessions: sessions, messages, trackingSessions, reportsAgainst, reportsMade },
    });
  })
);

const reportQuery = pageQ.extend({
  status: z.enum(["OPEN", "REVIEWING", "RESOLVED", "DISMISSED"]).optional(),
  targetType: z.enum(["MESSAGE", "USER", "CONVERSATION"]).optional(),
});

adminRouter.get(
  "/reports",
  requirePermission("conversations:moderate"),
  validate({ query: reportQuery }),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as { status?: "OPEN" | "REVIEWING" | "RESOLVED" | "DISMISSED"; targetType?: "MESSAGE" | "USER" | "CONVERSATION"; page?: number; pageSize?: number };
    const { page, pageSize, skip, take } = pageParams(q);
    const { total, items } = await reports.listReports({ status: q.status, targetType: q.targetType, skip, take });
    ok(res, items, { page, pageSize, total, hasMore: skip + items.length < total });
  })
);

adminRouter.patch(
  "/reports/:id",
  requirePermission("conversations:moderate"),
  validate({
    params: idParam,
    body: z.object({ status: z.enum(["REVIEWING", "RESOLVED", "DISMISSED"]), resolution: z.string().trim().max(500).optional(), deleteMessage: z.boolean().optional() }).strict(),
  }),
  asyncHandler(async (req, res) => {
    const actor = me(req);
    const body = req.body as { status: "REVIEWING" | "RESOLVED" | "DISMISSED"; resolution?: string; deleteMessage?: boolean };
    if (body.deleteMessage) {
      // tindakan opsional: hapus pesan yang dilaporkan (hanya untuk laporan bertipe MESSAGE)
      const r = await prisma.report.findUnique({ where: { id: req.params.id }, select: { targetType: true, targetId: true, status: true } });
      if (!r) throw notFound("Laporan tidak ditemukan");
      // validasi transisi SEBELUM efek samping: jangan menghapus pesan lalu menjawab 409
      if (!reports.canTransition(r.status, body.status)) throw conflict(`Laporan berstatus ${r.status} tidak bisa diubah ke ${body.status}`);
      if (r.targetType !== "MESSAGE") throw badRequest("deleteMessage hanya untuk laporan pesan");
      const m = await prisma.message.findUnique({ where: { id: r.targetId }, select: { id: true, conversationId: true, deletedAt: true } });
      if (m && !m.deletedAt) {
        await softDeleteMessage(m.id, m.conversationId, actor.id);
        await audit({ req, action: "moderation.delete_message", entity: "Message", entityId: m.id, metadata: { via: "report", reportId: req.params.id } });
      }
    }
    ok(res, await reports.reviewReport(actor.id, req.params.id, { status: body.status, resolution: body.resolution }, req));
  })
);

// ───────────────────────── Statistik database & pengaturan sistem ─────────────────────────

adminRouter.get(
  "/db-stats",
  requirePermission("dashboard:view"),
  asyncHandler(async (_req, res) => {
    const tables = await prisma.$queryRaw<{ table: string; rows: number; size: string }[]>(Prisma.sql`
      SELECT relname AS "table", n_live_tup::int AS rows, pg_size_pretty(pg_total_relation_size(relid)) AS size
      FROM pg_stat_user_tables ORDER BY pg_total_relation_size(relid) DESC LIMIT 30`);
    const [db] = await prisma.$queryRaw<{ size: string }[]>(Prisma.sql`SELECT pg_size_pretty(pg_database_size(current_database())) AS size`);
    ok(res, { databaseSize: db?.size, tables });
  })
);

adminRouter.get(
  "/settings",
  requirePermission("settings:manage"),
  asyncHandler(async (_req, res) => {
    // nilai EFEKTIF (default digabung dengan yang tersimpan) — itulah yang benar-benar dipakai sistem
    const rows = await prisma.systemSetting.findMany();
    ok(res, resolveSettings(rows));
  })
);

adminRouter.put(
  "/settings/:key",
  requirePermission("settings:manage"),
  validate({ params: z.object({ key: z.string().max(60) }), body: z.object({ value: z.unknown() }).strict() }),
  asyncHandler(async (req, res) => {
    if (!isSettingKey(req.params.key)) throw badRequest("Kunci pengaturan tidak dikenal"); // daftar putih → tak bisa menulis kunci sembarang
    const value = SETTING_SCHEMAS[req.params.key].parse(req.body.value);
    await prisma.systemSetting.upsert({ where: { key: req.params.key }, create: { key: req.params.key, value: value as never, updatedById: me(req).id }, update: { value: value as never, updatedById: me(req).id } });
    invalidateSettingsCache(); // instance ini langsung memakai nilai baru; instance lain paling lambat 5 detik
    await audit({ req, action: "setting.update", entity: "SystemSetting", entityId: req.params.key, metadata: { value: value as never } });
    ok(res, { key: req.params.key, value });
  })
);

export { notify };
