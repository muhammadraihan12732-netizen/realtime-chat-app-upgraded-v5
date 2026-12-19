import Redis from "ioredis";
import { env } from "./env";
import { logger } from "./logger";

function make(name: string) {
  const client = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    retryStrategy: (times) => Math.min(times * 200, 3000),
  });
  client.on("error", (err) => logger.error({ err: err.message, client: name }, "redis error"));
  client.on("ready", () => logger.info({ client: name }, "redis ready"));
  return client;
}

/** Klien umum (cache, presence, rate limit). */
export const redis = make("main");

/** Klien terpisah dibutuhkan untuk pub/sub (Socket.IO adapter). */
export const createRedisClient = (name: string) => make(name);
