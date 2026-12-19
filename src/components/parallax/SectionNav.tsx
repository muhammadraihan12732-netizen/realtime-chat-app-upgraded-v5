"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useMotionValueEvent } from "framer-motion";
import { ArrowUp } from "lucide-react";
import { SECTIONS } from "./content";
import { useScrollRoot } from "./ScrollRoot";

/** Titik navigasi di sisi kanan (scroll-spy) + tombol kembali ke atas. Dirender ke <body> agar posisi fixed selalu benar. */
export function SectionNav() {
  const { el, scrollY, reduce } = useScrollRoot();
  const [mounted, setMounted] = useState(false);
  const [active, setActive] = useState("hero");
  const [showTop, setShowTop] = useState(false);

  useEffect(() => setMounted(true), []);

  useMotionValueEvent(scrollY, "change", (v) => setShowTop(v > 700));

  useEffect(() => {
    if (!el) return;
    // garis tipis di tengah layar: section yang memotongnya = section aktif
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id);
      },
      { root: el, rootMargin: "-45% 0px -50% 0px", threshold: 0 }
    );
    const timer = setTimeout(() => {
      SECTIONS.forEach((s) => {
        const node = document.getElementById(s.id);
        if (node) io.observe(node);
      });
    }, 800);
    return () => {
      clearTimeout(timer);
      io.disconnect();
    };
  }, [el]);

  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  const toTop = () => el?.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });

  if (!mounted) return null;

  return createPortal(
    <>
      <nav aria-label="Bagian halaman" className="fixed right-3 top-1/2 z-40 hidden -translate-y-1/2 flex-col items-end gap-3 xl:flex">
        {SECTIONS.map((s) => {
          const on = active === s.id;
          return (
            <button key={s.id} type="button" onClick={() => go(s.id)} aria-label={s.label} aria-current={on ? "true" : undefined} className="group flex items-center gap-2">
              <span className="glass pointer-events-none rounded-lg px-2 py-1 text-xs font-medium opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                {s.label}
              </span>
              <span className={`block w-2 rounded-full transition-all duration-300 ${on ? "h-6 bg-brand-600" : "h-2 bg-slate-300 group-hover:bg-brand-400 dark:bg-slate-600"}`} />
            </button>
          );
        })}
      </nav>

      <AnimatePresence>
        {showTop && (
          <motion.button
            type="button"
            onClick={toTop}
            aria-label="Kembali ke atas"
            initial={{ opacity: 0, scale: 0.6, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.6, y: 12 }}
            whileTap={{ scale: 0.92 }}
            className="fixed bottom-6 right-6 z-40 flex h-11 w-11 items-center justify-center rounded-full bg-brand-600 text-white shadow-xl transition-colors hover:bg-brand-700"
          >
            <ArrowUp size={18} />
          </motion.button>
        )}
      </AnimatePresence>
    </>,
    document.body
  );
}
