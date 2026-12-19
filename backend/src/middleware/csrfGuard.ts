import crypto from "node:crypto";
import type { CookieOptions, Request, RequestHandler, Response } from "express";
import { env, isProd } from "../config/env";
import { forbidden } from "../utils/errors";

/**
 * Perlindungan CSRF lapis kedua (synchronizer token) untuk endpoint mutasi baru:
 * 1. Server menerbitkan token bertanda tangan HMAC + masa berlaku, menyimpannya di cookie httpOnly.
 * 2. Klien membaca token dari body respons `/insights/csrf` dan mengirimnya ulang lewat header `x-csrf-token`.
 * 3. Middleware memverifikasi kecocokan cookie ↔ header (timing-safe) dan validitas tanda tangan/expiry.
 * Endpoint lama tidak diubah dan tetap memakai Bearer token + originGuard.
 */

export const CSRF_COOKIE = "rt_csrf";
export const CSRF_HEADER = "x-csrf-token";
export const CSRF_TTL_SECONDS = 2 * 60 * 60;

// JWT secret hanya dipakai sebagai kunci turunan HMAC domain-terpisah ("csrf:").
const hmacKey = `csrf:${env.JWT_ACCESS_SECRET}`;

export function signCsrfNonce(nonce: string): string {
  return crypto.createHmac("sha256", hmacKey).update(nonce).digest("base64url");
}

export interface CsrfTokenPair {
  token: string;
  expiresAt: number;
}

export function createCsrfToken(nowMs = Date.now()): CsrfTokenPair {
  const expiresAt = nowMs + CSRF_TTL_SECONDS * 1000;
  const nonce = `${expiresAt}.${crypto.randomBytes(18).toString("base64url")}`;
  return { token: `${nonce}.${signCsrfNonce(nonce)}`, expiresAt };
}

export function verifyCsrfToken(token: unknown, nowMs = Date.now()): boolean {
  if (typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [expRaw, nonce, signature] = parts;
  if (!expRaw || !nonce || !signature) return false;
  const expiresAt = Number(expRaw);
  if (!Number.isFinite(expiresAt) || expiresAt <= nowMs) return false;
  const expected = signCsrfNonce(`${expRaw}.${nonce}`);
  const given = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  return given.length === wanted.length && crypto.timingSafeEqual(given, wanted);
}

function cookieOptions(expiresAt: number): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "strict",
    secure: isProd || env.COOKIE_SECURE,
    path: "/",
    maxAge: Math.max(0, expiresAt - Date.now()),
  };
}

export function issueCsrfCookie(res: Response, token: string, expiresAt: number): void {
  res.cookie(CSRF_COOKIE, token, cookieOptions(expiresAt));
}

export function clearCsrfCookie(res: Response): void {
  res.clearCookie(CSRF_COOKIE, { path: "/" });
}

function readHeaderToken(req: Request): string | undefined {
  const raw = req.headers[CSRF_HEADER];
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw)) return raw[0];
  return undefined;
}

export const csrfGuard: RequestHandler = (req, _res, next) => {
  const cookieToken: unknown = req.cookies?.[CSRF_COOKIE];
  const headerToken = readHeaderToken(req);
  if (typeof cookieToken !== "string" || typeof headerToken !== "string") {
    return next(forbidden("Token CSRF tidak valid atau sudah kedaluwarsa"));
  }
  const a = Buffer.from(cookieToken);
  const b = Buffer.from(headerToken);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b) || !verifyCsrfToken(cookieToken)) {
    return next(forbidden("Token CSRF tidak valid atau sudah kedaluwarsa"));
  }
  next();
};
