"use client";

import { useId } from "react";
import { motion } from "framer-motion";
import { spring } from "@/components/motion/presets";
import { cn } from "@/lib/utils";

interface Props<T extends string> {
  tabs: { id: T; label: string; count?: number }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}

/** Tab dengan garis bawah yang meluncur (layoutId unik per instance). */
export function Tabs<T extends string>({ tabs, value, onChange, className }: Props<T>) {
  const uid = useId();
  return (
    <div role="tablist" className={cn("flex gap-1 border-b border-[var(--border)]", className)}>
      {tabs.map((t) => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.id)}
            className={cn("relative px-4 py-2.5 text-sm font-semibold transition-colors", active ? "text-brand-600" : "muted hover:text-current")}
          >
            {t.label}
            {t.count !== undefined && t.count > 0 && (
              <span className="ml-1.5 rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">{t.count}</span>
            )}
            {active && <motion.span layoutId={`tab-${uid}`} transition={spring} className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand-600" />}
          </button>
        );
      })}
    </div>
  );
}
