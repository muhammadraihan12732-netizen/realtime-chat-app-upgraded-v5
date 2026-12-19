import { Router, type Response } from "express";
import { env } from "../../config/env";
import { authenticate, me } from "../../middleware/auth";
import { originGuard } from "../../middleware/originGuard";
import { rateLimit } from "../../middleware/rateLimit";
import { validate } from "../../middleware/validate";
import { unauthorized } from "../../utils/errors";
import { asyncHandler, created, noContent, ok, clientIp } from "../../utils/http";
import * as svc from "./auth.service";
import { emailSchema, idParam, loginSchema, registerSchema, resetSchema, tokenSchema } from "./auth.schemas";

export const COOKIE_NAME = "rt_refresh";

function setRefreshCookie(res: Response, token: string, expires: Date) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true, // tidak terbaca JavaScript → kebal XSS pencurian token
    secure: env.COOKIE_SECURE,
    sameSite: "strict", // tidak ikut request lintas-situs → CSRF
    path: "/api/v1/auth", // hanya dikirim ke endpoint auth
    expires,
  });
}
const clearRefreshCookie = (res: Response) => res.clearCookie(COOKIE_NAME, { path: "/api/v1/auth" });

export const authRouter = Router();

const strict = rateLimit({ name: "auth-strict", windowSec: 15 * 60, max: 20 });
const loose = rateLimit({ name: "auth", windowSec: 60, max: 60 });

authRouter.post(
  "/register",
  strict,
  validate({ body: registerSchema }),
  asyncHandler(async (req, res) => created(res, await svc.register(req.body)))
);

authRouter.post(
  "/login",
  strict,
  validate({ body: loginSchema }),
  asyncHandler(async (req, res) => {
    const r = await svc.login(req.body.email, req.body.password, { ip: clientIp(req), userAgent: req.headers["user-agent"] });
    setRefreshCookie(res, r.refreshToken, r.refreshExpiresAt);
    // refresh token TIDAK dikembalikan di body: hanya lewat cookie httpOnly
    ok(res, { accessToken: r.accessToken, expiresIn: r.expiresIn, user: r.user });
  })
);

authRouter.post(
  "/refresh",
  loose,
  originGuard,
  asyncHandler(async (req, res) => {
    const raw = req.cookies?.[COOKIE_NAME];
    if (!raw) throw unauthorized("Tidak ada sesi");
    try {
      const r = await svc.refresh(raw, { ip: clientIp(req), userAgent: req.headers["user-agent"] });
      setRefreshCookie(res, r.refreshToken, r.refreshExpiresAt);
      ok(res, { accessToken: r.accessToken, expiresIn: r.expiresIn });
    } catch (e) {
      clearRefreshCookie(res);
      throw e;
    }
  })
);

authRouter.post(
  "/logout",
  originGuard,
  asyncHandler(async (req, res) => {
    await svc.logout(req.cookies?.[COOKIE_NAME]);
    clearRefreshCookie(res);
    noContent(res);
  })
);

authRouter.post(
  "/logout-all",
  authenticate,
  asyncHandler(async (req, res) => {
    await svc.logoutAll(me(req).id);
    clearRefreshCookie(res);
    noContent(res);
  })
);

authRouter.get("/me", authenticate, asyncHandler(async (req, res) => ok(res, await svc.presentSelf(me(req).id))));

authRouter.get(
  "/sessions",
  authenticate,
  asyncHandler(async (req, res) => ok(res, await svc.listSessions(me(req).id, me(req).sessionId)))
);

authRouter.delete(
  "/sessions/:id",
  authenticate,
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    await svc.revokeSession(me(req).id, req.params.id);
    noContent(res);
  })
);

authRouter.post(
  "/verify-email",
  strict,
  validate({ body: tokenSchema }),
  asyncHandler(async (req, res) => {
    await svc.verifyEmail(req.body.token);
    ok(res, { verified: true });
  })
);

authRouter.post(
  "/resend-verification",
  strict,
  validate({ body: emailSchema }),
  asyncHandler(async (req, res) => {
    await svc.resendVerification(req.body.email);
    ok(res, { message: "Jika email terdaftar, tautan verifikasi dikirim." });
  })
);

authRouter.post(
  "/forgot-password",
  strict,
  validate({ body: emailSchema }),
  asyncHandler(async (req, res) => {
    await svc.forgotPassword(req.body.email);
    ok(res, { message: "Jika email terdaftar, tautan reset dikirim." });
  })
);

authRouter.post(
  "/reset-password",
  strict,
  validate({ body: resetSchema }),
  asyncHandler(async (req, res) => {
    await svc.resetPassword(req.body.token, req.body.password);
    ok(res, { reset: true });
  })
);
