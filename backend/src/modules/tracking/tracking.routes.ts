import { Router } from "express";
import { z } from "zod";
import { DeliveryStatus } from "@prisma/client";
import { authenticate, me } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { rateLimit } from "../../middleware/rateLimit";
import { asyncHandler, created, noContent, ok, pageParams } from "../../utils/http";
import { idParam } from "../auth/auth.schemas";
import { env } from "../../config/env";
import * as svc from "./tracking.service";

export const trackingRouter = Router();
export const publicTrackingRouter = Router();

// ───────── tautan publik (tanpa login, sangat dibatasi) ─────────
publicTrackingRouter.get(
  "/share/:token",
  rateLimit({ name: "track-share", windowSec: 60, max: 60 }),
  validate({ params: z.object({ token: z.string().min(20).max(100) }) }),
  asyncHandler(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Robots-Tag", "noindex");
    ok(res, await svc.resolveShareToken(req.params.token));
  })
);

trackingRouter.use(authenticate);

const viewer = (req: Parameters<typeof me>[0]) => {
  const u = me(req);
  return { id: u.id, role: u.role };
};

const latSchema = z.number().min(-90).max(90);
const lngSchema = z.number().min(-180).max(180);

const createSchema = z
  .object({
    title: z.string().trim().min(1).max(100),
    orderRef: z.string().trim().max(50).nullish(),
    vehicleType: z.string().trim().max(30).nullish(),
    trackedUserId: z.string().max(40).optional(),
    destination: z.object({ lat: latSchema, lng: lngSchema, radiusM: z.number().int().min(20).max(5000).optional() }).nullish(),
    viewerIds: z.array(z.string().max(40)).max(20).optional(),
  })
  .strict();

trackingRouter.get(
  "/",
  validate({
    query: z.object({
      status: z.enum(["PENDING_CONSENT", "ACTIVE", "STOPPED", "COMPLETED", "DECLINED", "CANCELLED"]).optional(),
      role: z.enum(["tracked", "owner", "viewer", "all"]).default("all"),
      q: z.string().trim().max(50).optional(),
      sort: z.enum(["recent", "title"]).default("recent"),
      page: z.coerce.number().optional(),
      pageSize: z.coerce.number().optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as { status?: string; role: "tracked" | "owner" | "viewer" | "all"; q?: string; sort: "recent" | "title"; page?: number; pageSize?: number };
    const { page, pageSize } = pageParams(q);
    const r = await svc.listSessions(viewer(req), { status: q.status, role: q.role, q: q.q, page, pageSize, sort: q.sort });
    ok(res, r.items, { page, pageSize, total: r.total, hasMore: page * pageSize < r.total });
  })
);

trackingRouter.post(
  "/",
  rateLimit({ name: "track-create", windowSec: 60, max: 20, by: "user" }),
  validate({ body: createSchema }),
  asyncHandler(async (req, res) => {
    const s = await svc.createSession(viewer(req), req.body);
    created(res, svc.presentSession(s));
  })
);

// Didaftarkan SEBELUM "/:id" — kalau tidak, "fleet" tertangkap sebagai id sesi.
trackingRouter.get(
  "/fleet",
  asyncHandler(async (req, res) => ok(res, await svc.getFleet(viewer(req), req)))
);

trackingRouter.get(
  "/:id",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const s = await svc.loadViewable(req.params.id, viewer(req));
    svc.auditPrivilegedView(viewer(req), s, req);
    ok(res, svc.presentSession(s));
  })
);

/** Orang yang dilacak: setujui + mulai berbagi lokasi. */
trackingRouter.post(
  "/:id/consent",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => ok(res, svc.presentSession(await svc.grantConsentAndStart(me(req).id, req.params.id))))
);

trackingRouter.post(
  "/:id/decline",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => ok(res, svc.presentSession(await svc.declineConsent(me(req).id, req.params.id))))
);

trackingRouter.post(
  "/:id/stop",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => ok(res, svc.presentSession(await svc.stopSession(viewer(req), req.params.id))))
);

trackingRouter.patch(
  "/:id/delivery-status",
  validate({ params: idParam, body: z.object({ status: z.nativeEnum(DeliveryStatus) }).strict() }),
  asyncHandler(async (req, res) => ok(res, svc.presentSession(await svc.updateDeliveryStatus(viewer(req), req.params.id, req.body.status))))
);

/**
 * Alternatif REST untuk klien yang tidak memakai socket (mis. background fetch).
 * Aturan validasi sama persis dengan event socket `tracking:location-update`.
 */
trackingRouter.post(
  "/:id/locations",
  validate({
    params: idParam,
    body: z
      .object({
        lat: latSchema,
        lng: lngSchema,
        accuracyM: z.number().min(0).max(100_000).nullish(),
        speedMps: z.number().min(0).max(300).nullish(),
        headingDeg: z.number().min(0).max(360).nullish(),
        recordedAt: z.coerce.date().optional(),
      })
      .strict(),
  }),
  asyncHandler(async (req, res) => ok(res, await svc.recordLocation(me(req).id, { sessionId: req.params.id, ...req.body })))
);

trackingRouter.get(
  "/:id/history",
  validate({ params: idParam, query: z.object({ limit: z.coerce.number().int().min(1).max(2000).default(500), since: z.coerce.date().optional() }) }),
  asyncHandler(async (req, res) => {
    const { limit, since } = req.query as unknown as { limit: number; since?: Date };
    svc.auditPrivilegedView(viewer(req), await svc.loadViewable(req.params.id, viewer(req)), req);
    ok(res, await svc.getHistory(viewer(req), req.params.id, { limit, since }));
  })
);

trackingRouter.get(
  "/:id/timeline",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => ok(res, await svc.getTimeline(viewer(req), req.params.id)))
);

trackingRouter.post(
  "/:id/viewers",
  validate({ params: idParam, body: z.object({ userIds: z.array(z.string().max(40)).min(1).max(20) }).strict() }),
  asyncHandler(async (req, res) => ok(res, { added: await svc.addViewers(viewer(req), req.params.id, req.body.userIds) }))
);

trackingRouter.delete(
  "/:id/viewers/:userId",
  validate({ params: z.object({ id: z.string().max(40), userId: z.string().max(40) }) }),
  asyncHandler(async (req, res) => {
    await svc.removeViewer(viewer(req), req.params.id, req.params.userId);
    noContent(res);
  })
);

trackingRouter.post(
  "/:id/share-link",
  validate({ params: idParam, body: z.object({ ttlMinutes: z.number().int().min(5).max(24 * 60).default(60) }).strict() }),
  asyncHandler(async (req, res) => {
    const r = await svc.createShareLink(me(req).id, req.params.id, req.body.ttlMinutes);
    created(res, { url: `${env.APP_URL}/track/${r.token}`, expiresAt: r.expiresAt });
  })
);

trackingRouter.delete(
  "/:id/share-link",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    await svc.revokeShareLink(me(req).id, req.params.id);
    noContent(res);
  })
);

// ───────────────────────── Geofence tambahan ─────────────────────────

const fenceSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    radiusM: z.number().int().min(20).max(50_000),
    notifyOnEnter: z.boolean().optional(),
    notifyOnExit: z.boolean().optional(),
  })
  .strict();

trackingRouter.get(
  "/:id/geofences",
  validate({ params: idParam }),
  asyncHandler(async (req, res) => ok(res, await svc.listGeofences(viewer(req), req.params.id)))
);

trackingRouter.post(
  "/:id/geofences",
  rateLimit({ name: "track-fence", windowSec: 60, max: 30, by: "user" }),
  validate({ params: idParam, body: fenceSchema }),
  asyncHandler(async (req, res) => created(res, await svc.createGeofence(viewer(req), req.params.id, req.body)))
);

trackingRouter.delete(
  "/:id/geofences/:fenceId",
  validate({ params: z.object({ id: z.string().max(40), fenceId: z.string().max(40) }) }),
  asyncHandler(async (req, res) => {
    await svc.deleteGeofence(viewer(req), req.params.id, req.params.fenceId);
    noContent(res);
  })
);
