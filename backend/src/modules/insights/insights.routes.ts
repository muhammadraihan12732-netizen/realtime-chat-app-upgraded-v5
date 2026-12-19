import { Router } from "express";
import { authenticate, me } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { rateLimit } from "../../middleware/rateLimit";
import { requestGuard } from "../../middleware/requestGuard";
import { csrfGuard, createCsrfToken, issueCsrfCookie, CSRF_TTL_SECONDS } from "../../middleware/csrfGuard";
import { asyncHandler, ok } from "../../utils/http";
import { audit } from "../../services/audit";
import { insightsQueue } from "../../services/eventQueue";
import {
  insightsExportBodySchema,
  insightsMediaQuerySchema,
  insightsOverviewQuerySchema,
  insightsSearchQuerySchema,
  type InsightsExportBody,
  type InsightsMediaQuery,
  type InsightsOverviewQuery,
  type InsightsSearchQuery,
} from "../../validators/insights.schemas";
import { getInsightsOverview, listMediaCatalog, unifiedSearch } from "./insights.service";
import { buildInsightsExport } from "./insights.export.service";

export const insightsRouter = Router();

// Semua endpoint insights memerlukan login dan berisi data pribadi → jangan pernah di-cache browser/proxy.
insightsRouter.use(authenticate);
insightsRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});
insightsRouter.use(rateLimit({ name: "insights", windowSec: 60, max: 120, by: "user" }));
insightsRouter.use(
  requestGuard({
    maxStringLength: 512,
    maxKeys: 80,
    maxDepth: 6,
    maxArrayLength: 100,
    maxViolations: 8,
  })
);

/** Terbitkan token CSRF (cookie httpOnly + token di body) untuk endpoint mutasi insights. */
insightsRouter.get(
  "/csrf",
  asyncHandler(async (_req, res) => {
    const { token, expiresAt } = createCsrfToken();
    issueCsrfCookie(res, token, expiresAt);
    ok(res, {
      token,
      header: "x-csrf-token",
      expiresInSeconds: Math.max(0, Math.floor((expiresAt - Date.now()) / 1000)),
      ttlSeconds: CSRF_TTL_SECONDS,
    });
  })
);

/** Ringkasan statistik workspace pengguna untuk kartu Insights. */
insightsRouter.get(
  "/overview",
  rateLimit({ name: "insights-overview", windowSec: 60, max: 60, by: "user" }),
  validate({ query: insightsOverviewQuerySchema }),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as InsightsOverviewQuery;
    const result = await getInsightsOverview(me(req).id, query);
    ok(res, result.data, { cacheHit: result.cacheHit });
  })
);

/** Pencarian fuzzy multi-bidang: pengguna, kontak, percakapan, pesan, notifikasi. */
insightsRouter.get(
  "/search",
  rateLimit({ name: "insights-search", windowSec: 60, max: 90, by: "user" }),
  validate({ query: insightsSearchQuerySchema }),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as InsightsSearchQuery;
    const result = await unifiedSearch(me(req).id, query);
    const meta = { ...result.data.meta, cacheHit: result.data.meta.cacheHit ?? result.cacheHit };
    ok(res, result.data.items, meta);
  })
);

/** Katalog metadata media + ringkasan agregat per jenis. */
insightsRouter.get(
  "/media",
  rateLimit({ name: "insights-media", windowSec: 60, max: 90, by: "user" }),
  validate({ query: insightsMediaQuerySchema }),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as InsightsMediaQuery;
    const result = await listMediaCatalog(me(req).id, query);
    const { items, summary, meta } = result.data;
    ok(res, { items, summary }, { ...meta, cacheHit: result.cacheHit });
  })
);

/** Ekspor data workspace (JSON/CSV) dengan CSRF token, rate limit ketat, audit trail, dan event queue. */
insightsRouter.post(
  "/exports",
  rateLimit({ name: "insights-export", windowSec: 3600, max: 12, by: "user" }),
  csrfGuard,
  validate({ body: insightsExportBodySchema }),
  asyncHandler(async (req, res) => {
    const userId = me(req).id;
    const body = req.body as InsightsExportBody;
    const result = await buildInsightsExport(userId, body);
    const rowTotal = Object.values(result.counts).reduce((sum, value) => sum + value, 0);

    await audit({
      actorId: userId,
      action: "insights.export",
      entity: "User",
      entityId: userId,
      metadata: {
        format: result.format,
        scope: result.scope,
        from: body.from ? body.from.toISOString() : null,
        to: body.to ? body.to.toISOString() : null,
        counts: result.counts,
      },
      req,
    });

    insightsQueue.publish("insights.export", {
      format: result.format,
      scope: result.scope,
      rowTotal,
      countBuckets: Object.keys(result.counts).length,
    });

    res.status(200);
    res.setHeader("Content-Type", result.contentType);
    res.setHeader("Content-Disposition", `attachment; filename="${result.filename}"`);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(result.body);
  })
);
