/** Helper parsing query/filter bersama untuk endpoint daftar & statistik baru. */

export const MEDIA_KINDS = ["image", "video", "audio", "document"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export interface PageMetaResult {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

/** Klasifikasi MIME menjadi jenis media yang stabil untuk filter dan agregasi. */
export function mimeToMediaKind(mimeType: string | null | undefined): MediaKind {
  const mime = (mimeType ?? "").toLowerCase().split(";")[0].trim();
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  return "document";
}

/**
 * Terima parameter CSV ("a,b") atau array query berulang; buang nilai tak dikenal.
 * Mengembalikan daftar unik dan terurut sesuai urutan `allowed`.
 */
export function parseCsvEnum<T extends string>(input: unknown, allowed: readonly T[]): T[] {
  if (input === undefined || input === null) return [];
  const rawValues = Array.isArray(input) ? input : [input];
  const parts = rawValues
    .flatMap((value) => String(value).split(","))
    .map((value) => value.trim())
    .filter(Boolean);
  const wanted = new Set(parts);
  return allowed.filter((item) => wanted.has(item));
}

/** Parser boolean query yang ketat: hanya true/false/1/0 yang dikenali. */
export function parseBooleanFlag(input: unknown): boolean | undefined {
  if (typeof input === "boolean") return input;
  if (input === 1 || input === "1" || input === "true") return true;
  if (input === 0 || input === "0" || input === "false") return false;
  return undefined;
}

/** Batasi angka integer ke rentang [min, max]; nilai tidak valid → fallback. */
export function clampInt(input: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof input === "number" ? input : typeof input === "string" && input.trim() !== "" ? Number(input) : NaN;
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

/**
 * Konversi batas tanggal. String tanggal polos (YYYY-MM-DD) pada batas atas
 * diperlakukan sebagai akhir hari UTC agar inklusif.
 */
export function parseDateBoundary(input: unknown, endOfDay = false): Date | undefined {
  if (input instanceof Date) return Number.isNaN(input.getTime()) ? undefined : input;
  if (typeof input !== "string") return undefined;
  const value = input.trim();
  if (!value) return undefined;
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value) && endOfDay ? `${value}T23:59:59.999Z` : value;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function buildPageMeta(total: number, page: number, pageSize: number): PageMetaResult {
  const safeTotal = Math.max(0, Math.trunc(total));
  const safePageSize = Math.max(1, Math.trunc(pageSize));
  const safePage = Math.max(1, Math.trunc(page));
  const totalPages = Math.max(1, Math.ceil(safeTotal / safePageSize));
  return {
    page: safePage,
    pageSize: safePageSize,
    total: safeTotal,
    totalPages,
    hasMore: safePage < totalPages,
  };
}

/** Rentang tanggal inklusif yang aman untuk Prisma (`createdAt: { gte, lte }`). */
export function dateRangeFilter(from?: Date, to?: Date): { gte?: Date; lte?: Date } | undefined {
  if (!from && !to) return undefined;
  return {
    ...(from ? { gte: from } : {}),
    ...(to ? { lte: to } : {}),
  };
}

/** Format tanggal aman untuk nama berkas (YYYY-MM-DD). */
export function isoDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}
