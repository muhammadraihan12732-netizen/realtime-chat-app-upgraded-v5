import type { Request, RequestHandler } from "express";
import { ApiError } from "../utils/errors";
import { inspectPayload, type InspectOptions, type InspectionViolation } from "../utils/sanitize";

export interface RequestGuardOptions extends InspectOptions {
  /** Balas 400 dengan daftar pelanggaran (default true). */
  reject?: boolean;
  /** Kode error API untuk penolakan. */
  code?: string;
}

/** Periksa query, params, dan body request tanpa memutasi data. */
export function inspectRequest(
  req: Pick<Request, "query" | "params" | "body">,
  options: InspectOptions = {}
): InspectionViolation[] {
  return [
    ...inspectPayload(req.query ?? {}, { ...options, maxViolations: options.maxViolations ?? 8 }),
    ...inspectPayload(req.params ?? {}, { ...options, maxViolations: options.maxViolations ?? 8 }),
    ...inspectPayload(req.body ?? {}, { ...options, maxViolations: options.maxViolations ?? 8 }),
  ].slice(0, options.maxViolations ?? 12);
}

/**
 * Middleware pelindung request: menolak payload dengan pola XSS/SQLi/NoSQLi,
 * path traversal, template injection, prototype pollution, atau struktur terlalu dalam.
 * Dipasang pada router baru agar tidak mengubah kontrak endpoint lama.
 */
export const requestGuard =
  (options: RequestGuardOptions = {}): RequestHandler =>
  (req, _res, next) => {
    const violations = inspectRequest(req, options);
    if (violations.length === 0) return next();
    if (options.reject === false) {
      (req as Request & { guardViolations?: InspectionViolation[] }).guardViolations = violations;
      return next();
    }
    return next(
      new ApiError(400, options.code ?? "SUSPICIOUS_REQUEST", "Permintaan ditolak oleh pelindung keamanan", {
        violations,
      })
    );
  };
