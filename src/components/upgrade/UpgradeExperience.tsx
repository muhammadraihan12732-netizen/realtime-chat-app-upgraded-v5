"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Images,
  Info,
  Link2,
  Monitor,
  Moon,
  RefreshCw,
  Search,
  Sun,
  X,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { navItems } from "@/components/layout/nav";
import { cn } from "@/lib/utils";
import { upgradeToast, type UpgradeToastKind, type UpgradeToastPayload } from "@/lib/upgradeToast";

const MAX_TOASTS = 4;

const TOAST_ICONS: Record<UpgradeToastKind, LucideIcon> = {
  success: CheckCircle2,
  error: XCircle,
  info: Info,
  warning: AlertTriangle,
};

type ThemeMode = "light" | "dark" | "auto";

function applyThemeMode(mode: ThemeMode): void {
  const label = mode === "light" ? "Light theme" : mode === "dark" ? "Dark theme" : "System theme";
  // Hormati kontrol tema yang sudah ada (ExperienceEnhancer) agar state & persistensinya sinkron.
  const existing = document.querySelector<HTMLButtonElement>(`.rt-theme-control button[aria-label="${label}"]`);
  if (existing) {
    existing.click();
    return;
  }
  try {
    window.localStorage.setItem("realtime-theme-mode", mode);
  } catch {
    /* localStorage tidak tersedia */
  }
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.classList.toggle("dark", mode === "dark" || (mode === "auto" && prefersDark));
  document.documentElement.dataset.themeMode = mode;
}

interface CommandAction {
  id: string;
  label: string;
  hint?: string;
  group: "Navigasi" | "Aksi" | "Tampilan";
  icon: LucideIcon;
  keywords?: string;
  perform: () => void;
}

function ToastCard({ toast, onDismiss }: { toast: UpgradeToastPayload; onDismiss: (id: string) => void }) {
  const Icon = TOAST_ICONS[toast.kind];
  return (
    <motion.div
      layout
      role={toast.kind === "error" ? "alert" : "status"}
      className={cn("rtu-toast", `rtu-toast--${toast.kind}`)}
      initial={{ opacity: 0, x: 36, scale: 0.96 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 36, scale: 0.96, transition: { duration: 0.16 } }}
      transition={{ type: "spring", stiffness: 460, damping: 34 }}
    >
      <Icon size={18} className="rtu-toast__icon" aria-hidden="true" />
      <div className="rtu-toast__body">
        <div className="rtu-toast__title">{toast.title}</div>
        {toast.description && <div className="rtu-toast__desc">{toast.description}</div>}
      </div>
      <button
        type="button"
        className="rtu-toast__close"
        aria-label={`Tutup notifikasi: ${toast.title}`}
        onClick={() => onDismiss(toast.id)}
      >
        <X size={15} aria-hidden="true" />
      </button>
      <span className="rtu-toast__progress" style={{ animationDuration: `${toast.durationMs}ms` }} aria-hidden="true" />
    </motion.div>
  );
}

/**
 * Lapisan pengalaman global v5 yang bersifat aditif:
 * - latar aurora/mesh (fixed, pointer-events none) di belakang konten,
 * - scroll reveal untuk elemen `[data-rtu-reveal]` (termasuk yang dirender dinamis),
 * - ripple mikro-interaksi lewat delegasi pointerdown,
 * - toast stack baru (kanan atas, terpisah dari Toaster lama di kanan bawah),
 * - command palette (Ctrl/Cmd+K), `/` untuk fokus pencarian Insights, Esc menutup,
 * - parallax orbs hero via variabel CSS `--rtu-parallax-y`,
 * - notifikasi online/offline.
 * Tidak menghapus/mengganti ExperienceEnhancer lama (tema, scroll progress, back-to-top).
 */
export function UpgradeExperience() {
  const router = useRouter();
  const [toasts, setToasts] = useState<UpgradeToastPayload[]>([]);
  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const paletteInputRef = useRef<HTMLInputElement>(null);
  const paletteListRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  // ── Toast stack ────────────────────────────────────────────────────────────
  useEffect(() => {
    const unsubscribe = upgradeToast.subscribe((payload) => {
      setToasts((current) => [...current, payload].slice(-MAX_TOASTS));
      const timer = window.setTimeout(() => dismissToast(payload.id), payload.durationMs);
      toastTimersRef.current.set(payload.id, timer);
    });
    const timers = toastTimersRef.current;
    return () => {
      unsubscribe();
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, [dismissToast]);

  // ── Online / offline ───────────────────────────────────────────────────────
  useEffect(() => {
    const onOnline = () => upgradeToast.success("Kembali online", "Koneksi ke server sudah pulih.");
    const onOffline = () => upgradeToast.warning("Kamu sedang offline", "Perubahan mungkin belum tersimpan sampai koneksi kembali.");
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  // ── Ripple mikro-interaksi (delegated, passive) ───────────────────────────
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const target = event.target as Element | null;
      const host = target?.closest<HTMLElement>(
        ".rtu-btn, .rtu-chip, .rtu-icon-btn, .rtu-tab, .rtu-result, .rtu-gallery__card, .btn-primary, .btn-ghost"
      );
      if (!host || host.hasAttribute("data-rtu-no-ripple")) return;
      if (host instanceof HTMLButtonElement && host.disabled) return;
      if (host.getAttribute("aria-disabled") === "true") return;

      const rect = host.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const size = Math.max(rect.width, rect.height) * 2.1;
      const ripple = document.createElement("span");
      ripple.className = "rtu-ripple";
      ripple.setAttribute("aria-hidden", "true");
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${event.clientX - rect.left}px`;
      ripple.style.top = `${event.clientY - rect.top}px`;
      host.classList.add("rtu-ripple-host");
      host.appendChild(ripple);

      let removed = false;
      const cleanup = () => {
        if (removed) return;
        removed = true;
        ripple.remove();
        if (!host.querySelector(".rtu-ripple")) host.classList.remove("rtu-ripple-host");
      };
      ripple.addEventListener("animationend", cleanup, { once: true });
      window.setTimeout(cleanup, 850);
    };
    document.addEventListener("pointerdown", onPointerDown, { passive: true });
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  // ── Scroll reveal (IntersectionObserver + MutationObserver) ───────────────
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const revealAll = () => {
      document.querySelectorAll<HTMLElement>("[data-rtu-reveal]").forEach((el) => el.classList.add("is-revealed"));
    };
    if (reduced || typeof IntersectionObserver === "undefined") {
      revealAll();
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-revealed");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.06, rootMargin: "0px 0px -5% 0px" }
    );

    const observeWithin = (root: ParentNode) => {
      root.querySelectorAll<HTMLElement>("[data-rtu-reveal]:not([data-rtu-observed])").forEach((el) => {
        el.setAttribute("data-rtu-observed", "true");
        observer.observe(el);
      });
    };

    const consider = (el: HTMLElement) => {
      if (el.matches("[data-rtu-reveal]:not([data-rtu-observed])")) {
        el.setAttribute("data-rtu-observed", "true");
        observer.observe(el);
      }
      observeWithin(el);
    };

    observeWithin(document);
    const mutation = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (node instanceof HTMLElement) consider(node);
        });
      }
    });
    mutation.observe(document.body, { childList: true, subtree: true });

    // Jaring pengaman: bila observer gagal/terlambat, konten di sekitar viewport tetap tampil.
    const failsafe = window.setTimeout(() => {
      document.querySelectorAll<HTMLElement>("[data-rtu-reveal]:not(.is-revealed)").forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.top < window.innerHeight * 1.15) el.classList.add("is-revealed");
      });
    }, 1400);

    return () => {
      observer.disconnect();
      mutation.disconnect();
      window.clearTimeout(failsafe);
    };
  }, []);

  // ── Parallax orbs hero (scroll container <main id="app-scroll">) ───────────
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const scroller = document.getElementById("app-scroll");
      const scrollTop = scroller ? scroller.scrollTop : window.scrollY || document.documentElement.scrollTop || 0;
      document.querySelectorAll<HTMLElement>(".rtu-hero").forEach((hero) => {
        const rect = hero.getBoundingClientRect();
        if (rect.bottom < -80 || rect.top > window.innerHeight + 80) return;
        const offset = Math.max(-80, Math.min(80, (scrollTop + rect.top - window.innerHeight / 2) * -0.07));
        hero.style.setProperty("--rtu-parallax-y", `${offset.toFixed(1)}px`);
      });
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    update();
    return () => {
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);

  // ── Shortcut global: Ctrl/Cmd+K (palette) & `/` (fokus pencarian) ─────────
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, select, [contenteditable='true']")) return;
      // Jangan memindahkan fokus ke pencarian di belakang modal/lightbox/palette/drawer yang sedang terbuka.
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const search = document.querySelector<HTMLInputElement>("[data-rtu-search]");
      if (search) {
        event.preventDefault();
        search.focus();
        if (typeof search.select === "function") search.select();
        return;
      }
      if (window.location.pathname.startsWith("/insights")) {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent("rtu:request-search-focus"));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // ── Command palette: fokus, scroll lock, restore focus ────────────────────
  useEffect(() => {
    if (!paletteOpen) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => {
      paletteInputRef.current?.focus();
      paletteInputRef.current?.select();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      const previous = previousFocusRef.current;
      if (previous && typeof previous.focus === "function") previous.focus();
    };
  }, [paletteOpen]);

  useEffect(() => {
    setActiveIndex(0);
    setQuery("");
  }, [paletteOpen]);

  const openInsightsTab = useCallback(
    (tab: string) => {
      const onInsights = window.location.pathname === "/insights" || window.location.pathname.startsWith("/insights/");
      if (onInsights) {
        window.dispatchEvent(new CustomEvent("rtu:set-tab", { detail: tab }));
      } else {
        router.push(`/insights?tab=${encodeURIComponent(tab)}`);
      }
    },
    [router]
  );

  const actions = useMemo<CommandAction[]>(() => {
    const navActions: CommandAction[] = navItems.map((item) => ({
      id: `nav-${item.href}`,
      label: item.label,
      hint: item.href,
      group: "Navigasi",
      icon: item.icon,
      keywords: "buka halaman menu",
      perform: () => router.push(item.href),
    }));

    const insightActions: CommandAction[] = [
      {
        id: "insights-search",
        label: "Buka pencarian Insights",
        hint: "/insights",
        group: "Aksi",
        icon: Search,
        keywords: "cari fuzzy search",
        perform: () => openInsightsTab("search"),
      },
      {
        id: "insights-media",
        label: "Buka galeri media Insights",
        hint: "media",
        group: "Aksi",
        icon: Images,
        keywords: "gambar video audio dokumen katalog lightbox",
        perform: () => openInsightsTab("media"),
      },
      {
        id: "insights-export",
        label: "Buka ekspor data Insights",
        hint: "json / csv",
        group: "Aksi",
        icon: Download,
        keywords: "unduh download laporan export",
        perform: () => openInsightsTab("export"),
      },
      {
        id: "insights-refresh",
        label: "Segarkan data Insights",
        hint: "reload",
        group: "Aksi",
        icon: RefreshCw,
        keywords: "muat ulang refresh",
        perform: () => {
          const onInsights = window.location.pathname === "/insights" || window.location.pathname.startsWith("/insights/");
          if (!onInsights) {
            router.push("/insights");
            return;
          }
          window.dispatchEvent(new CustomEvent("rtu:refresh-insights"));
          upgradeToast.info("Menyegarkan data Insights", "Statistik dan daftar aktif dimuat ulang.");
        },
      },
      {
        id: "copy-link",
        label: "Salin tautan halaman ini",
        group: "Aksi",
        icon: Link2,
        keywords: "copy url clipboard bagikan",
        perform: () => {
          if (!navigator.clipboard?.writeText) {
            upgradeToast.error("Gagal menyalin", "Browser tidak menyediakan akses clipboard.");
            return;
          }
          navigator.clipboard
            .writeText(window.location.href)
            .then(() => upgradeToast.success("Tautan disalin", "URL halaman ini sudah ada di clipboard."))
            .catch(() => upgradeToast.error("Gagal menyalin", "Browser menolak akses clipboard."));
        },
      },
    ];

    const themeActions: CommandAction[] = [
      {
        id: "theme-light",
        label: "Tema terang",
        hint: "Light",
        group: "Tampilan",
        icon: Sun,
        keywords: "light mode terang",
        perform: () => {
          applyThemeMode("light");
          upgradeToast.info("Tema diperbarui", "Mode terang diaktifkan.");
        },
      },
      {
        id: "theme-dark",
        label: "Tema gelap",
        hint: "Dark",
        group: "Tampilan",
        icon: Moon,
        keywords: "dark mode gelap",
        perform: () => {
          applyThemeMode("dark");
          upgradeToast.info("Tema diperbarui", "Mode gelap diaktifkan.");
        },
      },
      {
        id: "theme-auto",
        label: "Tema otomatis",
        hint: "Auto",
        group: "Tampilan",
        icon: Monitor,
        keywords: "system auto sistem",
        perform: () => {
          applyThemeMode("auto");
          upgradeToast.info("Tema diperbarui", "Mode otomatis mengikuti preferensi sistem.");
        },
      },
    ];

    return [...navActions, ...insightActions, ...themeActions];
  }, [openInsightsTab, router]);

  const filteredActions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    const terms = q.split(/\s+/).filter(Boolean);
    return actions.filter((action) => {
      const haystack = `${action.label} ${action.group} ${action.hint ?? ""} ${action.keywords ?? ""}`.toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
  }, [actions, query]);

  useEffect(() => {
    if (activeIndex >= filteredActions.length) setActiveIndex(0);
  }, [activeIndex, filteredActions.length]);

  useEffect(() => {
    if (!paletteOpen) return;
    const el = paletteListRef.current?.querySelector<HTMLElement>(`[data-rtu-palette-index="${activeIndex}"]`);
    if (el && typeof el.scrollIntoView === "function") el.scrollIntoView({ block: "nearest" });
  }, [activeIndex, paletteOpen, filteredActions.length]);

  const runAction = useCallback((action: CommandAction) => {
    setPaletteOpen(false);
    action.perform();
  }, []);

  const onPaletteKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (filteredActions.length > 0) setActiveIndex((index) => (index + 1) % filteredActions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (filteredActions.length > 0) setActiveIndex((index) => (index - 1 + filteredActions.length) % filteredActions.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const action = filteredActions[activeIndex] ?? filteredActions[0];
      if (action) runAction(action);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setPaletteOpen(false);
    } else if (event.key === "Tab") {
      event.preventDefault();
      paletteInputRef.current?.focus();
    }
  };

  return (
    <>
      <div className="rtu-aurora" aria-hidden="true">
        <span className="rtu-aurora__blob rtu-aurora__blob--one" />
        <span className="rtu-aurora__blob rtu-aurora__blob--two" />
        <span className="rtu-aurora__blob rtu-aurora__blob--three" />
        <span className="rtu-aurora__grid" />
      </div>

      <div className="rtu-toasts" aria-live="polite" aria-atomic="false">
        <AnimatePresence initial={false}>
          {toasts.map((toast) => (
            <ToastCard key={toast.id} toast={toast} onDismiss={dismissToast} />
          ))}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {paletteOpen && (
          <motion.div
            className="rtu-palette-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setPaletteOpen(false);
            }}
          >
            <motion.div
              className="rtu-palette"
              role="dialog"
              aria-modal="true"
              aria-label="Command palette"
              initial={{ opacity: 0, y: -14, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ type: "spring", stiffness: 440, damping: 36 }}
              onKeyDown={onPaletteKeyDown}
            >
              <div className="rtu-palette__input-row">
                <Search size={18} aria-hidden="true" />
                <input
                  ref={paletteInputRef}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Cari halaman atau aksi…"
                  aria-label="Cari perintah"
                  role="combobox"
                  aria-expanded="true"
                  aria-controls="rtu-palette-list"
                  aria-activedescendant={filteredActions[activeIndex] ? `rtu-palette-option-${activeIndex}` : undefined}
                  autoComplete="off"
                  spellCheck={false}
                />
                <span className="rtu-kbd">Esc</span>
              </div>
              <div ref={paletteListRef} className="rtu-palette__list" id="rtu-palette-list" role="listbox" aria-label="Perintah">
                {filteredActions.length === 0 ? (
                  <div className="rtu-palette__empty">
                    Tidak ada perintah yang cocok dengan “{query.trim()}”. Coba kata lain seperti “media”, “tema”, atau “chat”.
                  </div>
                ) : (
                  filteredActions.map((action, index) => {
                    const Icon = action.icon;
                    const showGroup = index === 0 || filteredActions[index - 1].group !== action.group;
                    return (
                      <Fragment key={action.id}>
                        {showGroup && (
                          <div className="rtu-palette__section" role="presentation">
                            {action.group}
                          </div>
                        )}
                        <button
                          type="button"
                          id={`rtu-palette-option-${index}`}
                          data-rtu-palette-index={index}
                          role="option"
                          aria-selected={index === activeIndex}
                          tabIndex={-1}
                          className={cn("rtu-palette__item", index === activeIndex && "is-active")}
                          onMouseEnter={() => setActiveIndex(index)}
                          onClick={() => runAction(action)}
                        >
                          <Icon size={17} aria-hidden="true" />
                          <span className="rtu-palette__item-label">{action.label}</span>
                          {action.hint && <span className="rtu-palette__item-hint">{action.hint}</span>}
                        </button>
                      </Fragment>
                    );
                  })
                )}
              </div>
              <div className="rtu-palette__foot">
                <span>
                  <span className="rtu-kbd">↑</span>
                  <span className="rtu-kbd">↓</span> navigasi
                </span>
                <span>
                  <span className="rtu-kbd">Enter</span> jalankan
                </span>
                <span>
                  <span className="rtu-kbd">Ctrl</span> + <span className="rtu-kbd">K</span> buka/tutup
                </span>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
