import type { RequestHandler } from "express";
import { performance } from "node:perf_hooks";
import { recordRequest } from "./metrics";

/**
 * Low-cardinality request telemetry. Query strings and identifiers are deliberately
 * excluded so secrets and personal data cannot enter the in-memory metrics buffer.
 */
export const requestTelemetry: RequestHandler = (req, res, next) => {
  const started = performance.now();
  res.once("finish", () => {
    const route = req.route?.path
      ? `${req.baseUrl}${String(req.route.path)}`
      : req.path.replace(/\/[0-9a-f-]{24,}/gi, "/:id").slice(0, 120);
    recordRequest(route || "/", res.statusCode, Math.max(0, performance.now() - started));
  });
  next();
};
