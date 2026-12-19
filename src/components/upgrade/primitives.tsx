"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Pembungkus scroll-reveal: elemen diberi `data-rtu-reveal` dan diamati oleh UpgradeExperience. */
export function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <div
      className={className}
      data-rtu-reveal="true"
      style={delay > 0 ? ({ "--rtu-delay": `${delay}ms` } as CSSProperties) : undefined}
    >
      {children}
    </div>
  );
}

/** Tooltip ringan berbasis CSS (muncul saat hover/focus). */
export function Tooltip({
  label,
  children,
  placement = "top",
  className,
}: {
  label: string;
  children: ReactNode;
  placement?: "top" | "bottom";
  className?: string;
}) {
  return (
    <span className={cn("rtu-tooltip", className)} data-placement={placement}>
      {children}
      <span role="tooltip" className="rtu-tooltip__bubble">
        {label}
      </span>
    </span>
  );
}

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon?: LucideIcon;
  count?: number;
}

/** Tab dengan pil animasi framer-motion + navigasi keyboard (Arrow/Home/End). */
export function AnimatedTabs<T extends string>({
  tabs,
  active,
  onChange,
  ariaLabel,
  pillId,
}: {
  tabs: TabItem<T>[];
  active: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  pillId: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);

  const focusTab = (index: number) => {
    window.requestAnimationFrame(() => {
      const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
      buttons?.[index]?.focus();
    });
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (tabs.length === 0) return;
    const current = Math.max(0, tabs.findIndex((tab) => tab.id === active));
    let nextIndex = -1;
    if (event.key === "ArrowRight") nextIndex = (current + 1) % tabs.length;
    else if (event.key === "ArrowLeft") nextIndex = (current - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = tabs.length - 1;
    if (nextIndex < 0) return;
    event.preventDefault();
    const next = tabs[nextIndex];
    onChange(next.id);
    focusTab(nextIndex);
  };

  return (
    <div ref={listRef} className="rtu-tabs" role="tablist" aria-label={ariaLabel} onKeyDown={onKeyDown}>
      {tabs.map((tab) => {
        const selected = tab.id === active;
        const Icon = tab.icon;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`${pillId}-tab-${tab.id}`}
            aria-selected={selected}
            aria-controls={`${pillId}-panel-${tab.id}`}
            tabIndex={selected ? 0 : -1}
            className={cn("rtu-tab", selected && "is-active")}
            onClick={() => onChange(tab.id)}
          >
            {selected && (
              <motion.span
                layoutId={pillId}
                className="rtu-tab__pill"
                transition={{ type: "spring", stiffness: 520, damping: 38 }}
              />
            )}
            {Icon && <Icon size={16} aria-hidden="true" />}
            <span>{tab.label}</span>
            {typeof tab.count === "number" && <span className="rtu-tab__count">{tab.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export interface AccordionItem {
  id: string;
  title: string;
  content: ReactNode;
  icon?: LucideIcon;
  defaultOpen?: boolean;
}

/** Accordion animasi (grid-rows) dengan ARIA lengkap. */
export function Accordion({ items, allowMultiple = true }: { items: AccordionItem[]; allowMultiple?: boolean }) {
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set(items.filter((item) => item.defaultOpen).map((item) => item.id)));

  const toggle = useCallback(
    (id: string) => {
      setOpenIds((current) => {
        const next = new Set(allowMultiple ? current : []);
        if (current.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    },
    [allowMultiple]
  );

  return (
    <div className="rtu-accordion">
      {items.map((item) => {
        const open = openIds.has(item.id);
        const Icon = item.icon;
        const panelId = `rtu-acc-panel-${item.id}`;
        const triggerId = `rtu-acc-trigger-${item.id}`;
        return (
          <div key={item.id} className={cn("rtu-accordion__item", open && "is-open")}>
            <button
              type="button"
              id={triggerId}
              className="rtu-accordion__trigger"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => toggle(item.id)}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                {Icon && <Icon size={17} aria-hidden="true" style={{ flexShrink: 0, color: "var(--rtu-accent-strong)" }} />}
                <span>{item.title}</span>
              </span>
              <ChevronDown size={18} className="rtu-accordion__chevron" aria-hidden="true" />
            </button>
            <div id={panelId} role="region" aria-labelledby={triggerId} className="rtu-accordion__panel">
              <div className="rtu-accordion__inner">
                <div className="rtu-accordion__content">{item.content}</div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Modal quick-view dengan transisi, focus trap sederhana, Esc/backdrop close, dan restore focus. */
export function QuickViewModal({
  open,
  onClose,
  title,
  subtitle,
  icon,
  children,
  footer,
  labelledBy = "rtu-quickview-title",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  labelledBy?: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    restoreRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const timer = window.setTimeout(() => panelRef.current?.focus(), 30);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const panel = panelRef.current;
      if (!panel) return;
      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (focusable.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === panel)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      const restore = restoreRef.current;
      if (restore && typeof restore.focus === "function") restore.focus();
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="rtu-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <motion.div
            ref={panelRef}
            tabIndex={-1}
            className="rtu-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby={labelledBy}
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 420, damping: 34 }}
          >
            <div className="rtu-modal__head">
              <div style={{ display: "flex", alignItems: "flex-start", gap: 12, minWidth: 0 }}>
                {icon}
                <div style={{ minWidth: 0 }}>
                  <h2 id={labelledBy}>{title}</h2>
                  {subtitle && <p>{subtitle}</p>}
                </div>
              </div>
              <button type="button" className="rtu-icon-btn" aria-label="Tutup detail" onClick={onClose}>
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="rtu-modal__body">{children}</div>
            {footer && <div className="rtu-modal__foot">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function StatGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="rtu-stat-grid" aria-busy="true" aria-label="Memuat ringkasan statistik">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="rtu-stat">
          <div className="rtu-skeleton" style={{ width: 44, height: 44, borderRadius: 14, flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 8 }}>
            <div className="rtu-skeleton" style={{ height: 22, width: "58%" }} />
            <div className="rtu-skeleton" style={{ height: 11, width: "84%" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ResultListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="rtu-results" aria-busy="true" aria-label="Mencari data">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="rtu-result" style={{ cursor: "default" }}>
          <div className="rtu-skeleton" style={{ width: 42, height: 42, borderRadius: 13, flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 8 }}>
            <div className="rtu-skeleton" style={{ height: 15, width: "46%" }} />
            <div className="rtu-skeleton" style={{ height: 12, width: "32%" }} />
            <div className="rtu-skeleton" style={{ height: 12, width: "92%" }} />
            <div className="rtu-skeleton" style={{ height: 12, width: "68%" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function GallerySkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="rtu-gallery" aria-busy="true" aria-label="Memuat katalog media">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="rtu-skeleton" style={{ aspectRatio: "4 / 3", width: "100%", borderRadius: 18 }} />
      ))}
    </div>
  );
}
