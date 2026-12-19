import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { authenticate, me } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { rateLimit } from "../../middleware/rateLimit";
import { asyncHandler, ok } from "../../utils/http";
import { getSettings } from "../../services/settings";
import { getUserPrefs } from "../../services/privacy";
import { isOnline } from "../../services/presence";
import { broadcastHidden, broadcastOnline } from "../../services/presenceBroadcast";
import { emitToUser } from "../../services/io";

export const settingsRouter = Router();

/**
 * Status platform untuk klien (tanpa login): halaman maintenance & tombol "Daftar" perlu tahu ini
 * SEBELUM user login. Hanya nilai yang memang publik.
 */
settingsRouter.get(
  "/public",
  rateLimit({ name: "settings-public", windowSec: 60, max: 60 }),
  asyncHandler(async (_req, res) => {
    const s = await getSettings();
    ok(res, {
      registrationEnabled: s["registration.enabled"],
      maintenance: { enabled: s["maintenance.enabled"], message: s["maintenance.enabled"] ? s["maintenance.message"] : null },
    });
  })
);

settingsRouter.use(authenticate);

const isTimezone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

const patchSchema = z
  .object({
    lastSeenVisibility: z.enum(["EVERYONE", "CONTACTS", "NOBODY"]).optional(),
    showOnline: z.boolean().optional(),
    readReceipts: z.boolean().optional(),
    allowContactRequests: z.boolean().optional(),
    language: z.enum(["id", "en"]).optional(),
    timezone: z.string().max(64).refine(isTimezone, "Zona waktu tidak dikenal").optional(),
  })
  .strict();

settingsRouter.get(
  "/",
  asyncHandler(async (req, res) => ok(res, await getUserPrefs(me(req).id)))
);

settingsRouter.patch(
  "/",
  validate({ body: patchSchema }),
  asyncHandler(async (req, res) => {
    const userId = me(req).id;
    const before = await getUserPrefs(userId);
    const patch = req.body as z.infer<typeof patchSchema>;
    await prisma.userSettings.upsert({ where: { userId }, create: { userId, ...patch }, update: patch });
    const after = await getUserPrefs(userId);

    // Mengubah visibilitas online saat user sedang online harus langsung terlihat oleh teman-temannya.
    if (before.showOnline !== after.showOnline && (await isOnline(userId))) {
      if (after.showOnline) void broadcastOnline(userId);
      else void broadcastHidden(userId);
    }
    emitToUser(userId, "settings:updated", after); // sinkron antar perangkat milik user ini
    ok(res, after);
  })
);
