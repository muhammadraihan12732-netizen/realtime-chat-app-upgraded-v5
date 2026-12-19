import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { authenticate, me } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { rateLimit } from "../../middleware/rateLimit";
import { asyncHandler, created, noContent, ok } from "../../utils/http";
import { badRequest, forbidden, notFound } from "../../utils/errors";
import { idParam } from "../auth/auth.schemas";
import { miniUserSelect, presentMini, presentPublicUser, publicUserSelect } from "../../services/present";
import { onlineSet } from "../../services/presence";
import { visibilityForViewer } from "../../services/privacy";
import { emitToConversation, emitToUser, removeUserFromRoom, rooms } from "../../services/io";
import { notify } from "../../services/notify";
import { recordActivity } from "../../services/activity";
import { headObject, publicUrl, UPLOAD_RULES } from "../../services/storage";
import * as chat from "./chat.service";
import * as groups from "../groups/groups.service";

export const conversationsRouter = Router();
export const messagesRouter = Router();
conversationsRouter.use(authenticate);
messagesRouter.use(authenticate);

const sendLimit = rateLimit({ name: "msg-send", windowSec: 10, max: 30, by: "user" });

const limitQ = z.coerce.number().int().min(1).max(50).default(30);

// ───────────────────────── Percakapan ─────────────────────────

conversationsRouter.get(
  "/",
  validate({ query: z.object({ archived: z.enum(["true", "false"]).optional(), q: z.string().trim().max(50).optional() }) }),
  asyncHandler(async (req, res) => {
    const { archived, q } = req.query as { archived?: string; q?: string };
    ok(res, await chat.listConversations(me(req).id, { archived: archived === "true", q }));
  })
);

conversationsRouter.post(
  "/direct",
  validate({ body: z.object({ userId: z.string().min(1).max(40) }).strict() }),
  asyncHandler(async (req, res) => ok(res, await chat.getOrCreateDirect(me(req).id, req.body.userId)))
);

conversationsRouter.get(
  "/bookmarks",
  validate({ query: z.object({ cursor: z.string().max(200).optional(), limit: limitQ }) }),
  asyncHandler(async (req, res) => {
    const { cursor, limit } = req.query as unknown as { cursor?: string; limit: number };
    const r = await chat.listBookmarks(me(req).id, { cursor, limit });
    ok(res, r.messages, { nextCursor: r.nextCursor, hasMore: r.hasMore });
  })
);

conversationsRouter.get(
  "/search/messages",
  validate({
    query: z.object({
      q: z.string().trim().min(2).max(100),
      conversationId: z.string().max(40).optional(),
      cursor: z.string().max(200).optional(),
      limit: limitQ,
    }),
  }),
  asyncHandler(async (req, res) => {
    const { q, conversationId, cursor, limit } = req.query as unknown as { q: string; conversationId?: string; cursor?: string; limit: number };
    const r = await chat.searchMessages(me(req).id, q, { conversationId, cursor, limit });
    ok(res, r.messages, { nextCursor: r.nextCursor, hasMore: r.hasMore });
  })
);

conversationsRouter.get(
  "/sync",
  validate({ query: z.object({ since: z.coerce.date() }) }),
  asyncHandler(async (req, res) => {
    const { since } = req.query as unknown as { since: Date };
    // batasi jendela catch-up supaya query tidak berat
    const floor = new Date(Date.now() - 30 * 86_400_000);
    ok(res, await chat.syncSince(me(req).id, since < floor ? floor : since));
  })
);

conversationsRouter.get(
  "/:id",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => ok(res, await chat.getConversationItem(me(req).id, req.params.id)))
);

conversationsRouter.get(
  "/:id/messages",
  validate({ params: idParam, query: z.object({ cursor: z.string().max(200).optional(), limit: limitQ }) }),
  asyncHandler(async (req, res) => {
    const { cursor, limit } = req.query as unknown as { cursor?: string; limit: number };
    const r = await chat.listMessages(me(req).id, req.params.id, { cursor, limit });
    ok(res, r.messages, { nextCursor: r.nextCursor, hasMore: r.hasMore });
  })
);

const attachmentSchema = z.object({
  key: z.string().min(5).max(200),
  fileName: z.string().min(1).max(200),
  mimeType: z.string().min(3).max(100),
  size: z.number().int().positive().max(100 * 1024 * 1024),
  width: z.number().int().positive().max(20000).optional(),
  height: z.number().int().positive().max(20000).optional(),
  durationMs: z.number().int().positive().max(3_600_000).optional(),
});

conversationsRouter.post(
  "/:id/messages",
  sendLimit,
  validate({
    params: idParam,
    body: z
      .object({
        type: z.enum(["TEXT", "IMAGE", "FILE", "AUDIO"]).default("TEXT"),
        content: z.string().max(4000).nullish(),
        clientId: z.string().min(8).max(64).nullish(),
        replyToId: z.string().max(40).nullish(),
        attachments: z.array(attachmentSchema).max(5).optional(),
      })
      .strict(),
  }),
  asyncHandler(async (req, res) => {
    const r = await chat.sendMessage(me(req).id, { conversationId: req.params.id, ...req.body });
    ok(res, r.message, undefined, r.duplicate ? 200 : 201);
  })
);

conversationsRouter.post(
  "/:id/read",
  validate({ params: idParam, body: z.object({ upToMessageId: z.string().max(40).nullish() }).strict() }),
  asyncHandler(async (req, res) => ok(res, await chat.markRead(me(req).id, req.params.id, req.body.upToMessageId)))
);

conversationsRouter.get(
  "/:id/pinned",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => ok(res, await chat.listPinned(me(req).id, req.params.id)))
);

conversationsRouter.patch(
  "/:id/settings",
  validate({
    params: idParam,
    body: z
      .object({
        muted: z.union([z.literal(false), z.enum(["1h", "8h", "1w", "forever"])]).optional(),
        archived: z.boolean().optional(),
        pinned: z.boolean().optional(),
        draft: z.string().max(4000).nullable().optional(),
      })
      .strict(),
  }),
  asyncHandler(async (req, res) => {
    const { muted, ...rest } = req.body as { muted?: false | "1h" | "8h" | "1w" | "forever"; archived?: boolean; pinned?: boolean; draft?: string | null };
    let mutedUntil: Date | null | undefined;
    if (muted === false) mutedUntil = null;
    else if (muted) {
      const ms = { "1h": 3_600_000, "8h": 8 * 3_600_000, "1w": 7 * 86_400_000, forever: 100 * 365 * 86_400_000 }[muted];
      mutedUntil = new Date(Date.now() + ms);
    }
    ok(res, await chat.updateMemberSettings(me(req).id, req.params.id, { mutedUntil, ...rest }));
  })
);

// ───────────────────────── Grup ─────────────────────────

const groupBody = z
  .object({
    name: z.string().trim().min(1).max(60),
    description: z.string().trim().max(300).nullish(),
    memberIds: z.array(z.string().max(40)).min(1).max(255),
  })
  .strict();

conversationsRouter.post(
  "/groups",
  validate({ body: groupBody }),
  asyncHandler(async (req, res) => {
    const userId = me(req).id;
    const { name, description, memberIds } = req.body as z.infer<typeof groupBody>;
    const ids = [...new Set(memberIds)].filter((i) => i !== userId);
    if (ids.length === 0) throw badRequest("Pilih minimal satu anggota");

    const valid = await prisma.user.findMany({ where: { id: { in: ids }, status: "ACTIVE" }, select: { id: true } });
    const blocks = await prisma.userBlock.findMany({
      where: { OR: [{ blockerId: userId, blockedId: { in: ids } }, { blockedId: userId, blockerId: { in: ids } }] },
    });
    const blockedIds = new Set(blocks.flatMap((b) => [b.blockerId, b.blockedId]));
    const finalIds = valid.map((v) => v.id).filter((i) => !blockedIds.has(i));
    if (finalIds.length === 0) throw badRequest("Anggota tidak valid");
    await groups.assertGroupCapacity(null, finalIds.length + 1); // +1 = pembuat; batas dari pengaturan sistem

    const conv = await prisma.conversation.create({
      data: {
        type: "GROUP",
        name,
        description: description ?? null,
        createdById: userId,
        members: { create: [{ userId, role: "OWNER" }, ...finalIds.map((id) => ({ userId: id }))] },
      },
    });
    const creator = await prisma.user.findUnique({ where: { id: userId }, select: miniUserSelect });
    await chat.createSystemMessage(conv.id, `${presentMini(creator)?.displayName} membuat grup "${name}"`);
    await chat.announceConversation(conv.id, [userId, ...finalIds]);
    for (const id of finalIds) {
      void notify({ userId: id, type: "GROUP_INVITE", title: `Kamu ditambahkan ke grup ${name}`, data: { conversationId: conv.id } });
    }
    void recordActivity({ type: "GROUP_EVENT", message: `Grup "${name}" dibuat`, actorId: userId, recipientId: userId, data: { conversationId: conv.id } });
    created(res, await chat.getConversationItem(userId, conv.id));
  })
);

conversationsRouter.get(
  "/:id/members",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    await chat.requireMember(req.params.id, me(req).id);
    const rows = await prisma.conversationMember.findMany({
      where: { conversationId: req.params.id, leftAt: null },
      include: { user: { select: publicUserSelect } },
      orderBy: [{ role: "desc" }, { joinedAt: "asc" }],
    });
    const online = await onlineSet(rows.map((r) => r.userId));
    const vis = await visibilityForViewer(me(req).id, rows.map((r) => r.userId));
    ok(res, rows.map((r) => ({ ...presentPublicUser(r.user, online.has(r.userId), vis.get(r.userId)), role: r.role, joinedAt: r.joinedAt })));
  })
);

async function requireGroupAdmin(conversationId: string, userId: string) {
  const m = await chat.requireMember(conversationId, userId);
  if (m.conversation.type !== "GROUP") throw badRequest("Hanya berlaku untuk grup");
  return m;
}

conversationsRouter.patch(
  "/:id",
  validate({
    params: idParam,
    body: z
      .object({
        name: z.string().trim().min(1).max(60).optional(),
        description: z.string().trim().max(300).nullable().optional(),
        avatarKey: z.string().max(200).nullable().optional(),
        announcementOnly: z.boolean().optional(),
        membersCanInvite: z.boolean().optional(),
      })
      .strict(),
  }),
  asyncHandler(async (req, res) => {
    const userId = me(req).id;
    const m = await requireGroupAdmin(req.params.id, userId);
    if (!chat.isGroupAdmin(m.role)) throw forbidden("Hanya admin grup yang bisa mengubah info grup");
    const { avatarKey, ...rest } = req.body as { avatarKey?: string | null } & Record<string, unknown>;
    const data: Record<string, unknown> = { ...rest };
    if (avatarKey !== undefined) {
      if (avatarKey === null) data.avatarKey = null;
      else {
        if (!avatarKey.startsWith(UPLOAD_RULES.avatar.prefix(userId))) throw forbidden("Key avatar bukan milik kamu");
        if (!(await headObject(avatarKey))) throw badRequest("File avatar belum diunggah");
        data.avatarKey = avatarKey;
      }
    }
    await prisma.conversation.update({ where: { id: req.params.id }, data });
    const members = await prisma.conversationMember.findMany({ where: { conversationId: req.params.id, leftAt: null }, select: { userId: true } });
    for (const mem of members) {
      const item = await chat.getConversationItem(mem.userId, req.params.id).catch(() => null);
      if (item) emitToUser(mem.userId, "conversation:updated", item);
    }
    ok(res, await chat.getConversationItem(userId, req.params.id));
  })
);

conversationsRouter.post(
  "/:id/members",
  validate({ params: idParam, body: z.object({ userIds: z.array(z.string().max(40)).min(1).max(50) }).strict() }),
  asyncHandler(async (req, res) => {
    const userId = me(req).id;
    const m = await requireGroupAdmin(req.params.id, userId);
    if (!chat.isGroupAdmin(m.role) && !m.conversation.membersCanInvite) throw forbidden("Hanya admin yang bisa menambah anggota");

    const ids = [...new Set(req.body.userIds as string[])];
    const active = await prisma.user.findMany({ where: { id: { in: ids }, status: "ACTIVE" }, select: { id: true } });
    const blocks = await prisma.userBlock.findMany({
      where: { OR: [{ blockerId: userId, blockedId: { in: ids } }, { blockedId: userId, blockerId: { in: ids } }] },
    });
    const blockedIds = new Set(blocks.flatMap((b) => [b.blockerId, b.blockedId]));
    // Anggota yang masih aktif dilewati: upsert di bawah mereset peran → tanpa filter ini admin bisa
    // "menambahkan" pemilik grup dan menurunkan perannya menjadi MEMBER.
    const currentMembers = await prisma.conversationMember.findMany({ where: { conversationId: req.params.id, leftAt: null }, select: { userId: true } });
    const already = new Set(currentMembers.map((c) => c.userId));
    const addable = active.map((a) => a.id).filter((i) => !blockedIds.has(i) && !already.has(i));
    if (addable.length > 0) await groups.assertGroupCapacity(req.params.id, addable.length);

    const added: string[] = [];
    for (const id of addable) {
      await prisma.conversationMember.upsert({
        where: { conversationId_userId: { conversationId: req.params.id, userId: id } },
        create: { conversationId: req.params.id, userId: id },
        update: { leftAt: null, role: "MEMBER", joinedAt: new Date() },
      });
      added.push(id);
    }
    if (added.length === 0) throw badRequest("Tidak ada anggota yang bisa ditambahkan");

    const names = await prisma.user.findMany({ where: { id: { in: added } }, select: miniUserSelect });
    const adder = await prisma.user.findUnique({ where: { id: userId }, select: miniUserSelect });
    await chat.createSystemMessage(req.params.id, `${presentMini(adder)?.displayName} menambahkan ${names.map((n) => presentMini(n)?.displayName).join(", ")}`);
    await chat.announceConversation(req.params.id, added);
    for (const id of added) {
      void notify({ userId: id, type: "GROUP_INVITE", title: `Kamu ditambahkan ke grup ${m.conversation.name}`, data: { conversationId: req.params.id } });
    }
    const admins = await prisma.conversationMember.findMany({ where: { conversationId: req.params.id, role: { in: ["ADMIN", "OWNER"] }, userId: { not: userId } }, select: { userId: true } });
    for (const a of admins) void notify({ userId: a.userId, type: "GROUP_JOIN", title: `${names.length} anggota baru di ${m.conversation.name}`, data: { conversationId: req.params.id } });
    ok(res, { added });
  })
);

conversationsRouter.patch(
  "/:id/members/:userId",
  validate({ params: z.object({ id: z.string().max(40), userId: z.string().max(40) }), body: z.object({ role: z.enum(["ADMIN", "MEMBER"]) }).strict() }),
  asyncHandler(async (req, res) => {
    const actor = await requireGroupAdmin(req.params.id, me(req).id);
    if (actor.role !== "OWNER") throw forbidden("Hanya pemilik grup yang bisa mengubah peran");
    const r = await prisma.conversationMember.updateMany({
      where: { conversationId: req.params.id, userId: req.params.userId, leftAt: null, role: { not: "OWNER" } },
      data: { role: req.body.role },
    });
    if (r.count === 0) throw notFound("Anggota tidak ditemukan");
    ok(res, { userId: req.params.userId, role: req.body.role });
  })
);

async function leaveOrRemove(conversationId: string, targetId: string, byId: string) {
  const target = await prisma.conversationMember.findFirst({ where: { conversationId, userId: targetId, leftAt: null } });
  if (!target) throw notFound("Anggota tidak ditemukan");
  await prisma.conversationMember.update({ where: { id: target.id }, data: { leftAt: new Date(), pinnedAt: null } });

  // pemilik keluar → peran dialihkan ke admin tertua / anggota tertua
  if (target.role === "OWNER") {
    const next =
      (await prisma.conversationMember.findFirst({ where: { conversationId, leftAt: null, role: "ADMIN" }, orderBy: { joinedAt: "asc" } })) ??
      (await prisma.conversationMember.findFirst({ where: { conversationId, leftAt: null }, orderBy: { joinedAt: "asc" } }));
    if (next) await prisma.conversationMember.update({ where: { id: next.id }, data: { role: "OWNER" } });
    else await prisma.conversation.update({ where: { id: conversationId }, data: { deletedAt: new Date() } });
  }
  removeUserFromRoom(targetId, rooms.conversation(conversationId));
  emitToUser(targetId, "conversation:removed", { conversationId });
  const who = await prisma.user.findUnique({ where: { id: targetId }, select: miniUserSelect });
  const text = targetId === byId ? `${presentMini(who)?.displayName} keluar dari grup` : `${presentMini(who)?.displayName} dikeluarkan dari grup`;
  const stillExists = await prisma.conversation.findFirst({ where: { id: conversationId, deletedAt: null }, select: { id: true } });
  if (stillExists) await chat.createSystemMessage(conversationId, text);
}

conversationsRouter.delete(
  "/:id/members/:userId",
  validate({ params: z.object({ id: z.string().max(40), userId: z.string().max(40) }) }),
  asyncHandler(async (req, res) => {
    const actorId = me(req).id;
    const actor = await requireGroupAdmin(req.params.id, actorId);
    const targetId = req.params.userId === "me" ? actorId : req.params.userId;
    if (targetId !== actorId) {
      if (!chat.isGroupAdmin(actor.role)) throw forbidden("Hanya admin yang bisa mengeluarkan anggota");
      const target = await prisma.conversationMember.findFirst({ where: { conversationId: req.params.id, userId: targetId, leftAt: null } });
      if (target?.role === "OWNER" || (target?.role === "ADMIN" && actor.role !== "OWNER")) throw forbidden("Tidak bisa mengeluarkan anggota ini");
    }
    await leaveOrRemove(req.params.id, targetId, actorId);
    noContent(res);
  })
);

// ───────────────────────── Pesan individual ─────────────────────────

const msgId = z.object({ id: z.string().min(1).max(40) });

messagesRouter.patch(
  "/:id",
  validate({ params: msgId, body: z.object({ content: z.string().min(1).max(4000) }).strict() }),
  asyncHandler(async (req, res) => ok(res, await chat.editMessage(me(req).id, req.params.id, req.body.content)))
);

messagesRouter.delete(
  "/:id",
  validate({ params: msgId }),
  asyncHandler(async (req, res) => {
    await chat.deleteMessage(me(req).id, req.params.id);
    noContent(res);
  })
);

messagesRouter.post(
  "/:id/reactions",
  validate({ params: msgId, body: z.object({ emoji: z.string().min(1).max(32) }).strict() }),
  asyncHandler(async (req, res) => ok(res, await chat.toggleReaction(me(req).id, req.params.id, req.body.emoji)))
);

messagesRouter.put(
  "/:id/pin",
  validate({ params: msgId }),
  asyncHandler(async (req, res) => {
    await chat.setPinned(me(req).id, req.params.id, true);
    noContent(res);
  })
);

messagesRouter.delete(
  "/:id/pin",
  validate({ params: msgId }),
  asyncHandler(async (req, res) => {
    await chat.setPinned(me(req).id, req.params.id, false);
    noContent(res);
  })
);

messagesRouter.post(
  "/:id/bookmark",
  validate({ params: msgId }),
  asyncHandler(async (req, res) => ok(res, await chat.toggleBookmark(me(req).id, req.params.id)))
);

messagesRouter.get(
  "/:id/receipts",
  validate({ params: msgId }),
  asyncHandler(async (req, res) => ok(res, await chat.getMessageReceipts(me(req).id, req.params.id)))
);

messagesRouter.post(
  "/:id/forward",
  sendLimit,
  validate({ params: msgId, body: z.object({ conversationIds: z.array(z.string().max(40)).min(1).max(5) }).strict() }),
  asyncHandler(async (req, res) => ok(res, await chat.forwardMessage(me(req).id, req.params.id, req.body.conversationIds)))
);

// dipakai modul lain
export { emitToConversation, publicUrl };
