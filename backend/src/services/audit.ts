import type { Request } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { logger } from "../config/logger";

interface AuditInput {
  actorId?: string | null;
  action: string; // mis. "user.suspend"
  entity: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
  req?: Request;
}

/** Audit log tidak boleh menggagalkan operasi utama: error hanya dicatat. */
export async function audit({ actorId, action, entity, entityId, metadata, req }: AuditInput) {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: actorId ?? req?.user?.id ?? null,
        action,
        entity,
        entityId: entityId ?? null,
        metadata,
        ip: req?.ip,
        userAgent: req?.headers["user-agent"]?.slice(0, 255),
      },
    });
  } catch (err) {
    logger.error({ err: (err as Error).message, action }, "audit log gagal ditulis");
  }
}
