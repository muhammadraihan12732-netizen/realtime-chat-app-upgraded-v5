"use client";

import { useEffect } from "react";
import { motion, useMotionValue, useSpring } from "framer-motion";
import { useScrollRoot } from "./ScrollRoot";

/** Garis tipis di atas area scroll: panjangnya = seberapa jauh halaman sudah digulir. */
export function ScrollProgressBar() {
  const { el, scrollY } = useScrollRoot();
  const raw = useMotionValue(0);
  const scaleX = useSpring(raw, { stiffness: 220, damping: 30, mass: 0.4 });

  useEffect(() => {
    if (!el) return;
    const update = () => {
      const max = el.scrollHeight - el.clientHeight;
      raw.set(max > 0 ? el.scrollTop / max : 0);
    };
    update();
    return scrollY.on("change", update);
  }, [el, scrollY, raw]);

  return (
    <div className="pointer-events-none sticky top-0 z-30 -mx-4 h-[3px] sm:-mx-8" aria-hidden>
      <motion.div style={{ scaleX }} className="h-full origin-left bg-gradient-to-r from-brand-500 via-violet-500 to-sky-400" />
    </div>
  );
}
