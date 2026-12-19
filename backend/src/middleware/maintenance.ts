import type { RequestHandler } from "express";
import { roleLevel } from "../config/rbac";
import { verifyAccessToken } from "../utils/crypto";
import { ApiError } from "../utils/errors";
import { getSettings } from "../services/settings";

/** Rute yang tetap terbuka saat maintenance agar admin bisa login dan klien bisa menampilkan pesannya. */
const ALLOWED = [/^\/auth\/(login|refresh|logout)$/, /^\/settings\/public$/];

/** Bolehkah role ini melewati mode maintenance? (ADMIN ke atas) */
export const canBypassMaintenance = (role: string) => roleLevel(role) <= roleLevel("ADMIN");

/**
 * Mode maintenance: semua API (selain daftar putih) menjawab 503 untuk non-admin.
 * Token hanya DIBACA di sini untuk menentukan role — verifikasi penuh (termasuk pencabutan) tetap
 * dilakukan `authenticate` pada rute yang dituju, jadi token yang sudah dicabut tidak mendapat akses apa pun.
 */
export const maintenanceGate: RequestHandler = (req, _res, next) => {
  getSettings()
    .then((s) => {
      if (!s["maintenance.enabled"]) return next();
      if (ALLOWED.some((re) => re.test(req.path))) return next();
      const h = req.headers.authorization;
      if (h?.startsWith("Bearer ")) {
        try {
          if (canBypassMaintenance(verifyAccessToken(h.slice(7)).role)) return next();
        } catch {
          /* token tidak valid → diperlakukan sebagai non-admin */
        }
      }
      next(new ApiError(503, "MAINTENANCE", s["maintenance.message"]));
    })
    .catch(next);
};
