import express from "express";
import helmet from "helmet";
import cors from "cors";
import compression from "compression";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import swaggerUi from "swagger-ui-express";
import { randomUUID } from "node:crypto";
import { corsOrigins, env, isProd } from "./config/env";
import { logger } from "./config/logger";
import { prisma } from "./config/prisma";
import { redis } from "./config/redis";
import { errorHandler, notFoundHandler } from "./middleware/error";
import { rateLimit } from "./middleware/rateLimit";
import { buildOpenApi } from "./openapi";
import { authRouter } from "./modules/auth/auth.routes";
import { usersRouter } from "./modules/users/users.routes";
import { contactsRouter } from "./modules/contacts/contacts.routes";
import { conversationsRouter, messagesRouter } from "./modules/conversations/conversations.routes";
import { uploadsRouter } from "./modules/uploads/uploads.routes";
import { linksRouter } from "./modules/links/links.routes";
import { notificationsRouter } from "./modules/notifications/notifications.routes";
import { trackingRouter, publicTrackingRouter } from "./modules/tracking/tracking.routes";
import { dashboardRouter, analyticsRouter, activityRouter } from "./modules/dashboard/dashboard.routes";
import { adminRouter } from "./modules/admin/admin.routes";
import { groupsRouter } from "./modules/groups/groups.routes";
import { settingsRouter } from "./modules/settings/settings.routes";
import { reportsRouter } from "./modules/reports/reports.routes";
import { maintenanceGate } from "./middleware/maintenance";
import { requestTelemetry } from "./observability/requestTelemetry";
import { diagnosticsRouter } from "./modules/diagnostics/diagnostics.routes";
import { upgradeSecurityHeaders } from "./middleware/securityHeaders";
import { insightsRouter } from "./modules/insights/insights.routes";

export function createApp() {
  const app = express();
  app.set("trust proxy", env.TRUST_PROXY); // di belakang nginx → req.ip memakai X-Forwarded-For yang benar
  app.disable("x-powered-by");

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const id = (req.headers["x-request-id"] as string) || randomUUID();
        res.setHeader("X-Request-Id", id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url === "/health" },
      customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info"),
    })
  );

  app.use(requestTelemetry); // additive bounded metrics; no query strings or user identifiers

  app.use(
    helmet({
      // API murni JSON: CSP ketat; Swagger UI butuh inline style/script sehingga dilonggarkan khusus rute /docs.
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: "same-site" },
      hsts: isProd ? { maxAge: 31_536_000, includeSubDomains: true } : false,
    })
  );
  app.use(upgradeSecurityHeaders); // additive hardening headers (nosniff, frame deny, permissions policy, dll.)
  app.use(cors({ origin: corsOrigins, credentials: true, methods: ["GET", "POST", "PUT", "PATCH", "DELETE"], maxAge: 600 }));
  app.use(compression());
  app.use(express.json({ limit: "100kb" })); // upload file tidak lewat sini → payload JSON kecil
  app.use(cookieParser());

  // ───── observabilitas ─────
  app.get("/health", (_req, res) => res.json({ status: "ok", uptime: Math.round(process.uptime()) }));
  app.get("/ready", async (_req, res) => {
    const [db, rd] = await Promise.all([
      prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false),
      redis.ping().then(() => true).catch(() => false),
    ]);
    res.status(db && rd ? 200 : 503).json({ status: db && rd ? "ready" : "not_ready", database: db, redis: rd });
  });

  // ───── additive operational diagnostics ─────
  app.use("/diagnostics", rateLimit({ name: "diagnostics", windowSec: 60, max: 60 }), diagnosticsRouter);

  // ───── dokumentasi ─────
  const spec = buildOpenApi();
  app.get("/api/openapi.json", (_req, res) => res.json(spec));
  app.use(
    "/docs",
    helmet.contentSecurityPolicy({
      directives: { defaultSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], scriptSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", "data:"] },
    }),
    swaggerUi.serve,
    swaggerUi.setup(spec, { customSiteTitle: "RealTime API Docs" })
  );

  // ───── API v1 ─────
  const v1 = express.Router();
  v1.use(rateLimit({ name: "global", windowSec: 60, max: 300 })); // pagar umum per IP
  v1.use(maintenanceGate); // 503 untuk non-admin saat mode maintenance aktif
  v1.use("/auth", authRouter);
  v1.use("/users", usersRouter);
  v1.use("/contacts", contactsRouter);
  v1.use("/conversations", conversationsRouter);
  v1.use("/messages", messagesRouter);
  v1.use("/uploads", uploadsRouter);
  v1.use("/links", linksRouter);
  v1.use("/notifications", notificationsRouter);
  v1.use("/tracking", publicTrackingRouter); // /tracking/share/:token (tanpa login) — didaftarkan SEBELUM router ber-auth
  v1.use("/tracking", trackingRouter);
  v1.use("/dashboard", dashboardRouter);
  v1.use("/analytics", analyticsRouter);
  v1.use("/activity", activityRouter);
  v1.use("/groups", groupsRouter);
  v1.use("/settings", settingsRouter);
  v1.use("/reports", reportsRouter);
  v1.use("/admin", adminRouter);
  v1.use("/insights", insightsRouter); // additive: unified fuzzy search, media catalog, overview, guarded export
  app.use("/api/v1", v1);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
