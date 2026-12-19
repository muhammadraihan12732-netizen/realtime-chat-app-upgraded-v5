"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  ImageOff,
  Loader2,
  Minus,
  Music,
  Plus,
  RotateCcw,
  ZoomIn,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  MEDIA_KIND_LABELS,
  formatBytes,
  formatDuration,
  type MediaKind,
} from "@/lib/insights";

export interface AdvancedMediaItem {
  id: string;
  title: string;
  caption?: string;
  subtitle?: string;
  mediaKind: MediaKind;
  mimeType: string;
  size?: number;
  dateLabel?: string;
  /** URL siap pakai (data URI demo atau signed URL live yang sudah terselesaikan). */
  src?: string;
  /** Resolver malas untuk signed URL live (dipanggil saat kartu terlihat / lightbox dibuka). */
  resolveSrc?: (signal?: AbortSignal) => Promise<string | undefined>;
  meta?: Array<{ label: string; value: string }>;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

function clampZoomValue(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value * 100) / 100));
}

function clampPanFor(x: number, y: number, zoom: number): { x: number; y: number } {
  const limit = Math.max(0, (zoom - 1) * 240);
  return { x: Math.max(-limit, Math.min(limit, x)), y: Math.max(-limit, Math.min(limit, y)) };
}

function kindIcon(kind: MediaKind): LucideIcon {
  if (kind === "image") return ImageIcon;
  if (kind === "video") return Film;
  if (kind === "audio") return Music;
  return FileText;
}

function KindIcon({ kind, size = 18 }: { kind: MediaKind; size?: number }) {
  const Icon = kindIcon(kind);
  return <Icon size={size} aria-hidden="true" />;
}

function extensionLabel(fileName: string): string {
  const parts = fileName.split(".");
  if (parts.length < 2) return "FILE";
  return parts[parts.length - 1].toUpperCase().slice(0, 6);
}

// ─────────────────────────────────────────────────────────────────────────────
// Kartu galeri dengan lazy-resolve saat masuk viewport
// ─────────────────────────────────────────────────────────────────────────────

function GalleryCard({
  item,
  thumbSrc,
  thumbFailed,
  resolveState,
  onOpen,
  onFail,
  onResolveRequest,
}: {
  item: AdvancedMediaItem;
  thumbSrc?: string;
  thumbFailed: boolean;
  resolveState?: "loading" | "error";
  onOpen: () => void;
  onFail: () => void;
  onResolveRequest: (item: AdvancedMediaItem) => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (item.mediaKind !== "image" || thumbSrc || thumbFailed || !item.resolveSrc) return;
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      onResolveRequest(item);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onResolveRequest(item);
          observer.disconnect();
        }
      },
      { rootMargin: "140px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [item, thumbSrc, thumbFailed, onResolveRequest]);

  const waiting = item.mediaKind === "image" && !thumbSrc && !thumbFailed && Boolean(item.resolveSrc) && resolveState !== "error";

  return (
    <button
      ref={ref}
      type="button"
      className="rtu-gallery__card"
      onClick={onOpen}
      aria-label={`Buka media: ${item.title} (${MEDIA_KIND_LABELS[item.mediaKind]})`}
    >
      <span className="rtu-gallery__badge">
        <KindIcon kind={item.mediaKind} size={11} />
        {MEDIA_KIND_LABELS[item.mediaKind]}
      </span>
      <span className="rtu-gallery__zoom" aria-hidden="true">
        <ZoomIn size={15} />
      </span>

      {item.mediaKind === "image" ? (
        thumbSrc && !thumbFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={thumbSrc}
            alt={item.title}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={onFail}
            style={{ opacity: waiting ? 0 : 1 }}
          />
        ) : waiting ? (
          <span className="rtu-gallery__spinner" aria-hidden="true">
            <Loader2 size={22} className="animate-spin" />
          </span>
        ) : (
          <span className="rtu-gallery__placeholder">
            <ImageOff size={24} aria-hidden="true" />
            <strong>{thumbFailed ? "Gagal memuat pratinjau" : item.title}</strong>
            <span>{thumbFailed ? "Buka untuk mencoba lagi" : MEDIA_KIND_LABELS[item.mediaKind]}</span>
          </span>
        )
      ) : (
        <span className="rtu-gallery__placeholder">
          <KindIcon kind={item.mediaKind} size={26} />
          <strong>{extensionLabel(item.title)}</strong>
          <span>
            {item.mediaKind === "video" || item.mediaKind === "audio"
              ? formatDuration(item.meta?.find((entry) => entry.label === "Durasi")?.value ? Number(item.meta.find((entry) => entry.label === "Durasi")?.value) : null) !== "—"
                ? `Durasi ${formatDuration(Number(item.meta?.find((entry) => entry.label === "Durasi")?.value))}`
                : MEDIA_KIND_LABELS[item.mediaKind]
              : `${MEDIA_KIND_LABELS[item.mediaKind]}${item.size ? ` · ${formatBytes(item.size)}` : ""}`}
          </span>
        </span>
      )}

      <span className="rtu-gallery__overlay">
        <span className="rtu-gallery__caption">{item.title}</span>
        <span className="rtu-gallery__meta">
          {item.subtitle ? `${item.subtitle} · ` : ""}
          {item.size ? formatBytes(item.size) : "—"}
        </span>
      </span>
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Galeri + lightbox lanjutan
// ─────────────────────────────────────────────────────────────────────────────

export function AdvancedMediaGallery({ items, title = "Katalog media" }: { items: AdvancedMediaItem[]; title?: string }) {
  const idsKey = useMemo(() => items.map((item) => item.id).join("|"), [items]);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const [resolved, setResolved] = useState<Record<string, string>>({});
  const [resolveState, setResolveState] = useState<Record<string, "loading" | "error">>({});

  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const resolvedRef = useRef<Record<string, string>>({});
  const resolveStateRef = useRef<Record<string, "loading" | "error">>({});
  const stageRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{ startX: number; startY: number; startPanX: number; startPanY: number; swipeDx: number; swipeDy: number } | null>(null);
  const pinchRef = useRef<{ startDistance: number; startZoom: number } | null>(null);

  const isOpen = activeIndex !== null;
  const current = activeIndex !== null ? items[activeIndex] ?? null : null;
  const currentSrc = current ? resolved[current.id] ?? current.src : undefined;

  // Reset state saat kumpulan item berubah (filter/pagination).
  useEffect(() => {
    setActiveIndex(null);
    setFailed({});
  }, [idsKey]);

  useEffect(() => {
    if (activeIndex !== null && activeIndex >= items.length) setActiveIndex(null);
  }, [activeIndex, items.length]);

  const markFailed = useCallback((id: string) => {
    setFailed((previous) => (previous[id] ? previous : { ...previous, [id]: true }));
  }, []);

  const requestResolve = useCallback((item: AdvancedMediaItem) => {
    if (!item.resolveSrc) return;
    if (resolvedRef.current[item.id]) return;
    if (resolveStateRef.current[item.id] === "loading") return;
    if (resolveStateRef.current[item.id] === "error") return;

    resolveStateRef.current = { ...resolveStateRef.current, [item.id]: "loading" };
    setResolveState(resolveStateRef.current);

    item
      .resolveSrc()
      .then((url) => {
        const nextState = { ...resolveStateRef.current };
        delete nextState[item.id];
        resolveStateRef.current = nextState;
        setResolveState(nextState);
        if (url) {
          resolvedRef.current = { ...resolvedRef.current, [item.id]: url };
          setResolved(resolvedRef.current);
        } else {
          resolveStateRef.current = { ...resolveStateRef.current, [item.id]: "error" };
          setResolveState(resolveStateRef.current);
        }
      })
      .catch(() => {
        resolveStateRef.current = { ...resolveStateRef.current, [item.id]: "error" };
        setResolveState(resolveStateRef.current);
      });
  }, []);

  const retryItem = useCallback(
    (item: AdvancedMediaItem) => {
      setFailed((previous) => {
        if (!previous[item.id]) return previous;
        const next = { ...previous };
        delete next[item.id];
        return next;
      });
      if (!item.resolveSrc) return;
      const resolvedNext = { ...resolvedRef.current };
      delete resolvedNext[item.id];
      resolvedRef.current = resolvedNext;
      setResolved(resolvedNext);
      const stateNext = { ...resolveStateRef.current };
      delete stateNext[item.id];
      resolveStateRef.current = stateNext;
      setResolveState(stateNext);
      requestResolve(item);
    },
    [requestResolve]
  );

  const applyPan = useCallback((x: number, y: number, z: number) => {
    const next = clampPanFor(x, y, z);
    panRef.current = next;
    setPan(next);
  }, []);

  const applyZoom = useCallback(
    (nextZoom: number) => {
      const clamped = clampZoomValue(nextZoom);
      zoomRef.current = clamped;
      setZoom(clamped);
      if (clamped <= MIN_ZOOM) {
        panRef.current = { x: 0, y: 0 };
        setPan({ x: 0, y: 0 });
      }
    },
    []
  );

  const close = useCallback(() => setActiveIndex(null), []);

  const openAt = useCallback((index: number) => {
    setActiveIndex(index);
  }, []);

  const move = useCallback(
    (delta: number) => {
      setActiveIndex((index) => {
        if (index === null || items.length === 0) return index;
        return (index + delta + items.length) % items.length;
      });
    },
    [items.length]
  );

  // Reset zoom/pan setiap kali media aktif berganti.
  useEffect(() => {
    zoomRef.current = 1;
    panRef.current = { x: 0, y: 0 };
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setIsPanning(false);
    pointersRef.current.clear();
    gestureRef.current = null;
    pinchRef.current = null;
  }, [activeIndex]);

  // Minta signed URL saat item aktif belum punya src.
  useEffect(() => {
    if (!current || currentSrc || !current.resolveSrc) return;
    requestResolve(current);
  }, [current, currentSrc, requestResolve]);

  // Fokus, scroll lock, restore focus.
  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = window.requestAnimationFrame(() => closeButtonRef.current?.focus());
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const scroller = document.getElementById("app-scroll");
    const previousScrollerOverflow = scroller?.style.overflowY ?? "";
    if (scroller) scroller.style.overflowY = "hidden";
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      if (scroller) scroller.style.overflowY = previousScrollerOverflow;
      const previous = previousFocusRef.current;
      if (previous && typeof previous.focus === "function") previous.focus();
    };
  }, [isOpen]);

  // Keyboard: Esc, panah, +/-, 0.
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, select, [contenteditable='true']")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        move(1);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        move(-1);
      } else if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        applyZoom(zoomRef.current + 0.25);
      } else if (event.key === "-" || event.key === "_") {
        event.preventDefault();
        applyZoom(zoomRef.current - 0.25);
      } else if (event.key === "0") {
        event.preventDefault();
        applyZoom(1);
        applyPan(0, 0, 1);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [applyPan, applyZoom, close, isOpen, move]);

  // Wheel zoom (listener non-passive agar bisa mencegah scroll halaman).
  useEffect(() => {
    if (!isOpen || current?.mediaKind !== "image" || !currentSrc) return;
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta = event.deltaY < 0 ? 0.2 : -0.2;
      applyZoom(zoomRef.current + delta);
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [applyZoom, current?.id, current?.mediaKind, currentSrc, isOpen]);

  const pointerDistance = (): number => {
    const points = [...pointersRef.current.values()];
    if (points.length < 2) return 0;
    return Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
  };

  const onStagePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, a, input, select, textarea, video, audio")) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* pointer capture tidak didukung */
    }
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointersRef.current.size === 1) {
      gestureRef.current = {
        startX: event.clientX,
        startY: event.clientY,
        startPanX: panRef.current.x,
        startPanY: panRef.current.y,
        swipeDx: 0,
        swipeDy: 0,
      };
      pinchRef.current = null;
    } else if (pointersRef.current.size === 2) {
      pinchRef.current = { startDistance: Math.max(1, pointerDistance()), startZoom: zoomRef.current };
      gestureRef.current = null;
    }
  };

  const onStagePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointersRef.current.size >= 2 && pinchRef.current) {
      const distance = pointerDistance();
      if (distance > 0 && pinchRef.current.startDistance > 0) {
        applyZoom(pinchRef.current.startZoom * (distance / pinchRef.current.startDistance));
      }
      return;
    }
    const gesture = gestureRef.current;
    if (!gesture) return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (zoomRef.current > 1) {
      setIsPanning(true);
      applyPan(gesture.startPanX + dx, gesture.startPanY + dy, zoomRef.current);
    } else {
      gesture.swipeDx = dx;
      gesture.swipeDy = dy;
    }
  };

  const endStagePointer = (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.delete(event.pointerId);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* abaikan */
    }
    if (pointersRef.current.size === 0) {
      const gesture = gestureRef.current;
      setIsPanning(false);
      gestureRef.current = null;
      pinchRef.current = null;
      if (
        !cancelled &&
        gesture &&
        zoomRef.current <= 1 &&
        Math.abs(gesture.swipeDx) > 56 &&
        Math.abs(gesture.swipeDx) > Math.abs(gesture.swipeDy) * 1.35
      ) {
        move(gesture.swipeDx < 0 ? 1 : -1);
      }
    } else if (pointersRef.current.size === 1) {
      pinchRef.current = null;
      const remaining = [...pointersRef.current.values()][0];
      gestureRef.current = {
        startX: remaining.x,
        startY: remaining.y,
        startPanX: panRef.current.x,
        startPanY: panRef.current.y,
        swipeDx: 0,
        swipeDy: 0,
      };
    }
  };

  const onStagePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => endStagePointer(event, false);
  const onStagePointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => endStagePointer(event, true);

  const renderLightboxMedia = (item: AdvancedMediaItem) => {
    const src = resolved[item.id] ?? item.src;
    const failedItem = Boolean(failed[item.id]);
    const state = resolveState[item.id];
    const waiting = !src && Boolean(item.resolveSrc) && state !== "error" && !failedItem;

    if (failedItem) {
      return (
        <div className="rtu-lightbox__fallback" role="alert">
          <ImageOff size={30} aria-hidden="true" />
          <strong>Media tidak dapat dimuat</strong>
          <span>Berkas “{item.title}” gagal dimuat atau tautannya sudah kedaluwarsa.</span>
          <button type="button" className="rtu-btn rtu-btn--ghost rtu-btn--sm" onClick={() => retryItem(item)}>
            <RotateCcw size={14} aria-hidden="true" /> Coba lagi
          </button>
        </div>
      );
    }

    if (waiting) {
      return (
        <div className="rtu-lightbox__fallback" role="status" aria-live="polite">
          <Loader2 size={26} className="animate-spin" aria-hidden="true" />
          <span>Menyiapkan tautan aman untuk “{item.title}”…</span>
        </div>
      );
    }

    if (item.mediaKind === "image") {
      if (!src) {
        return (
          <div className="rtu-lightbox__fallback">
            <ImageOff size={30} aria-hidden="true" />
            <strong>Pratinjau gambar tidak tersedia</strong>
            <span>Mode demo tidak menyertakan berkas gambar untuk item ini.</span>
          </div>
        );
      }
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={item.caption || item.title}
          className="rtu-lightbox__media rtu-lightbox__media--image"
          draggable={false}
          onError={() => markFailed(item.id)}
          onDragStart={(event) => event.preventDefault()}
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            cursor: zoom > 1 ? (isPanning ? "grabbing" : "grab") : "zoom-in",
            maxWidth: "100%",
            maxHeight: "100%",
          }}
        />
      );
    }

    if (item.mediaKind === "video") {
      if (src) {
        return (
          <video
            key={src}
            src={src}
            controls
            autoPlay
            playsInline
            className="rtu-lightbox__media"
            style={{ maxWidth: "100%", maxHeight: "100%" }}
            onError={() => markFailed(item.id)}
          />
        );
      }
      return (
        <div className="rtu-lightbox__fallback">
          <Film size={30} aria-hidden="true" />
          <strong>Pratinjau video belum tersedia</strong>
          <span>
            {item.resolveSrc
              ? "Tautan video tidak dapat disiapkan saat ini. Coba lagi beberapa saat."
              : "Berkas video contoh tidak disertakan pada mode demo. Di mode live, video diputar dari URL bertanda tangan."}
          </span>
          {item.resolveSrc && (
            <button type="button" className="rtu-btn rtu-btn--ghost rtu-btn--sm" onClick={() => retryItem(item)}>
              <RotateCcw size={14} aria-hidden="true" /> Coba lagi
            </button>
          )}
        </div>
      );
    }

    if (item.mediaKind === "audio") {
      if (src) {
        return (
          <div className="rtu-lightbox__fallback" style={{ width: "min(100%, 560px)" }}>
            <Music size={34} aria-hidden="true" />
            <strong>{item.title}</strong>
            <audio key={src} src={src} controls autoPlay style={{ width: "100%" }} onError={() => markFailed(item.id)} />
          </div>
        );
      }
      return (
        <div className="rtu-lightbox__fallback">
          <Music size={30} aria-hidden="true" />
          <strong>Pratinjau audio belum tersedia</strong>
          <span>
            {item.resolveSrc
              ? "Tautan audio tidak dapat disiapkan saat ini."
              : "Berkas audio contoh tidak disertakan pada mode demo. Di mode live, audio diputar dari URL bertanda tangan."}
          </span>
          {item.resolveSrc && (
            <button type="button" className="rtu-btn rtu-btn--ghost rtu-btn--sm" onClick={() => retryItem(item)}>
              <RotateCcw size={14} aria-hidden="true" /> Coba lagi
            </button>
          )}
        </div>
      );
    }

    // Dokumen
    return (
      <div className="rtu-lightbox__fallback" style={{ width: "min(100%, 520px)" }}>
        <FileText size={34} aria-hidden="true" />
        <strong>{item.title}</strong>
        <span>
          {item.mimeType} {item.size ? `· ${formatBytes(item.size)}` : ""}
        </span>
        {src ? (
          <a className="rtu-btn rtu-btn--ghost rtu-btn--sm" href={src} target="_blank" rel="noopener noreferrer" download={item.title}>
            <ExternalLink size={14} aria-hidden="true" /> Buka dokumen
          </a>
        ) : (
          <span>
            {item.resolveSrc
              ? "Tautan dokumen tidak dapat disiapkan saat ini."
              : "Berkas dokumen contoh tidak disertakan pada mode demo. Di mode live, dokumen dibuka lewat URL bertanda tangan."}
          </span>
        )}
      </div>
    );
  };

  if (items.length === 0) return null;

  return (
    <section aria-label={title}>
      <div className="rtu-gallery">
        {items.map((item, index) => {
          const thumbSrc = resolved[item.id] ?? item.src;
          return (
            <GalleryCard
              key={item.id}
              item={item}
              thumbSrc={thumbSrc}
              thumbFailed={Boolean(failed[item.id])}
              resolveState={resolveState[item.id]}
              onOpen={() => openAt(index)}
              onFail={() => markFailed(item.id)}
              onResolveRequest={requestResolve}
            />
          );
        })}
      </div>

      <AnimatePresence>
        {isOpen && current && (
          <motion.div
            className="rtu-lightbox"
            role="dialog"
            aria-modal="true"
            aria-label={`Galeri media: ${current.title}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <div className="rtu-lightbox__top">
              <div className="rtu-lightbox__title">
                <KindIcon kind={current.mediaKind} size={17} />
                <span>{current.title}</span>
                <span className="rtu-badge" style={{ background: "rgba(255,255,255,0.14)", color: "#fff" }}>
                  {MEDIA_KIND_LABELS[current.mediaKind]}
                </span>
              </div>
              <div className="rtu-lightbox__top-actions">
                <span className="rtu-lightbox__sub" style={{ marginTop: 0 }}>
                  {(activeIndex ?? 0) + 1} / {items.length}
                </span>
                <button ref={closeButtonRef} type="button" className="rtu-lightbox__btn" aria-label="Tutup galeri" onClick={close}>
                  <span aria-hidden="true" style={{ fontSize: 20, lineHeight: 1 }}>
                    ×
                  </span>
                </button>
              </div>
            </div>

            <div
              ref={stageRef}
              className={cn("rtu-lightbox__stage", zoom > 1 && current.mediaKind === "image" && "is-zoomed", isPanning && "is-panning")}
              onPointerDown={onStagePointerDown}
              onPointerMove={onStagePointerMove}
              onPointerUp={onStagePointerUp}
              onPointerCancel={onStagePointerCancel}
              onDoubleClick={(event) => {
                if (current.mediaKind !== "image" || !currentSrc) return;
                const target = event.target as HTMLElement | null;
                if (target?.closest("button, a, input, select, textarea")) return;
                if (zoomRef.current > 1) {
                  applyZoom(1);
                  applyPan(0, 0, 1);
                } else {
                  applyZoom(2);
                }
              }}
            >
              <button
                type="button"
                className="rtu-lightbox__nav rtu-lightbox__nav--prev"
                aria-label="Media sebelumnya"
                disabled={items.length <= 1}
                onClick={(event) => {
                  event.stopPropagation();
                  move(-1);
                }}
              >
                <ChevronLeft size={22} aria-hidden="true" />
              </button>

              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={current.id}
                  initial={{ opacity: 0, scale: 0.985 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.985 }}
                  transition={{ duration: 0.18 }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: "100%",
                    height: "100%",
                    minHeight: 0,
                  }}
                >
                  {renderLightboxMedia(current)}
                </motion.div>
              </AnimatePresence>

              <button
                type="button"
                className="rtu-lightbox__nav rtu-lightbox__nav--next"
                aria-label="Media berikutnya"
                disabled={items.length <= 1}
                onClick={(event) => {
                  event.stopPropagation();
                  move(1);
                }}
              >
                <ChevronRight size={22} aria-hidden="true" />
              </button>
            </div>

            <div className="rtu-lightbox__bottom">
              <div className="rtu-lightbox__caption-row">
                <div style={{ minWidth: 0 }}>
                  <p className="rtu-lightbox__caption">{current.caption || current.title}</p>
                  <div className="rtu-lightbox__sub">
                    {[
                      current.subtitle,
                      current.dateLabel,
                      current.size ? formatBytes(current.size) : undefined,
                      current.mimeType,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    {current.caption ? "" : " — gunakan tombol panah untuk berpindah, + / − untuk zoom."}
                  </div>
                </div>
                {current.mediaKind === "image" && currentSrc && (
                  <div className="rtu-lightbox__zoom" role="group" aria-label="Kontrol zoom">
                    <button
                      type="button"
                      className="rtu-lightbox__btn"
                      aria-label="Perkecil gambar"
                      disabled={zoom <= MIN_ZOOM}
                      onClick={() => applyZoom(zoomRef.current - 0.25)}
                    >
                      <Minus size={18} aria-hidden="true" />
                    </button>
                    <span aria-live="polite">{Math.round(zoom * 100)}%</span>
                    <button
                      type="button"
                      className="rtu-lightbox__btn"
                      aria-label="Perbesar gambar"
                      disabled={zoom >= MAX_ZOOM}
                      onClick={() => applyZoom(zoomRef.current + 0.25)}
                    >
                      <Plus size={18} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="rtu-lightbox__btn"
                      aria-label="Reset zoom"
                      onClick={() => {
                        applyZoom(1);
                        applyPan(0, 0, 1);
                      }}
                    >
                      <RotateCcw size={16} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>

              {items.length > 1 && (
                <div className="rtu-lightbox__strip" role="tablist" aria-label="Pilih media">
                  {items.map((item, index) => {
                    const thumbSrc = resolved[item.id] ?? item.src;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={index === activeIndex}
                        aria-label={`Lihat ${item.title}`}
                        className={cn("rtu-lightbox__thumb", index === activeIndex && "is-active")}
                        onClick={() => {
                          if (index !== activeIndex) setActiveIndex(index);
                        }}
                      >
                        {item.mediaKind === "image" && thumbSrc && !failed[item.id] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={thumbSrc} alt="" loading="lazy" decoding="async" draggable={false} />
                        ) : (
                          <span style={{ display: "grid", placeItems: "center", width: "100%", height: "100%" }}>
                            <KindIcon kind={item.mediaKind} size={18} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
