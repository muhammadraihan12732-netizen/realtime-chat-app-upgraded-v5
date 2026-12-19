import type { Request, RequestHandler } from "express";
import { redis } from "../config/redis";
import { hasPermission, roleLevel, type PermissionKey } from "../config/rbac";
import { verifyAccessToken, type AccessPayload } from "../utils/crypto";
import { forbidden, unauthorized } from "../utils/errors";
import { asyncHandler } from "../utils/http";

export const invalidBeforeKey = (userId: string) => `auth:invalid_before:${userId}`;

/**
 * Memverifikasi JWT + memastikan token belum di-"cabut" (suspend, ganti role, ganti password).
 * Dipakai bersama oleh REST dan Socket.IO.
 */
export async function verifyTokenAndRevocation(token: string): Promise<AccessPayload> {
  let payload: AccessPayload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw unauthorized("Token tidak valid atau kedaluwarsa");
  }
  const invalidBefore = await redis.get(invalidBeforeKey(payload.sub)).catch(() => null);
  if (invalidBefore && (payload.iat ?? 0) < Number(invalidBefore)) {
    throw unauthorized("Sesi sudah tidak berlaku, silakan login ulang");
  }
  return payload;
}

/** Tandai semua access token user yang terbit sebelum sekarang sebagai tidak valid. */
export async function revokeAccessTokens(userId: string, ttlSeconds: number) {
  await redis.set(invalidBeforeKey(userId), String(Math.floor(Date.now() / 1000) + 1), "EX", ttlSeconds + 60);
}

export const authenticate: RequestHandler = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) throw unauthorized();
  const payload = await verifyTokenAndRevocation(header.slice(7));
  req.user = { id: payload.sub, role: payload.role, sessionId: payload.sid };
  next();
});

export const requirePermission =
  (...perms: PermissionKey[]): RequestHandler =>
  (req, _res, next) => {
    const role = req.user?.role;
    if (!role) return next(unauthorized());
    if (!perms.every((p) => hasPermission(role, p))) return next(forbidden("Izin tidak mencukupi"));
    next();
  };

export const requireRole =
  (minRole: string): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (roleLevel(req.user.role) > roleLevel(minRole)) return next(forbidden("Role tidak mencukupi"));
    next();
  };

export const me = (req: Request) => {
  if (!req.user) throw unauthorized();
  return req.user;
};
