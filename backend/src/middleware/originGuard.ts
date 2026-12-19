import type { RequestHandler } from "express";
import { corsOrigins } from "../config/env";
import { forbidden } from "../utils/errors";

/**
 * Perlindungan CSRF untuk endpoint yang memakai cookie (refresh/logout).
 * Lapisan: cookie SameSite=Strict + path terbatas + verifikasi header Origin.
 * Access token dikirim lewat header Authorization (bukan cookie) sehingga endpoint lain kebal CSRF.
 */
export const originGuard: RequestHandler = (req, _res, next) => {
  const origin = req.headers.origin;
  if (origin && !corsOrigins.includes(origin)) return next(forbidden("Origin tidak diizinkan"));
  next();
};
