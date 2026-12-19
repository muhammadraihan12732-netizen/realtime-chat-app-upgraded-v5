import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { fuzzyScore, makeSnippet, normalizeSearchText, tokenizeSearchQuery, type WeightedSearchField } from "../../helpers/fuzzySearch";
import { buildPageMeta, dateRangeFilter, mimeToMediaKind, type MediaKind, type PageMetaResult } from "../../helpers/queryHelpers";
import { miniUserSelect, presentMini } from "../../services/present";
import { cachedInsight } from "../../services/insightsCache";
import { insightsQueue } from "../../services/eventQueue";
import { sanitizePlainText } from "../../utils/sanitize";
import {
  SEARCH_SOURCE_TYPES,
  type InsightsMediaQuery,
  type InsightsOverviewQuery,
  type InsightsSearchQuery,
  type SearchSourceType,
} from "../../validators/insights.schemas";

export type SearchItemType = "user" | "contact" | "conversation" | "message" | "notification";

export interface UnifiedSearchItem {
  type: SearchItemType;
  id: string;
  title: string;
  subtitle: string;
  snippet: string;
  score: number;
  createdAt: string;
  matchedFields: string[];
  meta: Record<string, string | number | boolean | null>;
}

export interface UnifiedSearchMeta extends PageMetaResult {
  sort: InsightsSearchQuery["sort"];
  types: SearchSourceType[];
  tookMs: number;
  candidateCount: number;
  bounded: true;
  cacheHit?: boolean;
}

export interface UnifiedSearchResult {
  items: UnifiedSearchItem[];
  meta: UnifiedSearchMeta;
}

export interface MediaCatalogItem {
  id: string;
  key: string;
  fileName: string;
  mimeType: string;
  mediaKind: MediaKind;
  size: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  createdAt: string;
  conversation: { id: string; name: string; type: "DIRECT" | "GROUP" };
  messageId: string;
  sender: { id: string; username: string; displayName: string; avatarUrl: string | null } | null;
  downloadPath: string;
}

export interface MediaKindSummary {
  files: number;
  bytes: number;
}

export interface MediaCatalogSummary {
  totalFiles: number;
  totalBytes: number;
  byKind: Record<MediaKind, MediaKindSummary>;
}

export interface MediaCatalogResult {
  items: MediaCatalogItem[];
  meta: PageMetaResult & { sort: InsightsMediaQuery["sort"]; filters: { kind: InsightsMediaQuery["kind"]; mime: string | null; q: string | null } };
  summary: MediaCatalogSummary & { cacheHit?: boolean };
}

export interface InsightsOverview {
  generatedAt: string;
  period: { days: number; from: string; to: string };
  counts: {
    contacts: number;
    conversations: number;
    directConversations: number;
    groupConversations: number;
    unreadNotifications: number;
    notificationsInPeriod: number;
    messagesSentInPeriod: number;
    mediaFiles: number;
    mediaBytes: number;
    activeTrackingSessions: number;
  };
  mediaByKind: Record<MediaKind, MediaKindSummary>;
}

const SEARCH_TTL_MS = 15_000;
const MEDIA_TTL_MS = 20_000;
const OVERVIEW_TTL_MS = 30_000;
const MAX_CANDIDATES_PER_SOURCE = 50;

const TYPE_TO_ITEM: Record<SearchSourceType, SearchItemType> = {
  users: "user",
  contacts: "contact",
  conversations: "conversation",
  messages: "message",
  notifications: "notification",
};

function stableParamsHash(input: unknown): string {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex").slice(0, 20);
}

function contains(term: string): Prisma.StringFilter {
  return { contains: term, mode: "insensitive" };
}

function pickScoredItem(
  base: Omit<UnifiedSearchItem, "score" | "matchedFields">,
  query: string,
  fields: WeightedSearchField[]
): UnifiedSearchItem | null {
  const fuzzy = fuzzyScore(query, fields);
  if (fuzzy.matchedTerms === 0 || fuzzy.score <= 0) return null;
  return { ...base, score: fuzzy.score, matchedFields: fuzzy.matchedFields };
}

function sortSearchItems(items: UnifiedSearchItem[], sort: InsightsSearchQuery["sort"]): UnifiedSearchItem[] {
  const copy = [...items];
  if (sort === "recent") return copy.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id));
  if (sort === "oldest") return copy.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));
  return copy.sort((a, b) => b.score - a.score || Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id));
}

/**
 * Pencarian terpadu lintas pengguna, kontak, percakapan, pesan, dan notifikasi.
 * Semua query dibatasi pada data yang boleh dilihat oleh `userId`; kandidat per sumber
 * dibatasi (bounded) lalu diberi skor fuzzy multi-bidang di memori.
 */
export async function unifiedSearch(userId: string, params: InsightsSearchQuery): Promise<{ data: UnifiedSearchResult; cacheHit: boolean }> {
  const cleanQuery = sanitizePlainText(params.q, 120);
  const selectedTypes = (params.types && params.types.length > 0 ? params.types : [...SEARCH_SOURCE_TYPES]) as SearchSourceType[];
  const sortedTypes = SEARCH_SOURCE_TYPES.filter((type) => selectedTypes.includes(type));
  const cacheKey = `insights:search:${userId}:${stableParamsHash({
    q: normalizeSearchText(cleanQuery),
    types: sortedTypes,
    page: params.page,
    pageSize: params.pageSize,
    sort: params.sort,
    from: params.from?.toISOString() ?? null,
    to: params.to?.toISOString() ?? null,
    unread: params.unread ?? null,
    conversationId: params.conversationId ?? null,
  })}`;

  const loader = async (): Promise<UnifiedSearchResult> => {
    const started = performance.now();
    const terms = tokenizeSearchQuery(cleanQuery);
    const include = new Set<SearchSourceType>(sortedTypes);
    const dateWhere = dateRangeFilter(params.from, params.to);
    const emptyMeta = (): UnifiedSearchMeta => ({
      ...buildPageMeta(0, params.page, params.pageSize),
      sort: params.sort,
      types: sortedTypes,
      tookMs: Math.round(performance.now() - started),
      candidateCount: 0,
      bounded: true,
    });

    if (terms.length === 0) return { items: [], meta: emptyMeta() };

    // ── Penyaringan blokir (hanya bila sumber pengguna/kontak dipilih) ──
    const hidden = new Set<string>([userId]);
    if (include.has("users") || include.has("contacts")) {
      const blocks = await prisma.userBlock.findMany({
        where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
        select: { blockerId: true, blockedId: true },
      });
      for (const block of blocks) {
        hidden.add(block.blockerId);
        hidden.add(block.blockedId);
      }
    }

    const loadUsers = async () => {
      if (!include.has("users")) return [];
      const where: Prisma.UserWhereInput = {
        status: "ACTIVE",
        id: { notIn: [...hidden] },
        ...(dateWhere ? { createdAt: dateWhere } : {}),
        AND: terms.slice(0, 4).map((term) => ({
          OR: [
            { username: contains(term) },
            { profile: { is: { displayName: contains(term) } } },
            { profile: { is: { bio: contains(term) } } },
          ],
        })),
      };
      return prisma.user.findMany({
        where,
        select: {
          ...miniUserSelect,
          createdAt: true,
          profile: { select: { displayName: true, avatarKey: true, bio: true } },
        },
        orderBy: { username: "asc" },
        take: MAX_CANDIDATES_PER_SOURCE,
      });
    };

    const loadContacts = async () => {
      if (!include.has("contacts")) return [];
      const where: Prisma.ContactWhereInput = {
        ownerId: userId,
        contactId: { notIn: [...hidden] },
        ...(dateWhere ? { createdAt: dateWhere } : {}),
        contact: {
          is: {
            status: "ACTIVE",
            AND: terms.slice(0, 4).map((term) => ({
              OR: [{ username: contains(term) }, { profile: { is: { displayName: contains(term) } } }],
            })),
          },
        },
      };
      return prisma.contact.findMany({
        where,
        select: {
          createdAt: true,
          contact: { select: { ...miniUserSelect, createdAt: true } },
        },
        orderBy: { createdAt: "desc" },
        take: MAX_CANDIDATES_PER_SOURCE,
      });
    };

    const loadConversations = async () => {
      if (!include.has("conversations")) return [];
      const where: Prisma.ConversationWhereInput = {
        deletedAt: null,
        members: { some: { userId, leftAt: null } },
        ...(params.conversationId ? { id: params.conversationId } : {}),
        ...(dateWhere ? { lastMessageAt: dateWhere } : {}),
        AND: terms.slice(0, 4).map((term) => ({
          OR: [{ name: contains(term) }, { description: contains(term) }],
        })),
      };
      return prisma.conversation.findMany({
        where,
        select: {
          id: true,
          type: true,
          name: true,
          description: true,
          lastMessageAt: true,
          createdAt: true,
          _count: { select: { members: { where: { leftAt: null } } } },
        },
        orderBy: { lastMessageAt: "desc" },
        take: MAX_CANDIDATES_PER_SOURCE,
      });
    };

    const loadMessages = async () => {
      if (!include.has("messages")) return [];
      const where: Prisma.MessageWhereInput = {
        deletedAt: null,
        conversation: {
          deletedAt: null,
          members: { some: { userId, leftAt: null } },
          ...(params.conversationId ? { id: params.conversationId } : {}),
        },
        ...(dateWhere ? { createdAt: dateWhere } : {}),
        AND: terms.slice(0, 4).map((term) => ({
          OR: [
            { content: contains(term) },
            { conversation: { is: { name: contains(term) } } },
            {
              sender: {
                is: {
                  OR: [{ username: contains(term) }, { profile: { is: { displayName: contains(term) } } }],
                },
              },
            },
          ],
        })),
      };
      return prisma.message.findMany({
        where,
        select: {
          id: true,
          conversationId: true,
          type: true,
          content: true,
          createdAt: true,
          editedAt: true,
          sender: { select: miniUserSelect },
          conversation: { select: { id: true, name: true, type: true } },
        },
        orderBy: { createdAt: "desc" },
        take: MAX_CANDIDATES_PER_SOURCE,
      });
    };

    const loadNotifications = async () => {
      if (!include.has("notifications")) return [];
      const where: Prisma.NotificationWhereInput = {
        userId,
        deletedAt: null,
        ...(params.unread !== undefined ? { readAt: params.unread ? null : { not: null } } : {}),
        ...(dateWhere ? { createdAt: dateWhere } : {}),
        AND: terms.slice(0, 4).map((term) => ({
          OR: [{ title: contains(term) }, { body: contains(term) }],
        })),
      };
      return prisma.notification.findMany({
        where,
        select: { id: true, type: true, title: true, body: true, readAt: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: MAX_CANDIDATES_PER_SOURCE,
      });
    };

    const [users, contacts, conversations, messages, notifications] = await Promise.all([
      loadUsers(),
      loadContacts(),
      loadConversations(),
      loadMessages(),
      loadNotifications(),
    ]);

    const items: UnifiedSearchItem[] = [];

    for (const user of users) {
      const mini = presentMini(user);
      const displayName = mini?.displayName ?? user.username;
      const item = pickScoredItem(
        {
          type: elementType("users"),
          id: user.id,
          title: displayName,
          subtitle: `@${user.username}`,
          snippet: makeSnippet(user.profile?.bio ?? `@${user.username}`, cleanQuery),
          createdAt: user.createdAt.toISOString(),
          meta: { username: user.username, avatarUrl: mini?.avatarUrl ?? null, source: "users" },
        },
        cleanQuery,
        [
          { name: "username", value: user.username, weight: 1.1 },
          { name: "displayName", value: displayName, weight: 1.2 },
          { name: "bio", value: user.profile?.bio, weight: 0.6 },
        ]
      );
      if (item) items.push(item);
    }

    for (const row of contacts) {
      const mini = presentMini(row.contact);
      const displayName = mini?.displayName ?? row.contact.username;
      const item = pickScoredItem(
        {
          type: elementType("contacts"),
          id: row.contact.id,
          title: displayName,
          subtitle: `@${row.contact.username}`,
          snippet: `Kontak sejak ${row.createdAt.toISOString().slice(0, 10)}`,
          createdAt: row.createdAt.toISOString(),
          meta: { username: row.contact.username, avatarUrl: mini?.avatarUrl ?? null, source: "contacts" },
        },
        cleanQuery,
        [
          { name: "username", value: row.contact.username, weight: 1.05 },
          { name: "displayName", value: displayName, weight: 1.2 },
        ]
      );
      if (item) items.push(item);
    }

    for (const conversation of conversations) {
      const displayName = conversation.name ?? (conversation.type === "DIRECT" ? "Direct chat" : "Group chat");
      const item = pickScoredItem(
        {
          type: elementType("conversations"),
          id: conversation.id,
          title: displayName,
          subtitle: `${conversation.type === "GROUP" ? "Grup" : "Direct"} · ${conversation._count.members} anggota`,
          snippet: makeSnippet(conversation.description ?? `${displayName} · ${conversation._count.members} anggota`, cleanQuery),
          createdAt: (conversation.lastMessageAt ?? conversation.createdAt).toISOString(),
          meta: {
            conversationType: conversation.type,
            memberCount: conversation._count.members,
            lastMessageAt: conversation.lastMessageAt ? conversation.lastMessageAt.toISOString() : null,
            source: "conversations",
          },
        },
        cleanQuery,
        [
          { name: "name", value: conversation.name, weight: 1.25 },
          { name: "description", value: conversation.description, weight: 0.8 },
        ]
      );
      if (item) items.push(item);
    }

    for (const message of messages) {
      const senderMini = presentMini(message.sender);
      const senderName = senderMini?.displayName ?? "Pengguna dihapus";
      const conversationName = message.conversation.name ?? (message.conversation.type === "DIRECT" ? "Direct chat" : "Group chat");
      const item = pickScoredItem(
        {
          type: elementType("messages"),
          id: message.id,
          title: conversationName,
          subtitle: senderName,
          snippet: makeSnippet(message.content ?? "", cleanQuery, 72, 190),
          createdAt: message.createdAt.toISOString(),
          meta: {
            conversationId: message.conversationId,
            conversationType: message.conversation.type,
            messageType: message.type,
            senderId: message.sender?.id ?? null,
            senderName,
            edited: Boolean(message.editedAt),
            source: "messages",
          },
        },
        cleanQuery,
        [
          { name: "content", value: message.content, weight: 1.25 },
          { name: "conversation", value: message.conversation.name, weight: 0.55 },
          { name: "sender", value: senderName, weight: 0.45 },
        ]
      );
      if (item) items.push(item);
    }

    for (const notification of notifications) {
      const item = pickScoredItem(
        {
          type: elementType("notifications"),
          id: notification.id,
          title: notification.title,
          subtitle: `${notification.readAt ? "Sudah dibaca" : "Belum dibaca"} · ${notification.type}`,
          snippet: makeSnippet(notification.body ?? notification.title, cleanQuery),
          createdAt: notification.createdAt.toISOString(),
          meta: {
            read: Boolean(notification.readAt),
            notificationType: notification.type,
            source: "notifications",
          },
        },
        cleanQuery,
        [
          { name: "title", value: notification.title, weight: 1.2 },
          { name: "body", value: notification.body, weight: 0.85 },
        ]
      );
      if (item) items.push(item);
    }

    const sorted = sortSearchItems(items, params.sort);
    const page = buildPageMeta(sorted.length, params.page, params.pageSize);
    const start = (page.page - 1) * page.pageSize;
    const pageItems = sorted.slice(start, start + page.pageSize);

    return {
      items: pageItems,
      meta: {
        ...page,
        sort: params.sort,
        types: sortedTypes,
        tookMs: Math.round(performance.now() - started),
        candidateCount: sorted.length,
        bounded: true,
      },
    };
  };

  const cached = await cachedInsight(cacheKey, SEARCH_TTL_MS, loader);
  const data: UnifiedSearchResult = { ...cached.value, meta: { ...cached.value.meta, cacheHit: cached.hit } };

  insightsQueue.publish("insights.search", {
    resultCount: data.items.length,
    total: data.meta.total,
    sourceCount: data.meta.types.length,
    tookMs: data.meta.tookMs,
    cacheHit: cached.hit,
  });

  return { data, cacheHit: cached.hit };
}

/** Mapping tipe sumber (plural) → tipe item (tunggal). */
export function elementType(source: SearchSourceType): SearchItemType {
  return TYPE_TO_ITEM[source];
}

function summarizeMimeGroups(rows: Array<{ mimeType: string; count: number; bytes: number }>): MediaCatalogSummary {
  const byKind: Record<MediaKind, MediaKindSummary> = {
    image: { files: 0, bytes: 0 },
    video: { files: 0, bytes: 0 },
    audio: { files: 0, bytes: 0 },
    document: { files: 0, bytes: 0 },
  };
  let totalFiles = 0;
  let totalBytes = 0;
  for (const row of rows) {
    const kind = mimeToMediaKind(row.mimeType);
    byKind[kind].files += row.count;
    byKind[kind].bytes += row.bytes;
    totalFiles += row.count;
    totalBytes += row.bytes;
  }
  return { totalFiles, totalBytes, byKind };
}

/**
 * Katalog metadata media dari seluruh percakapan yang dapat diakses pengguna,
 * dengan filter jenis/MIME/ukuran/tanggal/kata kunci, pengurutan, pagination,
 * dan ringkasan agregat per jenis.
 */
export async function listMediaCatalog(
  userId: string,
  params: InsightsMediaQuery
): Promise<{ data: MediaCatalogResult; cacheHit: boolean }> {
  const cleanQuery = params.q ? sanitizePlainText(params.q, 100) : "";
  const cacheKey = `insights:media:${userId}:${stableParamsHash({
    q: normalizeSearchText(cleanQuery),
    kind: params.kind,
    mime: params.mime?.toLowerCase() ?? null,
    minSize: params.minSize ?? null,
    maxSize: params.maxSize ?? null,
    page: params.page,
    pageSize: params.pageSize,
    sort: params.sort,
    from: params.from?.toISOString() ?? null,
    to: params.to?.toISOString() ?? null,
    conversationId: params.conversationId ?? null,
  })}`;

  const loader = async (): Promise<MediaCatalogResult> => {
    const accessibleConversation: Prisma.ConversationWhereInput = {
      deletedAt: null,
      members: { some: { userId, leftAt: null } },
      ...(params.conversationId ? { id: params.conversationId } : {}),
    };
    const accessibleAttachment: Prisma.MessageAttachmentWhereInput = {
      message: { deletedAt: null, conversation: accessibleConversation },
    };

    const where: Prisma.MessageAttachmentWhereInput = { ...accessibleAttachment };
    if (cleanQuery) where.fileName = contains(cleanQuery);
    if (params.mime) {
      where.mimeType = { equals: params.mime, mode: "insensitive" };
    } else if (params.kind === "image" || params.kind === "video" || params.kind === "audio") {
      where.mimeType = { startsWith: `${params.kind}/`, mode: "insensitive" };
    } else if (params.kind === "document") {
      where.NOT = {
        OR: [
          { mimeType: { startsWith: "image/", mode: "insensitive" } },
          { mimeType: { startsWith: "video/", mode: "insensitive" } },
          { mimeType: { startsWith: "audio/", mode: "insensitive" } },
        ],
      };
    }
    if (params.minSize !== undefined || params.maxSize !== undefined) {
      where.size = {
        ...(params.minSize !== undefined ? { gte: params.minSize } : {}),
        ...(params.maxSize !== undefined ? { lte: params.maxSize } : {}),
      };
    }
    const dateWhere = dateRangeFilter(params.from, params.to);
    if (dateWhere) where.createdAt = dateWhere;

    const orderBy: Prisma.MessageAttachmentOrderByWithRelationInput =
      params.sort === "oldest"
        ? { createdAt: "asc" }
        : params.sort === "largest"
          ? { size: "desc" }
          : params.sort === "smallest"
            ? { size: "asc" }
            : { createdAt: "desc" };

    const skip = (params.page - 1) * params.pageSize;
    const [total, rows] = await prisma.$transaction([
      prisma.messageAttachment.count({ where }),
      prisma.messageAttachment.findMany({
        where,
        orderBy: [{ ...orderBy }, { id: "desc" }],
        skip,
        take: params.pageSize,
        select: {
          id: true,
          key: true,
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
              sender: { select: miniUserSelect },
              conversation: { select: { id: true, name: true, type: true } },
            },
          },
        },
      }),
    ]);
    const mimeGroups = await prisma.messageAttachment.groupBy({
      by: ["mimeType"],
      where: accessibleAttachment,
      orderBy: { mimeType: "asc" },
      _count: { _all: true },
      _sum: { size: true },
    });

    const items: MediaCatalogItem[] = rows.map((row) => ({
      id: row.id,
      key: row.key,
      fileName: row.fileName,
      mimeType: row.mimeType,
      mediaKind: mimeToMediaKind(row.mimeType),
      size: row.size,
      width: row.width,
      height: row.height,
      durationMs: row.durationMs,
      createdAt: row.createdAt.toISOString(),
      conversation: {
        id: row.message.conversation.id,
        name: row.message.conversation.name ?? (row.message.conversation.type === "DIRECT" ? "Direct chat" : "Group chat"),
        type: row.message.conversation.type,
      },
      messageId: row.message.id,
      sender: presentMini(row.message.sender),
      downloadPath: `/uploads/download?key=${encodeURIComponent(row.key)}`,
    }));

    const mimeSummaryRows = mimeGroups.map((group) => ({
      mimeType: group.mimeType,
      count: group._count._all,
      bytes: group._sum.size ?? 0,
    }));

    return {
      items,
      meta: {
        ...buildPageMeta(total, params.page, params.pageSize),
        sort: params.sort,
        filters: { kind: params.kind, mime: params.mime ?? null, q: cleanQuery || null },
      },
      summary: summarizeMimeGroups(mimeSummaryRows),
    };
  };

  const cached = await cachedInsight(cacheKey, MEDIA_TTL_MS, loader);
  const data: MediaCatalogResult = { ...cached.value, summary: { ...cached.value.summary, cacheHit: cached.hit } };
  return { data, cacheHit: cached.hit };
}

/** Ringkasan workspace pengguna untuk kartu statistik halaman Insights. */
export async function getInsightsOverview(
  userId: string,
  params: InsightsOverviewQuery
): Promise<{ data: InsightsOverview; cacheHit: boolean }> {
  const cacheKey = `insights:overview:${userId}:${params.days}`;
  const loader = async (): Promise<InsightsOverview> => {
    const to = new Date();
    const from = new Date(to.getTime() - params.days * 86_400_000);
    const accessibleConversation: Prisma.ConversationWhereInput = {
      deletedAt: null,
      members: { some: { userId, leftAt: null } },
    };
    const accessibleAttachment: Prisma.MessageAttachmentWhereInput = {
      message: { deletedAt: null, conversation: accessibleConversation },
    };

    const [
      contacts,
      conversationMemberships,
      unreadNotifications,
      notificationsInPeriod,
      messagesSentInPeriod,
      mediaFiles,
      mediaAggregate,
      mediaGroups,
      activeTrackingSessions,
    ] = await Promise.all([
      prisma.contact.count({ where: { ownerId: userId } }),
      prisma.conversationMember.findMany({
        where: { userId, leftAt: null, conversation: { deletedAt: null } },
        select: { conversation: { select: { type: true } } },
      }),
      prisma.notification.count({ where: { userId, deletedAt: null, readAt: null } }),
      prisma.notification.count({ where: { userId, deletedAt: null, createdAt: { gte: from, lte: to } } }),
      prisma.message.count({ where: { senderId: userId, deletedAt: null, createdAt: { gte: from, lte: to } } }),
      prisma.messageAttachment.count({ where: accessibleAttachment }),
      prisma.messageAttachment.aggregate({ where: accessibleAttachment, _sum: { size: true } }),
      prisma.messageAttachment.groupBy({
        by: ["mimeType"],
        where: accessibleAttachment,
        orderBy: { mimeType: "asc" },
        _count: { _all: true },
        _sum: { size: true },
      }),
      prisma.trackingSession.count({
        where: {
          status: "ACTIVE",
          OR: [{ trackedUserId: userId }, { createdById: userId }, { viewers: { some: { userId } } }],
        },
      }),
    ]);

    const directConversations = conversationMemberships.filter((row) => row.conversation.type === "DIRECT").length;
    const groupConversations = conversationMemberships.filter((row) => row.conversation.type === "GROUP").length;
    const mediaSummary = summarizeMimeGroups(
      mediaGroups.map((group) => ({
        mimeType: group.mimeType,
        count: group._count._all,
        bytes: group._sum.size ?? 0,
      }))
    );

    return {
      generatedAt: new Date().toISOString(),
      period: { days: params.days, from: from.toISOString(), to: to.toISOString() },
      counts: {
        contacts,
        conversations: conversationMemberships.length,
        directConversations,
        groupConversations,
        unreadNotifications,
        notificationsInPeriod,
        messagesSentInPeriod,
        mediaFiles,
        mediaBytes: mediaAggregate._sum.size ?? 0,
        activeTrackingSessions,
      },
      mediaByKind: mediaSummary.byKind,
    };
  };

  const cached = await cachedInsight(cacheKey, OVERVIEW_TTL_MS, loader);
  return { data: cached.value, cacheHit: cached.hit };
}
