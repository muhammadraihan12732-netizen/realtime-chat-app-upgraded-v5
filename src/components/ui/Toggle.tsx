"use client";

import { motion } from "framer-motion";
import { spring } from "@/components/motion/presets";
import { cn } from "@/lib/utils";

export function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <motion.button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      whileTap={{ scale: disabled ? 1 : 0.94 }}
      onClick={() => onChange(!on)}
      className={cn("flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors", on ? "justify-end bg-brand-600" : "justify-start bg-slate-300", disabled && "opacity-60")}
    >
      {/* layout + spring: knob berpindah sisi dengan pegas saat justify-content berubah */}
      <motion.span layout transition={spring} className="h-5 w-5 rounded-full bg-white shadow" />
    </motion.button>
  );
}
