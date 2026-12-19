"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BellRing,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Contact,
  Copy,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Film,
  HardDrive,
  Image as ImageIcon,
  Images,
  Info,
  Keyboard,
  Link2,
  Loader2,
  Menu,
  MessageCircle,
  MessagesSquare,
  Music,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  User,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { ApiRequestError } from "@/lib/api";
import { DEMO } from "@/lib/config";
import { cn } from "@/lib/utils";
import { upgradeToast } from "@/lib/upgradeToast";
import {
  EXPORT_SCOPE_LABELS,
  MEDIA_KINDS,
  MEDIA_KIND_LABELS,
  SEARCH_SOURCE_TYPES,
  SEARCH_TYPE_LABELS,
  exportInsights,
  fetchInsightsOverview,
  fetchMediaCatalog,
  formatBytes,
  formatDateShort,
  formatDateTime,
  formatNumber,
  formatRelativeTime,
  highlightParts,
  isAbortError,
  resolveMediaDownloadUrl,
  searchInsights,
  truncateText,
  type ExportFormat,
  type ExportScope,
  type InsightsExportResult,
  type InsightsMediaResponse,
  type InsightsOverview,
  type InsightsSearchItem,
  type InsightsSearchResponse,
  type MediaFilterKind,
  type MediaKind,
  type MediaSortMode,
  type SearchItemType,
  type SearchSortMode,
  type SearchSourceType,
} from "@/lib/insights";
import {
  Accordion,
  AnimatedTabs,
  GallerySkeleton,
  QuickViewModal,
  ResultListSkeleton,
  Reveal,
  StatGridSkeleton,
  Tooltip,
  type AccordionItem,
  type TabItem,
} from "./primitives";
import { AdvancedMediaGallery, type AdvancedMediaItem } from "./AdvancedMediaGallery";

// ─────────────────────────────────────────────────────────────────────────────
// Konstanta tampilan
// ─────────────────────────────────────────────────────────────────────────────

type TabId = "search" | "media" | "export" | "guide";

const VALID_TABS: TabId[] = ["search", "media", "export", "guide"];
const DAYS_OPTIONS = [7, 30, 90] as const;
const SEARCH_PAGE_SIZES = [6, 12, 24] as const;
const MEDIA_PAGE_SIZES = [8, 12, 24] as const;
const MAX_RANGE_DAYS = 366;

const SEARCH_SUGGESTIONS = ["dashboard", "rilis", "deploy", "ekspor", "rapat", "sarah"];
const TODAY_ISO = new Date().toISOString().slice(0, 10);

const ITEM_TYPE_LABEL: Record<SearchItemType, string> = {
  user: "Pengguna",
  contact: "Kontak",
  conversation: "Percakapan",
  message: "Pesan",
  notification: "Notifikasi",
};

const ITEM_TYPE_ICON: Record<SearchItemType, LucideIcon> = {
  user: User,
  contact: Contact,
  conversation: MessagesSquare,
  message: MessageCircle,
  notification: Bell,
};

const SEARCH_FILTER_ICON: Record<SearchSourceType, LucideIcon> = {
  users: User,
  contacts: Contact,
  conversations: MessagesSquare,
  messages: MessageCircle,
  notifications: Bell,
};

const MEDIA_KIND_ICON: Record<MediaKind, LucideIcon> = {
  image: ImageIcon,
  video: Film,
  audio: Music,
  document: FileText,
};

const SEARCH_SORT_LABEL: Record<SearchSortMode, string> = {
  relevance: "Relevansi",
  recent: "Terbaru",
  oldest: "Terlama",
};

const MEDIA_SORT_LABEL: Record<MediaSortMode, string> = {
  recent: "Terbaru",
  oldest: "Terlama",
  largest: "Terbesar",
  smallest: "Terkecil",
};

const MIME_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "", label: "Semua MIME" },
  { value: "image/png", label: "PNG · image/png" },
  { value: "image/jpeg", label: "JPEG · image/jpeg" },
  { value: "image/webp", label: "WebP · image/webp" },
  { value: "video/mp4", label: "MP4 · video/mp4" },
  { value: "audio/mp4", label: "Audio MP4 · audio/mp4" },
  { value: "audio/mpeg", label: "MP3 · audio/mpeg" },
  { value: "application/pdf", label: "PDF · application/pdf" },
  {
    value: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    label: "Word · DOCX",
  },
];

const MIN_SIZE_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 0, label: "Semua ukuran" },
  { value: 500_000, label: "≥ 500 KB" },
  { value: 1_000_000, label: "≥ 1 MB" },
  { value: 5_000_000, label: "≥ 5 MB" },
];

const EXPORT_SCOPE_DESCRIPTION: Record<ExportScope, string> = {
  all: "Seluruh data yang tersedia (media, notifikasi, aktivitas, percakapan) dalam satu berkas JSON.",
  media: "Metadata katalog media: nama berkas, tipe MIME, ukuran, percakapan, pengirim, dan waktu unggah.",
  notifications: "Riwayat notifikasi beserta status baca dan waktu pembuatannya.",
  activity: "Jejak aktivitas pengguna: pesan, kontak, laporan, dan kejadian lain yang tercatat.",
  conversations: "Daftar percakapan yang kamu ikuti: tipe, peran, jumlah anggota, dan pesan terakhir.",
};

const META_LABEL: Record<string, string> = {
  username: "Nama pengguna",
  conversationId: "ID percakapan",
  conversationType: "Tipe percakapan",
  messageType: "Tipe pesan",
  senderId: "ID pengirim",
  senderName: "Nama pengirim",
  edited: "Sudah diedit",
  read: "Sudah dibaca",
  notificationType: "Tipe notifikasi",
  memberCount: "Jumlah anggota",
  lastMessageAt: "Pesan terakhir",
};

// ─────────────────────────────────────────────────────────────────────────────
// Utilitas lokal
// ─────────────────────────────────────────────────────────────────────────────

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function toErrorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) {
    if (error.status === 429) return "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.";
    if (error.status === 401 || error.status === 403) {
      return error.message || "Sesi kamu tidak lagi valid atau akses ditolak.";
    }
    return error.message || `Permintaan gagal (${error.status}).`;
  }
  if (error instanceof Error && error.message) return error.message;
  return "Terjadi kesalahan yang tidak terduga. Coba lagi.";
}

/** Validasi rentang tanggal polos YYYY-MM-DD agar selaras dengan aturan backend (maks. 366 hari). */
function rangeError(from: string, to: string): string | null {
  if (!from || !to) return null;
  const fromMs = Date.parse(`${from}T00:00:00.000Z`);
  const toMs = Date.parse(`${to}T23:59:59.999Z`);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) return "Format tanggal tidak valid.";
  if (fromMs > toMs) return "Tanggal awal tidak boleh setelah tanggal akhir.";
  if (toMs - fromMs > MAX_RANGE_DAYS * 86_400_000) {
    return `Rentang tanggal maksimal ${MAX_RANGE_DAYS} hari.`;
  }
  return null;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function formatMetaValue(value: string | number | boolean | null): string {
  if (typeof value === "boolean") return value ? "Ya" : "Tidak";
  if (value === null) return "—";
  return String(value);
}

// ─────────────────────────────────────────────────────────────────────────────
// Komponen kecil yang dipakai berulang
// ─────────────────────────────────────────────────────────────────────────────

function HighlightedText({ text, query }: { text: string; query: string }) {
  const parts = useMemo(() => highlightParts(text, query), [text, query]);
  return (
    <>
      {parts.map((part, index) =>
        part.match ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>
      )}
    </>
  );
}

function EmptyState({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="rtu-empty">
      <span className="rtu-empty__icon" aria-hidden="true">
        <Icon size={24} />
      </span>
      <div className="rtu-empty__title">{title}</div>
      {children ? <p>{children}</p> : null}
      {action}
    </div>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="rtu-error" role="alert">
      <span className="rtu-error__icon" aria-hidden="true">
        <AlertTriangle size={24} />
      </span>
      <div className="rtu-error__title">Terjadi kendala saat memuat data</div>
      <p>{message}</p>
      <button type="button" className="rtu-btn rtu-btn--ghost rtu-btn--sm" onClick={onRetry}>
        <RefreshCw size={14} aria-hidden="true" /> Coba lagi
      </button>
    </div>
  );
}

function Pagination({
  page,
  totalPages,
  total,
  pageSize,
  onChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  onChange: (next: number) => void;
}) {
  const safeTotalPages = Math.max(1, totalPages);
  return (
    <div className="rtu-pagination">
      <span className="rtu-page-info">
        Halaman {page} dari {safeTotalPages} · {formatNumber(total)} data · {pageSize} per halaman
      </span>
      <div className="rtu-page-buttons">
        <button
          type="button"
          className="rtu-btn rtu-btn--ghost rtu-btn--sm"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
          aria-label="Halaman sebelumnya"
        >
          <ChevronLeft size={16} aria-hidden="true" /> Sebelumnya
        </button>
        <button
          type="button"
          className="rtu-btn rtu-btn--ghost rtu-btn--sm"
          disabled={page >= safeTotalPages}
          onClick={() => onChange(page + 1)}
          aria-label="Halaman berikutnya"
        >
          Berikutnya <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Komponen utama
// ─────────────────────────────────────────────────────────────────────────────

export function InsightsWorkbench() {
  // ── Tab & navigasi ─────────────────────────────────────────────────────────
  const [tab, setTab] = useState<TabId>("search");
  const tabsAnchorRef = useRef<HTMLDivElement>(null);
  const [searchFocusNonce, setSearchFocusNonce] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);

  // ── Ringkasan ──────────────────────────────────────────────────────────────
  const [days, setDays] = useState<number>(30);
  const [overview, setOverview] = useState<InsightsOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  // ── Pencarian ──────────────────────────────────────────────────────────────
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchPanelRef = useRef<HTMLElement>(null);
  const [searchInput, setSearchInput] = useState("");
  const debouncedSearchInput = useDebouncedValue(searchInput, 300);
  const searchQuery = debouncedSearchInput.trim();
  const [searchTypes, setSearchTypes] = useState<SearchSourceType[]>([...SEARCH_SOURCE_TYPES]);
  const [searchSort, setSearchSort] = useState<SearchSortMode>("relevance");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [searchFrom, setSearchFrom] = useState("");
  const [searchTo, setSearchTo] = useState("");
  const [searchPage, setSearchPage] = useState(1);
  const [searchPageSize, setSearchPageSize] = useState<number>(6);
  const [searchResult, setSearchResult] = useState<InsightsSearchResponse | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [quickViewItem, setQuickViewItem] = useState<InsightsSearchItem | null>(null);

  // ── Media ──────────────────────────────────────────────────────────────────
  const mediaPanelRef = useRef<HTMLElement>(null);
  const [mediaInput, setMediaInput] = useState("");
  const debouncedMediaInput = useDebouncedValue(mediaInput, 320);
  const mediaQuery = debouncedMediaInput.trim();
  const [mediaKind, setMediaKind] = useState<MediaFilterKind>("all");
  const [mediaSort, setMediaSort] = useState<MediaSortMode>("recent");
  const [mediaMime, setMediaMime] = useState("");
  const [mediaMinSize, setMediaMinSize] = useState(0);
  const [mediaFrom, setMediaFrom] = useState("");
  const [mediaTo, setMediaTo] = useState("");
  const [mediaPage, setMediaPage] = useState(1);
  const [mediaPageSize, setMediaPageSize] = useState<number>(8);
  const [mediaResult, setMediaResult] = useState<InsightsMediaResponse | null>(null);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  // ── Ekspor ─────────────────────────────────────────────────────────────────
  const exportAbortRef = useRef<AbortController | null>(null);
  const [exportFormat, setExportFormat] = useState<ExportFormat>("json");
  const [exportScope, setExportScope] = useState<ExportScope>("all");
  const [exportFrom, setExportFrom] = useState("");
  const [exportTo, setExportTo] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportResult, setExportResult] = useState<InsightsExportResult | null>(null);

  // ── Drawer aksi mobile ─────────────────────────────────────────────────────
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerDragY, setDrawerDragY] = useState(0);
  const [drawerDragging, setDrawerDragging] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const drawerDragRef = useRef<{ startY: number; startTime: number } | null>(null);
  const drawerRestoreRef = useRef<HTMLElement | null>(null);

  // ── Turunan & helper navigasi ──────────────────────────────────────────────
  const allTypesSelected = searchTypes.length === SEARCH_SOURCE_TYPES.length;
  const notificationsSelected = searchTypes.includes("notifications");
  const searchRangeError = rangeError(searchFrom, searchTo);
  const mediaRangeError = rangeError(mediaFrom, mediaTo);
  const exportRangeError = rangeError(exportFrom, exportTo);

  const scrollToTabs = useCallback(() => {
    window.requestAnimationFrame(() => {
      tabsAnchorRef.current?.scrollIntoView({
        behavior: prefersReducedMotion() ? "auto" : "smooth",
        block: "start",
      });
    });
  }, []);

  const requestSearchFocus = useCallback(() => {
    setTab("search");
    setSearchFocusNonce((nonce) => nonce + 1);
  }, []);

  const goToTabFromBar = useCallback(
    (next: TabId) => {
      setTab(next);
      scrollToTabs();
    },
    [scrollToTabs]
  );

  const handleManualRefresh = useCallback(() => {
    setRefreshKey((key) => key + 1);
    upgradeToast.info("Menyegarkan data Insights", "Statistik dan daftar aktif dimuat ulang.");
  }, []);

  const copyCurrentLink = useCallback(() => {
    if (!navigator.clipboard?.writeText) {
      upgradeToast.error("Gagal menyalin", "Browser tidak menyediakan akses clipboard.");
      return;
    }
    navigator.clipboard
      .writeText(window.location.href)
      .then(() => upgradeToast.success("Tautan disalin", "URL halaman ini sudah ada di clipboard."))
      .catch(() => upgradeToast.error("Gagal menyalin", "Browser menolak akses clipboard."));
  }, []);

  // ── Efek: tab awal dari URL (?tab=media) ───────────────────────────────────
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("tab");
    if (fromUrl && (VALID_TABS as string[]).includes(fromUrl)) {
      setTab(fromUrl as TabId);
    }
  }, []);

  // ── Efek: event global dari UpgradeExperience ──────────────────────────────
  useEffect(() => {
    const onRefresh = () => setRefreshKey((key) => key + 1);
    const onFocusSearch = () => requestSearchFocus();
    const onSetTab = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (detail && (VALID_TABS as string[]).includes(detail)) {
        setTab(detail as TabId);
        scrollToTabs();
      }
    };
    window.addEventListener("rtu:refresh-insights", onRefresh);
    window.addEventListener("rtu:request-search-focus", onFocusSearch);
    window.addEventListener("rtu:set-tab", onSetTab);
    return () => {
      window.removeEventListener("rtu:refresh-insights", onRefresh);
      window.removeEventListener("rtu:request-search-focus", onFocusSearch);
      window.removeEventListener("rtu:set-tab", onSetTab);
    };
  }, [requestSearchFocus, scrollToTabs]);

  // ── Efek: fokus ke input pencarian setelah diminta ─────────────────────────
  useEffect(() => {
    if (tab !== "search" || searchFocusNonce === 0) return;
    const frame = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [tab, searchFocusNonce]);

  // ── Efek: ringkasan workspace ──────────────────────────────────────────────
  useEffect(() => {
    const controller = new AbortController();
    setOverviewLoading(true);
    setOverviewError(null);
    fetchInsightsOverview(days, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setOverview(data);
        setOverviewLoading(false);
      })
      .catch((error) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setOverviewError(toErrorMessage(error));
        setOverviewLoading(false);
      });
    return () => controller.abort();
  }, [days, refreshKey]);

  // ── Efek: pencarian fuzzy (debounced + abort) ──────────────────────────────
  useEffect(() => {
    if (!searchQuery) {
      setSearchResult(null);
      setSearchError(null);
      setSearchLoading(false);
      return;
    }
    if (searchRangeError) {
      setSearchResult(null);
      setSearchError(searchRangeError);
      setSearchLoading(false);
      return;
    }
    const controller = new AbortController();
    setSearchLoading(true);
    setSearchError(null);
    searchInsights(
      {
        q: searchQuery,
        types: searchTypes,
        page: searchPage,
        pageSize: searchPageSize,
        sort: searchSort,
        from: searchFrom || undefined,
        to: searchTo || undefined,
        unread: unreadOnly && notificationsSelected ? true : undefined,
      },
      controller.signal
    )
      .then((response) => {
        if (controller.signal.aborted) return;
        setSearchResult(response);
        setSearchLoading(false);
      })
      .catch((error) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setSearchResult(null);
        setSearchError(toErrorMessage(error));
        setSearchLoading(false);
      });
    return () => controller.abort();
  }, [
    searchQuery,
    searchTypes,
    searchSort,
    unreadOnly,
    notificationsSelected,
    searchFrom,
    searchTo,
    searchPage,
    searchPageSize,
    searchRangeError,
    refreshKey,
  ]);

  // ── Efek: katalog media (hanya saat tab Media aktif) ───────────────────────
  useEffect(() => {
    if (tab !== "media") return;
    if (mediaRangeError) {
      setMediaError(mediaRangeError);
      setMediaLoading(false);
      return;
    }
    const controller = new AbortController();
    setMediaLoading(true);
    setMediaError(null);
    fetchMediaCatalog(
      {
        q: mediaQuery || undefined,
        kind: mediaKind,
        mime: mediaMime || undefined,
        minSize: mediaMinSize > 0 ? mediaMinSize : undefined,
        page: mediaPage,
        pageSize: mediaPageSize,
        sort: mediaSort,
        from: mediaFrom || undefined,
        to: mediaTo || undefined,
      },
      controller.signal
    )
      .then((response) => {
        if (controller.signal.aborted) return;
        setMediaResult(response);
        setMediaLoading(false);
        if (response.meta.page !== mediaPage) setMediaPage(response.meta.page);
      })
      .catch((error) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setMediaError(toErrorMessage(error));
        setMediaLoading(false);
      });
    return () => controller.abort();
  }, [
    tab,
    mediaQuery,
    mediaKind,
    mediaMime,
    mediaMinSize,
    mediaSort,
    mediaFrom,
    mediaTo,
    mediaPage,
    mediaPageSize,
    mediaRangeError,
    refreshKey,
  ]);

  // ── Efek: drawer mobile (fokus, Esc, kunci scroll) ─────────────────────────
  useEffect(() => {
    if (!drawerOpen) return;
    drawerRestoreRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDrawerDragY(0);
    setDrawerDragging(false);
    drawerDragRef.current = null;
    const frame = window.requestAnimationFrame(() => drawerCloseRef.current?.focus());
    const scroller = document.getElementById("app-scroll");
    const previousScrollerOverflow = scroller?.style.overflowY ?? "";
    if (scroller) scroller.style.overflowY = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setDrawerOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey);
      if (scroller) scroller.style.overflowY = previousScrollerOverflow;
      const restore = drawerRestoreRef.current;
      if (restore && typeof restore.focus === "function") restore.focus();
    };
  }, [drawerOpen]);

  // ── Efek: batalkan ekspor yang sedang berjalan saat unmount ────────────────
  useEffect(() => {
    return () => exportAbortRef.current?.abort();
  }, []);

  // ── Efek: kunci scroll kontainer utama saat quick-view terbuka ─────────────
  useEffect(() => {
    if (!quickViewItem) return;
    const scroller = document.getElementById("app-scroll");
    const previous = scroller?.style.overflowY ?? "";
    if (scroller) scroller.style.overflowY = "hidden";
    return () => {
      if (scroller) scroller.style.overflowY = previous;
    };
  }, [quickViewItem]);

  // ── Handler pencarian ──────────────────────────────────────────────────────
  const selectAllTypes = useCallback(() => {
    setSearchTypes([...SEARCH_SOURCE_TYPES]);
    setSearchPage(1);
  }, []);

  const toggleSearchType = useCallback((type: SearchSourceType) => {
    setSearchPage(1);
    setSearchTypes((current) => {
      if (current.length === SEARCH_SOURCE_TYPES.length) return [type];
      if (current.includes(type)) {
        const next = current.filter((entry) => entry !== type);
        return next.length === 0 ? [...SEARCH_SOURCE_TYPES] : next;
      }
      return SEARCH_SOURCE_TYPES.filter((entry) => entry === type || current.includes(entry));
    });
  }, []);

  const clearSearch = useCallback(() => {
    setSearchInput("");
    setSearchPage(1);
    searchInputRef.current?.focus();
  }, []);

  const resetSearchFilters = useCallback(() => {
    setSearchInput("");
    setSearchTypes([...SEARCH_SOURCE_TYPES]);
    setSearchSort("relevance");
    setUnreadOnly(false);
    setSearchFrom("");
    setSearchTo("");
    setSearchPage(1);
    setSearchPageSize(6);
    searchInputRef.current?.focus();
  }, []);

  const applySuggestion = useCallback((term: string) => {
    setSearchInput(term);
    setSearchPage(1);
    setSearchFocusNonce((nonce) => nonce + 1);
  }, []);

  const goToSearchPage = useCallback((next: number) => {
    setSearchPage(next);
    window.requestAnimationFrame(() => {
      searchPanelRef.current?.scrollIntoView({
        behavior: prefersReducedMotion() ? "auto" : "smooth",
        block: "start",
      });
    });
  }, []);

  const hasActiveSearchFilters =
    searchInput.trim() !== "" ||
    !allTypesSelected ||
    searchSort !== "relevance" ||
    unreadOnly ||
    Boolean(searchFrom) ||
    Boolean(searchTo) ||
    searchPageSize !== 6;

  // ── Handler media ──────────────────────────────────────────────────────────
  const resetMediaFilters = useCallback(() => {
    setMediaInput("");
    setMediaKind("all");
    setMediaSort("recent");
    setMediaMime("");
    setMediaMinSize(0);
    setMediaFrom("");
    setMediaTo("");
    setMediaPage(1);
    setMediaPageSize(8);
  }, []);

  const goToMediaPage = useCallback((next: number) => {
    setMediaPage(next);
    window.requestAnimationFrame(() => {
      mediaPanelRef.current?.scrollIntoView({
        behavior: prefersReducedMotion() ? "auto" : "smooth",
        block: "start",
      });
    });
  }, []);

  const hasActiveMediaFilters =
    mediaInput.trim() !== "" ||
    mediaKind !== "all" ||
    mediaSort !== "recent" ||
    Boolean(mediaMime) ||
    mediaMinSize > 0 ||
    Boolean(mediaFrom) ||
    Boolean(mediaTo) ||
    mediaPageSize !== 8;

  // ── Handler ekspor ─────────────────────────────────────────────────────────
  const changeExportFormat = useCallback(
    (next: ExportFormat) => {
      setExportFormat(next);
      setExportError(null);
      if (next === "csv" && exportScope === "all") {
        setExportScope("media");
        upgradeToast.info("Cakupan disesuaikan ke Media", "Ekspor CSV memerlukan satu cakupan data.");
      }
    },
    [exportScope]
  );

  const changeExportScope = useCallback(
    (next: ExportScope) => {
      setExportScope(next);
      setExportError(null);
      if (next === "all" && exportFormat === "csv") setExportFormat("json");
    },
    [exportFormat]
  );

  const handleExport = useCallback(async () => {
    if (exporting) return;
    const validation = rangeError(exportFrom, exportTo);
    if (validation) {
      setExportError(validation);
      return;
    }
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setExporting(true);
    setExportError(null);
    try {
      const result = await exportInsights(
        {
          format: exportFormat,
          scope: exportScope,
          from: exportFrom || undefined,
          to: exportTo || undefined,
        },
        { signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      downloadBlob(result.blob, result.filename);
      setExportResult(result);
      upgradeToast.success("Ekspor selesai", `${result.filename} (${formatBytes(result.sizeBytes)}) sudah diunduh.`);
    } catch (error) {
      if (controller.signal.aborted || isAbortError(error)) return;
      const message = toErrorMessage(error);
      setExportError(message);
      upgradeToast.error("Ekspor gagal", message);
    } finally {
      if (exportAbortRef.current === controller) exportAbortRef.current = null;
      setExporting(false);
    }
  }, [exportFormat, exportFrom, exportScope, exportTo, exporting]);

  const cancelExport = useCallback(() => {
    exportAbortRef.current?.abort();
  }, []);

  // ── Handler drawer ─────────────────────────────────────────────────────────
  const onHandlePointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* pointer capture tidak didukung */
    }
    drawerDragRef.current = { startY: event.clientY, startTime: performance.now() };
    setDrawerDragging(true);
  }, []);

  const onHandlePointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = drawerDragRef.current;
    if (!drag) return;
    setDrawerDragY(Math.max(0, event.clientY - drag.startY));
  }, []);

  const finishHandleDrag = useCallback((event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const drag = drawerDragRef.current;
    if (!drag) return;
    drawerDragRef.current = null;
    setDrawerDragging(false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* abaikan */
    }
    const dy = Math.max(0, event.clientY - drag.startY);
    const elapsed = Math.max(1, performance.now() - drag.startTime);
    const velocity = dy / elapsed;
    if (!cancelled && (dy > 96 || (dy > 28 && velocity > 0.55))) {
      setDrawerOpen(false);
    } else {
      setDrawerDragY(0);
    }
  }, []);
  // ── Turunan tampilan ───────────────────────────────────────────────────────
  const statCards = overview
    ? [
        {
          key: "contacts",
          label: "Kontak tersimpan",
          value: formatNumber(overview.counts.contacts),
          icon: Users,
          tone: "",
        },
        {
          key: "conversations",
          label: `Percakapan · ${overview.counts.directConversations} direct / ${overview.counts.groupConversations} grup`,
          value: formatNumber(overview.counts.conversations),
          icon: MessagesSquare,
          tone: "is-violet",
        },
        {
          key: "messages",
          label: `Pesan terkirim · ${overview.period.days} hari`,
          value: formatNumber(overview.counts.messagesSentInPeriod),
          icon: Send,
          tone: "is-cyan",
        },
        {
          key: "unread",
          label: `Notifikasi belum dibaca · ${overview.counts.notificationsInPeriod} baru`,
          value: formatNumber(overview.counts.unreadNotifications),
          icon: BellRing,
          tone: "is-amber",
        },
        {
          key: "media",
          label: `Berkas media · ${overview.counts.activeTrackingSessions} sesi tracking`,
          value: formatNumber(overview.counts.mediaFiles),
          icon: ImageIcon,
          tone: "is-emerald",
        },
        {
          key: "bytes",
          label: "Total ukuran media",
          value: formatBytes(overview.counts.mediaBytes),
          icon: HardDrive,
          tone: "is-rose",
        },
      ]
    : [];

  const tabs = useMemo<TabItem<TabId>[]>(
    () => [
      {
        id: "search",
        label: "Cari",
        icon: Search,
        count: searchQuery && searchResult ? searchResult.meta.total : undefined,
      },
      {
        id: "media",
        label: "Media",
        icon: Images,
        count: mediaResult?.meta.total ?? overview?.counts.mediaFiles,
      },
      { id: "export", label: "Ekspor", icon: Download },
      { id: "guide", label: "Panduan", icon: BookOpen },
    ],
    [mediaResult, overview, searchQuery, searchResult]
  );

  const mediaSummary = mediaResult?.summary ?? null;

  const galleryItems = useMemo<AdvancedMediaItem[]>(() => {
    return (mediaResult?.items ?? []).map((item) => {
      const senderName = item.sender?.displayName ?? item.sender?.username ?? "Sistem";
      const meta: Array<{ label: string; value: string }> = [];
      if (item.durationMs) meta.push({ label: "Durasi", value: String(item.durationMs) });
      if (item.width && item.height) meta.push({ label: "Dimensi", value: `${item.width}×${item.height}` });
      meta.push({ label: "Pengirim", value: senderName });
      meta.push({ label: "Percakapan", value: item.conversation.name });
      meta.push({ label: "Tanggal", value: formatDateTime(item.createdAt) });
      return {
        id: item.id,
        title: item.fileName,
        caption: `${item.conversation.name} · ${senderName} · ${formatDateTime(item.createdAt)}`,
        subtitle: item.conversation.name,
        mediaKind: item.mediaKind,
        mimeType: item.mimeType,
        size: item.size,
        dateLabel: formatDateShort(item.createdAt),
        src: item.src,
        resolveSrc: DEMO || item.src ? undefined : () => resolveMediaDownloadUrl(item.key),
        meta,
      };
    });
  }, [mediaResult]);

  const drawerActions = useMemo<Array<{ id: string; label: string; icon: LucideIcon; run: () => void }>>(
    () => [
      {
        id: "focus-search",
        label: "Fokus pencarian",
        icon: Search,
        run: () => {
          setDrawerOpen(false);
          requestSearchFocus();
        },
      },
      {
        id: "refresh",
        label: "Segarkan data",
        icon: RefreshCw,
        run: () => {
          setDrawerOpen(false);
          handleManualRefresh();
        },
      },
      {
        id: "copy-link",
        label: "Salin tautan",
        icon: Link2,
        run: () => {
          setDrawerOpen(false);
          copyCurrentLink();
        },
      },
      {
        id: "export-json",
        label: "Ekspor JSON",
        icon: FileJson,
        run: () => {
          setDrawerOpen(false);
          setExportFormat("json");
          setExportScope("all");
          setExportError(null);
          setTab("export");
          scrollToTabs();
        },
      },
      {
        id: "export-csv-media",
        label: "CSV media",
        icon: FileSpreadsheet,
        run: () => {
          setDrawerOpen(false);
          setExportFormat("csv");
          setExportScope("media");
          setExportError(null);
          setTab("export");
          scrollToTabs();
        },
      },
      {
        id: "guide",
        label: "Panduan & pintasan",
        icon: BookOpen,
        run: () => {
          setDrawerOpen(false);
          setTab("guide");
          scrollToTabs();
        },
      },
    ],
    [copyCurrentLink, handleManualRefresh, requestSearchFocus, scrollToTabs]
  );

  const quickMetaEntries = quickViewItem
    ? Object.entries(quickViewItem.meta).filter(
        ([key, value]) =>
          key !== "source" && key !== "avatarUrl" && value !== null && value !== undefined && value !== ""
      )
    : [];
  const QuickIcon = quickViewItem ? ITEM_TYPE_ICON[quickViewItem.type] : Info;

  const copyQuickViewDetail = useCallback(() => {
    if (!quickViewItem) return;
    if (!navigator.clipboard?.writeText) {
      upgradeToast.error("Gagal menyalin", "Browser tidak menyediakan akses clipboard.");
      return;
    }
    const payload = JSON.stringify(
      {
        type: quickViewItem.type,
        id: quickViewItem.id,
        title: quickViewItem.title,
        subtitle: quickViewItem.subtitle,
        snippet: quickViewItem.snippet,
        createdAt: quickViewItem.createdAt,
        score: quickViewItem.score,
        matchedFields: quickViewItem.matchedFields,
        meta: quickViewItem.meta,
      },
      null,
      2
    );
    navigator.clipboard
      .writeText(payload)
      .then(() => upgradeToast.success("Detail disalin", "Representasi JSON hasil pencarian ada di clipboard."))
      .catch(() => upgradeToast.error("Gagal menyalin", "Browser menolak akses clipboard."));
  }, [quickViewItem]);

  return (
    <div className="rtu-shell">
      {/* ── HERO ─────────────────────────────────────────────────────────── */}
      <section className="rtu-hero" aria-labelledby="rtu-insights-title">
        <span className="rtu-hero__mesh" aria-hidden="true" />
        <span className="rtu-hero__orb rtu-hero__orb--a" aria-hidden="true" />
        <span className="rtu-hero__orb rtu-hero__orb--b" aria-hidden="true" />
        <span className="rtu-hero__orb rtu-hero__orb--c" aria-hidden="true" />
        <div className="rtu-hero__content">
          <span className="rtu-eyebrow">
            <Sparkles size={14} aria-hidden="true" /> Insights Workspace · lapisan v5
          </span>
          <h1 id="rtu-insights-title">
            Jelajahi data chat dengan <span>pencarian cerdas</span> dan galeri media.
          </h1>
          <p>
            Satu ruang kerja untuk mencari lintas pengguna, kontak, percakapan, pesan, dan notifikasi dengan
            pencarian fuzzy, menelusuri katalog media lewat lightbox interaktif, serta mengekspor data workspace
            dalam format JSON atau CSV.
          </p>
          <div className="rtu-hero__actions">
            <button type="button" className="rtu-btn rtu-btn--primary" onClick={requestSearchFocus}>
              <Search size={16} aria-hidden="true" /> Mulai mencari
            </button>
            <button
              type="button"
              className="rtu-btn rtu-btn--ghost"
              onClick={() => goToTabFromBar("media")}
            >
              <Images size={16} aria-hidden="true" /> Buka galeri media
            </button>
            <button
              type="button"
              className="rtu-btn rtu-btn--ghost"
              onClick={() => goToTabFromBar("export")}
            >
              <Download size={16} aria-hidden="true" /> Ekspor data
            </button>
          </div>
          <div className="rtu-hero__hint" style={{ flexWrap: "wrap" }}>
            <span className="rtu-kbd">/</span> fokus pencarian
            <span aria-hidden="true">·</span>
            <span className="rtu-kbd">Ctrl</span> + <span className="rtu-kbd">K</span> command palette
            <span aria-hidden="true">·</span>
            <span className="rtu-kbd">Esc</span> tutup panel
          </div>
          <div className="rtu-hero__stats">
            <span className={cn("rtu-badge", DEMO ? "rtu-badge--warning" : "rtu-badge--success")}>
              {DEMO ? "Mode Demo · data lokal" : "Mode Live · API v1"}
            </span>
            <span className="rtu-badge">Periode {days} hari</span>
            {overview && (
              <span className="rtu-badge">
                <Clock size={12} aria-hidden="true" /> Diperbarui {formatRelativeTime(overview.generatedAt)}
              </span>
            )}
            <span className="rtu-badge rtu-badge--accent">
              <ShieldCheck size={12} aria-hidden="true" /> Rate limit &amp; CSRF aktif di mode live
            </span>
          </div>
        </div>
      </section>

      {/* ── RINGKASAN ────────────────────────────────────────────────────── */}
      <section aria-label="Ringkasan statistik workspace">
        <div className="rtu-panel-head" style={{ marginBottom: 12 }}>
          <div>
            <h2>
              <BarChart3 size={18} aria-hidden="true" /> Ringkasan workspace
            </h2>
            <p>
              {overview
                ? `Statistik ${formatDateShort(overview.period.from)} – ${formatDateShort(overview.period.to)}${DEMO ? " · data contoh lokal" : " · agregat langsung dari database"}.`
                : "Memuat ringkasan aktivitas dan penyimpanan workspace…"}
            </p>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <div className="rtu-segmented" role="group" aria-label="Pilih periode ringkasan">
              {DAYS_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={cn(days === option && "is-active")}
                  aria-pressed={days === option}
                  onClick={() => setDays(option)}
                >
                  {option} hari
                </button>
              ))}
            </div>
            <Tooltip label="Segarkan data Insights" placement="bottom">
              <button
                type="button"
                className="rtu-icon-btn"
                aria-label="Segarkan data Insights"
                onClick={handleManualRefresh}
                disabled={overviewLoading}
              >
                <RefreshCw size={17} className={overviewLoading ? "animate-spin" : undefined} aria-hidden="true" />
              </button>
            </Tooltip>
          </div>
        </div>

        {overviewLoading && !overview ? (
          <StatGridSkeleton count={6} />
        ) : overviewError && !overview ? (
          <ErrorState message={overviewError} onRetry={() => setRefreshKey((key) => key + 1)} />
        ) : overview ? (
          <div
            className="rtu-stat-grid"
            aria-busy={overviewLoading}
            style={{ opacity: overviewLoading ? 0.65 : 1, transition: "opacity 0.2s ease" }}
          >
            {statCards.map((card, index) => {
              const Icon = card.icon;
              return (
                <Reveal key={card.key} delay={index * 45}>
                  <article className="rtu-stat" title={card.label} style={{ height: "100%" }}>
                    <span className={cn("rtu-stat__icon", card.tone)} aria-hidden="true">
                      <Icon size={20} />
                    </span>
                    <div className="rtu-stat__body">
                      <div className="rtu-stat__value">{card.value}</div>
                      <div className="rtu-stat__label">{card.label}</div>
                    </div>
                  </article>
                </Reveal>
              );
            })}
          </div>
        ) : null}
      </section>

      {/* ── TAB ──────────────────────────────────────────────────────────── */}
      <div ref={tabsAnchorRef} style={{ scrollMarginTop: 12 }}>
        <AnimatedTabs
          tabs={tabs}
          active={tab}
          onChange={setTab}
          ariaLabel="Bagian Insights"
          pillId="rtu-insights"
        />
      </div>

      {/* ── TAB: CARI ────────────────────────────────────────────────────── */}
      {tab === "search" && (
        <div
          id="rtu-insights-panel-search"
          role="tabpanel"
          aria-labelledby="rtu-insights-tab-search"
          className="rtu-tabpanel"
        >
          <div className="rtu-search-layout">
            <section
              ref={searchPanelRef}
              className="rtu-panel"
              aria-label="Pencarian lintas data"
              style={{ scrollMarginTop: 12 }}
            >
              <div className="rtu-search-box">
                <Search size={20} aria-hidden="true" />
                <input
                  ref={searchInputRef}
                  data-rtu-search
                  type="search"
                  value={searchInput}
                  onChange={(event) => {
                    setSearchInput(event.target.value.slice(0, 120));
                    setSearchPage(1);
                  }}
                  placeholder="Cari pesan, pengguna, percakapan, notifikasi…"
                  aria-label="Kata kunci pencarian Insights"
                  maxLength={120}
                  autoComplete="off"
                  spellCheck={false}
                  enterKeyHint="search"
                />
                {searchLoading && <Loader2 size={18} className="animate-spin" aria-hidden="true" />}
                {searchInput && (
                  <button
                    type="button"
                    className="rtu-icon-btn"
                    aria-label="Bersihkan pencarian"
                    onClick={clearSearch}
                    style={{ width: 40, height: 40, minWidth: 40 }}
                  >
                    <X size={17} aria-hidden="true" />
                  </button>
                )}
                <span className="rtu-kbd" aria-hidden="true" style={{ marginRight: 6 }}>
                  /
                </span>
              </div>

              <div className="rtu-filters">
                <div className="rtu-filters__group" role="group" aria-label="Filter tipe data">
                  <span className="rtu-filters__label">Tipe</span>
                  <button
                    type="button"
                    className={cn("rtu-chip", allTypesSelected && "is-active")}
                    aria-pressed={allTypesSelected}
                    onClick={selectAllTypes}
                  >
                    Semua
                  </button>
                  {SEARCH_SOURCE_TYPES.map((type) => {
                    const Icon = SEARCH_FILTER_ICON[type];
                    const active = !allTypesSelected && searchTypes.includes(type);
                    return (
                      <button
                        key={type}
                        type="button"
                        className={cn("rtu-chip", active && "is-active")}
                        aria-pressed={active}
                        onClick={() => toggleSearchType(type)}
                      >
                        <Icon size={14} aria-hidden="true" />
                        {SEARCH_TYPE_LABELS[type]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rtu-filters">
                <div className="rtu-filters__group">
                  <label className="rtu-filters__label" htmlFor="rtu-search-sort">
                    Urut
                  </label>
                  <select
                    id="rtu-search-sort"
                    className="rtu-select"
                    value={searchSort}
                    onChange={(event) => {
                      setSearchSort(event.target.value as SearchSortMode);
                      setSearchPage(1);
                    }}
                  >
                    {(Object.keys(SEARCH_SORT_LABEL) as SearchSortMode[]).map((sort) => (
                      <option key={sort} value={sort}>
                        {SEARCH_SORT_LABEL[sort]}
                      </option>
                    ))}
                  </select>
                  <label
                    className="rtu-check"
                    title={
                      notificationsSelected
                        ? "Hanya tampilkan notifikasi yang belum dibaca"
                        : "Aktifkan tipe Notifikasi untuk memakai filter ini"
                    }
                  >
                    <input
                      type="checkbox"
                      checked={unreadOnly}
                      disabled={!notificationsSelected}
                      onChange={(event) => {
                        setUnreadOnly(event.target.checked);
                        setSearchPage(1);
                      }}
                    />
                    Belum dibaca
                  </label>
                </div>
                <div className="rtu-filters__group">
                  <span className="rtu-filters__label">Tanggal</span>
                  <input
                    type="date"
                    className="rtu-input"
                    value={searchFrom}
                    max={searchTo || TODAY_ISO}
                    onChange={(event) => {
                      setSearchFrom(event.target.value);
                      setSearchPage(1);
                    }}
                    aria-label="Pencarian dari tanggal"
                    title="Dari tanggal"
                    style={{ maxWidth: 156 }}
                  />
                  <span aria-hidden="true" style={{ color: "var(--rtu-muted)" }}>
                    –
                  </span>
                  <input
                    type="date"
                    className="rtu-input"
                    value={searchTo}
                    min={searchFrom || undefined}
                    max={TODAY_ISO}
                    onChange={(event) => {
                      setSearchTo(event.target.value);
                      setSearchPage(1);
                    }}
                    aria-label="Pencarian sampai tanggal"
                    title="Sampai tanggal"
                    style={{ maxWidth: 156 }}
                  />
                </div>
                <div className="rtu-filters__group">
                  <label className="rtu-filters__label" htmlFor="rtu-search-pagesize">
                    Per hal.
                  </label>
                  <select
                    id="rtu-search-pagesize"
                    className="rtu-select"
                    value={searchPageSize}
                    onChange={(event) => {
                      setSearchPageSize(Number(event.target.value));
                      setSearchPage(1);
                    }}
                  >
                    {SEARCH_PAGE_SIZES.map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                </div>
                <span className="rtu-toolbar-spacer" />
                {hasActiveSearchFilters && (
                  <button type="button" className="rtu-btn rtu-btn--ghost rtu-btn--sm" onClick={resetSearchFilters}>
                    <RotateCcw size={14} aria-hidden="true" /> Reset filter
                  </button>
                )}
              </div>

              {searchRangeError && (
                <p role="alert" style={{ margin: "10px 0 0", fontSize: 12, fontWeight: 600, color: "#e11d48" }}>
                  {searchRangeError}
                </p>
              )}

              <div className="rtu-panel-head" style={{ marginTop: 18, marginBottom: 10 }}>
                <div>
                  <h2 style={{ fontSize: 15 }}>
                    <Sparkles size={16} aria-hidden="true" /> Hasil pencarian
                  </h2>
                  <p aria-live="polite">
                    {searchQuery
                      ? searchLoading
                        ? `Mencari “${truncateText(searchQuery, 40)}”…`
                        : searchResult
                          ? `${formatNumber(searchResult.meta.total)} hasil untuk “${truncateText(searchQuery, 40)}” · ${searchResult.meta.tookMs} ms`
                          : `Kata kunci: “${truncateText(searchQuery, 40)}”`
                      : "Ketik kata kunci untuk mencari lintas pengguna, kontak, percakapan, pesan, dan notifikasi."}
                  </p>
                </div>
                {searchResult?.meta.cacheHit && searchQuery && !searchLoading && (
                  <span className="rtu-badge rtu-badge--success">Cache TTL</span>
                )}
              </div>

              {!searchQuery ? (
                <EmptyState
                  icon={Search}
                  title="Mulai pencarian lintas data"
                  action={
                    <div className="rtu-filters" style={{ justifyContent: "center", marginTop: 4 }}>
                      {SEARCH_SUGGESTIONS.map((term) => (
                        <button
                          key={term}
                          type="button"
                          className="rtu-chip"
                          onClick={() => applySuggestion(term)}
                        >
                          {term}
                        </button>
                      ))}
                    </div>
                  }
                >
                  Coba kata kunci seperti nama pengguna, isi pesan, nama grup, atau judul notifikasi. Pencarian
                  berjalan otomatis 300 ms setelah kamu berhenti mengetik.
                </EmptyState>
              ) : searchError ? (
                <ErrorState message={searchError} onRetry={() => setRefreshKey((key) => key + 1)} />
              ) : searchLoading ? (
                <ResultListSkeleton count={Math.min(searchPageSize, 6)} />
              ) : searchResult && searchResult.items.length === 0 ? (
                <EmptyState
                  icon={AlertTriangle}
                  title="Tidak ada hasil yang cocok"
                  action={
                    <button type="button" className="rtu-btn rtu-btn--ghost rtu-btn--sm" onClick={resetSearchFilters}>
                      <RotateCcw size={14} aria-hidden="true" /> Reset filter
                    </button>
                  }
                >
                  Tidak ada data yang cocok dengan “{truncateText(searchQuery, 60)}” pada filter saat ini. Coba kata
                  kunci yang lebih pendek, longgarkan rentang tanggal, atau aktifkan tipe data lain.
                </EmptyState>
              ) : searchResult ? (
                <>
                  <div className="rtu-results" aria-live="polite" aria-busy={searchLoading}>
                    {searchResult.items.map((item) => {
                      const TypeIcon = ITEM_TYPE_ICON[item.type];
                      return (
                        <button
                          key={`${item.type}-${item.id}`}
                          type="button"
                          className="rtu-result"
                          onClick={() => setQuickViewItem(item)}
                          aria-label={`Lihat detail ${ITEM_TYPE_LABEL[item.type]}: ${item.title}`}
                        >
                          <span className={cn("rtu-result__icon", `is-${item.type}`)} aria-hidden="true">
                            <TypeIcon size={19} />
                          </span>
                          <span className="rtu-result__main">
                            <span className="rtu-result__title">
                              <HighlightedText text={item.title} query={searchQuery} />
                            </span>
                            <span className="rtu-result__subtitle">
                              {item.subtitle} · {formatRelativeTime(item.createdAt)}
                            </span>
                            {item.snippet && (
                              <span className="rtu-result__snippet">
                                <HighlightedText text={item.snippet} query={searchQuery} />
                              </span>
                            )}
                            {item.matchedFields.length > 0 && (
                              <span className="rtu-meta-row" style={{ marginTop: 8 }}>
                                {item.matchedFields.slice(0, 4).map((field) => (
                                  <span key={field} className="rtu-badge">
                                    Cocok: {field}
                                  </span>
                                ))}
                              </span>
                            )}
                          </span>
                          <span className="rtu-result__side">
                            <span className="rtu-badge rtu-badge--accent">{ITEM_TYPE_LABEL[item.type]}</span>
                            {item.score > 0 && <span className="rtu-badge">Skor {item.score.toFixed(2)}</span>}
                            <span className="rtu-result__time" title={formatDateTime(item.createdAt)}>
                              {formatRelativeTime(item.createdAt)}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <Pagination
                    page={searchResult.meta.page}
                    totalPages={searchResult.meta.totalPages}
                    total={searchResult.meta.total}
                    pageSize={searchResult.meta.pageSize}
                    onChange={goToSearchPage}
                  />
                </>
              ) : null}
            </section>

            <aside className="rtu-side-card" aria-label="Saran dan ringkasan pencarian">
              <div className="rtu-panel rtu-side-card">
                <div className="rtu-panel-head" style={{ marginBottom: 0 }}>
                  <div>
                    <h2 style={{ fontSize: 15 }}>
                      <Sparkles size={16} aria-hidden="true" /> Saran cepat
                    </h2>
                  </div>
                </div>
                <div className="rtu-filters" style={{ marginTop: 0 }}>
                  {SEARCH_SUGGESTIONS.map((term) => (
                    <button key={term} type="button" className="rtu-chip" onClick={() => applySuggestion(term)}>
                      {term}
                    </button>
                  ))}
                </div>
                <p className="rtu-side-note">
                  Pencarian bersifat fuzzy: salah ketik sedikit atau potongan kata tetap bisa menemukan hasil. Skor
                  tertinggi muncul lebih dulu saat urutan “Relevansi” dipilih.
                </p>
              </div>
              <div className="rtu-panel rtu-side-card">
                <div className="rtu-panel-head" style={{ marginBottom: 0 }}>
                  <div>
                    <h2 style={{ fontSize: 15 }}>
                      <Info size={16} aria-hidden="true" /> Ringkasan aktif
                    </h2>
                  </div>
                </div>
                <ul className="rtu-summary-list">
                  <li>
                    <span>Kata kunci</span>
                    <span>{searchQuery ? `“${truncateText(searchQuery, 18)}”` : "—"}</span>
                  </li>
                  <li>
                    <span>Tipe data</span>
                    <span style={{ textAlign: "right", overflowWrap: "anywhere", maxWidth: "62%" }}>
                      {allTypesSelected ? "Semua" : searchTypes.map((type) => SEARCH_TYPE_LABELS[type]).join(", ")}
                    </span>
                  </li>
                  <li>
                    <span>Urutan</span>
                    <span>{SEARCH_SORT_LABEL[searchSort]}</span>
                  </li>
                  <li>
                    <span>Rentang</span>
                    <span>
                      {searchFrom || searchTo ? `${searchFrom || "awal"} → ${searchTo || "kini"}` : "Semua waktu"}
                    </span>
                  </li>
                  <li>
                    <span>Total hasil</span>
                    <span>{searchResult && searchQuery ? formatNumber(searchResult.meta.total) : "—"}</span>
                  </li>
                  <li>
                    <span>Durasi kueri</span>
                    <span>{searchResult && searchQuery ? `${searchResult.meta.tookMs} ms` : "—"}</span>
                  </li>
                </ul>
              </div>
            </aside>
          </div>
        </div>
      )}
      {/* ── TAB: MEDIA ───────────────────────────────────────────────────── */}
      {tab === "media" && (
        <div
          id="rtu-insights-panel-media"
          role="tabpanel"
          aria-labelledby="rtu-insights-tab-media"
          className="rtu-tabpanel"
        >
          <section
            ref={mediaPanelRef}
            className="rtu-panel"
            aria-label="Katalog media"
            style={{ scrollMarginTop: 12 }}
          >
            <div className="rtu-panel-head">
              <div>
                <h2>
                  <Images size={18} aria-hidden="true" /> Katalog media
                </h2>
                <p>
                  Jelajahi gambar, video, audio, dan dokumen yang dibagikan di percakapanmu. Pratinjau dimuat
                  bertahap saat terlihat di layar.
                </p>
              </div>
              <button
                type="button"
                className="rtu-btn rtu-btn--ghost rtu-btn--sm"
                onClick={handleManualRefresh}
                disabled={mediaLoading}
              >
                <RefreshCw size={15} className={mediaLoading ? "animate-spin" : undefined} aria-hidden="true" /> Muat
                ulang
              </button>
            </div>

            <div className="rtu-filters" style={{ marginTop: 0 }}>
              <div className="rtu-filters__group" role="group" aria-label="Filter jenis media">
                <span className="rtu-filters__label">Jenis</span>
                <button
                  type="button"
                  className={cn("rtu-chip", mediaKind === "all" && "is-active")}
                  aria-pressed={mediaKind === "all"}
                  onClick={() => {
                    setMediaKind("all");
                    setMediaPage(1);
                  }}
                >
                  Semua{" "}
                  <span className="rtu-chip__count">
                    {formatNumber(mediaSummary?.totalFiles ?? overview?.counts.mediaFiles ?? 0)}
                  </span>
                </button>
                {MEDIA_KINDS.map((kind) => {
                  const Icon = MEDIA_KIND_ICON[kind];
                  const files = mediaSummary?.byKind[kind].files ?? overview?.mediaByKind[kind]?.files ?? 0;
                  const bytes = mediaSummary?.byKind[kind].bytes ?? overview?.mediaByKind[kind]?.bytes ?? 0;
                  return (
                    <button
                      key={kind}
                      type="button"
                      className={cn("rtu-chip", mediaKind === kind && "is-active")}
                      aria-pressed={mediaKind === kind}
                      title={`${MEDIA_KIND_LABELS[kind]} · ${formatNumber(files)} berkas · ${formatBytes(bytes)}`}
                      onClick={() => {
                        setMediaKind(kind);
                        setMediaPage(1);
                      }}
                    >
                      <Icon size={14} aria-hidden="true" />
                      {MEDIA_KIND_LABELS[kind]}{" "}
                      <span className="rtu-chip__count">{formatNumber(files)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rtu-search-box" style={{ marginTop: 12, minHeight: 48 }}>
              <Search size={18} aria-hidden="true" />
              <input
                type="search"
                value={mediaInput}
                onChange={(event) => {
                  setMediaInput(event.target.value.slice(0, 100));
                  setMediaPage(1);
                }}
                placeholder="Cari nama berkas media…"
                aria-label="Cari nama berkas media"
                maxLength={100}
                autoComplete="off"
                spellCheck={false}
                style={{ minHeight: 42 }}
              />
              {mediaLoading && <Loader2 size={17} className="animate-spin" aria-hidden="true" />}
              {mediaInput && (
                <button
                  type="button"
                  className="rtu-icon-btn"
                  aria-label="Bersihkan pencarian media"
                  onClick={() => {
                    setMediaInput("");
                    setMediaPage(1);
                  }}
                  style={{ width: 40, height: 40, minWidth: 40 }}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="rtu-filters">
              <div className="rtu-filters__group">
                <label className="rtu-filters__label" htmlFor="rtu-media-sort">
                  Urut
                </label>
                <select
                  id="rtu-media-sort"
                  className="rtu-select"
                  value={mediaSort}
                  onChange={(event) => {
                    setMediaSort(event.target.value as MediaSortMode);
                    setMediaPage(1);
                  }}
                >
                  {(Object.keys(MEDIA_SORT_LABEL) as MediaSortMode[]).map((sort) => (
                    <option key={sort} value={sort}>
                      {MEDIA_SORT_LABEL[sort]}
                    </option>
                  ))}
                </select>
                <label className="rtu-filters__label" htmlFor="rtu-media-mime">
                  MIME
                </label>
                <select
                  id="rtu-media-mime"
                  className="rtu-select"
                  value={mediaMime}
                  onChange={(event) => {
                    setMediaMime(event.target.value);
                    setMediaPage(1);
                  }}
                  style={{ maxWidth: 210 }}
                >
                  {MIME_OPTIONS.map((option) => (
                    <option key={option.value || "all"} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <label className="rtu-filters__label" htmlFor="rtu-media-minsize">
                  Ukuran
                </label>
                <select
                  id="rtu-media-minsize"
                  className="rtu-select"
                  value={mediaMinSize}
                  onChange={(event) => {
                    setMediaMinSize(Number(event.target.value));
                    setMediaPage(1);
                  }}
                >
                  {MIN_SIZE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="rtu-filters__group">
                <span className="rtu-filters__label">Tanggal</span>
                <input
                  type="date"
                  className="rtu-input"
                  value={mediaFrom}
                  max={mediaTo || TODAY_ISO}
                  onChange={(event) => {
                    setMediaFrom(event.target.value);
                    setMediaPage(1);
                  }}
                  aria-label="Media dari tanggal"
                  title="Dari tanggal"
                  style={{ maxWidth: 156 }}
                />
                <span aria-hidden="true" style={{ color: "var(--rtu-muted)" }}>
                  –
                </span>
                <input
                  type="date"
                  className="rtu-input"
                  value={mediaTo}
                  min={mediaFrom || undefined}
                  max={TODAY_ISO}
                  onChange={(event) => {
                    setMediaTo(event.target.value);
                    setMediaPage(1);
                  }}
                  aria-label="Media sampai tanggal"
                  title="Sampai tanggal"
                  style={{ maxWidth: 156 }}
                />
              </div>
              <div className="rtu-filters__group">
                <label className="rtu-filters__label" htmlFor="rtu-media-pagesize">
                  Per hal.
                </label>
                <select
                  id="rtu-media-pagesize"
                  className="rtu-select"
                  value={mediaPageSize}
                  onChange={(event) => {
                    setMediaPageSize(Number(event.target.value));
                    setMediaPage(1);
                  }}
                >
                  {MEDIA_PAGE_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </div>
              <span className="rtu-toolbar-spacer" />
              {hasActiveMediaFilters && (
                <button type="button" className="rtu-btn rtu-btn--ghost rtu-btn--sm" onClick={resetMediaFilters}>
                  <RotateCcw size={14} aria-hidden="true" /> Reset filter
                </button>
              )}
            </div>

            {mediaRangeError && (
              <p role="alert" style={{ margin: "10px 0 0", fontSize: 12, fontWeight: 600, color: "#e11d48" }}>
                {mediaRangeError}
              </p>
            )}

            <div style={{ marginTop: 16 }}>
              {mediaLoading && !mediaResult ? (
                <GallerySkeleton count={8} />
              ) : mediaError ? (
                <ErrorState message={mediaError} onRetry={() => setRefreshKey((key) => key + 1)} />
              ) : mediaResult && mediaResult.items.length === 0 ? (
                <EmptyState
                  icon={Images}
                  title="Belum ada media yang cocok"
                  action={
                    hasActiveMediaFilters ? (
                      <button type="button" className="rtu-btn rtu-btn--ghost rtu-btn--sm" onClick={resetMediaFilters}>
                        <RotateCcw size={14} aria-hidden="true" /> Reset filter
                      </button>
                    ) : undefined
                  }
                >
                  Ubah filter jenis, MIME, ukuran, atau rentang tanggal untuk melihat berkas lain.
                </EmptyState>
              ) : mediaResult ? (
                <>
                  <p className="rtu-page-info" style={{ margin: "0 0 10px" }} aria-live="polite">
                    Menampilkan {formatNumber(mediaResult.items.length)} dari{" "}
                    {formatNumber(mediaResult.meta.total)} berkas · total katalog{" "}
                    {formatNumber(mediaResult.summary.totalFiles)} berkas (
                    {formatBytes(mediaResult.summary.totalBytes)})
                    {mediaResult.meta.cacheHit ? " · cache TTL" : ""}
                  </p>
                  <div
                    style={{ opacity: mediaLoading ? 0.6 : 1, transition: "opacity 0.2s ease" }}
                    aria-busy={mediaLoading}
                  >
                    {galleryItems.length > 0 ? (
                      <AdvancedMediaGallery items={galleryItems} title="Galeri media Insights" />
                    ) : (
                      <EmptyState icon={Images} title="Tidak ada media pada halaman ini">
                        Halaman berada di luar jangkauan data. Gunakan tombol sebelumnya untuk kembali.
                      </EmptyState>
                    )}
                  </div>
                  <Pagination
                    page={mediaResult.meta.page}
                    totalPages={mediaResult.meta.totalPages}
                    total={mediaResult.meta.total}
                    pageSize={mediaResult.meta.pageSize}
                    onChange={goToMediaPage}
                  />
                </>
              ) : null}
            </div>
          </section>
        </div>
      )}
      {/* ── TAB: EKSPOR ──────────────────────────────────────────────────── */}
      {tab === "export" && (
        <div
          id="rtu-insights-panel-export"
          role="tabpanel"
          aria-labelledby="rtu-insights-tab-export"
          className="rtu-tabpanel"
        >
          <div className="rtu-export-grid">
            <section className="rtu-panel" aria-label="Formulir ekspor data">
              <div className="rtu-panel-head">
                <div>
                  <h2>
                    <Download size={18} aria-hidden="true" /> Ekspor data workspace
                  </h2>
                  <p>Unduh salinan data dalam format JSON (semua cakupan) atau CSV (satu cakupan per berkas).</p>
                </div>
              </div>

              <div className="rtu-form-grid">
                <div className="rtu-field">
                  <span id="rtu-export-format-label">Format berkas</span>
                  <div className="rtu-segmented" role="group" aria-labelledby="rtu-export-format-label">
                    {(["json", "csv"] as ExportFormat[]).map((format) => (
                      <button
                        key={format}
                        type="button"
                        className={cn(exportFormat === format && "is-active")}
                        aria-pressed={exportFormat === format}
                        onClick={() => changeExportFormat(format)}
                      >
                        {format === "json" ? (
                          <>
                            <FileJson size={15} aria-hidden="true" /> JSON
                          </>
                        ) : (
                          <>
                            <FileSpreadsheet size={15} aria-hidden="true" /> CSV
                          </>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="rtu-field">
                  <span>Cakupan data</span>
                  <select
                    className="rtu-select"
                    value={exportScope}
                    onChange={(event) => changeExportScope(event.target.value as ExportScope)}
                  >
                    <option value="all" disabled={exportFormat === "csv"}>
                      {EXPORT_SCOPE_LABELS.all}
                      {exportFormat === "csv" ? " (khusus JSON)" : ""}
                    </option>
                    {(Object.keys(EXPORT_SCOPE_LABELS) as ExportScope[])
                      .filter((scope) => scope !== "all")
                      .map((scope) => (
                        <option key={scope} value={scope}>
                          {EXPORT_SCOPE_LABELS[scope]}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="rtu-field">
                  <span>Dari tanggal (opsional)</span>
                  <input
                    type="date"
                    className="rtu-input"
                    value={exportFrom}
                    max={exportTo || TODAY_ISO}
                    onChange={(event) => {
                      setExportFrom(event.target.value);
                      setExportError(null);
                    }}
                  />
                </label>
                <label className="rtu-field">
                  <span>Sampai tanggal (opsional)</span>
                  <input
                    type="date"
                    className="rtu-input"
                    value={exportTo}
                    min={exportFrom || undefined}
                    max={TODAY_ISO}
                    onChange={(event) => {
                      setExportTo(event.target.value);
                      setExportError(null);
                    }}
                  />
                </label>
              </div>

              <div className="rtu-note" style={{ marginTop: 14 }}>
                <Info size={15} aria-hidden="true" />
                <span>{EXPORT_SCOPE_DESCRIPTION[exportScope]}</span>
              </div>

              {(exportRangeError || exportError) && (
                <p role="alert" style={{ margin: "12px 0 0", fontSize: 13, fontWeight: 600, color: "#e11d48" }}>
                  {exportRangeError ?? exportError}
                </p>
              )}

              <div className="rtu-export-actions">
                <button
                  type="button"
                  className="rtu-btn rtu-btn--primary"
                  onClick={handleExport}
                  disabled={exporting || Boolean(exportRangeError)}
                >
                  {exporting ? (
                    <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Download size={16} aria-hidden="true" />
                  )}
                  {exporting ? "Menyiapkan berkas…" : `Ekspor & unduh ${exportFormat.toUpperCase()}`}
                </button>
                {exporting && (
                  <button type="button" className="rtu-btn rtu-btn--ghost" onClick={cancelExport}>
                    <X size={16} aria-hidden="true" /> Batalkan
                  </button>
                )}
                {exportResult && !exporting && (
                  <span className="rtu-badge rtu-badge--success">
                    <CheckCircle2 size={12} aria-hidden="true" /> Terakhir:{" "}
                    {truncateText(exportResult.filename, 34)}
                  </span>
                )}
              </div>

              {exportResult && (
                <div className="rtu-note" role="status" style={{ marginTop: 14 }}>
                  <CheckCircle2 size={15} aria-hidden="true" />
                  <div>
                    <strong>{exportResult.filename}</strong> · {formatBytes(exportResult.sizeBytes)} ·{" "}
                    {exportResult.format.toUpperCase()} · {EXPORT_SCOPE_LABELS[exportResult.scope]}
                    {exportResult.counts && (
                      <div style={{ marginTop: 4 }}>
                        {Object.entries(exportResult.counts)
                          .map(([key, value]) => `${key}: ${formatNumber(value)}`)
                          .join(" · ")}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>

            <aside className="rtu-panel rtu-side-card" aria-label="Ringkasan ekspor">
              <div className="rtu-panel-head" style={{ marginBottom: 0 }}>
                <div>
                  <h2 style={{ fontSize: 16 }}>
                    <FileText size={17} aria-hidden="true" /> Ringkasan ekspor
                  </h2>
                  <p>Periksa pilihan sebelum mengunduh.</p>
                </div>
              </div>
              <ul className="rtu-summary-list">
                <li>
                  <span>Format</span>
                  <span>{exportFormat.toUpperCase()}</span>
                </li>
                <li>
                  <span>Cakupan</span>
                  <span>{EXPORT_SCOPE_LABELS[exportScope]}</span>
                </li>
                <li>
                  <span>Rentang</span>
                  <span style={{ textAlign: "right", overflowWrap: "anywhere", maxWidth: "64%" }}>
                    {exportFrom || exportTo ? `${exportFrom || "awal"} → ${exportTo || "kini"}` : "Semua waktu"}
                  </span>
                </li>
                <li>
                  <span>Batas rentang</span>
                  <span>Maks. {MAX_RANGE_DAYS} hari</span>
                </li>
                <li>
                  <span>Status</span>
                  <span>{exporting ? "Menyiapkan…" : exportResult ? formatBytes(exportResult.sizeBytes) : "Siap"}</span>
                </li>
              </ul>
              <div className="rtu-note">
                <ShieldCheck size={15} aria-hidden="true" />
                <span>
                  Di mode live, ekspor memakai token CSRF, header <code>x-csrf-token</code>, cookie kredensial, dan
                  dibatasi 12 ekspor per jam per pengguna. Di mode demo, berkas dibangun lokal di browser tanpa
                  request jaringan.
                </span>
              </div>
              {DEMO && (
                <div className="rtu-note">
                  <Info size={15} aria-hidden="true" />
                  <span>
                    Data demo bersifat fiktif dan deterministik; tanggal sistem hanya memengaruhi label waktu relatif.
                  </span>
                </div>
              )}
            </aside>
          </div>
        </div>
      )}

      {/* ── TAB: PANDUAN ─────────────────────────────────────────────────── */}
      {tab === "guide" && (
        <div
          id="rtu-insights-panel-guide"
          role="tabpanel"
          aria-labelledby="rtu-insights-tab-guide"
          className="rtu-tabpanel"
        >
          <section className="rtu-panel" aria-label="Panduan penggunaan Insights">
            <div className="rtu-panel-head">
              <div>
                <h2>
                  <BookOpen size={18} aria-hidden="true" /> Panduan penggunaan
                </h2>
                <p>
                  Semua yang perlu kamu ketahui tentang pencarian fuzzy, galeri media, ekspor, dan pintasan keyboard.
                </p>
              </div>
              <span className="rtu-badge rtu-badge--accent">
                <Sparkles size={12} aria-hidden="true" /> v5 · aditif
              </span>
            </div>

            <Accordion
              items={[
                {
                  id: "search",
                  title: "Pencarian fuzzy lintas data",
                  icon: Search,
                  defaultOpen: true,
                  content: (
                    <div style={{ display: "grid", gap: 8 }}>
                      <p style={{ margin: 0 }}>
                        Kata kunci dicocokkan ke beberapa bidang sekaligus: nama pengguna, nama tampilan, bio, nama dan
                        deskripsi percakapan, isi pesan, nama pengirim, serta judul dan isi notifikasi.
                      </p>
                      <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4 }}>
                        <li>Pencarian berjalan otomatis 300 ms setelah kamu berhenti mengetik dan permintaan lama dibatalkan.</li>
                        <li>Urutan “Relevansi” mengutamakan skor kecocokan; pilih “Terbaru” atau “Terlama” untuk urutan waktu.</li>
                        <li>Filter “Belum dibaca” hanya berlaku untuk tipe Notifikasi.</li>
                        <li>Klik kartu hasil untuk membuka quick-view berisi cuplikan, bidang yang cocok, dan metadata lengkap.</li>
                      </ul>
                    </div>
                  ),
                },
                {
                  id: "media",
                  title: "Galeri media dan lightbox interaktif",
                  icon: Images,
                  content: (
                    <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4 }}>
                      <li>Pratinjau gambar dimuat bertahap saat kartu masuk viewport; bila gagal, kartu menampilkan panel fallback yang tetap bisa dibuka.</li>
                      <li>Di mode live, tautan berkas diminta malas lewat endpoint unduhan bertanda tangan sehingga tidak ada URL publik permanen.</li>
                      <li>Di dalam lightbox: klik dua kali atau tombol + / − untuk zoom 100%–400%, seret untuk menggeser saat zoom, dan cubit (pinch) pada layar sentuh.</li>
                      <li>Geser kiri/kanan pada layar sentuh atau gunakan tombol panah untuk berpindah media; filmstrip di bawah menampilkan semua item.</li>
                      <li>Berkas dokumen, video, dan audio menampilkan panel informasi dengan tombol buka bila tautan tersedia.</li>
                    </ul>
                  ),
                },
                {
                  id: "export",
                  title: "Ekspor JSON dan CSV",
                  icon: Download,
                  content: (
                    <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4 }}>
                      <li>JSON dapat memuat semua cakupan sekaligus (media, notifikasi, aktivitas, percakapan); CSV hanya satu cakupan per berkas.</li>
                      <li>Memilih CSV saat cakupan “Semua data” aktif akan otomatis menyesuaikan cakupan ke Media.</li>
                      <li>Rentang tanggal bersifat opsional dengan batas maksimal 366 hari; tanggal awal tidak boleh melewati tanggal akhir.</li>
                      <li>Unduhan dibuat lewat object URL di browser lalu dibersihkan otomatis setelah beberapa detik.</li>
                    </ul>
                  ),
                },
                {
                  id: "shortcuts",
                  title: "Pintasan keyboard dan gerakan",
                  icon: Keyboard,
                  content: (
                    <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6 }}>
                      <li>
                        <span className="rtu-kbd">/</span> memfokuskan kolom pencarian Insights; <span className="rtu-kbd">Esc</span> menutup modal, lightbox, palette, atau drawer.
                      </li>
                      <li>
                        <span className="rtu-kbd">Ctrl</span> + <span className="rtu-kbd">K</span> membuka command palette untuk navigasi halaman, aksi cepat, dan mode tema.
                      </li>
                      <li>
                        Di lightbox: <span className="rtu-kbd">←</span> <span className="rtu-kbd">→</span> berpindah media, <span className="rtu-kbd">+</span> / <span className="rtu-kbd">−</span> zoom, <span className="rtu-kbd">0</span> mengatur ulang zoom.
                      </li>
                      <li>
                        Di tab: <span className="rtu-kbd">←</span> <span className="rtu-kbd">→</span> <span className="rtu-kbd">Home</span> <span className="rtu-kbd">End</span> memindahkan fokus antar-tab.
                      </li>
                      <li>Pada layar kecil, bar aksi bawah menyediakan Cari, Media, Ekspor, dan drawer Aksi yang bisa ditutup dengan geser ke bawah.</li>
                    </ul>
                  ),
                },
                {
                  id: "security",
                  title: "Keamanan, privasi, dan mode demo",
                  icon: ShieldCheck,
                  content: (
                    <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4 }}>
                      <li>Semua endpoint Insights memerlukan autentikasi, mengirim header <code>Cache-Control: no-store</code>, dan dibatasi laju per pengguna.</li>
                      <li>Endpoint ekspor dilindungi CSRF token ganda (cookie httpOnly + header), validasi skema ketat, audit trail, dan event queue.</li>
                      <li>Input pengguna disanitasi dan dibersihkan sebelum ditampilkan; penyorotan kecocokan merender teks polos, bukan HTML mentah.</li>
                      <li>Animasi latar, ripple, dan parallax otomatis dinonaktifkan saat sistem meminta <em>prefers-reduced-motion</em>.</li>
                      <li>Mode demo tidak mengirim request jaringan sama sekali: pencarian, katalog media, dan ekspor memakai fixture lokal di browser.</li>
                    </ul>
                  ),
                },
              ]}
            />

            <div className="rtu-filters" style={{ marginTop: 16 }}>
              <button type="button" className="rtu-btn rtu-btn--primary rtu-btn--sm" onClick={requestSearchFocus}>
                <Search size={15} aria-hidden="true" /> Coba pencarian
              </button>
              <button type="button" className="rtu-btn rtu-btn--ghost rtu-btn--sm" onClick={() => goToTabFromBar("media")}>
                <Images size={15} aria-hidden="true" /> Buka galeri
              </button>
              <button type="button" className="rtu-btn rtu-btn--ghost rtu-btn--sm" onClick={() => goToTabFromBar("export")}>
                <Download size={15} aria-hidden="true" /> Mulai ekspor
              </button>
            </div>
          </section>
        </div>
      )}
      {/* ── BAR AKSI MOBILE ──────────────────────────────────────────────── */}
      <nav className="rtu-mobile-bar" aria-label="Navigasi cepat Insights">
        <button
          type="button"
          className={cn("rtu-mobile-bar__item", tab === "search" && "is-active")}
          aria-pressed={tab === "search"}
          onClick={() => goToTabFromBar("search")}
        >
          <Search size={19} aria-hidden="true" />
          <span>Cari</span>
        </button>
        <button
          type="button"
          className={cn("rtu-mobile-bar__item", tab === "media" && "is-active")}
          aria-pressed={tab === "media"}
          onClick={() => goToTabFromBar("media")}
        >
          <Images size={19} aria-hidden="true" />
          <span>Media</span>
        </button>
        <button
          type="button"
          className={cn("rtu-mobile-bar__item", tab === "export" && "is-active")}
          aria-pressed={tab === "export"}
          onClick={() => goToTabFromBar("export")}
        >
          <Download size={19} aria-hidden="true" />
          <span>Ekspor</span>
        </button>
        <button
          type="button"
          className={cn("rtu-mobile-bar__item", drawerOpen && "is-active")}
          aria-pressed={drawerOpen}
          aria-haspopup="dialog"
          onClick={() => setDrawerOpen(true)}
        >
          <Menu size={19} aria-hidden="true" />
          <span>Aksi</span>
        </button>
      </nav>

      {/* ── DRAWER AKSI MOBILE ───────────────────────────────────────────── */}
      <AnimatePresence>
        {drawerOpen && (
          <>
            <motion.div
              key="rtu-drawer-backdrop"
              className="rtu-drawer-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onMouseDown={() => setDrawerOpen(false)}
            />
            <motion.div
              key="rtu-drawer"
              ref={drawerRef}
              className="rtu-drawer"
              role="dialog"
              aria-modal="true"
              aria-labelledby="rtu-drawer-title"
              initial={{ y: 70, opacity: 0 }}
              animate={{ y: drawerDragY, opacity: 1 }}
              exit={{ y: 90, opacity: 0 }}
              transition={drawerDragging ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 36 }}
            >
              <div
                className="rtu-drawer__handle"
                aria-hidden="true"
                onPointerDown={onHandlePointerDown}
                onPointerMove={onHandlePointerMove}
                onPointerUp={(event) => finishHandleDrag(event, false)}
                onPointerCancel={(event) => finishHandleDrag(event, true)}
              />
              <div className="rtu-drawer__head">
                <h2 id="rtu-drawer-title">Aksi cepat</h2>
                <button
                  ref={drawerCloseRef}
                  type="button"
                  className="rtu-icon-btn"
                  aria-label="Tutup aksi cepat"
                  onClick={() => setDrawerOpen(false)}
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
              <div className="rtu-drawer__grid">
                {drawerActions.map((action) => {
                  const Icon = action.icon;
                  return (
                    <button key={action.id} type="button" className="rtu-drawer__action" onClick={action.run}>
                      <Icon size={18} aria-hidden="true" />
                      <span>{action.label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="rtu-drawer__hint">Geser pegangan ke bawah atau tekan Esc untuk menutup.</p>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ── QUICK VIEW HASIL PENCARIAN ───────────────────────────────────── */}
      <QuickViewModal
        open={quickViewItem !== null}
        onClose={() => setQuickViewItem(null)}
        title={quickViewItem?.title ?? "Detail hasil"}
        subtitle={quickViewItem?.subtitle}
        labelledBy="rtu-quickview-title"
        icon={
          quickViewItem ? (
            <span
              className={cn("rtu-result__icon", `is-${quickViewItem.type}`)}
              aria-hidden="true"
              style={{ flexShrink: 0 }}
            >
              <QuickIcon size={20} />
            </span>
          ) : undefined
        }
        footer={
          quickViewItem ? (
            <>
              <button type="button" className="rtu-btn rtu-btn--ghost" onClick={() => setQuickViewItem(null)}>
                Tutup
              </button>
              <button type="button" className="rtu-btn rtu-btn--primary" onClick={copyQuickViewDetail}>
                <Copy size={15} aria-hidden="true" /> Salin detail JSON
              </button>
            </>
          ) : undefined
        }
      >
        {quickViewItem && (
          <>
            <div className="rtu-meta-row">
              <span className="rtu-badge rtu-badge--accent">{ITEM_TYPE_LABEL[quickViewItem.type]}</span>
              {quickViewItem.score > 0 && (
                <span className="rtu-badge">Skor relevansi {quickViewItem.score.toFixed(3)}</span>
              )}
              <span className="rtu-badge">{formatDateTime(quickViewItem.createdAt)}</span>
            </div>

            {quickViewItem.snippet && (
              <div
                style={{
                  padding: "12px 14px",
                  borderRadius: 14,
                  background: "var(--rtu-badge-bg)",
                  fontSize: 14,
                  lineHeight: 1.7,
                  overflowWrap: "anywhere",
                }}
              >
                <HighlightedText text={quickViewItem.snippet} query={searchQuery} />
              </div>
            )}

            <dl className="rtu-definition-grid">
              <div>
                <dt>Tipe data</dt>
                <dd>{ITEM_TYPE_LABEL[quickViewItem.type]}</dd>
              </div>
              <div>
                <dt>Waktu</dt>
                <dd>{formatDateTime(quickViewItem.createdAt)}</dd>
              </div>
              <div>
                <dt>Waktu relatif</dt>
                <dd>{formatRelativeTime(quickViewItem.createdAt)}</dd>
              </div>
              <div>
                <dt>ID</dt>
                <dd style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", fontSize: 12 }}>
                  {quickViewItem.id}
                </dd>
              </div>
              {quickMetaEntries.map(([key, value]) => (
                <div key={key}>
                  <dt>{META_LABEL[key] ?? key}</dt>
                  <dd>{formatMetaValue(value)}</dd>
                </div>
              ))}
            </dl>

            {quickViewItem.matchedFields.length > 0 && (
              <div>
                <div className="rtu-filters__label" style={{ display: "block", marginBottom: 6 }}>
                  Bidang yang cocok
                </div>
                <div className="rtu-meta-row">
                  {quickViewItem.matchedFields.map((field) => (
                    <span key={field} className="rtu-badge rtu-badge--success">
                      {field}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </QuickViewModal>
    </div>
  );
}
