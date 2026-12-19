"use client";

import { useRef } from "react";
import { motion, useAnimationFrame, useMotionValue, useSpring, useTransform, useVelocity } from "framer-motion";
import { TECH_BOTTOM, TECH_TOP } from "./content";
import { useScrollRoot, wrap } from "./ScrollRoot";

function Row({ items, base }: { items: string[]; base: number }) {
  const { scrollY, reduce } = useScrollRoot();
  const baseX = useMotionValue(0);
  const velocity = useSpring(useVelocity(scrollY), { damping: 50, stiffness: 400 });
  const boost = useTransform(velocity, [0, 1000], [0, 5], { clamp: false });
  const dir = useRef(1);

  useAnimationFrame((_, delta) => {
    if (reduce) return;
    let move = dir.current * base * (delta / 1000);
    const b = boost.get();
    if (b < 0) dir.current = -1;
    else if (b > 0) dir.current = 1;
    move += dir.current * move * b;
    baseX.set(baseX.get() + move);
  });

  const x = useTransform(baseX, (v) => `${wrap(-50, 0, v)}%`);
  // daftar digandakan agar putaran -50% sambung tanpa celah
  const loop = [...items, ...items];

  return (
    <div
      className="overflow-hidden py-2"
      style={{
        maskImage: "linear-gradient(to right, transparent, black 8%, black 92%, transparent)",
        WebkitMaskImage: "linear-gradient(to right, transparent, black 8%, black 92%, transparent)",
      }}
    >
      <motion.div style={{ x }} className="flex w-max gap-3 will-change-transform">
        {loop.map((t, i) => (
          <span key={`${t}-${i}`} className="card flex items-center gap-2 px-4 py-2 text-sm font-semibold">
            <span className="h-2 w-2 rounded-full bg-brand-500" />
            {t}
          </span>
        ))}
      </motion.div>
    </div>
  );
}

/** Dua baris teknologi yang bergerak berlawanan; makin cepat scroll-nya, makin cepat larinya. */
export function VelocityMarquee() {
  return (
    <section id="teknologi" className="-mx-4 py-16 sm:-mx-8 sm:py-24">
      <div className="mx-auto mb-8 max-w-6xl px-4 sm:px-8">
        <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Teknologi di baliknya</h2>
        <p className="muted mt-2">Coba gulir cepat — barisnya ikut ngebut, dan berbalik arah saat kamu menggulir ke atas.</p>
      </div>
      <div className="space-y-3">
        <Row items={TECH_TOP} base={-3} />
        <Row items={TECH_BOTTOM} base={3} />
      </div>
    </section>
  );
}
