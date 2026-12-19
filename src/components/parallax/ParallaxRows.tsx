"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { motion, useSpring, useTransform, useVelocity, type MotionValue } from "framer-motion";
import { MOCKUPS, type Mockup } from "./content";
import { MockVisual } from "./mockups";
import { Modal } from "@/components/ui/Modal";
import { useElementProgress, useScrollRoot } from "./ScrollRoot";

function MockCard({ m, onOpen }: { m: Mockup; onOpen: (m: Mockup) => void }) {
  const Icon = m.icon;
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Lihat detail ${m.title}`}
      onClick={() => onOpen(m)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(m);
        }
      }}
      data-cursor="Lihat detail"
      className="card group cursor-pointer relative flex h-52 w-72 shrink-0 flex-col justify-between overflow-hidden p-4 text-left shadow-xl transition-transform duration-300 hover:-translate-y-2 sm:w-80"
    >
      <span className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${m.tint}`} />
      <span className="relative flex items-center justify-between gap-2">
        <span className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-100 text-brand-600">
            <Icon size={16} />
          </span>
          <span>
            <span className="block text-sm font-bold leading-tight">{m.title}</span>
            <span className="muted block text-[11px]">{m.tag}</span>
          </span>
        </span>
        <span className="rounded-full bg-brand-600/10 px-2.5 py-1 text-[11px] font-semibold text-brand-700 dark:text-brand-300">{m.metric}</span>
      </span>
      <span className="relative my-2 block flex-1 overflow-hidden py-1">
        <MockVisual kind={m.kind} />
      </span>
      <span className="muted relative flex items-center justify-between text-[11px]">
        <span>Tampilan contoh</span>
        <span className="font-semibold text-brand-600 transition-transform group-hover:translate-x-1">Pratinjau</span>
      </span>
    </div>
  );
}

function Row({ items, x, marginLeft, onOpen }: { items: Mockup[]; x: MotionValue<number>; marginLeft: number; onOpen: (m: Mockup) => void }) {
  return (
    <motion.div style={{ x, marginLeft }} className="flex w-max gap-6 will-change-transform">
      {items.map((m, i) => (
        <MockCard key={`${m.id}-${i}`} m={m} onOpen={onOpen} />
      ))}
    </motion.div>
  );
}

const rotate = (arr: Mockup[], by: number) => arr.map((_, i) => arr[(i + by) % arr.length]);

/**
 * Tiga baris mockup UI dalam perspektif 3D. Bergerak berlawanan arah saat scroll,
 * kemiringan "menenang" saat section mendekati tengah layar, dan sedikit miring
 * mengikuti kecepatan scroll (skew).
 */
export function ParallaxRows() {
  const ref = useRef<HTMLElement>(null);
  const progress = useElementProgress(ref, "pass", 0.5);
  const { scrollY, reduce } = useScrollRoot();
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState<Mockup | null>(null);

  const k = reduce ? 0 : 1;
  const rotateX = useTransform(progress, [0, 0.5], [30, 14]);
  const rotateZ = useTransform(progress, [0, 0.5], [-14, -8]);
  const scale = useTransform(progress, [0, 0.5], [0.9, 1.04]);
  const opacity = useTransform(progress, [0, 0.2], [0.25, 1]);
  const x1 = useTransform(progress, [0, 1], [-210, 210]);
  const x2 = useTransform(progress, [0, 1], [242, -242]);
  const x3 = useTransform(progress, [0, 1], [-190, 190]);

  const velocity = useSpring(useVelocity(scrollY), { stiffness: 200, damping: 40 });
  const skewX = useTransform(velocity, [-1500, 0, 1500], [-4 * k, 0, 4 * k]);

  const openCard = useCallback((m: Mockup) => {
    setSel(m);
    setOpen(true);
  }, []);
  const close = useCallback(() => setOpen(false), []);

  const base = [...MOCKUPS, ...MOCKUPS];

  return (
    <section id="antarmuka" ref={ref} className="relative -mx-4 overflow-hidden py-20 sm:-mx-8 sm:py-28">
      <div className="mx-auto mb-12 max-w-6xl px-4 sm:px-8">
        <h2 className="text-3xl font-bold tracking-tight sm:text-5xl">Antarmuka yang hidup</h2>
        <p className="muted mt-3 max-w-xl">
          Tiga baris tampilan bergerak berlawanan arah mengikuti scroll. Klik kartu mana saja untuk melihat pratinjaunya.
        </p>
      </div>

      <div style={{ perspective: 1200 }}>
        <motion.div style={{ rotateX, rotateZ, scale, opacity, skewX }} className="space-y-8 py-6 select-none">
          <Row items={base} x={x1} marginLeft={0} onOpen={openCard} />
          <Row items={rotate(base, 2)} x={x2} marginLeft={-192} onOpen={openCard} />
          <Row items={rotate(base, 4)} x={x3} marginLeft={-96} onOpen={openCard} />
        </motion.div>
      </div>

      <Modal open={open} onClose={close} title={sel?.title ?? "Pratinjau"} maxWidth="32rem">
        {sel && (
          <>
            <div className="relative mb-4 h-44 overflow-hidden rounded-xl border p-4" style={{ borderColor: "var(--border)" }}>
              <div className={`absolute inset-0 bg-gradient-to-br ${sel.tint}`} />
              <div className="relative origin-top-left scale-110">
                <MockVisual kind={sel.kind} />
              </div>
              <span className="absolute bottom-3 right-3 rounded-full bg-brand-600 px-3 py-1 text-xs font-semibold text-white">{sel.metric}</span>
            </div>
            <p className="muted text-sm leading-relaxed">{sel.desc}</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={close}>
                Tutup
              </button>
              <Link href={sel.href} className="btn-primary" onClick={close}>
                Buka {sel.linkLabel}
              </Link>
            </div>
          </>
        )}
      </Modal>
    </section>
  );
}
