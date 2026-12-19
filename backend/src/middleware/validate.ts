import type { RequestHandler } from "express";
import type { ZodTypeAny } from "zod";

interface Schemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

/**
 * Validasi + normalisasi input. Hasil parse MENGGANTI req.body/query/params, dan skema
 * zod bersifat strict-by-default (field tak dikenal dibuang) → perlindungan mass assignment.
 */
export const validate =
  (s: Schemas): RequestHandler =>
  (req, _res, next) => {
    try {
      if (s.params) req.params = s.params.parse(req.params);
      if (s.query) {
        const parsed = s.query.parse(req.query);
        Object.defineProperty(req, "query", { value: parsed, writable: true, configurable: true });
      }
      if (s.body) req.body = s.body.parse(req.body);
      next();
    } catch (err) {
      next(err);
    }
  };
