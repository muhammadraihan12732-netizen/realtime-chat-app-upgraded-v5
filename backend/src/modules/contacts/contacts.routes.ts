import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { authenticate, me } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler, created, noContent, ok } from "../../utils/http";
import { badRequest, conflict, forbidden, notFound } from "../../utils/errors";
import { idParam } from "../auth/auth.schemas";
import { miniUserSelect, presentMini } from "../../services/present";
import { onlineSet } from "../../services/presence";
import { getUserPrefs, visibilityForViewer } from "../../services/privacy";
import { notify } from "../../services/notify";
import { emitToUser } from "../../services/io";

export const contactsRouter = Router();
contactsRouter.use(authenticate);

contactsRouter.get(
  "/",
  validate({ query: z.object({ q: z.string().trim().max(50).optional() }) }),
  asyncHandler(async (req, res) => {
    const userId = me(req).id;
    const { q } = req.query as { q?: string };
    const rows = await prisma.contact.findMany({
      where: {
        ownerId: userId,
        contact: q
          ? { OR: [{ username: { contains: q, mode: "insensitive" } }, { profile: { displayName: { contains: q, mode: "insensitive" } } }] }
          : undefined,
      },
      include: { contact: { select: { ...miniUserSelect, lastSeenAt: true } } },
      orderBy: { contact: { username: "asc" } },
      take: 500,
    });
    const online = await onlineSet(rows.map((r) => r.contactId));
    const vis = await visibilityForViewer(userId, rows.map((r) => r.contactId));
    ok(
      res,
      rows.map((r) => {
        const v = vis.get(r.contactId) ?? { online: true, lastSeen: true };
        const isOnline = online.has(r.contactId) && v.online;
        return {
          ...presentMini(r.contact),
          online: isOnline,
          lastSeenAt: isOnline || !v.lastSeen ? null : r.contact.lastSeenAt,
          since: r.createdAt,
        };
      })
    );
  })
);

contactsRouter.delete(
  "/:id",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const userId = me(req).id;
    const other = req.params.id;
    await prisma.contact.deleteMany({ where: { OR: [{ ownerId: userId, contactId: other }, { ownerId: other, contactId: userId }] } });
    noContent(res);
  })
);

contactsRouter.get(
  "/requests",
  validate({ query: z.object({ direction: z.enum(["incoming", "outgoing"]).default("incoming") }) }),
  asyncHandler(async (req, res) => {
    const userId = me(req).id;
    const incoming = (req.query as { direction: string }).direction === "incoming";
    const rows = await prisma.contactRequest.findMany({
      where: incoming ? { receiverId: userId, status: "PENDING" } : { senderId: userId, status: "PENDING" },
      include: { sender: { select: miniUserSelect }, receiver: { select: miniUserSelect } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    ok(res, rows.map((r) => ({ id: r.id, status: r.status, createdAt: r.createdAt, user: presentMini(incoming ? r.sender : r.receiver) })));
  })
);

contactsRouter.post(
  "/requests",
  validate({ body: z.object({ userId: z.string().min(1).max(40) }).strict() }),
  asyncHandler(async (req, res) => {
    const senderId = me(req).id;
    const receiverId = req.body.userId as string;
    if (receiverId === senderId) throw badRequest("Tidak bisa menambahkan diri sendiri");

    const target = await prisma.user.findFirst({ where: { id: receiverId, status: "ACTIVE" }, select: { id: true } });
    const blocked = await prisma.userBlock.findFirst({
      where: { OR: [{ blockerId: senderId, blockedId: receiverId }, { blockerId: receiverId, blockedId: senderId }] },
    });
    // pesan sama untuk "tidak ada" dan "diblokir" → tidak membocorkan siapa yang memblokir
    if (!target || blocked) throw notFound("Pengguna tidak ditemukan");

    const already = await prisma.contact.findUnique({ where: { ownerId_contactId: { ownerId: senderId, contactId: receiverId } } });
    if (already) throw conflict("Sudah menjadi kontak");

    // jika lawan sudah mengirim permintaan ke kita → langsung terima
    const reverse = await prisma.contactRequest.findUnique({ where: { senderId_receiverId: { senderId: receiverId, receiverId: senderId } } });
    if (reverse?.status === "PENDING") {
      await acceptRequest(reverse.id, senderId);
      return created(res, { id: reverse.id, status: "ACCEPTED" });
    }

    // (dicek setelah auto-terima: lawan yang lebih dulu mengirim permintaan tetap bisa diterima)
    // penerima menonaktifkan permintaan kontak → pesan sama dengan "tidak ada" (tidak membocorkan pengaturannya)
    if (!(await getUserPrefs(receiverId)).allowContactRequests) throw notFound("Pengguna tidak ditemukan");

    const r = await prisma.contactRequest.upsert({
      where: { senderId_receiverId: { senderId, receiverId } },
      create: { senderId, receiverId },
      update: { status: "PENDING" },
    });
    const sender = await prisma.user.findUnique({ where: { id: senderId }, select: { ...miniUserSelect } });
    await notify({
      userId: receiverId,
      type: "CONTACT_REQUEST",
      title: `${presentMini(sender)?.displayName} ingin menambahkanmu`,
      data: { requestId: r.id, fromUserId: senderId },
    });
    emitToUser(receiverId, "contact:request", { id: r.id, from: presentMini(sender) });
    created(res, { id: r.id, status: r.status });
  })
);

async function acceptRequest(requestId: string, receiverId: string) {
  const r = await prisma.contactRequest.findUnique({ where: { id: requestId } });
  if (!r || r.receiverId !== receiverId) throw notFound("Permintaan tidak ditemukan");
  if (r.status !== "PENDING") throw conflict("Permintaan sudah diproses");
  await prisma.$transaction([
    prisma.contactRequest.update({ where: { id: r.id }, data: { status: "ACCEPTED" } }),
    prisma.contact.upsert({
      where: { ownerId_contactId: { ownerId: r.senderId, contactId: r.receiverId } },
      create: { ownerId: r.senderId, contactId: r.receiverId },
      update: {},
    }),
    prisma.contact.upsert({
      where: { ownerId_contactId: { ownerId: r.receiverId, contactId: r.senderId } },
      create: { ownerId: r.receiverId, contactId: r.senderId },
      update: {},
    }),
  ]);
  const accepter = await prisma.user.findUnique({ where: { id: receiverId }, select: miniUserSelect });
  await notify({
    userId: r.senderId,
    type: "CONTACT_ACCEPTED",
    title: `${presentMini(accepter)?.displayName} menerima permintaanmu`,
    data: { userId: receiverId },
  });
}

contactsRouter.post(
  "/requests/:id/accept",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    await acceptRequest(req.params.id, me(req).id);
    ok(res, { status: "ACCEPTED" });
  })
);

contactsRouter.post(
  "/requests/:id/reject",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const r = await prisma.contactRequest.updateMany({
      where: { id: req.params.id, receiverId: me(req).id, status: "PENDING" },
      data: { status: "REJECTED" },
    });
    if (r.count === 0) throw notFound("Permintaan tidak ditemukan");
    ok(res, { status: "REJECTED" });
  })
);

contactsRouter.delete(
  "/requests/:id",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const r = await prisma.contactRequest.updateMany({
      where: { id: req.params.id, senderId: me(req).id, status: "PENDING" },
      data: { status: "CANCELLED" },
    });
    if (r.count === 0) throw forbidden("Tidak bisa membatalkan permintaan ini");
    noContent(res);
  })
);
