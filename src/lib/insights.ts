/**
 * Klien modul Insights (v5).
 *
 * - Mode LIVE memakai endpoint `/api/v1/insights/*` (search, media, overview, exports, csrf).
 * - Mode DEMO memakai fixture lokal yang deterministik (tanpa request jaringan)
 *   sehingga halaman tetap bisa dijelajahi tanpa backend.
 */

import { api, apiFull, ApiRequestError, getAccessToken, refreshSession } from "./api";
import { API_URL, DEMO } from "./config";

export const SEARCH_SOURCE_TYPES = ["users", "contacts", "conversations", "messages", "notifications"] as const;
export type SearchSourceType = (typeof SEARCH_SOURCE_TYPES)[number];

export const MEDIA_KINDS = ["image", "video", "audio", "document"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export type SearchItemType = "user" | "contact" | "conversation" | "message" | "notification";
export type SearchSortMode = "relevance" | "recent" | "oldest";
export type MediaSortMode = "recent" | "oldest" | "largest" | "smallest";
export type MediaFilterKind = "all" | MediaKind;
export type ExportFormat = "json" | "csv";
export type ExportScope = "all" | "media" | "notifications" | "activity" | "conversations";

export const SEARCH_TYPE_LABELS: Record<SearchSourceType, string> = {
  users: "Pengguna",
  contacts: "Kontak",
  conversations: "Percakapan",
  messages: "Pesan",
  notifications: "Notifikasi",
};

export const MEDIA_KIND_LABELS: Record<MediaKind, string> = {
  image: "Gambar",
  video: "Video",
  audio: "Audio",
  document: "Dokumen",
};

export const EXPORT_SCOPE_LABELS: Record<ExportScope, string> = {
  all: "Semua data",
  media: "Media",
  notifications: "Notifikasi",
  activity: "Aktivitas",
  conversations: "Percakapan",
};

export const SEARCH_TYPE_TO_SOURCE: Record<SearchItemType, SearchSourceType> = {
  user: "users",
  contact: "contacts",
  conversation: "conversations",
  message: "messages",
  notification: "notifications",
};

// ─────────────────────────────────────────────────────────────────────────────
// Tipe respons API
// ─────────────────────────────────────────────────────────────────────────────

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
  mediaByKind: Record<MediaKind, { files: number; bytes: number }>;
}

export interface InsightsSearchItem {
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

export interface InsightsSearchMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
  sort: SearchSortMode;
  types: SearchSourceType[];
  tookMs: number;
  candidateCount: number;
  cacheHit?: boolean;
}

export interface InsightsSearchResponse {
  items: InsightsSearchItem[];
  meta: InsightsSearchMeta;
}

export interface InsightsMediaItem {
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
  /** Hanya ada di mode demo (data URI). Mode live memakai signed URL dari `/uploads/download`. */
  src?: string;
}

export interface MediaKindSummary {
  files: number;
  bytes: number;
}

export interface InsightsMediaSummary {
  totalFiles: number;
  totalBytes: number;
  byKind: Record<MediaKind, MediaKindSummary>;
  cacheHit?: boolean;
}

export interface InsightsMediaMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
  sort: MediaSortMode;
  filters: { kind: MediaFilterKind; mime: string | null; q: string | null };
  cacheHit?: boolean;
  tookMs?: number;
}

export interface InsightsMediaResponse {
  items: InsightsMediaItem[];
  summary: InsightsMediaSummary;
  meta: InsightsMediaMeta;
}

export interface InsightsSearchParams {
  q: string;
  types: SearchSourceType[];
  page: number;
  pageSize: number;
  sort: SearchSortMode;
  from?: string;
  to?: string;
  unread?: boolean;
  conversationId?: string;
}

export interface InsightsMediaParams {
  q?: string;
  kind: MediaFilterKind;
  mime?: string;
  minSize?: number;
  maxSize?: number;
  page: number;
  pageSize: number;
  sort: MediaSortMode;
  from?: string;
  to?: string;
  conversationId?: string;
}

export interface InsightsExportBody {
  format: ExportFormat;
  scope: ExportScope;
  from?: string;
  to?: string;
}

export interface InsightsExportResult {
  blob: Blob;
  filename: string;
  format: ExportFormat;
  scope: ExportScope;
  sizeBytes: number;
  counts?: Record<string, number>;
}

export interface InsightsCsrfResponse {
  token: string;
  header: string;
  expiresInSeconds: number;
  ttlSeconds: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// Utilitas umum
// ─────────────────────────────────────────────────────────────────────────────

export function isAbortError(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && (error as { name?: string }).name === "AbortError");
}

function createAbortError(): Error {
  const error = new Error("Permintaan dibatalkan");
  error.name = "AbortError";
  return error;
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(createAbortError());
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function isoAgo(days: number, hours = 0, minutes = 0): string {
  return new Date(Date.now() - ((days * 24 + hours) * 60 + minutes) * 60_000).toISOString();
}

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return new Intl.NumberFormat("id-ID").format(value);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const exponent = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const amount = bytes / Math.pow(1024, exponent);
  const digits = exponent === 0 ? 0 : amount >= 100 ? 0 : amount >= 10 ? 1 : 2;
  return `${amount.toLocaleString("id-ID", { maximumFractionDigits: digits })} ${units[exponent]}`;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("id-ID", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function formatDateShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}

export function formatDuration(ms: number | null): string {
  if (!ms || ms <= 0) return "—";
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  const diffMs = date.getTime() - Date.now();
  if (Number.isNaN(diffMs)) return "—";
  const abs = Math.abs(diffMs);
  const formatter = new Intl.RelativeTimeFormat("id-ID", { numeric: "auto" });
  if (abs < 60_000) return "baru saja";
  if (abs < 3_600_000) return formatter.format(Math.round(diffMs / 60_000), "minute");
  if (abs < 86_400_000) return formatter.format(Math.round(diffMs / 3_600_000), "hour");
  if (abs < 2_592_000_000) return formatter.format(Math.round(diffMs / 86_400_000), "day");
  return formatDateShort(iso);
}

export interface HighlightPart {
  text: string;
  match: boolean;
}

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Pecah teks menjadi bagian yang cocok/tidak cocok dengan query untuk di-highlight dengan aman. */
export function highlightParts(text: string, query: string): HighlightPart[] {
  const source = (text ?? "").slice(0, 600);
  if (!source) return [];
  const terms = Array.from(
    new Set(
      query
        .toLowerCase()
        .split(/\s+/)
        .map((term) => term.trim())
        .filter((term) => term.length >= 2)
    )
  ).sort((a, b) => b.length - a.length);
  if (terms.length === 0) return [{ text: source, match: false }];
  const pattern = new RegExp(`(${terms.map(escapeRegExp).join("|")})`, "gi");
  const parts: HighlightPart[] = [];
  let lastIndex = 0;
  let guard = 0;
  for (const found of source.matchAll(pattern)) {
    const index = found.index ?? 0;
    if (index > lastIndex) parts.push({ text: source.slice(lastIndex, index), match: false });
    parts.push({ text: found[0], match: true });
    lastIndex = index + found[0].length;
    guard += 1;
    if (guard > 60) break;
  }
  if (lastIndex < source.length) parts.push({ text: source.slice(lastIndex), match: false });
  return parts.length > 0 ? parts : [{ text: source, match: false }];
}

export function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Fuzzy search lokal untuk mode DEMO (cermin ringan dari helpers/fuzzySearch.ts)
// ─────────────────────────────────────────────────────────────────────────────

function normalizeDemoText(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function scoreDemoField(term: string, raw: string | undefined): number {
  if (!term || !raw) return 0;
  const field = normalizeDemoText(raw);
  if (!field) return 0;
  if (field === term) return 1;
  if (field.startsWith(term)) return 0.9;
  if (field.includes(` ${term}`)) return 0.8;
  if (field.includes(term)) return 0.62;
  if (term.length >= 3) {
    let cursor = 0;
    for (let i = 0; i < field.length && cursor < term.length; i += 1) {
      if (field[i] === term[cursor]) cursor += 1;
    }
    if (cursor === term.length) {
      const density = Math.min(1, term.length / Math.max(1, field.length));
      return 0.28 + density * 0.18;
    }
  }
  return 0;
}

function demoFuzzy(
  query: string,
  fields: Array<{ name: string; value?: string; weight?: number }>
): { score: number; matchedFields: string[]; matchedTerms: number } {
  const terms = Array.from(
    new Set(
      normalizeDemoText(query)
        .split(" ")
        .filter(Boolean)
    )
  ).slice(0, 8);
  const usable = fields.filter((field) => Boolean(field.value && field.value.trim()));
  if (terms.length === 0 || usable.length === 0) return { score: 0, matchedFields: [], matchedTerms: 0 };

  const matchedFields = new Set<string>();
  let matchedTerms = 0;
  let sum = 0;
  for (const term of terms) {
    let best = 0;
    let bestFields: string[] = [];
    for (const field of usable) {
      const weight = field.weight && field.weight > 0 ? field.weight : 1;
      const weighted = scoreDemoField(term, field.value) * weight;
      if (weighted <= 0) continue;
      if (weighted > best + 1e-9) {
        best = weighted;
        bestFields = [field.name];
      } else if (Math.abs(weighted - best) <= 1e-9) {
        bestFields.push(field.name);
      }
    }
    if (best > 0) {
      matchedTerms += 1;
      sum += Math.min(1.3, best);
      bestFields.forEach((name) => matchedFields.add(name));
    }
  }
  if (matchedTerms === 0) return { score: 0, matchedFields: [], matchedTerms: 0 };
  const coverage = matchedTerms / terms.length;
  const base = Math.min(1.25, sum / terms.length);
  const phrase = normalizeDemoText(query);
  const exactPhrase = phrase.length >= 3 && usable.some((field) => normalizeDemoText(field.value ?? "").includes(phrase));
  const score = Math.min(1.3, base * (coverage === 1 ? 1 : 0.45) + (exactPhrase ? 0.06 : 0));
  return { score: Number(score.toFixed(4)), matchedFields: [...matchedFields].slice(0, 6), matchedTerms };
}

function demoSnippet(text: string, query: string, maxLength = 180): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (clean.length <= maxLength) return clean;
  const terms = normalizeDemoText(query).split(" ").filter(Boolean);
  const lower = clean.toLowerCase();
  const needle = normalizeDemoText(query);
  let index = needle ? lower.indexOf(needle) : -1;
  if (index < 0) {
    for (const term of terms) {
      const found = lower.indexOf(term);
      if (found >= 0 && (index < 0 || found < index)) index = found;
    }
  }
  if (index < 0) return `${clean.slice(0, maxLength - 1).trimEnd()}…`;
  const radius = 64;
  const start = Math.max(0, index - radius);
  const end = Math.min(clean.length, index + radius + Math.max(1, needle.length));
  const prefix = start > 0 ? "…" : "";
  const suffix = end < clean.length ? "…" : "";
  const budget = maxLength - prefix.length - suffix.length;
  const slice = clean.slice(start, end).trim();
  return `${prefix}${slice.length > budget ? slice.slice(0, budget).trimEnd() : slice}${suffix}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Fixture DEMO
// ─────────────────────────────────────────────────────────────────────────────

interface DemoSearchDoc {
  type: SearchItemType;
  id: string;
  title: string;
  subtitle: string;
  snippetSource: string;
  createdAt: string;
  meta: Record<string, string | number | boolean | null>;
  fields: Array<{ name: string; value?: string; weight?: number }>;
}

function createDemoSearchDocs(): DemoSearchDoc[] {
  const senderMeta = (id: string, name: string) => ({ senderId: id, senderName: name });
  return [
    {
      type: "user",
      id: "u-sarah",
      title: "Sarah Wijaya",
      subtitle: "@sarahw",
      snippetSource: "Product designer yang fokus pada sistem desain, dashboard analitik, dan pengalaman pengguna.",
      createdAt: isoAgo(42),
      meta: { username: "sarahw", avatarUrl: null, source: "users" },
      fields: [
        { name: "username", value: "sarahw", weight: 1.1 },
        { name: "displayName", value: "Sarah Wijaya", weight: 1.2 },
        { name: "bio", value: "Product designer yang fokus pada sistem desain, dashboard analitik, dan pengalaman pengguna.", weight: 0.6 },
      ],
    },
    {
      type: "user",
      id: "u-andi",
      title: "Andi Pratama",
      subtitle: "@andipratama",
      snippetSource: "Backend engineer. Suka realtime chat, Prisma, dan arsitektur berbasis event queue.",
      createdAt: isoAgo(64),
      meta: { username: "andipratama", avatarUrl: null, source: "users" },
      fields: [
        { name: "username", value: "andipratama", weight: 1.1 },
        { name: "displayName", value: "Andi Pratama", weight: 1.2 },
        { name: "bio", value: "Backend engineer. Suka realtime chat, Prisma, dan arsitektur berbasis event queue.", weight: 0.6 },
      ],
    },
    {
      type: "user",
      id: "u-budi",
      title: "Budi Santoso",
      subtitle: "@budisantoso",
      snippetSource: "QA engineer yang rapi. Menyusun dokumentasi rilis dan laporan ekspor data.",
      createdAt: isoAgo(55),
      meta: { username: "budisantoso", avatarUrl: null, source: "users" },
      fields: [
        { name: "username", value: "budisantoso", weight: 1.1 },
        { name: "displayName", value: "Budi Santoso", weight: 1.2 },
        { name: "bio", value: "QA engineer yang rapi. Menyusun dokumentasi rilis dan laporan ekspor data.", weight: 0.6 },
      ],
    },
    {
      type: "user",
      id: "u-rizky",
      title: "Rizky Hidayat",
      subtitle: "@rizky",
      snippetSource: "DevOps. Deployment malam, observability, dan otomasi pipeline.",
      createdAt: isoAgo(31),
      meta: { username: "rizky", avatarUrl: null, source: "users" },
      fields: [
        { name: "username", value: "rizky", weight: 1.1 },
        { name: "displayName", value: "Rizky Hidayat", weight: 1.2 },
        { name: "bio", value: "DevOps. Deployment malam, observability, dan otomasi pipeline.", weight: 0.6 },
      ],
    },
    {
      type: "user",
      id: "u-maya",
      title: "Maya Lestari",
      subtitle: "@mayalestari",
      snippetSource: "Data analyst. Menyiapkan laporan ekspor, katalog media, dan insight produk.",
      createdAt: isoAgo(19),
      meta: { username: "mayalestari", avatarUrl: null, source: "users" },
      fields: [
        { name: "username", value: "mayalestari", weight: 1.1 },
        { name: "displayName", value: "Maya Lestari", weight: 1.2 },
        { name: "bio", value: "Data analyst. Menyiapkan laporan ekspor, katalog media, dan insight produk.", weight: 0.6 },
      ],
    },
    {
      type: "contact",
      id: "u-dewi",
      title: "Dewi Anggraini",
      subtitle: "@dewi",
      snippetSource: "Kontak sejak 12 hari lalu.",
      createdAt: isoAgo(12),
      meta: { username: "dewi", avatarUrl: null, source: "contacts" },
      fields: [
        { name: "username", value: "dewi", weight: 1.05 },
        { name: "displayName", value: "Dewi Anggraini", weight: 1.2 },
      ],
    },
    {
      type: "contact",
      id: "u-fajar",
      title: "Fajar Nugroho",
      subtitle: "@fajar",
      snippetSource: "Kontak sejak 9 hari lalu.",
      createdAt: isoAgo(9),
      meta: { username: "fajar", avatarUrl: null, source: "contacts" },
      fields: [
        { name: "username", value: "fajar", weight: 1.05 },
        { name: "displayName", value: "Fajar Nugroho", weight: 1.2 },
      ],
    },
    {
      type: "conversation",
      id: "cv-prog",
      title: "Programming Squad",
      subtitle: "Grup · 8 anggota",
      snippetSource: "Ruang diskusi engineering: realtime chat, deploy, dan review kode.",
      createdAt: isoAgo(0, 1),
      meta: { conversationType: "GROUP", memberCount: 8, lastMessageAt: isoAgo(0, 1), source: "conversations" },
      fields: [
        { name: "name", value: "Programming Squad", weight: 1.25 },
        { name: "description", value: "Ruang diskusi engineering: realtime chat, deploy, dan review kode.", weight: 0.8 },
      ],
    },
    {
      type: "conversation",
      id: "cv-design",
      title: "Desain Dashboard",
      subtitle: "Direct · 2 anggota",
      snippetSource: "Review desain dashboard analitik dan komponen visual.",
      createdAt: isoAgo(0, 3),
      meta: { conversationType: "DIRECT", memberCount: 2, lastMessageAt: isoAgo(0, 3), source: "conversations" },
      fields: [
        { name: "name", value: "Desain Dashboard", weight: 1.25 },
        { name: "description", value: "Review desain dashboard analitik dan komponen visual.", weight: 0.8 },
      ],
    },
    {
      type: "conversation",
      id: "cv-project",
      title: "Project Alpha",
      subtitle: "Grup · 6 anggota",
      snippetSource: "Koordinasi rilis fitur ekspor laporan dan katalog media.",
      createdAt: isoAgo(1, 2),
      meta: { conversationType: "GROUP", memberCount: 6, lastMessageAt: isoAgo(1, 2), source: "conversations" },
      fields: [
        { name: "name", value: "Project Alpha", weight: 1.25 },
        { name: "description", value: "Koordinasi rilis fitur ekspor laporan dan katalog media.", weight: 0.8 },
      ],
    },
    {
      type: "conversation",
      id: "cv-release",
      title: "Rilis v2.4",
      subtitle: "Grup · 5 anggota",
      snippetSource: "Checklist rilis, migrasi Prisma, dan pengumuman deployment.",
      createdAt: isoAgo(2, 4),
      meta: { conversationType: "GROUP", memberCount: 5, lastMessageAt: isoAgo(2, 4), source: "conversations" },
      fields: [
        { name: "name", value: "Rilis v2.4", weight: 1.25 },
        { name: "description", value: "Checklist rilis, migrasi Prisma, dan pengumuman deployment.", weight: 0.8 },
      ],
    },
    {
      type: "message",
      id: "msg-1",
      title: "Programming Squad",
      subtitle: "Andi Pratama",
      snippetSource: "Guys, update terbaru untuk fitur realtime chat sudah selesai! 🚀",
      createdAt: isoAgo(0, 3),
      meta: { conversationId: "cv-prog", conversationType: "GROUP", messageType: "TEXT", ...senderMeta("u-andi", "Andi Pratama"), edited: false, source: "messages" },
      fields: [
        { name: "content", value: "Guys, update terbaru untuk fitur realtime chat sudah selesai! 🚀", weight: 1.25 },
        { name: "conversation", value: "Programming Squad", weight: 0.55 },
        { name: "sender", value: "Andi Pratama", weight: 0.45 },
      ],
    },
    {
      type: "message",
      id: "msg-2",
      title: "Desain Dashboard",
      subtitle: "Sarah Wijaya",
      snippetSource: "Desain dashboard-nya sudah aku review. Tolong tambahkan filter tanggal dan pencarian fuzzy.",
      createdAt: isoAgo(0, 4),
      meta: { conversationId: "cv-design", conversationType: "DIRECT", messageType: "TEXT", ...senderMeta("u-sarah", "Sarah Wijaya"), edited: true, source: "messages" },
      fields: [
        { name: "content", value: "Desain dashboard-nya sudah aku review. Tolong tambahkan filter tanggal dan pencarian fuzzy.", weight: 1.25 },
        { name: "conversation", value: "Desain Dashboard", weight: 0.55 },
        { name: "sender", value: "Sarah Wijaya", weight: 0.45 },
      ],
    },
    {
      type: "message",
      id: "msg-3",
      title: "Rilis v2.4",
      subtitle: "Rizky Hidayat",
      snippetSource: "Deploy malam ini jam 21.00, pastikan migrasi Prisma berjalan aman.",
      createdAt: isoAgo(1, 1),
      meta: { conversationId: "cv-release", conversationType: "GROUP", messageType: "TEXT", ...senderMeta("u-rizky", "Rizky Hidayat"), edited: false, source: "messages" },
      fields: [
        { name: "content", value: "Deploy malam ini jam 21.00, pastikan migrasi Prisma berjalan aman.", weight: 1.25 },
        { name: "conversation", value: "Rilis v2.4", weight: 0.55 },
        { name: "sender", value: "Rizky Hidayat", weight: 0.45 },
      ],
    },
    {
      type: "message",
      id: "msg-4",
      title: "Project Alpha",
      subtitle: "Budi Santoso",
      snippetSource: "Laporan ekspor CSV dan katalog media sudah aku unggah ke folder shared.",
      createdAt: isoAgo(2, 2),
      meta: { conversationId: "cv-project", conversationType: "GROUP", messageType: "TEXT", ...senderMeta("u-budi", "Budi Santoso"), edited: false, source: "messages" },
      fields: [
        { name: "content", value: "Laporan ekspor CSV dan katalog media sudah aku unggah ke folder shared.", weight: 1.25 },
        { name: "conversation", value: "Project Alpha", weight: 0.55 },
        { name: "sender", value: "Budi Santoso", weight: 0.45 },
      ],
    },
    {
      type: "message",
      id: "msg-5",
      title: "Project Alpha",
      subtitle: "Maya Lestari",
      snippetSource: "Rapat koordinasi rilis dimulai pukul 10.00 di ruang rapat utama.",
      createdAt: isoAgo(3, 3),
      meta: { conversationId: "cv-project", conversationType: "GROUP", messageType: "TEXT", ...senderMeta("u-maya", "Maya Lestari"), edited: false, source: "messages" },
      fields: [
        { name: "content", value: "Rapat koordinasi rilis dimulai pukul 10.00 di ruang rapat utama.", weight: 1.25 },
        { name: "conversation", value: "Project Alpha", weight: 0.55 },
        { name: "sender", value: "Maya Lestari", weight: 0.45 },
      ],
    },
    {
      type: "notification",
      id: "ntf-1",
      title: "Pesan baru dari Sarah Wijaya",
      subtitle: "Belum dibaca · MESSAGE",
      snippetSource: "Desain dashboard sudah direview, cek hasilnya di chat.",
      createdAt: isoAgo(0, 2),
      meta: { read: false, notificationType: "MESSAGE", source: "notifications" },
      fields: [
        { name: "title", value: "Pesan baru dari Sarah Wijaya", weight: 1.2 },
        { name: "body", value: "Desain dashboard sudah direview, cek hasilnya di chat.", weight: 0.85 },
      ],
    },
    {
      type: "notification",
      id: "ntf-2",
      title: "Laporan keamanan mingguan siap ditinjau",
      subtitle: "Sudah dibaca · SYSTEM",
      snippetSource: "Ringkasan audit dan ekspor data tersedia di admin panel.",
      createdAt: isoAgo(4, 2),
      meta: { read: true, notificationType: "SYSTEM", source: "notifications" },
      fields: [
        { name: "title", value: "Laporan keamanan mingguan siap ditinjau", weight: 1.2 },
        { name: "body", value: "Ringkasan audit dan ekspor data tersedia di admin panel.", weight: 0.85 },
      ],
    },
    {
      type: "notification",
      id: "ntf-3",
      title: "Rilis v2.4 dijadwalkan malam ini",
      subtitle: "Belum dibaca · SYSTEM",
      snippetSource: "Pastikan seluruh checklist deployment dan migrasi selesai sebelum pukul 21.00.",
      createdAt: isoAgo(1, 5),
      meta: { read: false, notificationType: "SYSTEM", source: "notifications" },
      fields: [
        { name: "title", value: "Rilis v2.4 dijadwalkan malam ini", weight: 1.2 },
        { name: "body", value: "Pastikan seluruh checklist deployment dan migrasi selesai sebelum pukul 21.00.", weight: 0.85 },
      ],
    },
  ];
}

function emptyKindRecord(): Record<MediaKind, MediaKindSummary> {
  return {
    image: { files: 0, bytes: 0 },
    video: { files: 0, bytes: 0 },
    audio: { files: 0, bytes: 0 },
    document: { files: 0, bytes: 0 },
  };
}

function normalizeMediaSummary(raw: unknown): InsightsMediaSummary {
  const byKind = emptyKindRecord();
  let totalFiles = 0;
  let totalBytes = 0;
  if (raw && typeof raw === "object") {
    const source = raw as { totalFiles?: unknown; totalBytes?: unknown; byKind?: Partial<Record<MediaKind, { files?: unknown; bytes?: unknown }>>; cacheHit?: unknown };
    for (const kind of MEDIA_KINDS) {
      const entry = source.byKind?.[kind];
      const files = typeof entry?.files === "number" ? entry.files : 0;
      const bytes = typeof entry?.bytes === "number" ? entry.bytes : 0;
      byKind[kind] = { files, bytes };
    }
    totalFiles = typeof source.totalFiles === "number" ? source.totalFiles : MEDIA_KINDS.reduce((sum, kind) => sum + byKind[kind].files, 0);
    totalBytes = typeof source.totalBytes === "number" ? source.totalBytes : MEDIA_KINDS.reduce((sum, kind) => sum + byKind[kind].bytes, 0);
    return { totalFiles, totalBytes, byKind, cacheHit: typeof source.cacheHit === "boolean" ? source.cacheHit : undefined };
  }
  return { totalFiles, totalBytes, byKind };
}

function summarizeDemoMedia(items: InsightsMediaItem[]): InsightsMediaSummary {
  const byKind = emptyKindRecord();
  let totalBytes = 0;
  for (const item of items) {
    byKind[item.mediaKind].files += 1;
    byKind[item.mediaKind].bytes += item.size;
    totalBytes += item.size;
  }
  return { totalFiles: items.length, totalBytes, byKind, cacheHit: false };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace(/\s{2,}/g, " ").trim())}`;
}

function posterSvg(
  variant: "dashboard" | "map" | "mobile" | "waves" | "chart" | "team",
  title: string,
  subtitle: string,
  from: string,
  to: string,
  accent: string
): string {
  let art = "";
  if (variant === "dashboard") {
    art = `
      <rect x="48" y="60" width="704" height="360" rx="28" fill="#ffffff" opacity=".12"/>
      <rect x="76" y="88" width="200" height="96" rx="18" fill="#ffffff" opacity=".22"/>
      <rect x="292" y="88" width="200" height="96" rx="18" fill="#ffffff" opacity=".18"/>
      <rect x="508" y="88" width="216" height="96" rx="18" fill="#ffffff" opacity=".24"/>
      <rect x="76" y="208" width="420" height="184" rx="20" fill="#ffffff" opacity=".14"/>
      <polyline points="104,340 168,300 220,322 286,258 352,282 414,232 470,250" fill="none" stroke="url(#accent)" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="520" y="208" width="204" height="184" rx="20" fill="#ffffff" opacity=".12"/>
      <rect x="548" y="318" width="28" height="52" rx="8" fill="${accent}"/>
      <rect x="590" y="280" width="28" height="90" rx="8" fill="#ffffff" opacity=".7"/>
      <rect x="632" y="250" width="28" height="120" rx="8" fill="${accent}" opacity=".85"/>
      <rect x="674" y="296" width="28" height="74" rx="8" fill="#ffffff" opacity=".55"/>`;
  } else if (variant === "map") {
    art = `
      <rect x="48" y="60" width="704" height="360" rx="28" fill="#ffffff" opacity=".1"/>
      <path d="M90 350 C 200 210, 250 400, 380 250 S 560 150, 710 210" fill="none" stroke="#ffffff" stroke-width="6" stroke-dasharray="2 18" stroke-linecap="round" opacity=".8"/>
      <path d="M130 150 C 230 230, 330 120, 450 200 S 620 330, 700 290" fill="none" stroke="${accent}" stroke-width="8" stroke-linecap="round" opacity=".9"/>
      <circle cx="250" cy="222" r="26" fill="#ffffff" opacity=".28"/><circle cx="250" cy="222" r="10" fill="#ffffff"/>
      <circle cx="510" cy="172" r="26" fill="${accent}" opacity=".85"/><circle cx="510" cy="172" r="10" fill="#ffffff"/>
      <circle cx="640" cy="304" r="22" fill="#ffffff" opacity=".3"/><circle cx="640" cy="304" r="8" fill="#ffffff"/>
      <rect x="90" y="92" width="150" height="38" rx="12" fill="#ffffff" opacity=".2"/>`;
  } else if (variant === "mobile") {
    art = `
      <rect x="300" y="56" width="200" height="380" rx="34" fill="#ffffff" opacity=".16"/>
      <rect x="316" y="86" width="168" height="320" rx="22" fill="#0f172a" opacity=".45"/>
      <rect x="334" y="110" width="90" height="26" rx="13" fill="#ffffff" opacity=".32"/>
      <rect x="376" y="150" width="94" height="34" rx="14" fill="${accent}" opacity=".9"/>
      <rect x="334" y="200" width="104" height="38" rx="14" fill="#ffffff" opacity=".26"/>
      <rect x="376" y="254" width="94" height="34" rx="14" fill="${accent}" opacity=".65"/>
      <rect x="334" y="306" width="118" height="38" rx="14" fill="#ffffff" opacity=".22"/>
      <circle cx="210" cy="150" r="54" fill="#ffffff" opacity=".14"/>
      <circle cx="590" cy="330" r="72" fill="${accent}" opacity=".22"/>`;
  } else if (variant === "waves") {
    art = `
      <circle cx="640" cy="190" r="170" fill="${accent}" opacity=".25"/>
      <circle cx="640" cy="190" r="112" fill="#ffffff" opacity=".12"/>
      <circle cx="640" cy="190" r="58" fill="#ffffff" opacity=".22"/>
      <path d="M48 330 C 160 250, 250 410, 380 320 S 590 240, 752 330" fill="none" stroke="#ffffff" stroke-width="10" stroke-linecap="round" opacity=".6"/>
      <path d="M48 380 C 170 310, 250 450, 400 370 S 600 300, 752 380" fill="none" stroke="${accent}" stroke-width="8" stroke-linecap="round" opacity=".9"/>
      <rect x="64" y="96" width="220" height="46" rx="23" fill="#ffffff" opacity=".18"/>`;
  } else if (variant === "chart") {
    const bars = [
      [92, 322, 44, 80],
      [152, 280, 44, 122],
      [212, 240, 44, 162],
      [272, 300, 44, 102],
      [332, 200, 44, 202],
      [392, 258, 44, 144],
      [452, 176, 44, 226],
      [512, 224, 44, 178],
      [572, 148, 44, 254],
      [632, 204, 44, 198],
    ];
    art = `
      <rect x="48" y="60" width="704" height="360" rx="28" fill="#ffffff" opacity=".1"/>
      <line x1="84" y1="402" x2="716" y2="402" stroke="#ffffff" stroke-width="3" opacity=".4"/>
      ${bars
        .map(([x, y, w, h], index) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${index % 2 === 0 ? accent : "#ffffff"}" opacity="${index % 2 === 0 ? 0.9 : 0.42}"/>`)
        .join("")}`;
  } else {
    const people = [
      [220, 220, "#ffffff", 0.32],
      [340, 180, accent, 0.9],
      [460, 200, "#ffffff", 0.42],
      [580, 172, accent, 0.65],
      [400, 310, "#ffffff", 0.3],
    ];
    art = `
      <rect x="48" y="60" width="704" height="360" rx="28" fill="#ffffff" opacity=".1"/>
      ${people
        .map(
          ([cx, cy, fill, opacity]) => `
        <circle cx="${cx}" cy="${cy}" r="46" fill="${fill}" opacity="${opacity}"/>
        <path d="M${Number(cx) - 64} ${Number(cy) + 118} C ${Number(cx) - 58} ${Number(cy) + 62}, ${Number(cx) + 58} ${Number(cy) + 62}, ${Number(cx) + 64} ${Number(cy) + 118} Z" fill="${fill}" opacity="${Number(opacity) * 0.75}"/>`
        )
        .join("")}`;
  }
  const safeTitle = escapeXml(title);
  const safeSubtitle = escapeXml(subtitle);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" role="img" aria-label="${safeTitle}">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>
      <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${accent}"/><stop offset="1" stop-color="#ffffff" stop-opacity=".85"/></linearGradient>
    </defs>
    <rect width="800" height="600" fill="url(#bg)"/>
    <circle cx="700" cy="70" r="170" fill="#ffffff" opacity=".08"/>
    <circle cx="80" cy="560" r="200" fill="#000000" opacity=".12"/>
    ${art}
    <text x="48" y="524" font-family="Segoe UI, Arial, sans-serif" font-size="38" font-weight="800" fill="#ffffff">${safeTitle}</text>
    <text x="48" y="560" font-family="Segoe UI, Arial, sans-serif" font-size="20" fill="#ffffff" opacity=".78">${safeSubtitle}</text>
  </svg>`;
  return svgToDataUri(svg);
}

export function createDemoMediaItems(): InsightsMediaItem[] {
  const people = {
    sarah: { id: "u-sarah", username: "sarahw", displayName: "Sarah Wijaya", avatarUrl: null },
    andi: { id: "u-andi", username: "andipratama", displayName: "Andi Pratama", avatarUrl: null },
    budi: { id: "u-budi", username: "budisantoso", displayName: "Budi Santoso", avatarUrl: null },
    rizky: { id: "u-rizky", username: "rizky", displayName: "Rizky Hidayat", avatarUrl: null },
    maya: { id: "u-maya", username: "mayalestari", displayName: "Maya Lestari", avatarUrl: null },
  };
  const conversations = {
    prog: { id: "cv-prog", name: "Programming Squad", type: "GROUP" as const },
    design: { id: "cv-design", name: "Desain Dashboard", type: "DIRECT" as const },
    project: { id: "cv-project", name: "Project Alpha", type: "GROUP" as const },
    release: { id: "cv-release", name: "Rilis v2.4", type: "GROUP" as const },
  };

  const make = (
    input: Omit<InsightsMediaItem, "downloadPath" | "mediaKind"> & { mediaKind?: MediaKind; src?: string }
  ): InsightsMediaItem => {
    const mediaKind = input.mediaKind ?? (input.mimeType.startsWith("image/") ? "image" : input.mimeType.startsWith("video/") ? "video" : input.mimeType.startsWith("audio/") ? "audio" : "document");
    return {
      ...input,
      mediaKind,
      downloadPath: `/uploads/download?key=${encodeURIComponent(input.key)}`,
    };
  };

  return [
    make({
      id: "media-1",
      key: "demo/chat/sarah/dashboard-realtime.png",
      fileName: "dashboard-realtime.png",
      mimeType: "image/png",
      size: 842_000,
      width: 800,
      height: 600,
      durationMs: null,
      createdAt: isoAgo(0, 2),
      conversation: conversations.design,
      messageId: "msg-2",
      sender: people.sarah,
      src: posterSvg("dashboard", "Dashboard Realtime", "Statistik & grafik aktivitas", "#4338ca", "#0f766e", "#67e8f9"),
    }),
    make({
      id: "media-2",
      key: "demo/chat/rizky/peta-tracking.png",
      fileName: "peta-tracking.png",
      mimeType: "image/png",
      size: 1_240_000,
      width: 800,
      height: 600,
      durationMs: null,
      createdAt: isoAgo(1, 1),
      conversation: conversations.prog,
      messageId: "msg-3",
      sender: people.rizky,
      src: posterSvg("map", "Peta Tracking", "Rute kurir & titik temu", "#0f766e", "#1d4ed8", "#fbbf24"),
    }),
    make({
      id: "media-3",
      key: "demo/chat/sarah/wireframe-mobile.png",
      fileName: "wireframe-mobile.png",
      mimeType: "image/png",
      size: 612_000,
      width: 800,
      height: 600,
      durationMs: null,
      createdAt: isoAgo(2, 3),
      conversation: conversations.design,
      messageId: "msg-2",
      sender: people.sarah,
      src: posterSvg("mobile", "Wireframe Mobile", "Alur chat & navigasi bawah", "#6d28d9", "#be185d", "#f0abfc"),
    }),
    make({
      id: "media-4",
      key: "demo/chat/maya/cover-rilis-v2.4.png",
      fileName: "cover-rilis-v2.4.png",
      mimeType: "image/png",
      size: 1_560_000,
      width: 800,
      height: 600,
      durationMs: null,
      createdAt: isoAgo(3, 2),
      conversation: conversations.release,
      messageId: "msg-3",
      sender: people.maya,
      src: posterSvg("waves", "Rilis v2.4", "Catatan rilis & migrasi aman", "#1e3a8a", "#7c2d12", "#fdba74"),
    }),
    make({
      id: "media-5",
      key: "demo/chat/maya/grafik-aktivitas.png",
      fileName: "grafik-aktivitas.png",
      mimeType: "image/png",
      size: 930_000,
      width: 800,
      height: 600,
      durationMs: null,
      createdAt: isoAgo(4, 1),
      conversation: conversations.project,
      messageId: "msg-4",
      sender: people.maya,
      src: posterSvg("chart", "Grafik Aktivitas", "Pesan & pengguna aktif", "#065f46", "#0e7490", "#a7f3d0"),
    }),
    make({
      id: "media-6",
      key: "demo/chat/andi/poster-tim.png",
      fileName: "poster-tim.png",
      mimeType: "image/png",
      size: 1_120_000,
      width: 800,
      height: 600,
      durationMs: null,
      createdAt: isoAgo(6, 2),
      conversation: conversations.prog,
      messageId: "msg-1",
      sender: people.andi,
      src: posterSvg("team", "Poster Tim", "Programming Squad", "#312e81", "#9d174d", "#fbcfe8"),
    }),
    make({
      id: "media-7",
      key: "demo/files/laporan-keamanan-q4.pdf",
      fileName: "Laporan Keamanan Q4.pdf",
      mimeType: "application/pdf",
      size: 2_480_000,
      width: null,
      height: null,
      durationMs: null,
      createdAt: isoAgo(1, 4),
      conversation: conversations.project,
      messageId: "msg-4",
      sender: people.budi,
    }),
    make({
      id: "media-8",
      key: "demo/files/panduan-rilis-v2.4.docx",
      fileName: "Panduan Rilis v2.4.docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      size: 318_000,
      width: null,
      height: null,
      durationMs: null,
      createdAt: isoAgo(3, 5),
      conversation: conversations.release,
      messageId: "msg-3",
      sender: people.budi,
    }),
    make({
      id: "media-9",
      key: "demo/video/demo-fitur-chat.mp4",
      fileName: "Demo Fitur Chat.mp4",
      mimeType: "video/mp4",
      size: 12_400_000,
      width: 1280,
      height: 720,
      durationMs: 96_000,
      createdAt: isoAgo(5, 1),
      conversation: conversations.prog,
      messageId: "msg-1",
      sender: people.andi,
    }),
    make({
      id: "media-10",
      key: "demo/audio/rekaman-rapat-sprint.m4a",
      fileName: "Rekaman Rapat Sprint.m4a",
      mimeType: "audio/mp4",
      size: 4_100_000,
      width: null,
      height: null,
      durationMs: 412_000,
      createdAt: isoAgo(7, 2),
      conversation: conversations.project,
      messageId: "msg-5",
      sender: people.maya,
    }),
  ];
}

function inDateRange(iso: string, from?: string, to?: string): boolean {
  const value = Date.parse(iso);
  if (Number.isNaN(value)) return true;
  if (from) {
    const fromMs = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(from) ? `${from}T00:00:00.000Z` : from);
    if (!Number.isNaN(fromMs) && value < fromMs) return false;
  }
  if (to) {
    const toMs = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(to) ? `${to}T23:59:59.999Z` : to);
    if (!Number.isNaN(toMs) && value > toMs) return false;
  }
  return true;
}

function buildDemoOverview(days: number): InsightsOverview {
  const media = createDemoMediaItems();
  const summary = summarizeDemoMedia(media);
  const to = new Date();
  const from = new Date(to.getTime() - days * 86_400_000);
  return {
    generatedAt: to.toISOString(),
    period: { days, from: from.toISOString(), to: to.toISOString() },
    counts: {
      contacts: 12,
      conversations: 8,
      directConversations: 3,
      groupConversations: 5,
      unreadNotifications: 2,
      notificationsInPeriod: days <= 1 ? 1 : days <= 7 ? 4 : 7,
      messagesSentInPeriod: days <= 1 ? 2 : days <= 7 ? 9 : 18,
      mediaFiles: summary.totalFiles,
      mediaBytes: summary.totalBytes,
      activeTrackingSessions: 3,
    },
    mediaByKind: summary.byKind,
  };
}

function searchDemoInsights(params: InsightsSearchParams, startedAt: number): InsightsSearchResponse {
  const started = startedAt;
  const query = params.q.trim();
  const selected = params.types.length > 0 ? params.types : [...SEARCH_SOURCE_TYPES];
  const allowedTypes = new Set(SEARCH_SOURCE_TYPES.filter((type) => selected.includes(type)));
  const page = Math.max(1, Math.trunc(params.page));
  const pageSize = Math.max(1, Math.trunc(params.pageSize));

  type Scored = InsightsSearchItem & { _score: number };
  const scored: Scored[] = [];
  if (query) {
    for (const doc of createDemoSearchDocs()) {
      if (!allowedTypes.has(SEARCH_TYPE_TO_SOURCE[doc.type])) continue;
      if (!inDateRange(doc.createdAt, params.from, params.to)) continue;
      if (doc.type === "notification" && params.unread !== undefined) {
        const isRead = Boolean(doc.meta.read);
        if (params.unread && isRead) continue;
        if (!params.unread && !isRead) continue;
      }
      if (params.conversationId) {
        if (doc.type === "conversation" && doc.id !== params.conversationId) continue;
        if (doc.type === "message" && doc.meta.conversationId !== params.conversationId) continue;
      }
      const fuzzy = demoFuzzy(query, doc.fields);
      if (fuzzy.matchedTerms === 0 || fuzzy.score <= 0) continue;
      scored.push({
        type: doc.type,
        id: doc.id,
        title: doc.title,
        subtitle: doc.subtitle,
        snippet: demoSnippet(doc.snippetSource, query),
        score: fuzzy.score,
        createdAt: doc.createdAt,
        matchedFields: fuzzy.matchedFields,
        meta: doc.meta,
        _score: fuzzy.score,
      });
    }
  }

  scored.sort((a, b) => {
    if (params.sort === "recent") return Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id);
    if (params.sort === "oldest") return Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id);
    return b._score - a._score || Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id);
  });

  const total = scored.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = (page - 1) * pageSize;
  const pageItems = scored.slice(start, start + pageSize).map(({ _score, ...item }) => item);

  return {
    items: pageItems,
    meta: {
      page,
      pageSize,
      total,
      totalPages,
      hasMore: page < totalPages,
      sort: params.sort,
      types: SEARCH_SOURCE_TYPES.filter((type) => allowedTypes.has(type)),
      tookMs: Math.max(1, Math.round(performance.now() - started)),
      candidateCount: total,
      cacheHit: false,
    },
  };
}

function catalogDemoMedia(params: InsightsMediaParams, startedAt: number): InsightsMediaResponse {
  const all = createDemoMediaItems();
  const query = (params.q ?? "").trim().toLowerCase();
  const filtered = all.filter((item) => {
    if (query && !item.fileName.toLowerCase().includes(query)) return false;
    if (params.mime && item.mimeType.toLowerCase() !== params.mime.toLowerCase()) return false;
    if (params.kind === "image" || params.kind === "video" || params.kind === "audio") {
      if (!item.mimeType.toLowerCase().startsWith(`${params.kind}/`)) return false;
    } else if (params.kind === "document") {
      const mime = item.mimeType.toLowerCase();
      if (mime.startsWith("image/") || mime.startsWith("video/") || mime.startsWith("audio/")) return false;
    }
    if (params.minSize !== undefined && item.size < params.minSize) return false;
    if (params.maxSize !== undefined && item.size > params.maxSize) return false;
    if (!inDateRange(item.createdAt, params.from, params.to)) return false;
    if (params.conversationId && item.conversation.id !== params.conversationId) return false;
    return true;
  });

  filtered.sort((a, b) => {
    if (params.sort === "oldest") return Date.parse(a.createdAt) - Date.parse(b.createdAt);
    if (params.sort === "largest") return b.size - a.size || b.id.localeCompare(a.id);
    if (params.sort === "smallest") return a.size - b.size || b.id.localeCompare(a.id);
    return Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id);
  });

  const pageSize = Math.max(1, Math.min(60, Math.trunc(params.pageSize)));
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.trunc(params.page)), totalPages);
  const items = filtered.slice((page - 1) * pageSize, page * pageSize);

  return {
    items,
    summary: summarizeDemoMedia(all),
    meta: {
      page,
      pageSize,
      total,
      totalPages,
      hasMore: page < totalPages,
      sort: params.sort,
      filters: { kind: params.kind, mime: params.mime ?? null, q: query || null },
      cacheHit: false,
      tookMs: Math.max(1, Math.round(performance.now() - startedAt)),
    },
  };
}

function unknownToRecord(meta: unknown): Record<string, unknown> {
  return meta && typeof meta === "object" ? (meta as Record<string, unknown>) : {};
}

function normalizeSearchMeta(meta: unknown, params: InsightsSearchParams): InsightsSearchMeta {
  const raw = unknownToRecord(meta);
  const page = typeof raw.page === "number" ? raw.page : params.page;
  const pageSize = typeof raw.pageSize === "number" ? raw.pageSize : params.pageSize;
  const total = typeof raw.total === "number" ? raw.total : 0;
  const totalPages = typeof raw.totalPages === "number" ? raw.totalPages : Math.max(1, Math.ceil(total / pageSize));
  const sort = raw.sort === "recent" || raw.sort === "oldest" || raw.sort === "relevance" ? raw.sort : params.sort;
  const types = Array.isArray(raw.types)
    ? SEARCH_SOURCE_TYPES.filter((type) => (raw.types as unknown[]).includes(type))
    : params.types;
  return {
    page,
    pageSize,
    total,
    totalPages,
    hasMore: typeof raw.hasMore === "boolean" ? raw.hasMore : page < totalPages,
    sort,
    types: types.length > 0 ? types : [...SEARCH_SOURCE_TYPES],
    tookMs: typeof raw.tookMs === "number" ? raw.tookMs : 0,
    candidateCount: typeof raw.candidateCount === "number" ? raw.candidateCount : total,
    cacheHit: typeof raw.cacheHit === "boolean" ? raw.cacheHit : undefined,
  };
}

function normalizeMediaMeta(meta: unknown, params: InsightsMediaParams): InsightsMediaMeta {
  const raw = unknownToRecord(meta);
  const page = typeof raw.page === "number" ? raw.page : params.page;
  const pageSize = typeof raw.pageSize === "number" ? raw.pageSize : params.pageSize;
  const total = typeof raw.total === "number" ? raw.total : 0;
  const totalPages = typeof raw.totalPages === "number" ? raw.totalPages : Math.max(1, Math.ceil(total / pageSize));
  const sort = raw.sort === "recent" || raw.sort === "oldest" || raw.sort === "largest" || raw.sort === "smallest" ? raw.sort : params.sort;
  return {
    page,
    pageSize,
    total,
    totalPages,
    hasMore: typeof raw.hasMore === "boolean" ? raw.hasMore : page < totalPages,
    sort,
    filters: { kind: params.kind, mime: params.mime ?? null, q: params.q?.trim() || null },
    cacheHit: typeof raw.cacheHit === "boolean" ? raw.cacheHit : undefined,
    tookMs: typeof raw.tookMs === "number" ? raw.tookMs : undefined,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// API publik (live + demo)
// ─────────────────────────────────────────────────────────────────────────────

export async function fetchInsightsOverview(days: number, signal?: AbortSignal): Promise<InsightsOverview> {
  if (DEMO) {
    await wait(260, signal);
    return buildDemoOverview(days);
  }
  const { data } = await apiFull<InsightsOverview>("/insights/overview", { query: { days }, signal });
  return { ...data, mediaByKind: normalizeMediaSummary({ byKind: data.mediaByKind }).byKind };
}

export async function searchInsights(params: InsightsSearchParams, signal?: AbortSignal): Promise<InsightsSearchResponse> {
  const query = params.q.trim();
  if (!query) {
    return {
      items: [],
      meta: {
        page: 1,
        pageSize: params.pageSize,
        total: 0,
        totalPages: 1,
        hasMore: false,
        sort: params.sort,
        types: params.types,
        tookMs: 0,
        candidateCount: 0,
      },
    };
  }
  if (DEMO) {
    const startedAt = performance.now();
    await wait(240, signal);
    return searchDemoInsights({ ...params, q: query }, startedAt);
  }
  const types = params.types.length > 0 ? params.types.join(",") : "all";
  const { data, meta } = await apiFull<InsightsSearchItem[]>("/insights/search", {
    query: {
      q: query,
      types,
      page: params.page,
      pageSize: params.pageSize,
      sort: params.sort,
      from: params.from || undefined,
      to: params.to || undefined,
      unread: params.unread === undefined ? undefined : params.unread ? "true" : "false",
      conversationId: params.conversationId || undefined,
    },
    signal,
  });
  return { items: data ?? [], meta: normalizeSearchMeta(meta, params) };
}

export async function fetchMediaCatalog(params: InsightsMediaParams, signal?: AbortSignal): Promise<InsightsMediaResponse> {
  if (DEMO) {
    const startedAt = performance.now();
    await wait(280, signal);
    return catalogDemoMedia(params, startedAt);
  }
  const { data, meta } = await apiFull<{ items: InsightsMediaItem[]; summary: InsightsMediaSummary }>("/insights/media", {
    query: {
      q: params.q?.trim() || undefined,
      kind: params.kind,
      mime: params.mime || undefined,
      minSize: params.minSize,
      maxSize: params.maxSize,
      page: params.page,
      pageSize: params.pageSize,
      sort: params.sort,
      from: params.from || undefined,
      to: params.to || undefined,
      conversationId: params.conversationId || undefined,
    },
    signal,
  });
  return {
    items: data?.items ?? [],
    summary: normalizeMediaSummary(data?.summary),
    meta: normalizeMediaMeta(meta, params),
  };
}

/** Minta signed URL sementara untuk media live (butuh keanggotaan percakapan di backend). */
export async function resolveMediaDownloadUrl(key: string, signal?: AbortSignal): Promise<string | undefined> {
  if (DEMO) return undefined;
  const result = await api<{ url?: string; expiresInSeconds?: number }>("/uploads/download", {
    query: { key },
    signal,
  });
  return typeof result?.url === "string" && result.url.length > 0 ? result.url : undefined;
}

export async function fetchInsightsCsrfToken(signal?: AbortSignal): Promise<InsightsCsrfResponse> {
  return api<InsightsCsrfResponse>("/insights/csrf", { signal });
}

// ─────────────────────────────────────────────────────────────────────────────
// Ekspor (live: CSRF + fetch mentah; demo: dibuat lokal)
// ─────────────────────────────────────────────────────────────────────────────

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = typeof value === "string" ? value : typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

function toCsvDemo(rows: Record<string, unknown>[], columns: string[]): string {
  const lines = [columns.join(",")];
  for (const row of rows) lines.push(columns.map((column) => csvCell(row[column])).join(","));
  return lines.join("\n");
}

const DEMO_CSV_COLUMNS: Record<Exclude<ExportScope, "all">, string[]> = {
  media: ["id", "conversationId", "conversationName", "messageId", "fileName", "mimeType", "mediaKind", "size", "width", "height", "durationMs", "createdAt"],
  notifications: ["id", "type", "title", "body", "readAt", "createdAt", "data"],
  activity: ["id", "type", "message", "actorId", "recipientId", "readAt", "createdAt", "data"],
  conversations: ["id", "type", "name", "role", "archived", "pinned", "members", "messages", "joinedAt", "lastMessageAt"],
};

function createDemoNotifications() {
  return [
    { id: "ntf-1", type: "MESSAGE", title: "Pesan baru dari Sarah Wijaya", body: "Desain dashboard sudah direview, cek hasilnya di chat.", readAt: "", createdAt: isoAgo(0, 2), data: JSON.stringify({ conversationId: "cv-design" }) },
    { id: "ntf-2", type: "SYSTEM", title: "Laporan keamanan mingguan siap ditinjau", body: "Ringkasan audit dan ekspor data tersedia di admin panel.", readAt: isoAgo(3, 1), createdAt: isoAgo(4, 2), data: "" },
    { id: "ntf-3", type: "SYSTEM", title: "Rilis v2.4 dijadwalkan malam ini", body: "Pastikan seluruh checklist deployment dan migrasi selesai.", readAt: "", createdAt: isoAgo(1, 5), data: JSON.stringify({ release: "v2.4" }) },
  ];
}

function createDemoActivity() {
  return [
    { id: "act-1", type: "MESSAGE", message: "Andi Pratama mengirim pesan di Programming Squad", actorId: "u-andi", recipientId: "", readAt: isoAgo(0, 2), createdAt: isoAgo(0, 3), data: "" },
    { id: "act-2", type: "CONTACT_ADDED", message: "Kamu menambahkan Dewi Anggraini sebagai kontak", actorId: "me", recipientId: "", readAt: isoAgo(11, 20), createdAt: isoAgo(12), data: "" },
    { id: "act-3", type: "REPORT_REVIEWED", message: "Laporan keamanan Q4 selesai ditinjau", actorId: "u-budi", recipientId: "", readAt: "", createdAt: isoAgo(1, 4), data: "" },
  ];
}

function createDemoConversationsExport() {
  return [
    { id: "cv-prog", type: "GROUP", name: "Programming Squad", role: "MEMBER", archived: false, pinned: true, members: 8, messages: 128, joinedAt: isoAgo(70), lastMessageAt: isoAgo(0, 1) },
    { id: "cv-design", type: "DIRECT", name: "Desain Dashboard", role: "MEMBER", archived: false, pinned: false, members: 2, messages: 42, joinedAt: isoAgo(30), lastMessageAt: isoAgo(0, 3) },
    { id: "cv-project", type: "GROUP", name: "Project Alpha", role: "OWNER", archived: false, pinned: true, members: 6, messages: 86, joinedAt: isoAgo(45), lastMessageAt: isoAgo(1, 2) },
    { id: "cv-release", type: "GROUP", name: "Rilis v2.4", role: "MEMBER", archived: false, pinned: false, members: 5, messages: 31, joinedAt: isoAgo(14), lastMessageAt: isoAgo(2, 4) },
  ];
}

function buildDemoExport(body: InsightsExportBody): InsightsExportResult {
  if (body.format === "csv" && body.scope === "all") {
    throw new ApiRequestError(400, "VALIDATION_ERROR", "Ekspor CSV memerlukan satu cakupan (media/notifications/activity/conversations)");
  }
  const from = body.from || undefined;
  const to = body.to || undefined;
  const includeMedia = body.scope === "all" || body.scope === "media";
  const includeNotifications = body.scope === "all" || body.scope === "notifications";
  const includeActivity = body.scope === "all" || body.scope === "activity";
  const includeConversations = body.scope === "all" || body.scope === "conversations";

  const media = includeMedia
    ? createDemoMediaItems()
        .filter((item) => inDateRange(item.createdAt, from, to))
        .map(({ src: _src, ...item }) => ({
          id: item.id,
          conversationId: item.conversation.id,
          conversationName: item.conversation.name,
          messageId: item.messageId,
          fileName: item.fileName,
          mimeType: item.mimeType,
          mediaKind: item.mediaKind,
          size: item.size,
          width: item.width,
          height: item.height,
          durationMs: item.durationMs,
          createdAt: item.createdAt,
        }))
    : [];
  const notifications = includeNotifications ? createDemoNotifications().filter((row) => inDateRange(row.createdAt, from, to)) : [];
  const activity = includeActivity ? createDemoActivity().filter((row) => inDateRange(row.createdAt, from, to)) : [];
  const conversations = includeConversations ? createDemoConversationsExport() : [];

  const counts: Record<string, number> = {
    media: media.length,
    notifications: notifications.length,
    activity: activity.length,
    conversations: conversations.length,
  };
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `realtime-insights-${body.scope}-${stamp}.${body.format}`;

  if (body.format === "csv") {
    const scope = body.scope as Exclude<ExportScope, "all">;
    const rowsByScope: Record<Exclude<ExportScope, "all">, Record<string, unknown>[]> = {
      media: media as unknown as Record<string, unknown>[],
      notifications: notifications as unknown as Record<string, unknown>[],
      activity: activity as unknown as Record<string, unknown>[],
      conversations: conversations as unknown as Record<string, unknown>[],
    };
    const text = toCsvDemo(rowsByScope[scope] ?? [], DEMO_CSV_COLUMNS[scope]);
    const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
    return { blob, filename, format: "csv", scope: body.scope, sizeBytes: blob.size, counts };
  }

  const document = {
    exportedAt: new Date().toISOString(),
    formatVersion: 2,
    scope: body.scope,
    range: { from: from ?? null, to: to ?? null },
    counts,
    data: {
      ...(includeMedia ? { media } : {}),
      ...(includeNotifications ? { notifications } : {}),
      ...(includeActivity ? { activity } : {}),
      ...(includeConversations ? { conversations } : {}),
    },
  };
  const text = JSON.stringify(document, null, 2);
  const blob = new Blob([text], { type: "application/json;charset=utf-8" });
  return { blob, filename, format: "json", scope: body.scope, sizeBytes: blob.size, counts };
}

function parseFilename(disposition: string, fallback: string): string {
  if (!disposition) return fallback;
  const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      return utf8Match[1].trim();
    }
  }
  const plainMatch = /filename="?([^";\r\n]+)"?/i.exec(disposition);
  return plainMatch?.[1]?.trim() || fallback;
}

/**
 * Ekspor data workspace.
 * LIVE: ambil token CSRF → POST `/insights/exports` dengan cookie + header `x-csrf-token`.
 * Bila 401 → refresh sesi sekali; bila 403 → minta token CSRF baru lalu coba sekali lagi.
 * DEMO: bangun berkas JSON/CSV dari fixture lokal tanpa jaringan.
 */
export async function exportInsights(body: InsightsExportBody, options?: { signal?: AbortSignal }): Promise<InsightsExportResult> {
  const signal = options?.signal;
  if (DEMO) {
    await wait(420, signal);
    return buildDemoExport(body);
  }

  const requestExport = async (token: string): Promise<Response> => {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "x-csrf-token": token,
    };
    const access = getAccessToken();
    if (access) headers.Authorization = `Bearer ${access}`;
    return fetch(`${API_URL}/insights/exports`, {
      method: "POST",
      headers,
      credentials: "include",
      body: JSON.stringify({
        format: body.format,
        scope: body.scope,
        ...(body.from ? { from: body.from } : {}),
        ...(body.to ? { to: body.to } : {}),
      }),
      signal,
    });
  };

  const fetchToken = async (): Promise<string> => {
    const csrf = await api<InsightsCsrfResponse>("/insights/csrf", { signal });
    return csrf.token;
  };

  let response: Response;
  try {
    let token = await fetchToken();
    response = await requestExport(token);
    if (response.status === 401 && (await refreshSession())) {
      token = await fetchToken();
      response = await requestExport(token);
    }
    if (response.status === 403) {
      token = await fetchToken();
      response = await requestExport(token);
    }
  } catch (error) {
    if (isAbortError(error)) throw error;
    if (error instanceof ApiRequestError) throw error;
    throw new ApiRequestError(0, "NETWORK", "Tidak bisa menghubungi server. Periksa koneksi internetmu.");
  }

  if (!response.ok) {
    let errorBody: { code?: string; message?: string; details?: unknown } | undefined;
    try {
      const parsed = (await response.json()) as { error?: { code?: string; message?: string; details?: unknown } };
      errorBody = parsed.error;
    } catch {
      /* respons galat bukan JSON */
    }
    throw new ApiRequestError(
      response.status,
      errorBody?.code ?? "HTTP_ERROR",
      errorBody?.message ?? `Ekspor gagal (${response.status})`,
      errorBody?.details
    );
  }

  const blob = await response.blob();
  const stamp = new Date().toISOString().slice(0, 10);
  const fallback = `realtime-insights-${body.scope}-${stamp}.${body.format}`;
  const filename = parseFilename(response.headers.get("content-disposition") ?? "", fallback);
  return {
    blob,
    filename,
    format: body.format,
    scope: body.scope,
    sizeBytes: blob.size,
  };
}
