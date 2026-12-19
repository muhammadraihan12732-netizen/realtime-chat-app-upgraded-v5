import webpush from "web-push";
import { NotificationType, Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { env } from "../config/env";
import { logger } from "../config/logger";
import { emitToUser } from "./io";
import { isOnline } from "./presence";

if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
}
const pushEnabled = !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);

export const CATEGORY: Record<NotificationType, "message" | "group" | "contact" | "tracking" | "system"> = {
  NEW_MESSAGE: "message",
  MENTION: "message",
  MESSAGE_REACTION: "message",
  MESSAGE_REPLY: "message",
  GROUP_INVITE: "group",
  GROUP_JOIN: "group",
  CONTACT_REQUEST: "contact",
  CONTACT_ACCEPTED: "contact",
  DELIVERY_UPDATE: "tracking",
  TRACKING_UPDATE: "tracking",
  SYSTEM: "system",
};

interface Input {
  userId: string;
  type: NotificationType;
  title: string;
  body?: string;
  data?: Prisma.InputJsonValue;
  /** Hanya kirim bila user sedang offline (dipakai untuk NEW_MESSAGE agar pusat notifikasi tidak banjir). */
  onlyIfOffline?: boolean;
}

export function presentNotification(n: {
  id: string; type: NotificationType; title: string; body: string | null;
  data: Prisma.JsonValue | null; readAt: Date | null; createdAt: Date;
}) {
  return {
    id: n.id,
    type: n.type,
    category: CATEGORY[n.type],
    title: n.title,
    body: n.body,
    data: n.data,
    read: !!n.readAt,
    createdAt: n.createdAt,
  };
}

/**
 * Pipeline notifikasi: cek preferensi → simpan (riwayat) → push realtime `notification:new`
 * → Web Push bila user offline. Tidak pernah melempar error ke pemanggil.
 */
export async function notify(input: Input) {
  try {
    if (input.onlyIfOffline && (await isOnline(input.userId))) return null;

    const pref = await prisma.notificationPreference.findUnique({ where: { userId: input.userId } });
    if (pref && (!pref.inApp || pref.mutedTypes.includes(input.type))) return null;

    const n = await prisma.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body,
        data: input.data,
      },
    });

    const payload = { ...presentNotification(n), sound: pref?.sound ?? true, soundName: pref?.soundName ?? "default" };
    emitToUser(input.userId, "notification:new", payload);

    if (pushEnabled && (pref?.push ?? true) && !(await isOnline(input.userId))) {
      void sendPush(input.userId, { title: input.title, body: input.body ?? "", data: n.data });
    }
    return n;
  } catch (err) {
    logger.error({ err: (err as Error).message, type: input.type }, "notify gagal");
    return null;
  }
}

async function sendPush(userId: string, payload: { title: string; body: string; data: unknown }) {
  const subs = await prisma.pushSubscription.findMany({ where: { userId } });
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(payload),
          { TTL: 3600 }
        );
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => undefined);
        } else {
          logger.warn({ status }, "web push gagal");
        }
      }
    })
  );
}
