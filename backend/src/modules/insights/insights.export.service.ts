import { prisma } from "../../config/prisma";
import { dateRangeFilter, isoDateOnly, mimeToMediaKind } from "../../helpers/queryHelpers";
import { toCsv } from "../../utils/csv";
import type { ExportScope, InsightsExportBody } from "../../validators/insights.schemas";

export interface InsightsExportResult {
  filename: string;
  contentType: string;
  body: string;
  counts: Record<string, number>;
  scope: ExportScope;
  format: InsightsExportBody["format"];
}

const MAX_ROWS = 5_000;

const CSV_COLUMNS: Record<Exclude<ExportScope, "all">, string[]> = {
  media: ["id", "conversationId", "conversationName", "messageId", "fileName", "mimeType", "mediaKind", "size", "width", "height", "durationMs", "createdAt"],
  notifications: ["id", "type", "title", "body", "readAt", "createdAt", "data"],
  activity: ["id", "type", "message", "actorId", "recipientId", "readAt", "createdAt", "data"],
  conversations: ["id", "type", "name", "role", "archived", "pinned", "members", "messages", "joinedAt", "lastMessageAt"],
};

function csvDocument(scope: Exclude<ExportScope, "all">, rows: Record<string, unknown>[]): string {
  if (rows.length > 0) return toCsv(rows);
  return CSV_COLUMNS[scope].join(",");
}

async function collectMedia(userId: string, dateWhere?: { gte?: Date; lte?: Date }) {
  const rows = await prisma.messageAttachment.findMany({
    where: {
      message: {
        deletedAt: null,
        conversation: {
          deletedAt: null,
          members: { some: { userId, leftAt: null } },
        },
      },
      ...(dateWhere ? { createdAt: dateWhere } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: MAX_ROWS,
    select: {
      id: true,
      fileName: true,
      mimeType: true,
      size: true,
      width: true,
      height: true,
      durationMs: true,
      createdAt: true,
      message: {
        select: {
          id: true,
          conversation: { select: { id: true, name: true, type: true } },
        },
      },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    conversationId: row.message.conversation.id,
    conversationName: row.message.conversation.name ?? (row.message.conversation.type === "DIRECT" ? "Direct chat" : "Group chat"),
    messageId: row.message.id,
    fileName: row.fileName,
    mimeType: row.mimeType,
    mediaKind: mimeToMediaKind(row.mimeType),
    size: row.size,
    width: row.width,
    height: row.height,
    durationMs: row.durationMs,
    createdAt: row.createdAt.toISOString(),
  }));
}

async function collectNotifications(userId: string, dateWhere?: { gte?: Date; lte?: Date }) {
  const rows = await prisma.notification.findMany({
    where: { userId, deletedAt: null, ...(dateWhere ? { createdAt: dateWhere } : {}) },
    orderBy: { createdAt: "desc" },
    take: MAX_ROWS,
    select: { id: true, type: true, title: true, body: true, readAt: true, createdAt: true, data: true },
  });
  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body ?? "",
    readAt: row.readAt ? row.readAt.toISOString() : "",
    createdAt: row.createdAt.toISOString(),
    data: row.data === null || row.data === undefined ? "" : JSON.stringify(row.data),
  }));
}

async function collectActivity(userId: string, dateWhere?: { gte?: Date; lte?: Date }) {
  const rows = await prisma.activity.findMany({
    where: {
      ...(dateWhere ? { createdAt: dateWhere } : {}),
      OR: [{ recipientId: userId }, { recipientId: null }],
    },
    orderBy: { createdAt: "desc" },
    take: MAX_ROWS,
    select: {
      id: true,
      type: true,
      message: true,
      actorId: true,
      recipientId: true,
      createdAt: true,
      data: true,
      reads: { where: { userId }, select: { readAt: true } },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    message: row.message,
    actorId: row.actorId ?? "",
    recipientId: row.recipientId ?? "",
    readAt: row.reads[0]?.readAt ? row.reads[0].readAt.toISOString() : "",
    createdAt: row.createdAt.toISOString(),
    data: row.data === null || row.data === undefined ? "" : JSON.stringify(row.data),
  }));
}

async function collectConversations(userId: string) {
  const rows = await prisma.conversationMember.findMany({
    where: { userId, leftAt: null, conversation: { deletedAt: null } },
    orderBy: { joinedAt: "desc" },
    take: MAX_ROWS,
    select: {
      role: true,
      archived: true,
      pinnedAt: true,
      joinedAt: true,
      conversation: {
        select: {
          id: true,
          type: true,
          name: true,
          lastMessageAt: true,
          _count: { select: { members: { where: { leftAt: null } }, messages: true } },
        },
      },
    },
  });
  return rows.map((row) => ({
    id: row.conversation.id,
    type: row.conversation.type,
    name: row.conversation.name ?? (row.conversation.type === "DIRECT" ? "Direct chat" : "Group chat"),
    role: row.role,
    archived: row.archived,
    pinned: Boolean(row.pinnedAt),
    members: row.conversation._count.members,
    messages: row.conversation._count.messages,
    joinedAt: row.joinedAt.toISOString(),
    lastMessageAt: row.conversation.lastMessageAt.toISOString(),
  }));
}

/**
 * Bangun ekspor data workspace milik pengguna (hanya data yang dapat diakses user tsb).
 * JSON mendukung semua cakupan; CSV memerlukan satu cakupan (divalidasi di skema).
 */
export async function buildInsightsExport(userId: string, input: InsightsExportBody): Promise<InsightsExportResult> {
  const scope = input.scope;
  const dateWhere = dateRangeFilter(input.from, input.to);
  const includeMedia = scope === "all" || scope === "media";
  const includeNotifications = scope === "all" || scope === "notifications";
  const includeActivity = scope === "all" || scope === "activity";
  const includeConversations = scope === "all" || scope === "conversations";

  const [media, notifications, activity, conversations] = await Promise.all([
    includeMedia ? collectMedia(userId, dateWhere) : Promise.resolve([]),
    includeNotifications ? collectNotifications(userId, dateWhere) : Promise.resolve([]),
    includeActivity ? collectActivity(userId, dateWhere) : Promise.resolve([]),
    includeConversations ? collectConversations(userId) : Promise.resolve([]),
  ]);

  const counts: Record<string, number> = {
    media: media.length,
    notifications: notifications.length,
    activity: activity.length,
    conversations: conversations.length,
  };
  const stamp = isoDateOnly(new Date());
  const filename = `realtime-insights-${scope}-${stamp}.${input.format}`;

  if (input.format === "csv") {
    const csvScope = scope as Exclude<ExportScope, "all">;
    const rowsByScope: Record<Exclude<ExportScope, "all">, Record<string, unknown>[]> = {
      media: media as unknown as Record<string, unknown>[],
      notifications: notifications as unknown as Record<string, unknown>[],
      activity: activity as unknown as Record<string, unknown>[],
      conversations: conversations as unknown as Record<string, unknown>[],
    };
    return {
      filename,
      contentType: "text/csv; charset=utf-8",
      body: csvDocument(csvScope, rowsByScope[csvScope] ?? []),
      counts,
      scope,
      format: "csv",
    };
  }

  const document = {
    exportedAt: new Date().toISOString(),
    formatVersion: 2,
    scope,
    range: {
      from: input.from ? input.from.toISOString() : null,
      to: input.to ? input.to.toISOString() : null,
    },
    counts,
    data: {
      ...(includeMedia ? { media } : {}),
      ...(includeNotifications ? { notifications } : {}),
      ...(includeActivity ? { activity } : {}),
      ...(includeConversations ? { conversations } : {}),
    },
  };

  return {
    filename,
    contentType: "application/json; charset=utf-8",
    body: JSON.stringify(document, null, 2),
    counts,
    scope,
    format: "json",
  };
}


