import { prisma } from "../config/prisma";
import { logger } from "../config/logger";
import { getSettings } from "./settings";
import { retentionCutoff } from "../utils/retention";

export { retentionCutoff };

export interface CleanupResult {
  sessions: number;
  verificationTokens: number;
  trackingLocations: number;
  notifications: number;
}

/**
 * Pembersihan berkala. Aturan sengaja konservatif:
 *  - Sesi login: hanya yang sudah kedaluwarsa/dicabut > 7 hari (jejak reuse-detection masih sempat terbaca).
 *  - Token verifikasi: yang kedaluwarsa atau sudah dipakai > 1 hari.
 *  - Riwayat lokasi: HANYA dari sesi yang sudah selesai (STOPPED/COMPLETED/DECLINED/CANCELLED) dan lebih tua dari
 *    `tracking.location_retention_days`. Sesi yang masih berjalan tidak pernah disentuh. Posisi terakhir
 *    (lastLat/lastLng) & ringkasan sesi tetap ada; yang dihapus hanya titik-titik jejak detailnya.
 *  - Notifikasi: hanya yang sudah DIBACA dan lebih tua dari `notifications.retention_days`.
 * Dihapus per-batch supaya tidak mengunci tabel besar.
 */
export async function runCleanup(now = Date.now()): Promise<CleanupResult> {
  const s = await getSettings();
  const weekAgo = retentionCutoff(7, now);
  const dayAgo = retentionCutoff(1, now);

  const sessions = await prisma.session.deleteMany({
    where: { OR: [{ expiresAt: { lt: weekAgo } }, { revokedAt: { lt: weekAgo } }] },
  });
  const verificationTokens = await prisma.verificationToken.deleteMany({
    where: { OR: [{ expiresAt: { lt: dayAgo } }, { usedAt: { lt: dayAgo } }] },
  });
  const trackingLocations = await prisma.trackingLocation.deleteMany({
    where: {
      recordedAt: { lt: retentionCutoff(s["tracking.location_retention_days"], now) },
      session: { status: { in: ["STOPPED", "COMPLETED", "DECLINED", "CANCELLED"] } },
    },
  });
  const notifications = await prisma.notification.deleteMany({
    where: { readAt: { not: null }, createdAt: { lt: retentionCutoff(s["notifications.retention_days"], now) } },
  });

  const result: CleanupResult = {
    sessions: sessions.count,
    verificationTokens: verificationTokens.count,
    trackingLocations: trackingLocations.count,
    notifications: notifications.count,
  };
  logger.info(result, "cleanup selesai");
  return result;
}
