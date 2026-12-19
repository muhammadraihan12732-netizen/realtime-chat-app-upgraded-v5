import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { authenticate, me } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler, noContent, ok } from "../../utils/http";
import { badRequest, forbidden, notFound } from "../../utils/errors";
import { passwordSchema, idParam } from "../auth/auth.schemas";
import * as auth from "../auth/auth.service";
import { miniUserSelect, presentMini, presentPublicUser, publicUserSelect } from "../../services/present";
import { onlineSet } from "../../services/presence";
import { visibilityForViewer } from "../../services/privacy";
import { rateLimit } from "../../middleware/rateLimit";
import { buildUserExport } from "./export.service";
import { headObject, UPLOAD_RULES } from "../../services/storage";
import { revokeAccessTokens } from "../../middleware/auth";
import { env } from "../../config/env";
import { audit } from "../../services/audit";
import { removeUserFromRoom } from "../../services/io";

export const usersRouter = Router();
usersRouter.use(authenticate);

const updateMeSchema = z
  .object({
    displayName: z.string().trim().min(1).max(60).optional(),
    bio: z.string().trim().max(280).nullable().optional(),
    phone: z.string().trim().regex(/^\+?[0-9 ()-]{6,20}$/, "Nomor telepon tidak valid").nullable().optional(),
    avatarKey: z.string().max(200).nullable().optional(),
  })
  .strict();

usersRouter.get("/me", asyncHandler(async (req, res) => ok(res, await auth.presentSelf(me(req).id))));

usersRouter.patch(
  "/me",
  validate({ body: updateMeSchema }),
  asyncHandler(async (req, res) => {
    const userId = me(req).id;
    const { avatarKey, ...rest } = req.body as z.infer<typeof updateMeSchema>;
    const data: Record<string, unknown> = { ...rest };

    if (avatarKey !== undefined) {
      if (avatarKey === null) {
        data.avatarKey = null;
      } else {
        // IDOR: key avatar wajib berada di folder milik user ini, dan objeknya harus sungguh ada.
        if (!avatarKey.startsWith(UPLOAD_RULES.avatar.prefix(userId))) throw forbidden("Key avatar bukan milik kamu");
        const head = await headObject(avatarKey);
        if (!head) throw badRequest("File avatar belum diunggah");
        if (head.size > UPLOAD_RULES.avatar.maxBytes) throw badRequest("Avatar terlalu besar");
        data.avatarKey = avatarKey;
      }
    }
    await prisma.profile.update({ where: { userId }, data });
    ok(res, await auth.presentSelf(userId));
  })
);

usersRouter.get(
  "/search",
  validate({ query: z.object({ q: z.string().trim().min(2).max(50), limit: z.coerce.number().int().min(1).max(30).default(20) }) }),
  asyncHandler(async (req, res) => {
    const userId = me(req).id;
    const { q, limit } = req.query as unknown as { q: string; limit: number };
    // user yang memblokir saya / saya blokir tidak muncul di pencarian
    const blocks = await prisma.userBlock.findMany({
      where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      select: { blockerId: true, blockedId: true },
    });
    const hidden = new Set(blocks.flatMap((b) => [b.blockerId, b.blockedId]));
    hidden.add(userId);

    const users = await prisma.user.findMany({
      where: {
        status: "ACTIVE",
        id: { notIn: [...hidden] },
        OR: [
          { username: { contains: q, mode: "insensitive" } },
          { profile: { displayName: { contains: q, mode: "insensitive" } } },
        ],
      },
      select: miniUserSelect,
      take: limit,
      orderBy: { username: "asc" },
    });
    ok(res, users.map(presentMini));
  })
);

usersRouter.get(
  "/blocked",
  asyncHandler(async (req, res) => {
    const rows = await prisma.userBlock.findMany({
      where: { blockerId: me(req).id },
      include: { blocked: { select: miniUserSelect } },
      orderBy: { createdAt: "desc" },
    });
    ok(res, rows.map((r) => ({ ...presentMini(r.blocked), blockedAt: r.createdAt })));
  })
);

usersRouter.post(
  "/me/password",
  validate({ body: z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema }) }),
  asyncHandler(async (req, res) => {
    const u = me(req);
    await auth.changePassword(u.id, u.sessionId, req.body.currentPassword, req.body.newPassword);
    noContent(res);
  })
);

usersRouter.post(
  "/me/email",
  rateLimit({ name: "email-change", windowSec: 3600, max: 5, by: "user" }),
  validate({ body: z.object({ newEmail: z.string().trim().toLowerCase().email().max(254), password: z.string().min(1).max(128) }).strict() }),
  asyncHandler(async (req, res) => {
    await auth.requestEmailChange(me(req).id, req.body.newEmail, req.body.password);
    ok(res, { message: "Jika alamat tersedia, tautan konfirmasi sudah dikirim ke email baru." });
  })
);

usersRouter.post(
  "/me/email/confirm",
  rateLimit({ name: "email-confirm", windowSec: 3600, max: 10, by: "user" }),
  validate({ body: z.object({ token: z.string().min(20).max(200) }).strict() }),
  asyncHandler(async (req, res) => {
    const u = me(req);
    ok(res, { email: await auth.confirmEmailChange(u.id, u.sessionId, req.body.token) });
  })
);

usersRouter.get(
  "/me/export",
  rateLimit({ name: "data-export", windowSec: 3600, max: 3, by: "user" }), // query berat → sangat dibatasi
  asyncHandler(async (req, res) => {
    const userId = me(req).id;
    const data = await buildUserExport(userId);
    await audit({ actorId: userId, action: "user.data_export", entity: "User", entityId: userId, req });
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="data-saya.json"');
    res.setHeader("Cache-Control", "no-store"); // berisi data pribadi: jangan di-cache proxy/browser
    res.send(JSON.stringify(data, null, 2));
  })
);

usersRouter.delete(
  "/me",
  validate({ body: z.object({ password: z.string().min(1) }) }),
  asyncHandler(async (req, res) => {
    const userId = me(req).id;
    if (!(await auth.verifyPassword(userId, req.body.password))) throw forbidden("Password salah");

    // Soft delete + anonimisasi data pribadi; pesan lama tetap ada tanpa identitas.
    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: {
          status: "DELETED",
          deletedAt: new Date(),
          email: `deleted+${userId}@invalid.local`,
          username: `deleted_${userId.slice(-8)}`,
          passwordHash: "!",
        },
      }),
      prisma.profile.update({ where: { userId }, data: { displayName: "Pengguna dihapus", avatarKey: null, bio: null, phone: null } }),
      prisma.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } }),
      prisma.pushSubscription.deleteMany({ where: { userId } }),
      prisma.userSettings.deleteMany({ where: { userId } }),
      prisma.groupInvite.updateMany({ where: { createdById: userId, revokedAt: null }, data: { revokedAt: new Date() } }),
      prisma.conversationMember.updateMany({ where: { userId, leftAt: null }, data: { leftAt: new Date() } }),
      prisma.trackingSession.updateMany({
        where: { trackedUserId: userId, status: { in: ["ACTIVE", "PENDING_CONSENT"] } },
        data: { status: "STOPPED", endedAt: new Date() },
      }),
    ]);
    await revokeAccessTokens(userId, env.ACCESS_TOKEN_TTL_SECONDS);
    await audit({ actorId: userId, action: "user.delete_self", entity: "User", entityId: userId, req });
    noContent(res);
  })
);

usersRouter.get(
  "/:id",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const viewer = me(req).id;
    const target = req.params.id;
    const block = await prisma.userBlock.findFirst({
      where: { OR: [{ blockerId: viewer, blockedId: target }, { blockerId: target, blockedId: viewer }] },
    });
    if (block && viewer !== target) throw notFound("Pengguna tidak ditemukan");
    const u = await prisma.user.findFirst({ where: { id: target, status: "ACTIVE" }, select: publicUserSelect });
    if (!u) throw notFound("Pengguna tidak ditemukan");
    const online = (await onlineSet([u.id])).has(u.id);
    const vis = (await visibilityForViewer(viewer, [u.id])).get(u.id);
    ok(res, presentPublicUser(u, online, vis));
  })
);

usersRouter.post(
  "/:id/block",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const userId = me(req).id;
    const target = req.params.id;
    if (target === userId) throw badRequest("Tidak bisa memblokir diri sendiri");
    const exists = await prisma.user.findFirst({ where: { id: target, status: "ACTIVE" }, select: { id: true } });
    if (!exists) throw notFound("Pengguna tidak ditemukan");

    await prisma.$transaction([
      prisma.userBlock.upsert({
        where: { blockerId_blockedId: { blockerId: userId, blockedId: target } },
        create: { blockerId: userId, blockedId: target },
        update: {},
      }),
      // putus pertemanan & batalkan permintaan yang masih tertunda
      prisma.contact.deleteMany({ where: { OR: [{ ownerId: userId, contactId: target }, { ownerId: target, contactId: userId }] } }),
      prisma.contactRequest.updateMany({
        where: { status: "PENDING", OR: [{ senderId: userId, receiverId: target }, { senderId: target, receiverId: userId }] },
        data: { status: "CANCELLED" },
      }),
    ]);
    noContent(res);
  })
);

usersRouter.delete(
  "/:id/block",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    await prisma.userBlock.deleteMany({ where: { blockerId: me(req).id, blockedId: req.params.id } });
    noContent(res);
  })
);

// dipakai modul lain bila perlu mengeluarkan user dari room tertentu
export { removeUserFromRoom };
