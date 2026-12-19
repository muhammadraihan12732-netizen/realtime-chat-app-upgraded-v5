"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight, ImageOff, X, ZoomIn } from "lucide-react";

export type GalleryItem = {
  src: string;
  alt: string;
  caption?: string;
  type?: "image" | "video";
};

export function MediaGallery({ items, title = "Media gallery" }: { items: GalleryItem[]; title?: string }) {
  const [active, setActive] = useState<number | null>(null);
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const current = active === null ? null : items[active];

  const move = (delta: number) => {
    if (!items.length) return;
    setActive((index) => index === null ? 0 : (index + delta + items.length) % items.length);
  };

  useEffect(() => {
    if (active === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActive(null);
      if (event.key === "ArrowRight") move(1);
      if (event.key === "ArrowLeft") move(-1);
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [active, items.length]);

  if (!items.length) return null;

  return (
    <section className="space-y-3" aria-label={title}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {items.map((item, index) => (
          <button
            key={`${item.src}-${index}`}
            type="button"
            onClick={() => setActive(index)}
            className="group relative aspect-[4/3] overflow-hidden rounded-2xl border text-left"
            style={{ borderColor: "var(--border)", background: "var(--card)" }}
            aria-label={`Open media ${index + 1}: ${item.alt}`}
          >
            {failed[item.src] ? (
              <span className="flex h-full flex-col items-center justify-center gap-2 text-xs muted"><ImageOff size={22} />Preview unavailable</span>
            ) : item.type === "video" ? (
              <video src={item.src} muted preload="metadata" className="h-full w-full object-cover" onError={() => setFailed((s) => ({ ...s, [item.src]: true }))} />
            ) : (
              <img src={item.src} alt={item.alt} loading="lazy" decoding="async" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" onError={() => setFailed((s) => ({ ...s, [item.src]: true }))} />
            )}
            <span className="absolute inset-0 flex items-center justify-center bg-slate-950/0 text-white opacity-0 transition group-hover:bg-slate-950/25 group-hover:opacity-100"><ZoomIn size={24} /></span>
            {item.caption && <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/75 to-transparent px-3 pb-2 pt-5 text-left text-xs text-white">{item.caption}</span>}
          </button>
        ))}
      </div>

      <AnimatePresence>
        {current && (
          <motion.div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/90 p-3 backdrop-blur-md sm:p-8"
            role="dialog"
            aria-modal="true"
            aria-label={current.alt}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setActive(null)}
          >
            <button type="button" aria-label="Close gallery" onClick={() => setActive(null)} className="absolute right-4 top-4 grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"><X /></button>
            <button type="button" aria-label="Previous media" onClick={(e) => { e.stopPropagation(); move(-1); }} className="absolute left-2 top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 sm:left-6"><ChevronLeft /></button>
            <motion.div
              key={current.src}
              initial={{ opacity: 0, scale: .97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: .98 }}
              transition={{ duration: .2 }}
              className="flex max-h-full max-w-6xl flex-col items-center gap-3"
              onClick={(e) => e.stopPropagation()}
            >
              {current.type === "video" ? (
                <video src={current.src} controls autoPlay className="max-h-[78vh] max-w-full rounded-xl" />
              ) : (
                <img src={current.src} alt={current.alt} className="max-h-[78vh] max-w-full rounded-xl object-contain shadow-2xl" />
              )}
              <p className="max-w-3xl text-center text-sm text-white/85">{current.caption || current.alt}</p>
              <span className="text-xs text-white/50">{(active ?? 0) + 1} / {items.length}</span>
            </motion.div>
            <button type="button" aria-label="Next media" onClick={(e) => { e.stopPropagation(); move(1); }} className="absolute right-2 top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 sm:right-6"><ChevronRight /></button>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
