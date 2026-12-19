import { Router } from "express";
import os from "node:os";
import { snapshotMetrics } from "../../observability/metrics";
import { insightsQueue } from "../../services/eventQueue";
import { insightsCacheInfo } from "../../services/insightsCache";

export const diagnosticsRouter = Router();

/** Operational summary only; no environment variables, secrets, hostnames or DB URLs. */
diagnosticsRouter.get("/live", (_req, res) => {
  const memory = process.memoryUsage();
  res.json({
    success: true,
    data: {
      status: "ok",
      service: "realtime-api",
      uptimeSeconds: Math.round(process.uptime()),
      node: process.version,
      platform: process.platform,
      cpuCount: os.cpus().length,
      memory: {
        rssBytes: memory.rss,
        heapUsedBytes: memory.heapUsed,
        heapTotalBytes: memory.heapTotal,
      },
      at: new Date().toISOString(),
    },
  });
});

diagnosticsRouter.get("/metrics", (_req, res) => {
  res.json({ success: true, data: snapshotMetrics() });
});

/** Ringkasan antrean event & cache proses-local (tanpa payload PII / query pengguna). */
diagnosticsRouter.get("/queues", (_req, res) => {
  res.json({
    success: true,
    data: {
      queues: { insights: insightsQueue.stats() },
      cache: { insights: insightsCacheInfo() },
      at: new Date().toISOString(),
    },
  });
});
