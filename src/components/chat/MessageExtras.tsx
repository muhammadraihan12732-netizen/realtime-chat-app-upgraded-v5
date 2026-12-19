"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Flag } from "lucide-react";
import type { Message } from "@/lib/data";
import { springBouncy } from "@/components/motion/presets";
import { cn } from "@/lib/utils";

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "🔥", "🙏"];

/** Chip reaksi di bawah gelembung: angka & chip "membal" saat berubah. Menekan chip = tambah/batal reaksiku. */
export function ReactionChips({ reactions, mine, onToggle }: { reactions?: Message["reactions"]; mine: boolean; onToggle: (emoji: string) => void }) {
  const entries = Object.entries(reactions ?? {});
  if (entries.length === 0) return null;
  return (
    <div className={cn("mt-1.5 flex flex-wrap gap-1", mine ? "justify-end" : "justify-start")}>
      <AnimatePresence initial={false}>
        {entries.map(([emoji, r]) => (
          <motion.button
            key={emoji}
            layout
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            exit={{ scale: 0 }}
            transition={springBouncy}
            whileTap={{ scale: 0.85 }}
            onClick={() => onToggle(emoji)}
            aria-pressed={r.mine}
            aria-label={`Reaksi ${emoji}, ${r.count}`}
            className={cn(
              "flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs",
              r.mine ? "border-brand-400 bg-brand-100 text-brand-700" : "border-black/10 bg-white/80 text-slate-700 dark:bg-white/10 dark:text-slate-200"
            )}
          >
            <span>{emoji}</span>
            <motion.span key={r.count} initial={{ y: -6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.15 }}>
              {r.count}
            </motion.span>
          </motion.button>
        ))}
      </AnimatePresence>
    </div>
  );
}

/** Palet reaksi cepat yang muncul saat hover/fokus pada gelembung. `onReport` hanya diberikan bila pelaporan tersedia. */
export function ReactionPicker({ mine, onPick, onReport }: { mine: boolean; onPick: (emoji: string) => void; onReport?: () => void }) {
  return (
    <div
      className={cn(
        "pointer-events-none absolute -top-9 z-10 flex items-center gap-0.5 rounded-full border bg-white px-1.5 py-1 opacity-0 shadow-lg transition-all duration-150",
        "translate-y-1 group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100",
        "group-focus-within:pointer-events-auto group-focus-within:translate-y-0 group-focus-within:opacity-100",
        "dark:bg-[#1f1f3d]",
        mine ? "right-0" : "left-0"
      )}
      style={{ borderColor: "var(--border)" }}
    >
      {QUICK_REACTIONS.map((e) => (
        <motion.button
          key={e}
          whileHover={{ scale: 1.35, y: -3 }}
          whileTap={{ scale: 0.9 }}
          transition={springBouncy}
          onClick={() => onPick(e)}
          aria-label={`Beri reaksi ${e}`}
          className="px-1 text-base leading-none"
        >
          {e}
        </motion.button>
      ))}
      {onReport && (
        <button onClick={onReport} aria-label="Laporkan pesan" className="muted ml-1 border-l pl-2 pr-1 hover:text-rose-500" style={{ borderColor: "var(--border)" }}>
          <Flag size={13} />
        </button>
      )}
    </div>
  );
}
