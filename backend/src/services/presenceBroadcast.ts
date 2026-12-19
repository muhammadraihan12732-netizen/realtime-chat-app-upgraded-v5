import { prisma } from "../config/prisma";
import { getIO, rooms } from "./io";
import { visibilityForTarget } from "./privacy";

/** Siapa yang perlu tahu status online seseorang: kontak & lawan DM-nya. */
export async function presenceAudience(userId: string): Promise<string[]> {
  const [contacts, peers] = await Promise.all([
    prisma.contact.findMany({ where: { ownerId: userId }, select: { contactId: true }, take: 500 }),
    prisma.conversationMember.findMany({
      where: { userId: { not: userId }, leftAt: null, conversation: { type: "DIRECT", members: { some: { userId } } } },
      select: { userId: true },
      take: 500,
    }),
  ]);
  return [...new Set([...contacts.map((c) => c.contactId), ...peers.map((p) => p.userId)])];
}

/** `user:online` hanya dikirim ke orang yang BOLEH melihat status online user ini (privasi). */
export async function broadcastOnline(userId: string) {
  const io = getIO();
  if (!io) return;
  const audience = await presenceAudience(userId);
  const vis = await visibilityForTarget(userId, audience);
  for (const a of audience) if (vis.get(a)?.online) io.to(rooms.user(a)).emit("user:online", { userId });
}

/**
 * `user:offline`: "terakhir dilihat" hanya disertakan untuk yang berhak melihatnya.
 * Orang yang memang tidak boleh melihat status online tidak menerima apa pun (tidak ada kebocoran
 * waktu offline lewat event ini).
 */
export async function broadcastOffline(userId: string, lastSeenAt: Date) {
  const io = getIO();
  if (!io) return;
  const audience = await presenceAudience(userId);
  const vis = await visibilityForTarget(userId, audience);
  for (const a of audience) {
    const v = vis.get(a);
    if (v?.online) io.to(rooms.user(a)).emit("user:offline", { userId, lastSeenAt: v.lastSeen ? lastSeenAt : null });
  }
}

/** User baru saja menyembunyikan status online-nya: hapus lencana "online" yang sudah terlanjur tampil. */
export async function broadcastHidden(userId: string) {
  const io = getIO();
  if (!io) return;
  for (const a of await presenceAudience(userId)) io.to(rooms.user(a)).emit("user:offline", { userId, lastSeenAt: null });
}
