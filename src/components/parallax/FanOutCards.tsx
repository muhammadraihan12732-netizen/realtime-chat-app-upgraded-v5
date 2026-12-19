"use client";

import { useRef } from "react";
import Link from "next/link";
import { motion, useTransform, type MotionValue } from "framer-motion";
import { MODULES, type ModuleCard } from "./content";
import { useElementProgress, usePane, useViewportWidth } from "./ScrollRoot";

interface CardProps {
  m: ModuleCard;
  offset: number;
  spread: number;
  progress: MotionValue<number>;
  center: boolean;
}

function FanCard({ m, offset, spread, progress, center }: CardProps) {
  const x = useTransform(progress, [0, 1], [0, offset * spread]);
  const y = useTransform(progress, [0, 1], [0, Math.pow(Math.abs(offset), 1.65) * 7]);
  const rotate = useTransform(progress, [0, 1], [0, offset * 5.5]);
  const scale = useTransform(progress, [0, 1], [0.75, center ? 1.08 : 1]);
  const Icon = m.icon;
  return (
    <motion.div style={{ x, y, rotate, scale, zIndex: 20 - Math.abs(Math.round(offset)) }} className="absolute will-change-transform">
      {/* lapisan dalam khusus hover, supaya tidak bentrok dengan transform scroll di atas */}
      <motion.div whileHover={{ y: -18, scale: 1.07 }} transition={{ type: "spring", stiffness: 380, damping: 24 }}>
        <Link
          href={m.href}
          data-cursor={`Buka ${m.name}`}
          className="card relative flex h-36 w-28 flex-col items-center justify-center gap-3 overflow-hidden p-3 text-center shadow-xl sm:h-44 sm:w-36"
        >
          <span className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${m.tint}`} />
          <span className={`relative flex h-11 w-11 items-center justify-center rounded-2xl sm:h-12 sm:w-12 ${m.tone}`}>
            <Icon size={22} />
          </span>
          <span className="relative">
            <span className="block text-xs font-bold sm:text-sm">{m.name}</span>
            <span className="muted mt-0.5 block text-[10px] sm:text-xs">{m.note}</span>
          </span>
        </Link>
      </motion.div>
    </motion.div>
  );
}

/** Kartu modul "mekar" membentuk kipas melengkung saat di-scroll (panel sticky). */
export function FanOutCards() {
  const ref = useRef<HTMLElement>(null);
  const progress = useElementProgress(ref, "sticky", 1);
  const { reduce, section, pane } = usePane(2.4);
  const vw = useViewportWidth();
  const spread = vw < 640 ? 30 : vw < 1024 ? 58 : 80;
  const mid = (MODULES.length - 1) / 2;

  const percent = useTransform(progress, (v) => `${Math.round(v * 100)}%`);

  return (
    <section id="modul" ref={ref} className="relative -mx-4 sm:-mx-8" style={section}>
      <div
        className={reduce ? "flex flex-col items-center py-12" : "sticky top-0 flex flex-col items-center justify-center overflow-hidden px-4"}
        style={pane}
      >
        <div className="pointer-events-none z-30 mb-10 px-4 text-center sm:mb-14">
          <h2 className="text-3xl font-bold tracking-tight sm:text-5xl">Semua modul, satu gerakan</h2>
          <p className="muted mx-auto mt-3 max-w-md text-sm sm:text-base">
            Gulir pelan-pelan — setiap modul terbuka seperti kipas. Klik salah satu untuk langsung membukanya.
          </p>
        </div>

        <div className="relative flex h-52 w-full max-w-5xl items-center justify-center sm:h-60">
          {MODULES.map((m, i) => (
            <FanCard key={m.name} m={m} offset={i - mid} spread={spread} progress={progress} center={i === mid} />
          ))}
        </div>

        <div className="muted mt-12 flex items-center gap-3 text-xs">
          <span>Tertutup</span>
          <div className="h-1.5 w-40 overflow-hidden rounded-full" style={{ background: "var(--border)" }}>
            <motion.div style={{ scaleX: progress }} className="h-full origin-left rounded-full bg-gradient-to-r from-brand-500 to-sky-400" />
          </div>
          <span>Terbuka</span>
          <motion.span className="w-9 text-right font-semibold tabular-nums">{percent}</motion.span>
        </div>
      </div>
    </section>
  );
}
