import { Router } from "express";
import { z } from "zod";
import { authenticate, me, requirePermission } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler, decodeCursor, encodeCursor, noContent, ok } from "../../utils/http";
import { prisma } from "../../config/prisma";
import * as d from "./dashboard.service";

export const dashboardRouter = Router();
export const analyticsRouter = Router();
export const activityRouter = Router();

const rangeQ = z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional(), days: z.coerce.number().int().min(1).max(366).optional() });
const rangeOf = (req: { query: unknown }) => d.parseRange(req.query as { from?: Date; to?: Date; days?: number });

// ───────── Dashboard (izin dashboard:view) ─────────
dashboardRouter.use(authenticate, requirePermission("dashboard:view"));

dashboardRouter.get("/stats", asyncHandler(async (_req, res) => ok(res, await d.getStats())));
dashboardRouter.get("/health", asyncHandler(async (_req, res) => ok(res, await d.systemHealth())));
dashboardRouter.get("/activities", asyncHandler(async (_req, res) => ok(res, await d.recentActivities(20))));
dashboardRouter.get("/active-tracking", asyncHandler(async (_req, res) => ok(res, await d.activeTrackingList(20))));

// ───────── Analytics (izin analytics:view) ─────────
analyticsRouter.use(authenticate, requirePermission("analytics:view"));

analyticsRouter.get("/messages", validate({ query: rangeQ }), asyncHandler(async (req, res) => ok(res, await d.messagesPerDay(rangeOf(req)))));
analyticsRouter.get("/active-users", validate({ query: rangeQ }), asyncHandler(async (req, res) => ok(res, await d.activeUsersPerDay(rangeOf(req)))));
analyticsRouter.get("/conversations", validate({ query: rangeQ }), asyncHandler(async (req, res) => ok(res, await d.conversationActivity(rangeOf(req)))));
analyticsRouter.get("/notifications", validate({ query: rangeQ }), asyncHandler(async (req, res) => ok(res, await d.notificationStats(rangeOf(req)))));
analyticsRouter.get("/deliveries", validate({ query: rangeQ }), asyncHandler(async (req, res) => ok(res, await d.deliveryStats(rangeOf(req)))));

analyticsRouter.get(
  "/export.csv",
  validate({ query: rangeQ.extend({ dataset: z.enum(["messages", "active-users", "conversations", "notifications"]) }) }),
  asyncHandler(async (req, res) => {
    const range = rangeOf(req);
    const ds = (req.query as { dataset: string }).dataset;
    const rows =
      ds === "messages" ? await d.messagesPerDay(range)
      : ds === "active-users" ? await d.activeUsersPerDay(range)
      : ds === "conversations" ? await d.conversationActivity(range, 50)
      : await d.notificationStats(range);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${ds}-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(d.toCsv(rows as Record<string, unknown>[]));
  })
);

// ───────── Activity feed (untuk semua user, hanya miliknya + pengumuman global) ─────────
activityRouter.use(authenticate);

activityRouter.get(
  "/",
  validate({
    query: z.object({
      cursor: z.string().max(200).optional(),
      limit: z.coerce.number().int().min(1).max(50).default(20),
      type: z.string().max(100).optional(), // dipisah koma
      unread: z.enum(["true", "false"]).optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as { cursor?: string; limit: number; type?: string; unread?: string };
    const allowed = ["MESSAGE", "GROUP_EVENT", "USER_EVENT", "DELIVERY", "TRACKING", "SYSTEM"];
    const types = q.type?.split(",").filter((t) => allowed.includes(t));
    const r = await d.activityFeed(me(req).id, { cursor: decodeCursor(q.cursor), limit: q.limit, types, unreadOnly: q.unread === "true" });
    ok(res, r.items, { nextCursor: r.hasMore && r.last ? encodeCursor(r.last.createdAt, r.last.id) : null, hasMore: r.hasMore });
  })
);

activityRouter.post(
  "/:id/read",
  validate({ params: z.object({ id: z.string().max(40) }) }),
  asyncHandler(async (req, res) => {
    const userId = me(req).id;
    const a = await prisma.activity.findFirst({ where: { id: req.params.id, OR: [{ recipientId: userId }, { recipientId: null }] }, select: { id: true } });
    if (a) await prisma.activityRead.upsert({ where: { activityId_userId: { activityId: a.id, userId } }, create: { activityId: a.id, userId }, update: {} });
    noContent(res);
  })
);

activityRouter.post(
  "/read-all",
  asyncHandler(async (req, res) => {
    const userId = me(req).id;
    const unread = await prisma.activity.findMany({
      where: { OR: [{ recipientId: userId }, { recipientId: null }], reads: { none: { userId } } },
      select: { id: true },
      take: 1000,
    });
    await prisma.activityRead.createMany({ data: unread.map((a) => ({ activityId: a.id, userId })), skipDuplicates: true });
    ok(res, { updated: unread.length });
  })
);
