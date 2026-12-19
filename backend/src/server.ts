import http from "node:http";
import { createApp } from "./app";
import { env } from "./config/env";
import { logger } from "./config/logger";
import { prisma } from "./config/prisma";
import { redis } from "./config/redis";
import { createSocketServer } from "./sockets";
import { pushStats } from "./modules/dashboard/dashboard.service";
import { autoStopStale } from "./modules/tracking/tracking.service";
import { runCleanup } from "./services/cleanup";
import { reportError } from "./services/errorReporter";
import { refreshPermissions, startPermissionRefresh } from "./services/rbacStore";

async function main() {
  const app = createApp();
  const server = http.createServer(app);
  const io = createSocketServer(server);

  await prisma.$connect();
  logger.info("database connected");
  await refreshPermissions(); // izin role dari DB (bisa diedit Super Admin) menggantikan default kode

  /**
   * Job berkala. Dengan banyak instance API, kunci Redis (SET NX) memastikan hanya SATU instance
   * yang menjalankan tiap job pada tiap siklus.
   */
  const every = (name: string, ms: number, fn: () => Promise<unknown>) =>
    setInterval(async () => {
      try {
        const got = await redis.set(`job:${name}`, "1", "PX", Math.max(1000, ms - 500), "NX");
        if (got === "OK") await fn();
      } catch (err) {
        logger.error({ err: (err as Error).message, job: name }, "job gagal");
      }
    }, ms);

  const timers: NodeJS.Timeout[] = [
    startPermissionRefresh(),
    every("dashboard-stats", 5_000, pushStats), // → event dashboard:stats
    every("tracking-auto-stop", 60_000, autoStopStale),
    every("cleanup", 6 * 3_600_000, runCleanup), // retensi data (sesi, token, jejak lokasi, notifikasi)
  ];

  server.listen(env.PORT, () => logger.info({ port: env.PORT, env: env.NODE_ENV }, "🚀 API siap"));

  let closing = false;
  const shutdown = async (signal: string) => {
    if (closing) return;
    closing = true;
    logger.info({ signal }, "shutting down…");
    timers.forEach(clearInterval);
    const force = setTimeout(() => process.exit(1), 10_000);
    force.unref();
    io.close(); // menutup socket + http server
    await Promise.allSettled([prisma.$disconnect(), redis.quit()]);
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("unhandledRejection", (err) => {
    logger.error({ err }, "unhandledRejection");
    void reportError(err, { kind: "unhandledRejection" });
  });
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error("Gagal menjalankan server:", err);
  process.exit(1);
});
