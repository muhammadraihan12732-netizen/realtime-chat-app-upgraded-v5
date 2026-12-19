import { prisma } from "../../config/prisma";
import { notFound } from "../../utils/errors";
import { getUserPrefs } from "../../services/privacy";

/** Batas per kategori agar ekspor tidak menghabiskan memori server; yang terpotong ditandai di `truncated`. */
const LIMITS = { messages: 20_000, locations: 20_000, notifications: 2_000, audit: 1_000 } as const;

/**
 * Ekspor data pribadi (hak akses data / portabilitas). Isinya data MILIK user itu sendiri.
 * TIDAK pernah disertakan: hash password, hash token/refresh-token, hash tautan berbagi, data milik orang lain
 * (isi pesan orang lain, lokasi sesi yang user hanya lihat sebagai viewer).
 */
export async function buildUserExport(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, username: true, status: true, createdAt: true, lastSeenAt: true, emailVerifiedAt: true, role: { select: { name: true } }, profile: { select: { displayName: true, bio: true, phone: true, avatarKey: true } } },
  });
  if (!user) throw notFound("Pengguna tidak ditemukan");

  const [settings, contacts, blocked, memberships, messages, notifications, tracked, locations, sessions, reportsMade, audit] = await Promise.all([
    getUserPrefs(userId),
    prisma.contact.findMany({ where: { ownerId: userId }, select: { createdAt: true, contact: { select: { username: true } } }, take: 5000 }),
    prisma.userBlock.findMany({ where: { blockerId: userId }, select: { createdAt: true, blocked: { select: { username: true } } }, take: 5000 }),
    prisma.conversationMember.findMany({ where: { userId }, select: { role: true, joinedAt: true, leftAt: true, archived: true, conversation: { select: { id: true, type: true, name: true } } }, take: 5000 }),
    prisma.message.findMany({ where: { senderId: userId }, orderBy: { createdAt: "desc" }, take: LIMITS.messages + 1, select: { id: true, conversationId: true, type: true, content: true, createdAt: true, editedAt: true, deletedAt: true } }),
    prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: LIMITS.notifications + 1, select: { type: true, title: true, body: true, readAt: true, createdAt: true } }),
    prisma.trackingSession.findMany({ where: { trackedUserId: userId }, orderBy: { createdAt: "desc" }, take: 1000, select: { id: true, title: true, status: true, consentAt: true, startedAt: true, endedAt: true, distanceMeters: true, createdAt: true } }),
    prisma.trackingLocation.findMany({ where: { session: { trackedUserId: userId } }, orderBy: { recordedAt: "desc" }, take: LIMITS.locations + 1, select: { sessionId: true, lat: true, lng: true, accuracyM: true, speedMps: true, recordedAt: true } }),
    prisma.session.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 200, select: { id: true, userAgent: true, ip: true, createdAt: true, lastUsedAt: true, expiresAt: true, revokedAt: true } }),
    prisma.report.findMany({ where: { reporterId: userId }, orderBy: { createdAt: "desc" }, take: 500, select: { id: true, targetType: true, reason: true, details: true, status: true, createdAt: true } }),
    prisma.auditLog.findMany({ where: { actorId: userId }, orderBy: { createdAt: "desc" }, take: LIMITS.audit + 1, select: { action: true, entity: true, createdAt: true, ip: true } }),
  ]);

  const cut = <T>(rows: T[], max: number) => ({ rows: rows.slice(0, max), truncated: rows.length > max });
  const m = cut(messages, LIMITS.messages);
  const n = cut(notifications, LIMITS.notifications);
  const l = cut(locations, LIMITS.locations);
  const a = cut(audit, LIMITS.audit);

  return {
    exportedAt: new Date().toISOString(),
    account: { ...user, role: user.role.name },
    settings,
    contacts: contacts.map((c) => ({ username: c.contact.username, since: c.createdAt })),
    blockedUsers: blocked.map((b) => ({ username: b.blocked.username, blockedAt: b.createdAt })),
    conversations: memberships.map((x) => ({ ...x.conversation, role: x.role, joinedAt: x.joinedAt, leftAt: x.leftAt, archived: x.archived })),
    messagesSent: m.rows,
    notifications: n.rows,
    trackingSessions: tracked,
    trackingLocations: l.rows,
    loginSessions: sessions,
    reportsMade,
    activityLog: a.rows,
    truncated: { messagesSent: m.truncated, notifications: n.truncated, trackingLocations: l.truncated, activityLog: a.truncated },
  };
}
