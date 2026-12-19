"use client";

import { useRef } from "react";
import { motion, useTransform, type MotionValue } from "framer-motion";
import { Check } from "lucide-react";
import { FEATURES, type Feature } from "./content";
import { MockVisual } from "./mockups";
import { useElementProgress } from "./ScrollRoot";

function StackCard({ f, i, n, progress }: { f: Feature; i: number; n: number; progress: MotionValue<number> }) {
  // kartu yang sudah "tertindih" mengecil sedikit demi sedikit
  const scale = useTransform(progress, [i / n, 1], [1, 1 - (n - 1 - i) * 0.045]);
  const Icon = f.icon;
  return (
    <div className="sticky mb-6 sm:mb-10" style={{ top: 12 + i * 20 }}>
      <motion.article style={{ scale, transformOrigin: "50% 0%" }} className="card relative overflow-hidden p-6 shadow-xl sm:p-8">
        <div className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${f.tint}`} />
        <div className="relative grid items-center gap-6 md:grid-cols-[1.1fr_0.9fr]">
          <div>
            <span className={`flex h-12 w-12 items-center justify-center rounded-2xl ${f.tone}`}>
              <Icon size={22} />
            </span>
            <h3 className="mt-4 text-2xl font-bold tracking-tight">{f.title}</h3>
            <p className="muted mt-2 max-w-md text-sm leading-relaxed sm:text-base">{f.desc}</p>
            <ul className="mt-4 space-y-2">
              {f.points.map((p) => (
                <li key={p} className="flex items-center gap-2 text-sm font-medium">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-100 text-brand-700">
                    <Check size={12} strokeWidth={3} />
                  </span>
                  {p}
                </li>
              ))}
            </ul>
          </div>
          <div className="glass min-h-[132px] rounded-2xl p-4">
            <MockVisual kind={f.kind} />
          </div>
        </div>
      </motion.article>
    </div>
  );
}

/** Kartu fitur menumpuk (sticky) dan mengecil saat kartu berikutnya naik menimpanya. */
export function StackedFeatures() {
  const ref = useRef<HTMLDivElement>(null);
  const progress = useElementProgress(ref, "sticky", 1);
  return (
    <section id="fitur" className="py-16 sm:py-24">
      <header className="mb-10 max-w-xl">
        <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Dibuat untuk dipakai tiap hari</h2>
        <p className="muted mt-2">Empat hal yang paling sering kamu lakukan, dibuat sesederhana mungkin.</p>
      </header>
      <div ref={ref} className="pb-[16vh]">
        {FEATURES.map((f, i) => (
          <StackCard key={f.title} f={f} i={i} n={FEATURES.length} progress={progress} />
        ))}
      </div>
    </section>
  );
}
