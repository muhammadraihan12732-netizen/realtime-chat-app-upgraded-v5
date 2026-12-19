"use client";

import { useEffect, useRef } from "react";
import { motion, useTransform, type MotionValue } from "framer-motion";
import { JOURNEY, type JourneyStep } from "./content";
import { useElementProgress, usePane } from "./ScrollRoot";

function StepCard({ s, i, n, progress }: { s: JourneyStep; i: number; n: number; progress: MotionValue<number> }) {
  const center = i / (n - 1);
  // kartu yang sedang "dilewati" menyala, yang lain meredup
  const opacity = useTransform(progress, [center - 0.2, center, center + 0.2], [0.4, 1, 0.4]);
  const scale = useTransform(progress, [center - 0.2, center, center + 0.2], [0.95, 1, 0.95]);
  const Icon = s.icon;
  return (
    <motion.article style={{ opacity, scale }} className="card relative w-[min(78vw,360px)] shrink-0 p-6 shadow-xl">
      <div className="flex items-center justify-between">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl text-white" style={{ background: s.color }}>
          <Icon size={22} />
        </span>
        <span className="text-5xl font-extrabold tabular-nums" style={{ color: s.color, opacity: 0.25 }}>
          {i + 1}
        </span>
      </div>
      <h3 className="mt-4 text-xl font-bold tracking-tight">{s.title}</h3>
      <p className="muted mt-2 text-sm leading-relaxed">{s.desc}</p>
      <span className="mt-4 inline-block rounded-full px-3 py-1 text-xs font-semibold" style={{ background: `${s.color}1f`, color: s.color }}>
        {s.chip}
      </span>
    </motion.article>
  );
}

function Dot({ s, i, n, progress }: { s: JourneyStep; i: number; n: number; progress: MotionValue<number> }) {
  const center = i / (n - 1);
  const backgroundColor = useTransform(progress, [Math.max(center - 0.04, 0), center], ["#c7d2fe", s.color]);
  const scale = useTransform(progress, [center - 0.1, center, center + 0.1], [1, 1.5, 1]);
  return (
    // posisi (translate Tailwind) di pembungkus, animasi (scale framer) di dalamnya → tidak saling menimpa
    <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2" style={{ left: `${center * 100}%` }}>
      <motion.span style={{ backgroundColor, scale }} className="block h-full w-full rounded-full ring-4 ring-[color:var(--bg)]" />
    </span>
  );
}

/**
 * Section menempel di layar; saat di-scroll, deretan langkah bergeser ke kiri
 * (scroll vertikal → gerak horizontal), garis progres terisi, dan "paket pesan" berjalan di atasnya.
 */
export function MessageJourney() {
  const ref = useRef<HTMLElement>(null);
  const paneRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const shift = useRef(0);
  const progress = useElementProgress(ref, "sticky", 1);
  const { reduce, section, pane } = usePane(3.2);
  const n = JOURNEY.length;

  useEffect(() => {
    const measure = () => {
      const p = paneRef.current;
      const t = trackRef.current;
      if (p && t) shift.current = Math.max(0, t.scrollWidth - p.clientWidth + 48);
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (paneRef.current) ro.observe(paneRef.current);
    if (trackRef.current) ro.observe(trackRef.current);
    return () => ro.disconnect();
  }, []);

  const x = useTransform(progress, (v) => (reduce ? 0 : -v * shift.current));
  const packetLeft = useTransform(progress, (v) => `${v * 100}%`);

  return (
    <section id="perjalanan" ref={ref} className="relative -mx-4 sm:-mx-8" style={section}>
      <div
        ref={paneRef}
        className={reduce ? "py-12" : "sticky top-0 flex flex-col justify-center gap-8 overflow-hidden"}
        style={pane}
      >
        <header className="px-4 sm:px-8">
          <h2 className="text-3xl font-bold tracking-tight sm:text-5xl">Perjalanan sebuah pesan</h2>
          <p className="muted mt-3 max-w-xl">
            Dari tombol kirim sampai muncul di layar penerima — lima langkah yang terjadi dalam sekejap.
          </p>
        </header>

        <div className={reduce ? "overflow-x-auto px-4 pb-4 sm:px-8 scroll-thin" : "px-4 sm:px-8"}>
          <motion.div ref={trackRef} style={{ x }} className="flex w-max gap-5">
            {JOURNEY.map((s, i) => (
              <StepCard key={s.title} s={s} i={i} n={n} progress={progress} />
            ))}
          </motion.div>
        </div>

        {!reduce && (
          <div className="px-4 sm:px-8" aria-hidden>
            <div className="relative mx-2 h-3">
              <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full" style={{ background: "var(--border)" }} />
              <motion.div style={{ scaleX: progress }} className="absolute inset-x-0 top-1/2 -mt-0.5 h-1 origin-left rounded-full bg-gradient-to-r from-brand-500 to-sky-400" />
              {JOURNEY.map((s, i) => (
                <Dot key={s.title} s={s} i={i} n={n} progress={progress} />
              ))}
              <motion.span style={{ left: packetLeft }} className="absolute -top-6 -translate-x-1/2 rounded-full rounded-bl-sm bg-brand-600 px-2 py-0.5 text-[10px] font-bold text-white shadow-lg">
                Halo!
              </motion.span>
            </div>
            <div className="relative mx-2 mt-3 h-4 text-[11px] font-medium muted">
              {JOURNEY.map((s, i) => (
                <span
                  key={s.title}
                  className="absolute top-0 hidden -translate-x-1/2 whitespace-nowrap sm:block"
                  style={{ left: `${(i / (n - 1)) * 100}%` }}
                >
                  {s.chip}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
