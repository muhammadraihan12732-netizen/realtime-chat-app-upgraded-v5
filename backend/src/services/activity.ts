import { ActivityType, Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { logger } from "../config/logger";
import { emitToUser, getIO, rooms } from "./io";

interface Input {
  type: ActivityType;
  message: string;
  /** Penerima. null = pengumuman global. */
  recipientId?: string | null;
  actorId?: string | null;
  data?: Prisma.InputJsonValue;
}

/** Catat aktivitas, dorong realtime ke penerima (`activity:new`) dan ke room dashboard admin. */
export async function recordActivity(input: Input) {
  try {
    const a = await prisma.activity.create({
      data: {
        type: input.type,
        message: input.message,
        recipientId: input.recipientId ?? null,
        actorId: input.actorId ?? null,
        data: input.data,
      },
    });
    const payload = {
      id: a.id,
      type: a.type,
      message: a.message,
      actorId: a.actorId,
      data: a.data,
      createdAt: a.createdAt,
      read: false,
    };
    if (a.recipientId) emitToUser(a.recipientId, "activity:new", payload);
    else getIO()?.emit("activity:new", payload);
    // Dashboard admin hanya menerima ringkasan tanpa data sensitif.
    getIO()?.to(rooms.dashboard).emit("dashboard:update", {
      kind: "activity",
      activity: { id: a.id, type: a.type, message: a.message, createdAt: a.createdAt },
    });
    return a;
  } catch (err) {
    logger.error({ err: (err as Error).message }, "recordActivity gagal");
    return null;
  }
}
