import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env";

export const sha256 = (v: string) => crypto.createHash("sha256").update(v).digest("hex");
export const randomToken = (bytes = 48) => crypto.randomBytes(bytes).toString("base64url");

export interface AccessPayload {
  sub: string;
  role: string;
  sid: string;
  iat?: number;
  exp?: number;
}

export const signAccessToken = (p: { sub: string; role: string; sid: string }) =>
  jwt.sign(p, env.JWT_ACCESS_SECRET, { expiresIn: env.ACCESS_TOKEN_TTL_SECONDS, algorithm: "HS256" });

/** Melempar JsonWebTokenError / TokenExpiredError bila tidak valid. */
export const verifyAccessToken = (token: string) =>
  jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ["HS256"] }) as AccessPayload;
