import { MessageType, Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { logger } from "../../config/logger";
import { badRequest, conflict, forbidden, notFound } from "../../utils/errors";
import { decodeCursor, encodeCursor } from "../../utils/http";
import { extractMentions, isEmoji, sanitizeText, snippet } from "../../utils/text";
import { miniUserSelect, presentMini, publicUserSelect, presentPublicUser } from "../../services/present";
import { headObject, publicUrl, signedGetUrl, UPLOAD_RULES, type UploadPurpose } from "../../services/storage";
import { emitToConversation, emitToUser, joinUserToRoom, rooms } from "../../services/io";
import { notify } from "../../services/notify";
import { recordActivity } from "../../services/activity";
import { onlineSet } from "../../services/presence";
import { getUserPrefs, visibilityForViewer } from "../../services/privacy";

// ───────────────────────── Include & serialisasi ─────────────────────────

export const messageInclude = {
  sender: { select: miniUserSelect },
  replyTo: {
    select: { id: true, type: true, content: true, deletedAt: true, sender: { select: miniUserSelect } },
  },
  attachments: true,
  reactions: { select: { userId: true, emoji: true } },
  receipts: { select: { userId: true, deliveredAt: true, readAt: true } },
} satisfies Prisma.MessageInclude;

export type MessageFull = Prisma.MessageGetPayload<{ include: typeof messageInclude }>;

/**
 * Serialisasi pesan. Status centang (receipts) HANYA disertakan bila `viewerId` = pengirim;
 * siapa yang sudah membaca tidak dibocorkan ke anggota lain. Pesan yang dihapus tidak
 * membawa isi, lampiran, atau reaksi.
 */
export async function serializeMessage(m: MessageFull, viewerId: string | null) {
  const deleted = !!m.deletedAt;
  const attachments = deleted
    ? []
    : await Promise.all(
        m.attachments.map(async (a) => ({
          id: a.id,
          fileName: a.fileName,
          mimeType: a.mimeType,
          size: a.size,
          width: a.width,
          height: a.height,
          durationMs: a.durationMs,
          url: publicUrl(a.key) ?? (await signedGetUrl(a.key)),
        }))
      );

  const grouped = new Map<string, string[]>();
  if (!deleted) for (const r of m.reactions) grouped.set(r.emoji, [...(grouped.get(r.emoji) ?? []), r.userId]);

  let delivery: { status: "sent" | "delivered" | "read"; deliveredCount: number; readCount: number; recipientCount: number } | undefined;
  if (viewerId && m.senderId === viewerId && m.type !== "SYSTEM") {
    const total = m.receipts.length;
    const delivered = m.receipts.filter((r) => r.deliveredAt || r.readAt).length;
    const read = m.receipts.filter((r) => r.readAt).length;
    delivery = {
      status: total > 0 && read === total ? "read" : total > 0 && delivered === total ? "delivered" : "sent",
      deliveredCount: delivered,
      readCount: read,
      recipientCount: total,
    };
  }

  return {
    id: m.id,
    conversationId: m.conversationId,
    clientId: m.clientId,
    type: m.type,
    sender: presentMini(m.sender),
    content: deleted ? null : m.content,
    deleted,
    replyTo: m.replyTo
      ? {
          id: m.replyTo.id,
          type: m.replyTo.type,
          content: m.replyTo.deletedAt ? null : snippet(m.replyTo.content, 120),
          sender: presentMini(m.replyTo.sender),
        }
      : null,
    forwarded: !!m.forwardedFromId,
    attachments,
    reactions: [...grouped.entries()].map(([emoji, userIds]) => ({ emoji, count: userIds.length, userIds })),
    editedAt: m.editedAt,
    pinnedAt: deleted ? null : m.pinnedAt,
    createdAt: m.createdAt,
    ...(delivery ? { delivery } : {}),
  };
}

export const serializeMany = (ms: MessageFull[], viewerId: string | null) => Promise.all(ms.map((m) => serializeMessage(m, viewerId)));

// ───────────────────────── Keanggotaan & izin ─────────────────────────

/**
 * Semua operasi percakapan lewat sini. Bukan anggota → 404 (bukan 403) supaya
 * keberadaan percakapan tidak bocor (anti IDOR/enumeration).
 */
export async function requireMember(conversationId: string, userId: string) {
  const m = await prisma.conversationMember.findFirst({
    where: { conversationId, userId, leftAt: null, conversation: { deletedAt: null } },
    include: { conversation: true },
  });
  if (!m) throw notFound("Percakapan tidak ditemukan");
  return m;
}

export const isGroupAdmin = (role: string) => role === "ADMIN" || role === "OWNER";

async function directPeerId(conversationId: string, userId: string) {
  const peer = await prisma.conversationMember.findFirst({
    where: { conversationId, userId: { not: userId } },
    select: { userId: true, user: { select: { status: true } } },
  });
  return peer;
}

export async function areBlocked(a: string, b: string) {
  const row = await prisma.userBlock.findFirst({
    where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] },
    select: { blockerId: true },
  });
  return !!row;
}

async function assertDirectAllowed(conversationId: string, userId: string) {
  const peer = await directPeerId(conversationId, userId);
  if (!peer || peer.user.status !== "ACTIVE" || (await areBlocked(userId, peer.userId))) {
    throw forbidden("Tidak dapat mengirim pesan ke pengguna ini");
  }
}

// ───────────────────────── Kirim pesan ─────────────────────────

export interface AttachmentInput {
  key: string;
  fileName: string;
  mimeType: string;
  size: number;
  width?: number;
  height?: number;
  durationMs?: number;
}

export interface SendInput {
  conversationId: string;
  type: "TEXT" | "IMAGE" | "FILE" | "AUDIO";
  content?: string | null;
  clientId?: string | null;
  replyToId?: string | null;
  attachments?: AttachmentInput[];
}

const PURPOSE_BY_TYPE: Record<string, UploadPurpose> = { IMAGE: "chat-image", FILE: "chat-file", AUDIO: "chat-audio" };

async function validateAttachments(userId: string, type: SendInput["type"], atts: AttachmentInput[]) {
  const purpose = PURPOSE_BY_TYPE[type];
  if (!purpose) throw badRequest("Pesan teks tidak boleh punya lampiran");
  const rule = UPLOAD_RULES[purpose];
  const out: Prisma.MessageAttachmentCreateWithoutMessageInput[] = [];
  for (const a of atts) {
    // IDOR: hanya boleh melampirkan file yang diunggah user ini sendiri
    if (!a.key.startsWith(`chat/${userId}/`) || a.key.includes("..")) throw forbidden("Lampiran tidak valid");
    if (!rule.mimes.includes(a.mimeType)) throw badRequest("Tipe lampiran tidak diizinkan");
    const head = await headObject(a.key);
    if (!head) throw badRequest("Lampiran belum selesai diunggah");
    if (head.size > rule.maxBytes) throw badRequest("Lampiran terlalu besar");
    out.push({
      key: a.key,
      fileName: a.fileName.replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 120) || "file",
      mimeType: a.mimeType,
      size: head.size, // percayai S3, bukan klien
      width: a.width,
      height: a.height,
      durationMs: a.durationMs,
    });
  }
  return out;
}

export async function sendMessage(userId: string, input: SendInput) {
  const member = await requireMember(input.conversationId, userId);
  const conv = member.conversation;

  if (conv.type === "GROUP" && conv.announcementOnly && !isGroupAdmin(member.role)) {
    throw forbidden("Hanya admin yang boleh mengirim pesan di grup ini");
  }
  if (conv.type === "DIRECT") await assertDirectAllowed(conv.id, userId);

  if (input.clientId) {
    const existing = await prisma.message.findFirst({
      where: { senderId: userId, clientId: input.clientId },
      include: messageInclude,
    });
    if (existing) return { message: await serializeMessage(existing, userId), duplicate: true };
  }

  const content = input.content ? sanitizeText(input.content) : null;
  if (input.type === "TEXT") {
    if (!content) throw badRequest("Pesan tidak boleh kosong");
    if (content.length > 4000) throw badRequest("Pesan maksimal 4000 karakter");
  } else if (!input.attachments?.length) {
    throw badRequest("Lampiran wajib diisi");
  }
  if (content && content.length > 1000 && input.type !== "TEXT") throw badRequest("Keterangan maksimal 1000 karakter");

  let replyToId: string | null = null;
  if (input.replyToId) {
    const target = await prisma.message.findFirst({
      where: { id: input.replyToId, conversationId: conv.id },
      select: { id: true },
    });
    if (!target) throw badRequest("Pesan yang dibalas tidak ada di percakapan ini");
    replyToId = target.id;
  }

  const attachments = input.attachments?.length ? await validateAttachments(userId, input.type, input.attachments) : [];

  try {
    return {
      message: await persistAndBroadcast({
        userId,
        conversationId: conv.id,
        memberId: member.id,
        type: input.type,
        content,
        clientId: input.clientId ?? null,
        replyToId,
        attachments,
      }),
      duplicate: false,
    };
  } catch (err) {
    // dua request paralel dengan clientId sama → yang kalah mengembalikan pesan yang menang
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002" && input.clientId) {
      const existing = await prisma.message.findFirst({ where: { senderId: userId, clientId: input.clientId }, include: messageInclude });
      if (existing) return { message: await serializeMessage(existing, userId), duplicate: true };
    }
    throw err;
  }
}

interface PersistArgs {
  userId: string;
  conversationId: string;
  memberId: string;
  type: MessageType;
  content: string | null;
  clientId: string | null;
  replyToId: string | null;
  forwardedFromId?: string | null;
  attachments: Prisma.MessageAttachmentCreateWithoutMessageInput[];
}

async function persistAndBroadcast(a: PersistArgs) {
  const recipients = await prisma.conversationMember.findMany({
    where: { conversationId: a.conversationId, leftAt: null, userId: { not: a.userId } },
    select: { userId: true, mutedUntil: true },
  });

  // Satu transaksi: pesan + lampiran + receipt per penerima + metadata percakapan.
  const msg = await prisma.$transaction(async (tx) => {
    const m = await tx.message.create({
      data: {
        conversationId: a.conversationId,
        senderId: a.userId,
        type: a.type,
        content: a.content,
        clientId: a.clientId,
        replyToId: a.replyToId,
        forwardedFromId: a.forwardedFromId ?? null,
        attachments: { create: a.attachments },
        receipts: { create: recipients.map((r) => ({ userId: r.userId })) },
      },
      include: messageInclude,
    });
    await tx.conversation.update({ where: { id: a.conversationId }, data: { lastMessageAt: m.createdAt } });
    await tx.conversationMember.update({ where: { id: a.memberId }, data: { lastReadAt: m.createdAt, draft: null } });
    // percakapan yang diarsipkan muncul lagi saat ada pesan baru
    await tx.conversationMember.updateMany({
      where: { conversationId: a.conversationId, userId: { in: recipients.map((r) => r.userId) }, archived: true },
      data: { archived: false },
    });
    return m;
  });

  // Payload broadcast bebas-viewer (tanpa receipts) agar aman dikirim ke seluruh room.
  const broadcast = await serializeMessage(msg, null);
  emitToConversation(a.conversationId, "message:new", broadcast);

  void notifyRecipients(msg, recipients, a.userId).catch((e) => logger.error({ err: e?.message }, "notifyRecipients gagal"));

  return serializeMessage(msg, a.userId);
}

async function notifyRecipients(msg: MessageFull, recipients: { userId: string; mutedUntil: Date | null }[], senderId: string) {
  if (msg.type === "SYSTEM" || recipients.length === 0) return;
  const conv = await prisma.conversation.findUnique({ where: { id: msg.conversationId }, select: { type: true, name: true } });
  const senderName = presentMini(msg.sender)?.displayName ?? "Seseorang";
  const title = conv?.type === "GROUP" ? `${senderName} • ${conv.name}` : senderName;
  const body = msg.type === "TEXT" ? snippet(msg.content, 120) : msg.type === "IMAGE" ? "📷 Foto" : msg.type === "AUDIO" ? "🎤 Pesan suara" : "📎 Berkas";
  const data = { conversationId: msg.conversationId, messageId: msg.id, senderId };

  const mentioned = new Set<string>();
  if (msg.content) {
    const names = extractMentions(msg.content);
    if (names.length) {
      const users = await prisma.user.findMany({
        where: { username: { in: names }, id: { in: recipients.map((r) => r.userId) } },
        select: { id: true },
      });
      users.forEach((u) => mentioned.add(u.id));
    }
  }
  const replyAuthorId = msg.replyTo?.sender?.id;
  const now = Date.now();

  for (const r of recipients) {
    const muted = !!r.mutedUntil && r.mutedUntil.getTime() > now;
    if (mentioned.has(r.userId)) {
      void notify({ userId: r.userId, type: "MENTION", title: `${senderName} menyebutmu`, body, data });
      void recordActivity({ type: "MESSAGE", message: `${senderName} menyebutmu di ${conv?.name ?? "chat"}`, recipientId: r.userId, actorId: senderId, data });
    } else if (r.userId === replyAuthorId && !muted) {
      void notify({ userId: r.userId, type: "MESSAGE_REPLY", title: `${senderName} membalas pesanmu`, body, data });
    } else if (!muted) {
      void notify({ userId: r.userId, type: "NEW_MESSAGE", title, body, data, onlyIfOffline: true });
    }
  }
}

/** Pesan sistem ("X menambahkan Y") — tanpa receipt, tanpa notifikasi. */
export async function createSystemMessage(conversationId: string, content: string) {
  const m = await prisma.$transaction(async (tx) => {
    const created = await tx.message.create({
      data: { conversationId, senderId: null, type: "SYSTEM", content },
      include: messageInclude,
    });
    await tx.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: created.createdAt } });
    return created;
  });
  emitToConversation(conversationId, "message:new", await serializeMessage(m, null));
  return m;
}

// ───────────────────────── Edit, hapus, reaksi ─────────────────────────

async function loadMessageForMember(messageId: string, userId: string) {
  const msg = await prisma.message.findUnique({ where: { id: messageId }, include: messageInclude });
  if (!msg) throw notFound("Pesan tidak ditemukan");
  const member = await requireMember(msg.conversationId, userId); // 404 jika bukan anggota
  return { msg, member };
}

export async function editMessage(userId: string, messageId: string, rawContent: string) {
  const { msg } = await loadMessageForMember(messageId, userId);
  if (msg.senderId !== userId) throw forbidden("Hanya pengirim yang bisa mengedit pesan");
  if (msg.type !== "TEXT" || msg.deletedAt) throw badRequest("Pesan ini tidak bisa diedit");
  const content = sanitizeText(rawContent);
  if (!content || content.length > 4000) throw badRequest("Isi pesan tidak valid");

  const updated = await prisma.message.update({
    where: { id: messageId },
    data: { content, editedAt: new Date() },
    include: messageInclude,
  });
  emitToConversation(updated.conversationId, "message:edit", {
    id: updated.id,
    conversationId: updated.conversationId,
    content: updated.content,
    editedAt: updated.editedAt,
  });
  return serializeMessage(updated, userId);
}

export async function deleteMessage(userId: string, messageId: string) {
  const { msg, member } = await loadMessageForMember(messageId, userId);
  const canDelete = msg.senderId === userId || (member.conversation.type === "GROUP" && isGroupAdmin(member.role));
  if (!canDelete) throw forbidden("Kamu tidak boleh menghapus pesan ini");
  if (msg.deletedAt) return;
  await softDeleteMessage(msg.id, msg.conversationId, userId);
}

/** Dipakai juga oleh moderasi admin. Isi asli tetap tersimpan untuk keperluan audit/moderasi. */
export async function softDeleteMessage(messageId: string, conversationId: string, deletedById: string) {
  const now = new Date();
  await prisma.message.update({ where: { id: messageId }, data: { deletedAt: now, deletedById, pinnedAt: null, pinnedById: null } });
  emitToConversation(conversationId, "message:delete", { id: messageId, conversationId, deletedAt: now });
}

export async function toggleReaction(userId: string, messageId: string, emoji: string) {
  if (!isEmoji(emoji)) throw badRequest("Emoji tidak valid");
  const { msg } = await loadMessageForMember(messageId, userId);
  if (msg.deletedAt || msg.type === "SYSTEM") throw badRequest("Tidak bisa bereaksi pada pesan ini");

  const existing = await prisma.messageReaction.findUnique({
    where: { messageId_userId_emoji: { messageId, userId, emoji } },
  });
  let action: "added" | "removed";
  if (existing) {
    await prisma.messageReaction.delete({ where: { id: existing.id } });
    action = "removed";
  } else {
    const mine = await prisma.messageReaction.count({ where: { messageId, userId } });
    if (mine >= 10) throw badRequest("Maksimal 10 reaksi per pesan");
    await prisma.messageReaction.create({ data: { messageId, userId, emoji } });
    action = "added";
  }
  emitToConversation(msg.conversationId, "message:reaction", { messageId, conversationId: msg.conversationId, userId, emoji, action });

  if (action === "added" && msg.senderId && msg.senderId !== userId) {
    const actor = await prisma.user.findUnique({ where: { id: userId }, select: miniUserSelect });
    void notify({
      userId: msg.senderId,
      type: "MESSAGE_REACTION",
      title: `${presentMini(actor)?.displayName} bereaksi ${emoji}`,
      body: snippet(msg.content, 80),
      data: { conversationId: msg.conversationId, messageId },
      onlyIfOffline: true,
    });
  }
  return { action };
}

// ───────────────────────── Delivered / Read ─────────────────────────

interface ReceiptRow {
  id: string;
  messageId: string;
  message: { senderId: string | null; conversationId: string };
}

function emitReceiptEvents(event: "message:delivered" | "message:read", userId: string, rows: ReceiptRow[], at: Date) {
  // dikelompokkan per (pengirim, percakapan) → satu event per pengirim, bukan per pesan
  const bySender = new Map<string, { conversationId: string; messageIds: string[] }>();
  for (const r of rows) {
    if (!r.message.senderId) continue;
    const k = `${r.message.senderId}|${r.message.conversationId}`;
    const g = bySender.get(k) ?? { conversationId: r.message.conversationId, messageIds: [] };
    g.messageIds.push(r.messageId);
    bySender.set(k, g);
  }
  for (const [k, g] of bySender) {
    emitToUser(k.split("|")[0], event, { conversationId: g.conversationId, messageIds: g.messageIds, userId, at });
  }
}

export async function markDelivered(userId: string, messageIds?: string[]) {
  const rows = await prisma.messageReadReceipt.findMany({
    where: { userId, deliveredAt: null, ...(messageIds ? { messageId: { in: messageIds.slice(0, 500) } } : {}) },
    select: { id: true, messageId: true, message: { select: { senderId: true, conversationId: true } } },
    take: 1000,
  });
  if (rows.length === 0) return 0;
  const at = new Date();
  await prisma.messageReadReceipt.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { deliveredAt: at } });
  emitReceiptEvents("message:delivered", userId, rows, at);
  return rows.length;
}

export async function markRead(userId: string, conversationId: string, upToMessageId?: string | null) {
  const member = await requireMember(conversationId, userId);
  let upTo = new Date();
  if (upToMessageId) {
    const m = await prisma.message.findFirst({ where: { id: upToMessageId, conversationId }, select: { createdAt: true } });
    if (!m) throw notFound("Pesan tidak ditemukan");
    upTo = m.createdAt;
  }

  const at = new Date();
  const lastReadAt = !member.lastReadAt || member.lastReadAt < upTo ? upTo : member.lastReadAt;

  // Pengaturan privasi "tanda dibaca" nonaktif: badge unread tetap berkurang (lastReadAt) dan pesan tetap
  // dianggap TERKIRIM, tetapi readAt TIDAK diisi dan pengirim tidak diberi tahu bahwa pesannya dibaca.
  if (!(await getUserPrefs(userId)).readReceipts) {
    const pending = await prisma.messageReadReceipt.findMany({
      where: { userId, deliveredAt: null, message: { conversationId, createdAt: { lte: upTo } } },
      select: { id: true, messageId: true, message: { select: { senderId: true, conversationId: true } } },
      take: 2000,
    });
    await prisma.$transaction([
      prisma.messageReadReceipt.updateMany({ where: { id: { in: pending.map((r) => r.id) } }, data: { deliveredAt: at } }),
      prisma.conversationMember.update({ where: { id: member.id }, data: { lastReadAt } }),
    ]);
    emitReceiptEvents("message:delivered", userId, pending, at);
    emitToUser(userId, "conversation:read", { conversationId, lastReadAt });
    return { read: 0, lastReadAt };
  }

  const rows = await prisma.messageReadReceipt.findMany({
    where: { userId, readAt: null, message: { conversationId, createdAt: { lte: upTo } } },
    select: { id: true, messageId: true, deliveredAt: true, message: { select: { senderId: true, conversationId: true } } },
    take: 2000,
  });

  await prisma.$transaction([
    prisma.messageReadReceipt.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { readAt: at } }),
    prisma.messageReadReceipt.updateMany({ where: { id: { in: rows.filter((r) => !r.deliveredAt).map((r) => r.id) } }, data: { deliveredAt: at } }),
    prisma.conversationMember.update({ where: { id: member.id }, data: { lastReadAt } }),
  ]);

  emitReceiptEvents("message:read", userId, rows, at);
  // sinkronkan badge unread di perangkat lain milik user ini
  emitToUser(userId, "conversation:read", { conversationId, lastReadAt });
  return { read: rows.length, lastReadAt };
}

// ───────────────────────── Daftar pesan, sync, pencarian ─────────────────────────

export async function listMessages(userId: string, conversationId: string, opts: { cursor?: string; limit: number }) {
  await requireMember(conversationId, userId);
  const c = decodeCursor(opts.cursor);
  const rows = await prisma.message.findMany({
    where: {
      conversationId,
      ...(c ? { OR: [{ createdAt: { lt: c.date } }, { createdAt: c.date, id: { lt: c.id } }] } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: opts.limit + 1,
    include: messageInclude,
  });
  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  const last = page[page.length - 1];
  return {
    messages: await serializeMany(page, userId), // urutan: terbaru → terlama
    nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
    hasMore,
  };
}

/** Catch-up setelah reconnect: semua pesan baru/diubah/dihapus sejak `since` di seluruh percakapan user. */
export async function syncSince(userId: string, since: Date, limit = 500) {
  const rows = await prisma.message.findMany({
    where: {
      updatedAt: { gt: since },
      conversation: { deletedAt: null, members: { some: { userId, leftAt: null } } },
    },
    orderBy: { updatedAt: "asc" },
    take: limit + 1,
    include: messageInclude,
  });
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  return {
    messages: await serializeMany(page, userId),
    hasMore,
    serverTime: new Date(),
    nextSince: page.length ? page[page.length - 1].updatedAt : since,
  };
}

export async function searchMessages(userId: string, q: string, opts: { conversationId?: string; cursor?: string; limit: number }) {
  const c = decodeCursor(opts.cursor);
  const rows = await prisma.message.findMany({
    where: {
      deletedAt: null,
      type: { not: "SYSTEM" },
      content: { contains: q, mode: "insensitive" },
      conversationId: opts.conversationId,
      // tidak bisa mencari di percakapan yang bukan miliknya
      conversation: { deletedAt: null, members: { some: { userId, leftAt: null } } },
      ...(c ? { OR: [{ createdAt: { lt: c.date } }, { createdAt: c.date, id: { lt: c.id } }] } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: opts.limit + 1,
    include: { ...messageInclude, conversation: { select: { id: true, name: true, type: true } } },
  });
  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  const last = page[page.length - 1];
  const items = await Promise.all(
    page.map(async (m) => ({ ...(await serializeMessage(m, userId)), conversationName: m.conversation.name, conversationType: m.conversation.type }))
  );
  return { messages: items, nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null, hasMore };
}

// ───────────────────────── Pin, bookmark, forward ─────────────────────────

export async function setPinned(userId: string, messageId: string, pinned: boolean) {
  const { msg, member } = await loadMessageForMember(messageId, userId);
  if (msg.deletedAt || msg.type === "SYSTEM") throw badRequest("Pesan ini tidak bisa disematkan");
  if (member.conversation.type === "GROUP" && !isGroupAdmin(member.role)) throw forbidden("Hanya admin grup yang bisa menyematkan pesan");
  if (pinned) {
    const count = await prisma.message.count({ where: { conversationId: msg.conversationId, pinnedAt: { not: null }, deletedAt: null } });
    if (count >= 10 && !msg.pinnedAt) throw badRequest("Maksimal 10 pesan tersemat");
  }
  const pinnedAt = pinned ? new Date() : null;
  await prisma.message.update({ where: { id: messageId }, data: { pinnedAt, pinnedById: pinned ? userId : null } });
  emitToConversation(msg.conversationId, "message:pin", { id: messageId, conversationId: msg.conversationId, pinnedAt, pinnedById: pinned ? userId : null });
}

export async function listPinned(userId: string, conversationId: string) {
  await requireMember(conversationId, userId);
  const rows = await prisma.message.findMany({
    where: { conversationId, pinnedAt: { not: null }, deletedAt: null },
    orderBy: { pinnedAt: "desc" },
    include: messageInclude,
  });
  return serializeMany(rows, userId);
}

export async function toggleBookmark(userId: string, messageId: string) {
  await loadMessageForMember(messageId, userId);
  const key = { userId_messageId: { userId, messageId } };
  const existing = await prisma.messageBookmark.findUnique({ where: key });
  if (existing) {
    await prisma.messageBookmark.delete({ where: key });
    return { bookmarked: false };
  }
  await prisma.messageBookmark.create({ data: { userId, messageId } });
  return { bookmarked: true };
}

export async function listBookmarks(userId: string, opts: { cursor?: string; limit: number }) {
  const c = decodeCursor(opts.cursor);
  const rows = await prisma.messageBookmark.findMany({
    where: {
      userId,
      message: { deletedAt: null, conversation: { deletedAt: null, members: { some: { userId, leftAt: null } } } },
      ...(c ? { OR: [{ createdAt: { lt: c.date } }, { createdAt: c.date, messageId: { lt: c.id } }] } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { messageId: "desc" }],
    take: opts.limit + 1,
    include: { message: { include: messageInclude } },
  });
  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  const last = page[page.length - 1];
  return {
    messages: await serializeMany(page.map((r) => r.message), userId),
    nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.messageId) : null,
    hasMore,
  };
}

export async function forwardMessage(userId: string, messageId: string, targetIds: string[]) {
  const { msg } = await loadMessageForMember(messageId, userId);
  if (msg.deletedAt || msg.type === "SYSTEM") throw badRequest("Pesan ini tidak bisa diteruskan");

  const results: { conversationId: string; ok: boolean; messageId?: string; error?: string }[] = [];
  for (const target of [...new Set(targetIds)].slice(0, 5)) {
    try {
      const member = await requireMember(target, userId);
      if (member.conversation.type === "GROUP" && member.conversation.announcementOnly && !isGroupAdmin(member.role)) {
        throw forbidden("Hanya admin yang boleh mengirim pesan di grup ini");
      }
      if (member.conversation.type === "DIRECT") await assertDirectAllowed(target, userId);

      const sent = await persistAndBroadcast({
        userId,
        conversationId: target,
        memberId: member.id,
        type: msg.type,
        content: msg.content,
        clientId: null,
        replyToId: null,
        forwardedFromId: msg.id,
        // file yang sama dirujuk ulang: tidak perlu menyalin objek di S3
        attachments: msg.attachments.map((a) => ({
          key: a.key, fileName: a.fileName, mimeType: a.mimeType, size: a.size, width: a.width, height: a.height, durationMs: a.durationMs,
        })),
      });
      results.push({ conversationId: target, ok: true, messageId: sent.id });
    } catch (e) {
      results.push({ conversationId: target, ok: false, error: (e as Error).message });
    }
  }
  return results;
}

/** Izin membuka file chat: hanya anggota percakapan yang memuat lampiran dengan key tersebut. */
export async function authorizeAttachmentAccess(userId: string, key: string) {
  const att = await prisma.messageAttachment.findFirst({
    where: {
      key,
      message: { deletedAt: null, conversation: { deletedAt: null, members: { some: { userId, leftAt: null } } } },
    },
    select: { id: true },
  });
  if (!att) throw notFound("File tidak ditemukan");
}

// ───────────────────────── Percakapan ─────────────────────────

export async function listConversations(
  userId: string,
  opts: { archived?: boolean; q?: string; ids?: string[] } = {}
) {
  const q = opts.q?.trim();
  const members = await prisma.conversationMember.findMany({
    where: {
      userId,
      leftAt: null,
      ...(opts.ids ? {} : { archived: opts.archived ?? false }),
      conversation: {
        deletedAt: null,
        ...(opts.ids ? { id: { in: opts.ids } } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                {
                  type: "DIRECT",
                  members: {
                    some: {
                      userId: { not: userId },
                      user: { OR: [{ username: { contains: q, mode: "insensitive" } }, { profile: { displayName: { contains: q, mode: "insensitive" } } }] },
                    },
                  },
                },
              ],
            }
          : {}),
      },
    },
    include: {
      conversation: {
        include: {
          messages: { orderBy: [{ createdAt: "desc" }], take: 1, include: { sender: { select: miniUserSelect } } },
          _count: { select: { members: { where: { leftAt: null } } } },
        },
      },
    },
    orderBy: [{ pinnedAt: { sort: "desc", nulls: "last" } }, { conversation: { lastMessageAt: "desc" } }],
    take: 200,
  });
  if (members.length === 0) return [];

  const ids = members.map((m) => m.conversationId);
  const directIds = members.filter((m) => m.conversation.type === "DIRECT").map((m) => m.conversationId);

  // Unread dihitung dalam SATU query agregat (bukan N+1).
  const unreadRows = await prisma.$queryRaw<{ conversationId: string; count: number }[]>(Prisma.sql`
    SELECT m."conversationId", COUNT(*)::int AS count
    FROM "Message" m
    JOIN "ConversationMember" cm
      ON cm."conversationId" = m."conversationId" AND cm."userId" = ${userId} AND cm."leftAt" IS NULL
    WHERE m."conversationId" IN (${Prisma.join(ids)})
      AND m."deletedAt" IS NULL
      AND m."type" <> 'SYSTEM'
      AND (m."senderId" IS NULL OR m."senderId" <> ${userId})
      AND (cm."lastReadAt" IS NULL OR m."createdAt" > cm."lastReadAt")
    GROUP BY m."conversationId"
  `);
  const unread = new Map(unreadRows.map((r) => [r.conversationId, r.count]));

  const peers = directIds.length
    ? await prisma.conversationMember.findMany({
        where: { conversationId: { in: directIds }, userId: { not: userId } },
        select: { conversationId: true, user: { select: publicUserSelect } },
      })
    : [];
  const online = await onlineSet(peers.map((p) => p.user.id));
  const vis = await visibilityForViewer(userId, peers.map((p) => p.user.id));
  const peerByConv = new Map(peers.map((p) => [p.conversationId, presentPublicUser(p.user, online.has(p.user.id), vis.get(p.user.id))]));

  const now = Date.now();
  return members.map((m) => {
    const c = m.conversation;
    const peer = peerByConv.get(c.id) ?? null;
    const last = c.messages[0];
    return {
      id: c.id,
      type: c.type,
      name: c.type === "DIRECT" ? peer?.displayName ?? "Pengguna" : c.name,
      avatarUrl: c.type === "DIRECT" ? peer?.avatarUrl ?? null : publicUrl(c.avatarKey),
      description: c.description,
      announcementOnly: c.announcementOnly,
      memberCount: c._count.members,
      peer,
      myRole: m.role,
      lastMessage: last
        ? {
            id: last.id,
            type: last.type,
            content: last.deletedAt ? null : snippet(last.content, 100),
            deleted: !!last.deletedAt,
            senderId: last.senderId,
            senderName: presentMini(last.sender)?.displayName ?? null,
            createdAt: last.createdAt,
          }
        : null,
      unreadCount: unread.get(c.id) ?? 0,
      muted: !!m.mutedUntil && m.mutedUntil.getTime() > now,
      mutedUntil: m.mutedUntil,
      archived: m.archived,
      pinned: !!m.pinnedAt,
      draft: m.draft,
      lastMessageAt: c.lastMessageAt,
    };
  });
}

export async function getConversationItem(userId: string, conversationId: string) {
  const items = await listConversations(userId, { ids: [conversationId] });
  if (!items[0]) throw notFound("Percakapan tidak ditemukan");
  return items[0];
}

/** Mendorong percakapan baru ke semua perangkat user & memasukkan socket mereka ke room-nya. */
export async function announceConversation(conversationId: string, userIds: string[]) {
  await Promise.all(
    userIds.map(async (uid) => {
      joinUserToRoom(uid, rooms.conversation(conversationId));
      const items = await listConversations(uid, { ids: [conversationId] }).catch(() => []);
      if (items[0]) emitToUser(uid, "conversation:new", items[0]);
    })
  );
}

export async function getOrCreateDirect(userId: string, otherId: string) {
  if (otherId === userId) throw badRequest("Tidak bisa memulai chat dengan diri sendiri");
  const other = await prisma.user.findFirst({ where: { id: otherId, status: "ACTIVE" }, select: { id: true } });
  // pesan identik untuk "tidak ada" & "diblokir"
  if (!other || (await areBlocked(userId, otherId))) throw notFound("Pengguna tidak ditemukan");

  const directKey = [userId, otherId].sort().join(":");
  let conv = await prisma.conversation.findUnique({ where: { directKey } });
  let isNew = false;
  if (!conv) {
    try {
      conv = await prisma.conversation.create({
        data: {
          type: "DIRECT",
          directKey,
          createdById: userId,
          members: { create: [{ userId }, { userId: otherId }] },
        },
      });
      isNew = true;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        conv = await prisma.conversation.findUnique({ where: { directKey } });
      } else throw e;
    }
  }
  if (!conv) throw conflict("Gagal membuat percakapan");
  // DM yang pernah dihapus/di-reset anggotanya dipulihkan
  await prisma.conversationMember.updateMany({ where: { conversationId: conv.id, userId, leftAt: { not: null } }, data: { leftAt: null } });
  if (conv.deletedAt) throw notFound("Percakapan tidak ditemukan");

  // hanya pembuat yang dikabari; lawan bicara baru tahu ketika ada pesan pertama
  if (isNew) await announceConversation(conv.id, [userId]);
  return getConversationItem(userId, conv.id);
}

export async function updateMemberSettings(
  userId: string,
  conversationId: string,
  patch: { mutedUntil?: Date | null; archived?: boolean; pinned?: boolean; draft?: string | null }
) {
  const member = await requireMember(conversationId, userId);
  const data: Prisma.ConversationMemberUpdateInput = {};
  if (patch.mutedUntil !== undefined) data.mutedUntil = patch.mutedUntil;
  if (patch.archived !== undefined) data.archived = patch.archived;
  if (patch.draft !== undefined) data.draft = patch.draft ? patch.draft.slice(0, 4000) : null;
  if (patch.pinned !== undefined) {
    if (patch.pinned) {
      const pinnedCount = await prisma.conversationMember.count({ where: { userId, leftAt: null, pinnedAt: { not: null } } });
      if (pinnedCount >= 5 && !member.pinnedAt) throw badRequest("Maksimal 5 percakapan yang disematkan");
      data.pinnedAt = member.pinnedAt ?? new Date();
    } else {
      data.pinnedAt = null;
    }
  }
  await prisma.conversationMember.update({ where: { id: member.id }, data });
  // sinkronkan ke perangkat lain
  const item = await getConversationItem(userId, conversationId);
  emitToUser(userId, "conversation:updated", item);
  return item;
}

/**
 * Rincian "terkirim / dibaca" per penerima — HANYA untuk pengirim pesan itu sendiri.
 * Penerima yang menonaktifkan tanda-dibaca tampil dengan readAt = null (privasi mereka dihormati).
 */
export async function getMessageReceipts(userId: string, messageId: string) {
  const msg = await prisma.message.findUnique({ where: { id: messageId }, select: { id: true, senderId: true, conversationId: true } });
  if (!msg || msg.senderId !== userId) throw notFound("Pesan tidak ditemukan"); // bukan pengirim → 404, tidak bocor
  await requireMember(msg.conversationId, userId);
  const rows = await prisma.messageReadReceipt.findMany({
    where: { messageId },
    include: { user: { select: miniUserSelect } },
    orderBy: { createdAt: "asc" },
    take: 500,
  });
  return rows.map((r) => ({ user: presentMini(r.user), deliveredAt: r.deliveredAt, readAt: r.readAt }));
}
