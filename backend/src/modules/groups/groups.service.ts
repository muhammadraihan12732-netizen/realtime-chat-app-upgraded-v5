import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { badRequest, forbidden, notFound } from "../../utils/errors";
import { randomToken, sha256 } from "../../utils/crypto";
import { publicUrl } from "../../services/storage";
import { getSetting } from "../../services/settings";
import { notify } from "../../services/notify";
import { miniUserSelect, presentMini } from "../../services/present";
import * as chat from "../conversations/chat.service";

const MAX_ACTIVE_INVITES = 10;
const INVALID = "Tautan undangan tidak valid atau kedaluwarsa"; // satu pesan untuk semua penyebab → tidak membocorkan detail

import { exceedsCapacity, inviteUsable } from "./inviteRules";
export { exceedsCapacity, inviteUsable };

export async function assertGroupCapacity(conversationId: string | null, adding: number) {
  const max = await getSetting("chat.max_group_size");
  const current = conversationId ? await prisma.conversationMember.count({ where: { conversationId, leftAt: null } }) : 0;
  if (exceedsCapacity(current, adding, max)) throw badRequest(`Grup maksimal ${max} anggota`);
}

async function requireGroup(actorId: string, conversationId: string) {
  const m = await chat.requireMember(conversationId, actorId);
  if (m.conversation.type !== "GROUP") throw badRequest("Hanya berlaku untuk grup");
  return m;
}

// ───────────────────────── Kelola tautan (admin / anggota bila diizinkan) ─────────────────────────

export async function createInvite(actorId: string, conversationId: string, opts: { expiresInHours?: number | null; maxUses?: number | null }) {
  const m = await requireGroup(actorId, conversationId);
  if (!chat.isGroupAdmin(m.role) && !m.conversation.membersCanInvite) throw forbidden("Hanya admin yang bisa membuat tautan undangan");

  const now = new Date();
  const active = await prisma.groupInvite.count({
    where: { conversationId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
  });
  if (active >= MAX_ACTIVE_INVITES) throw badRequest("Terlalu banyak tautan aktif. Cabut tautan lama dulu.");

  const raw = randomToken(24);
  const inv = await prisma.groupInvite.create({
    data: {
      conversationId,
      createdById: actorId,
      tokenHash: sha256(raw), // token mentah tidak pernah disimpan
      expiresAt: opts.expiresInHours ? new Date(now.getTime() + opts.expiresInHours * 3_600_000) : null,
      maxUses: opts.maxUses ?? null,
    },
  });
  return { id: inv.id, token: raw, url: `${env.APP_URL}/join/${raw}`, expiresAt: inv.expiresAt, maxUses: inv.maxUses };
}

export async function listInvites(actorId: string, conversationId: string) {
  const m = await requireGroup(actorId, conversationId);
  if (!chat.isGroupAdmin(m.role)) throw forbidden("Hanya admin yang bisa melihat tautan undangan");
  const rows = await prisma.groupInvite.findMany({
    where: { conversationId, revokedAt: null },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: { createdBy: { select: miniUserSelect } },
  });
  return rows.map((r) => ({
    id: r.id,
    createdBy: presentMini(r.createdBy),
    createdAt: r.createdAt,
    expiresAt: r.expiresAt,
    maxUses: r.maxUses,
    uses: r.uses,
    usable: inviteUsable(r),
  }));
}

export async function revokeInvite(actorId: string, conversationId: string, inviteId: string) {
  const m = await requireGroup(actorId, conversationId);
  if (!chat.isGroupAdmin(m.role)) throw forbidden("Hanya admin yang bisa mencabut tautan undangan");
  const r = await prisma.groupInvite.updateMany({ where: { id: inviteId, conversationId, revokedAt: null }, data: { revokedAt: new Date() } });
  if (r.count === 0) throw notFound("Tautan tidak ditemukan");
}

// ───────────────────────── Memakai tautan ─────────────────────────

async function findUsableInvite(token: string) {
  const inv = await prisma.groupInvite.findUnique({
    where: { tokenHash: sha256(token) },
    include: { conversation: { select: { id: true, type: true, name: true, description: true, avatarKey: true, deletedAt: true, _count: { select: { members: { where: { leftAt: null } } } } } } },
  });
  if (!inv || !inviteUsable(inv) || inv.conversation.deletedAt || inv.conversation.type !== "GROUP") throw notFound(INVALID);
  return inv;
}

export async function previewInvite(userId: string, token: string) {
  const inv = await findUsableInvite(token);
  if (await chat.areBlocked(userId, inv.createdById)) throw notFound(INVALID);
  const member = await prisma.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId: inv.conversationId, userId } },
    select: { leftAt: true },
  });
  const c = inv.conversation;
  return {
    name: c.name,
    description: c.description,
    avatarUrl: publicUrl(c.avatarKey),
    memberCount: c._count.members,
    alreadyMember: !!member && !member.leftAt,
  };
}

export async function joinViaInvite(userId: string, token: string) {
  const inv = await findUsableInvite(token);
  const conversationId = inv.conversationId;

  const existing = await prisma.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId } } });
  if (existing && !existing.leftAt) return { joined: false, conversation: await chat.getConversationItem(userId, conversationId) };

  if (await chat.areBlocked(userId, inv.createdById)) throw notFound(INVALID);
  await assertGroupCapacity(conversationId, 1);

  // Konsumsi kuota + masuk grup dalam SATU transaksi. UPDATE bersyarat bersifat atomik, jadi dua orang yang
  // memakai tautan 1-kali-pakai bersamaan tidak bisa sama-sama lolos.
  await prisma.$transaction(async (tx) => {
    const n = await tx.$executeRaw(Prisma.sql`
      UPDATE "GroupInvite" SET "uses" = "uses" + 1
      WHERE "id" = ${inv.id} AND "revokedAt" IS NULL
        AND ("expiresAt" IS NULL OR "expiresAt" > NOW())
        AND ("maxUses" IS NULL OR "uses" < "maxUses")`);
    if (n === 0) throw notFound(INVALID);
    await tx.conversationMember.upsert({
      where: { conversationId_userId: { conversationId, userId } },
      create: { conversationId, userId },
      update: { leftAt: null, role: "MEMBER", joinedAt: new Date() },
    });
  });

  const joiner = await prisma.user.findUnique({ where: { id: userId }, select: miniUserSelect });
  const name = presentMini(joiner)?.displayName ?? "Seseorang";
  await chat.createSystemMessage(conversationId, `${name} bergabung lewat tautan undangan`);
  await chat.announceConversation(conversationId, [userId]);
  const admins = await prisma.conversationMember.findMany({
    where: { conversationId, leftAt: null, role: { in: ["ADMIN", "OWNER"] }, userId: { not: userId } },
    select: { userId: true },
  });
  for (const a of admins) void notify({ userId: a.userId, type: "GROUP_JOIN", title: `${name} bergabung ke ${inv.conversation.name}`, data: { conversationId } });
  return { joined: true, conversation: await chat.getConversationItem(userId, conversationId) };
}
