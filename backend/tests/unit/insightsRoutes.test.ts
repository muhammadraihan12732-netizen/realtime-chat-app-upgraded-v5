import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app";
import { redis } from "../../src/config/redis";
import { errorHandler, notFoundHandler } from "../../src/middleware/error";
import { insightsRouter } from "../../src/modules/insights/insights.routes";

const app = createApp();

// Router insights diuji pada aplikasi Express kecil agar tidak melewati maintenanceGate
// yang membutuhkan PostgreSQL untuk membaca pengaturan sistem.
const routerOnly = express();
routerOnly.use(express.json());
routerOnly.use(cookieParser());
routerOnly.use("/api/v1/insights", insightsRouter);
routerOnly.use(notFoundHandler);
routerOnly.use(errorHandler);

afterAll(async () => {
  // Tes ini tidak butuh Redis/DB; putus koneksi agar proses vitest tidak menggantung.
  try {
    redis.disconnect();
  } catch {
    /* abaikan */
  }
});

describe("insights & diagnostics wiring", () => {
  it("endpoint diagnosa baru mengembalikan statistik antrean & cache", async () => {
    const res = await request(app).get("/diagnostics/queues");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.queues.insights).toMatchObject({ enqueued: expect.any(Number), pending: expect.any(Number) });
    expect(res.body.data.cache.insights).toMatchObject({ entries: expect.any(Number), inflight: expect.any(Number) });
  });

  it("health tetap berjalan dan membawa header keamanan tambahan", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(res.headers["x-api-version"]).toBe("v1");
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("seluruh endpoint insights menolak permintaan tanpa token", async () => {
    const targets: Array<["get" | "post", string]> = [
      ["get", "/api/v1/insights/csrf"],
      ["get", "/api/v1/insights/overview"],
      ["get", "/api/v1/insights/search?q=halo"],
      ["get", "/api/v1/insights/media"],
      ["post", "/api/v1/insights/exports"],
    ];
    for (const [method, url] of targets) {
      const res = await request(routerOnly)[method](url).send(method === "post" ? { format: "json", scope: "all" } : undefined);
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe("UNAUTHORIZED");
      expect(res.headers["x-request-id"]).toBeUndefined();
    }
  });

  it("rute insights terdaftar di OpenAPI", async () => {
    const res = await request(app).get("/api/openapi.json");
    expect(res.status).toBe(200);
    expect(res.body.paths["/insights/search"].get).toBeTruthy();
    expect(res.body.paths["/insights/exports"].post.requestBody).toBeTruthy();
    expect(res.body.tags.map((t: { name: string }) => t.name)).toContain("Insights");
  });
});
