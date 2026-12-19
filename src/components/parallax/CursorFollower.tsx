"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";

/**
 * Cincin yang mengikuti kursor; berubah jadi label saat melewati elemen ber-atribut `data-cursor="Teks"`.
 * Hanya aktif di perangkat dengan mouse, dan mati bila "reduce motion" aktif. Kursor asli tetap terlihat.
 */
export function CursorFollower() {
  const reduce = !!useReducedMotion();
  const [enabled, setEnabled] = useState(false);
  const [label, setLabel] = useState<string | null>(null);
  const [seen, setSeen] = useState(false);
  const x = useMotionValue(-100);
  const y = useMotionValue(-100);
  const sx = useSpring(x, { stiffness: 520, damping: 42, mass: 0.4 });
  const sy = useSpring(y, { stiffness: 520, damping: 42, mass: 0.4 });

  useEffect(() => {
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    setEnabled(mq.matches);
    const on = (e: MediaQueryListEvent) => setEnabled(e.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  useEffect(() => {
    if (!enabled || reduce) return;
    const move = (e: PointerEvent) => {
      x.set(e.clientX);
      y.set(e.clientY);
      setSeen(true);
    };
    const over = (e: MouseEvent) => {
      const t = (e.target as Element | null)?.closest?.("[data-cursor]");
      setLabel(t ? t.getAttribute("data-cursor") : null);
    };
    const leave = () => setSeen(false);
    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("mouseover", over);
    document.documentElement.addEventListener("mouseleave", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      document.removeEventListener("mouseover", over);
      document.documentElement.removeEventListener("mouseleave", leave);
    };
  }, [enabled, reduce, x, y]);

  if (!enabled || reduce || typeof document === "undefined") return null;

  return createPortal(
    <motion.div style={{ x: sx, y: sy }} className="pointer-events-none fixed left-0 top-0 z-[80]" aria-hidden>
      <motion.div
        animate={{ opacity: seen ? 1 : 0, width: label ? 116 : 24, height: label ? 34 : 24 }}
        transition={{ type: "spring", stiffness: 420, damping: 30 }}
        className={`-translate-x-1/2 -translate-y-1/2 flex items-center justify-center overflow-hidden rounded-full border backdrop-blur-sm ${
          label ? "border-brand-600 bg-brand-600 text-white shadow-lg" : "border-brand-400/80 bg-brand-500/10"
        }`}
      >
        <AnimatePresence mode="wait">
          {label && (
            <motion.span
              key={label}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
              className="whitespace-nowrap px-2 text-xs font-semibold"
            >
              {label}
            </motion.span>
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>,
    document.body
  );
}
