import type { Request, RequestHandler } from "express";
import { redis } from "../config/redis";
import { logger } from "../config/logger";
import { isTest } from "../config/env";
import { tooMany } from "../utils/errors";

/**
 * Fixed-window rate limiter berbasis Redis → konsisten di banyak instance API.
 * Fail-open bila Redis down (ketersediaan > pembatasan), tapi dicatat di log.
 */
export async function hit(key: string, windowSec: number): Promise<number> {
  await redis.set(key, 0, "EX", windowSec, "NX");
  return redis.incr(key);
}

interface Opts {
  name: string;
  windowSec: number;
  max: number;
  by?: "ip" | "user";
}

export const rateLimit =
  ({ name, windowSec, max, by = "ip" }: Opts): RequestHandler =>
  async (req: Request, res, next) => {
    if (isTest) return next();
    try {
      const id = by === "user" && req.user ? req.user.id : req.ip;
      const n = await hit(`rl:http:${name}:${id}`, windowSec);
      res.setHeader("X-RateLimit-Limit", String(max));
      res.setHeader("X-RateLimit-Remaining", String(Math.max(0, max - n)));
      if (n > max) return next(tooMany());
    } catch (err) {
      logger.warn({ err: (err as Error).message }, "rate limiter unavailable (fail-open)");
    }
    next();
  };
