import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { redis } from "../../config/redis";
import { getIO, rooms } from "../../services/io";
import { countOnline } from "../../services/presence";
import { presentMini, miniUserSelect } from "../../services/present";

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

export interface Range {
  from: Date;
  to: Date;
}

export function parseRange(q: { from?: Date; to?: Date; days?: number }): Range {
  const to = q.to ?? new Date();
  const from = q.from ?? new Date(to.getTime() - (q.days ?? 7) * 86_400_000);
  // batas atas 366 hari supaya query agregat tetap murah
  const min = new Date(to.getTime() - 366 * 86_400_000);
  return { from: from < min ? min : from, to };
}

/** Cache singkat di Redis: banyak admin membuka dashboard bersamaan tidak membebani database. */
async function cached<T>(key: string, ttlSec: number, fn: () => Promise<T>): Promise<T> {
  try {
    const hit = await redis.get(key);
    if (hit) return JSON.parse(hit) as T;
  } catch { /* abaikan */ }
  const val = await fn();
  redis.set(key, JSON.stringify(val), "EX", ttlSec).catch(() => undefined);
  return val;
}

export async function getStats() {
  return cached("dash:stats", 5, async () => {
    const today = startOfToday();
    const [totalUsers, activeConversations, messagesToday, unreadNotifications, activeTracking, activeDeliveries, online] = await Promise.all([
      prisma.user.count({ where: { status: { in: ["ACTIVE", "PENDING_VERIFICATION"] } } }),
      prisma.message.groupBy({ by: ["conversationId"], where: { createdAt: { gte: today } } }).then((r) => r.length),
      prisma.message.count({ where: { createdAt: { gte: today }, type: { not: "SYSTEM" } } }),
      prisma.notification.count({ where: { readAt: null, deletedAt: null } }),
      prisma.trackingSession.count({ where: { status: "ACTIVE" } }),
      prisma.trackingSession.count({ where: { status: "ACTIVE", deliveryStatus: { in: ["PICKED_UP", "ON_THE_WAY"] } } }),
      countOnline(),
    ]);
    return { totalUsers, onlineUsers: online, activeConversations, messagesToday, unreadNotifications, activeTracking, activeDeliveries, at: new Date() };
  });
}

type DayRow = { day: Date; count: number };
const fill = (rows: DayRow[], range: Range, key = "value") => {
  const map = new Map(rows.map((r) => [r.day.toISOString().slice(0, 10), Number(r.count)]));
  const out: Record<string, string | number>[] = [];
  for (let d = new Date(range.from); d <= range.to; d = new Date(d.getTime() + 86_400_000)) {
    const k = d.toISOString().slice(0, 10);
    out.push({ date: k, [key]: map.get(k) ?? 0 });
  }
  return out;
};

export async function messagesPerDay(range: Range) {
  return cached(`dash:mpd:${range.from.toISOString().slice(0, 10)}:${range.to.toISOString().slice(0, 10)}`, 60, async () => {
    const rows = await prisma.$queryRaw<DayRow[]>(Prisma.sql`
      SELECT date_trunc('day', "createdAt")::date AS day, COUNT(*)::int AS count
      FROM "Message" WHERE "createdAt" >= ${range.from} AND "createdAt" <= ${range.to} AND "type" <> 'SYSTEM'
      GROUP BY 1 ORDER BY 1`);
    return fill(rows, range, "messages");
  });
}

export async function activeUsersPerDay(range: Range) {
  return cached(`dash:aupd:${range.from.toISOString().slice(0, 10)}:${range.to.toISOString().slice(0, 10)}`, 60, async () => {
    const rows = await prisma.$queryRaw<DayRow[]>(Prisma.sql`
      SELECT date_trunc('day', "createdAt")::date AS day, COUNT(DISTINCT "senderId")::int AS count
      FROM "Message" WHERE "createdAt" >= ${range.from} AND "createdAt" <= ${range.to} AND "senderId" IS NOT NULL
      GROUP BY 1 ORDER BY 1`);
    return fill(rows, range, "activeUsers");
  });
}

export async function conversationActivity(range: Range, limit = 10) {
  return cached(`dash:conv:${range.from.toISOString().slice(0, 10)}:${limit}`, 60, async () => {
    const rows = await prisma.$queryRaw<{ id: string; name: string | null; type: string; messages: number }[]>(Prisma.sql`
      SELECT c."id", c."name", c."type"::text AS type, COUNT(m."id")::int AS messages
      FROM "Message" m JOIN "Conversation" c ON c."id" = m."conversationId"
      WHERE m."createdAt" >= ${range.from} AND m."createdAt" <= ${range.to}
      GROUP BY c."id" ORDER BY messages DESC LIMIT ${limit}`);
    // nama DM tidak ditampilkan (privasi); hanya grup yang diberi nama
    return rows.map((r) => ({ id: r.id, label: r.type === "GROUP" ? r.name ?? "Grup" : "Percakapan langsung", type: r.type, messages: r.messages }));
  });
}

export async function notificationStats(range: Range) {
  return cached(`dash:notif:${range.from.toISOString().slice(0, 10)}`, 60, async () => {
    const rows = await prisma.$queryRaw<{ type: string; total: number; read: number }[]>(Prisma.sql`
      SELECT "type"::text AS type, COUNT(*)::int AS total, COUNT("readAt")::int AS read
      FROM "Notification" WHERE "createdAt" >= ${range.from} AND "createdAt" <= ${range.to}
      GROUP BY 1 ORDER BY total DESC`);
    return rows;
  });
}

export async function deliveryStats(range: Range) {
  return cached(`dash:deliv:${range.from.toISOString().slice(0, 10)}`, 60, async () => {
    const [byStatus, perDay] = await Promise.all([
      prisma.trackingSession.groupBy({ by: ["deliveryStatus"], where: { createdAt: { gte: range.from, lte: range.to } }, _count: true }),
      prisma.$queryRaw<DayRow[]>(Prisma.sql`
        SELECT date_trunc('day', "createdAt")::date AS day, COUNT(*)::int AS count
        FROM "TrackingSession" WHERE "createdAt" >= ${range.from} AND "createdAt" <= ${range.to}
        GROUP BY 1 ORDER BY 1`),
    ]);
    return { byStatus: byStatus.map((r) => ({ status: r.deliveryStatus, count: r._count })), perDay: fill(perDay, range, "sessions") };
  });
}

export async function recentActivities(limit = 20) {
  const rows = await prisma.activity.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { id: true, type: true, message: true, createdAt: true, actor: { select: miniUserSelect } },
  });
  return rows.map((r) => ({ id: r.id, type: r.type, message: r.message, createdAt: r.createdAt, actor: presentMini(r.actor) }));
}

export async function activeTrackingList(limit = 20) {
  const rows = await prisma.trackingSession.findMany({
    where: { status: "ACTIVE" },
    orderBy: { lastRecordedAt: { sort: "desc", nulls: "last" } },
    take: limit,
    select: { id: true, title: true, deliveryStatus: true, lastRecordedAt: true, trackedUser: { select: miniUserSelect } },
  });
  return rows.map((r) => ({ id: r.id, title: r.title, deliveryStatus: r.deliveryStatus, lastRecordedAt: r.lastRecordedAt, trackedUser: presentMini(r.trackedUser) }));
}

export async function systemHealth() {
  const t0 = Date.now();
  const [db, rd] = await Promise.all([
    prisma.$queryRaw`SELECT 1`.then(() => ({ ok: true, ms: Date.now() - t0 })).catch(() => ({ ok: false, ms: null as number | null })),
    (async () => {
      const s = Date.now();
      try { await redis.ping(); return { ok: true, ms: Date.now() - s }; } catch { return { ok: false, ms: null as number | null }; }
    })(),
  ]);
  const io = getIO();
  const mem = process.memoryUsage();
  return {
    database: db,
    redis: rd,
    sockets: io ? io.of("/").sockets.size : 0,
    uptimeSeconds: Math.round(process.uptime()),
    memoryMb: Math.round(mem.rss / 1048576),
    nodeVersion: process.version,
    status: db.ok && rd.ok ? "healthy" : "degraded",
  };
}

export async function activityFeed(userId: string, opts: { cursor?: { date: Date; id: string } | null; limit: number; types?: string[]; unreadOnly?: boolean }) {
  const c = opts.cursor;
  const rows = await prisma.activity.findMany({
    where: {
      OR: [{ recipientId: userId }, { recipientId: null }],
      ...(opts.types?.length ? { type: { in: opts.types as never[] } } : {}),
      ...(opts.unreadOnly ? { reads: { none: { userId } } } : {}),
      ...(c ? { AND: [{ OR: [{ createdAt: { lt: c.date } }, { createdAt: c.date, id: { lt: c.id } }] }] } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: opts.limit + 1,
    select: { id: true, type: true, message: true, data: true, createdAt: true, actor: { select: miniUserSelect }, reads: { where: { userId }, select: { userId: true } } },
  });
  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  return {
    hasMore,
    last: page[page.length - 1],
    items: page.map((r) => ({ id: r.id, type: r.type, message: r.message, data: r.data, createdAt: r.createdAt, actor: presentMini(r.actor), read: r.reads.length > 0 })),
  };
}

/** Dipanggil berkala (lihat server.ts) → dorong statistik ke semua admin di room dashboard. */
export async function pushStats() {
  const io = getIO();
  if (!io) return;
  const room = io.sockets.adapter.rooms.get(rooms.dashboard);
  if (!room || room.size === 0) return; // tidak ada pendengar → tidak menghitung apa-apa
  io.to(rooms.dashboard).emit("dashboard:stats", await getStats());
}

export { toCsv } from "../../utils/csv";
