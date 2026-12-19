import { z } from "zod";

/** Enum tipe sumber yang dapat dicari oleh /insights/search. */
export const SEARCH_SOURCE_TYPES = ["users", "contacts", "conversations", "messages", "notifications"] as const;
export type SearchSourceType = (typeof SEARCH_SOURCE_TYPES)[number];

export const SEARCH_SORT_MODES = ["relevance", "recent", "oldest"] as const;
export type SearchSortMode = (typeof SEARCH_SORT_MODES)[number];

export const MEDIA_SORT_MODES = ["recent", "oldest", "largest", "smallest"] as const;
export type MediaSortMode = (typeof MEDIA_SORT_MODES)[number];

export const MEDIA_FILTER_KINDS = ["all", "image", "video", "audio", "document"] as const;
export type MediaFilterKind = (typeof MEDIA_FILTER_KINDS)[number];

export const EXPORT_FORMATS = ["json", "csv"] as const;
export const EXPORT_SCOPES = ["all", "media", "notifications", "activity", "conversations"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];
export type ExportScope = (typeof EXPORT_SCOPES)[number];

const MAX_RANGE_DAYS = 366;
const validDateString = (value: string) => !Number.isNaN(Date.parse(value));

/**
 * Batas tanggal query: string ISO / YYYY-MM-DD. Untuk batas atas, tanggal polos
 * dianggap akhir hari UTC (inklusif).
 */
const dateBound = (endOfDay: boolean) =>
  z
    .string()
    .trim()
    .min(4)
    .max(40)
    .refine(validDateString, "Tanggal tidak valid")
    .transform((value) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) && endOfDay ? `${value}T23:59:59.999Z` : value));

const searchTypesParam = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((raw, ctx) => {
    if (raw === undefined) return [...SEARCH_SOURCE_TYPES] as SearchSourceType[];
    const rawList = Array.isArray(raw) ? raw : [raw];
    const parts = rawList
      .flatMap((entry) => String(entry).split(","))
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean);
    if (parts.length === 0) return [...SEARCH_SOURCE_TYPES] as SearchSourceType[];
    const expanded = parts.includes("all") ? [...SEARCH_SOURCE_TYPES] : parts;
    const invalid = expanded.filter((part): part is string => !(SEARCH_SOURCE_TYPES as readonly string[]).includes(part));
    if (invalid.length > 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Tipe pencarian tidak dikenal: ${[...new Set(invalid)].join(", ")}` });
      return z.NEVER;
    }
    const wanted = new Set(expanded);
    return SEARCH_SOURCE_TYPES.filter((type) => wanted.has(type));
  });

const strictBooleanParam = z
  .enum(["true", "false", "1", "0"])
  .optional()
  .transform((value) => (value === undefined ? undefined : value === "true" || value === "1"));

const safeIdParam = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[A-Za-z0-9_-]+$/, "ID tidak valid");

const rangeWithinLimit = (data: { from?: Date; to?: Date }, ctx: z.RefinementCtx) => {
  if (data.from && data.to) {
    if (data.from.getTime() > data.to.getTime()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["to"], message: "'to' tidak boleh lebih awal dari 'from'" });
      return;
    }
    if (data.to.getTime() - data.from.getTime() > MAX_RANGE_DAYS * 86_400_000) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["from"], message: `Rentang tanggal maksimal ${MAX_RANGE_DAYS} hari` });
    }
  }
};

export const insightsSearchQuerySchema = z
  .object({
    q: z.string().trim().min(1, "Kata kunci wajib diisi").max(120, "Kata kunci terlalu panjang"),
    types: searchTypesParam,
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
    sort: z.enum(SEARCH_SORT_MODES).default("relevance"),
    from: dateBound(false).optional(),
    to: dateBound(true).optional(),
    unread: strictBooleanParam,
    conversationId: safeIdParam.optional(),
  })
  .strict()
  .superRefine(rangeWithinLimit);

export const insightsMediaQuerySchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    kind: z.enum(MEDIA_FILTER_KINDS).default("all"),
    mime: z
      .string()
      .trim()
      .max(100)
      .regex(/^[A-Za-z0-9.+-]+\/[A-Za-z0-9.+-]+$/, "Format MIME tidak valid")
      .optional(),
    minSize: z.coerce.number().int().min(0).max(100_000_000).optional(),
    maxSize: z.coerce.number().int().min(0).max(100_000_000).optional(),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(60).default(24),
    sort: z.enum(MEDIA_SORT_MODES).default("recent"),
    from: dateBound(false).optional(),
    to: dateBound(true).optional(),
    conversationId: safeIdParam.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    rangeWithinLimit(data, ctx);
    if (data.minSize !== undefined && data.maxSize !== undefined && data.minSize > data.maxSize) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["maxSize"], message: "maxSize harus >= minSize" });
    }
  });

export const insightsOverviewQuerySchema = z
  .object({
    days: z.coerce.number().int().min(1).max(90).default(7),
  })
  .strict();

export const insightsExportBodySchema = z
  .object({
    format: z.enum(EXPORT_FORMATS).default("json"),
    scope: z.enum(EXPORT_SCOPES).default("all"),
    from: dateBound(false).optional(),
    to: dateBound(true).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    rangeWithinLimit(data, ctx);
    if (data.format === "csv" && data.scope === "all") {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["scope"], message: "Ekspor CSV memerlukan satu cakupan (media/notifications/activity/conversations)" });
    }
  });

export type InsightsSearchQuery = z.infer<typeof insightsSearchQuerySchema>;
export type InsightsMediaQuery = z.infer<typeof insightsMediaQuerySchema>;
export type InsightsOverviewQuery = z.infer<typeof insightsOverviewQuerySchema>;
export type InsightsExportBody = z.infer<typeof insightsExportBodySchema>;
