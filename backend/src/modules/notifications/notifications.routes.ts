import { Router } from "express";
import { z } from "zod";
import { NotificationType } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { authenticate, me, requirePermission } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler, decodeCursor, encodeCursor, noContent, ok } from "../../utils/http";
import { notFound } from "../../utils/errors";
import { idParam } from "../auth/auth.schemas";
import { CATEGORY, notify, presentNotification } from "../../services/notify";
import { emitToUser, getIO } from "../../services/io";
import { recordActivity } from "../../services/activity";
import { audit } from "../../services/audit";
import { env } from "../../config/env";

export const notificationsRouter = Router();
notificationsRouter.use(authenticate);

const types = Object.values(NotificationType) as [NotificationType, ...NotificationType[]];

notificationsRouter.get(
  "/",
  validate({
    query: z.object({
      cursor: z.string().max(200).optional(),
      limit: z.coerce.number().int().min(1).max(50).default(20),
      unread: z.enum(["true", "false"]).optional(),
      category: z.enum(["message", "group", "contact", "tracking", "system"]).optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const userId = me(req).id;
    const { cursor, limit, unread, category } = req.query as unknown as { cursor?: string; limit: number; unread?: string; category?: string };
    const c = decodeCursor(cursor);
    const inCategory = category ? types.filter((t) => CATEGORY[t] === category) : undefined;
    const rows = await prisma.notification.findMany({
      where: {
        userId,
        deletedAt: null,
        ...(unread === "true" ? { readAt: null } : {}),
        ...(inCategory ? { type: { in: inCategory } } : {}),
        ...(c ? { OR: [{ createdAt: { lt: c.date } }, { createdAt: c.date, id: { lt: c.id } }] } : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit + 1,
    });
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    ok(res, page.map(presentNotification), { nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null, hasMore });
  })
);

notificationsRouter.get(
  "/unread-count",
  asyncHandler(async (req, res) => {
    ok(res, { count: await prisma.notification.count({ where: { userId: me(req).id, readAt: null, deletedAt: null } }) });
  })
);

notificationsRouter.post(
  "/read-all",
  asyncHandler(async (req, res) => {
    const userId = me(req).id;
    const r = await prisma.notification.updateMany({ where: { userId, readAt: null, deletedAt: null }, data: { readAt: new Date() } });
    emitToUser(userId, "notification:read-all", { at: new Date() });
    ok(res, { updated: r.count });
  })
);

notificationsRouter.post(
  "/:id/read",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const userId = me(req).id;
    const r = await prisma.notification.updateMany({ where: { id: req.params.id, userId, readAt: null }, data: { readAt: new Date() } });
    if (r.count) emitToUser(userId, "notification:read", { id: req.params.id });
    noContent(res);
  })
);

notificationsRouter.delete(
  "/:id",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const r = await prisma.notification.updateMany({ where: { id: req.params.id, userId: me(req).id, deletedAt: null }, data: { deletedAt: new Date() } });
    if (r.count === 0) throw notFound("Notifikasi tidak ditemukan");
    noContent(res);
  })
);

// ───────── preferensi ─────────

const prefSchema = z
  .object({
    inApp: z.boolean().optional(),
    push: z.boolean().optional(),
    sound: z.boolean().optional(),
    soundName: z.enum(["default", "chime", "pop", "ding"]).optional(),
    mutedTypes: z.array(z.enum(types)).max(20).optional(),
  })
  .strict();

notificationsRouter.get(
  "/preferences",
  asyncHandler(async (req, res) => {
    const p = await prisma.notificationPreference.upsert({ where: { userId: me(req).id }, create: { userId: me(req).id }, update: {} });
    ok(res, { inApp: p.inApp, push: p.push, sound: p.sound, soundName: p.soundName, mutedTypes: p.mutedTypes });
  })
);

notificationsRouter.patch(
  "/preferences",
  validate({ body: prefSchema }),
  asyncHandler(async (req, res) => {
    const userId = me(req).id;
    const p = await prisma.notificationPreference.upsert({ where: { userId }, create: { userId, ...req.body }, update: req.body });
    ok(res, { inApp: p.inApp, push: p.push, sound: p.sound, soundName: p.soundName, mutedTypes: p.mutedTypes });
  })
);

// ───────── Web Push ─────────

notificationsRouter.get("/push/public-key", (_req, res) => ok(res, { publicKey: env.VAPID_PUBLIC_KEY ?? null }));

notificationsRouter.post(
  "/push/subscribe",
  validate({
    body: z
      .object({
        endpoint: z.string().url().max(1000),
        keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
      })
      .strict(),
  }),
  asyncHandler(async (req, res) => {
    const userId = me(req).id;
    const { endpoint, keys } = req.body;
    await prisma.pushSubscription.upsert({
      where: { endpoint },
      create: { userId, endpoint, p256dh: keys.p256dh, auth: keys.auth, userAgent: req.headers["user-agent"]?.slice(0, 255) },
      // endpoint yang sama di-"ambil alih" oleh user yang sedang login (perangkat bersama)
      update: { userId, p256dh: keys.p256dh, auth: keys.auth },
    });
    noContent(res);
  })
);

notificationsRouter.post(
  "/push/unsubscribe",
  validate({ body: z.object({ endpoint: z.string().url().max(1000) }).strict() }),
  asyncHandler(async (req, res) => {
    await prisma.pushSubscription.deleteMany({ where: { endpoint: req.body.endpoint, userId: me(req).id } });
    noContent(res);
  })
);

// ───────── pengumuman sistem ─────────

notificationsRouter.post(
  "/broadcast",
  requirePermission("notifications:broadcast"),
  validate({ body: z.object({ title: z.string().trim().min(1).max(100), body: z.string().trim().max(500).optional() }).strict() }),
  asyncHandler(async (req, res) => {
    const { title, body } = req.body as { title: string; body?: string };
    // dikirim bertahap supaya tidak menahan koneksi DB untuk basis user besar
    let cursor: string | undefined;
    let sent = 0;
    for (;;) {
      const batch = await prisma.user.findMany({
        where: { status: "ACTIVE" },
        select: { id: true },
        orderBy: { id: "asc" },
        take: 500,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      if (batch.length === 0) break;
      await Promise.all(batch.map((u) => notify({ userId: u.id, type: "SYSTEM", title, body })));
      sent += batch.length;
      cursor = batch[batch.length - 1].id;
    }
    await recordActivity({ type: "SYSTEM", message: `Pengumuman: ${title}`, recipientId: null, actorId: me(req).id });
    getIO()?.emit("system:announcement", { title, body });
    await audit({ req, action: "notification.broadcast", entity: "Notification", metadata: { title, recipients: sent } });
    ok(res, { recipients: sent });
  })
);
