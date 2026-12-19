"use client";

import { useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import Link from "next/link";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { ArrowRight, MessageCircle } from "lucide-react";
import { useElementProgress, useScrollRoot } from "./ScrollRoot";

/** Tombol "magnetik": sedikit tertarik ke arah kursor saat didekati. */
function Magnetic({ children }: { children: ReactNode }) {
  const { reduce } = useScrollRoot();
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const x = useSpring(rx, { stiffness: 220, damping: 18 });
  const y = useSpring(ry, { stiffness: 220, damping: 18 });
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (reduce) return;
    const r = e.currentTarget.getBoundingClientRect();
    rx.set((e.clientX - (r.left + r.width / 2)) * 0.25);
    ry.set((e.clientY - (r.top + r.height / 2)) * 0.35);
  };
  const onLeave = () => {
    rx.set(0);
    ry.set(0);
  };
  return (
    <div onPointerMove={onMove} onPointerLeave={onLeave} className="inline-block p-4 -m-4">
      <motion.div style={{ x, y }}>{children}</motion.div>
    </div>
  );
}

/** Penutup: kartu membesar & sudutnya melembut saat masuk layar, bola cahaya bergeser berlawanan arah. */
export function ClosingCta() {
  const ref = useRef<HTMLElement>(null);
  const p = useElementProgress(ref, "pass", 0.5);
  const scale = useTransform(p, [0.15, 0.5], [0.9, 1]);
  const radius = useTransform(p, [0.15, 0.5], [56, 28]);
  const orb1 = useTransform(p, [0, 1], [90, -90]);
  const orb2 = useTransform(p, [0, 1], [-70, 110]);
  const textY = useTransform(p, [0.15, 0.5], [30, 0]);

  return (
    <section ref={ref} className="pb-4 pt-8 sm:pt-16">
      <motion.div
        style={{ scale, borderRadius: radius }}
        className="relative overflow-hidden bg-gradient-to-br from-brand-600 via-brand-700 to-[#3b2a8f] px-6 py-16 text-center text-white sm:px-12 sm:py-24"
      >
        <div
          className="absolute inset-0"
          style={{ backgroundImage: "radial-gradient(rgba(255,255,255,0.14) 1px, transparent 1px)", backgroundSize: "18px 18px" }}
        />
        <motion.div style={{ y: orb1 }} className="absolute -left-10 top-0 h-64 w-64 rounded-full bg-violet-400/40 blur-3xl" />
        <motion.div style={{ y: orb2 }} className="absolute -right-10 bottom-0 h-72 w-72 rounded-full bg-sky-400/30 blur-3xl" />

        <motion.div style={{ y: textY }} className="relative mx-auto max-w-xl">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 backdrop-blur">
            <MessageCircle size={26} />
          </span>
          <h2 className="mt-5 text-3xl font-extrabold tracking-tight sm:text-5xl">Siap mulai ngobrol?</h2>
          <p className="mx-auto mt-3 max-w-md text-white/80">Buka percakapan terakhirmu, atau lihat siapa saja yang sedang online sekarang.</p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Magnetic>
              <Link
                href="/chat"
                data-cursor="Buka chat"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-brand-700 shadow-xl transition hover:bg-brand-50 active:scale-[0.98]"
              >
                Buka chat <ArrowRight size={16} />
              </Link>
            </Magnetic>
            <Magnetic>
              <Link
                href="/contacts"
                className="inline-flex items-center gap-2 rounded-xl border border-white/30 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/10 active:scale-[0.98]"
              >
                Lihat kontak
              </Link>
            </Magnetic>
          </div>
        </motion.div>
      </motion.div>
    </section>
  );
}
