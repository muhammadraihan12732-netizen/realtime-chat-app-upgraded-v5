"use client";

import { useRef } from "react";
import { motion, useTransform, type MotionValue } from "framer-motion";
import { useElementProgress } from "./ScrollRoot";

const TEXT =
  "Pesan sampai dalam hitungan milidetik, kurir bergerak di peta, dan notifikasi muncul tepat saat kamu butuh. Semuanya terhubung, tanpa perlu memuat ulang halaman.";

function Word({ word, p, start }: { word: string; p: MotionValue<number>; start: number }) {
  const opacity = useTransform(p, [start, start + 0.07], [0.16, 1]);
  return <motion.span style={{ opacity }}>{word}</motion.span>;
}

/** Kata-kata menyala satu per satu mengikuti scroll. */
export function TextReveal() {
  const ref = useRef<HTMLElement>(null);
  const p = useElementProgress(ref, "pass", 1);
  const words = TEXT.split(" ");
  return (
    <section ref={ref} className="mx-auto max-w-4xl py-24 sm:py-36">
      <p className="flex flex-wrap gap-x-[0.28em] text-2xl font-bold leading-snug tracking-tight sm:text-4xl">
        {words.map((w, i) => (
          <Word key={i} word={w} p={p} start={0.28 + (i / words.length) * 0.26} />
        ))}
      </p>
    </section>
  );
}
