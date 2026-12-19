"use client";

import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import { useEffect, useMemo, useRef } from "react";
import { easeOut } from "./presets";

interface Props {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  /** Durasi animasi pertama (detik). Pembaruan berikutnya otomatis lebih singkat (maks 0.5s). */
  duration?: number;
  className?: string;
}

/** Angka yang naik/turun halus ke nilai baru. Tanpa animasi bila pengguna meminta reduced motion. */
export function CountUp({ value, decimals = 0, prefix = "", suffix = "", duration = 0.9, className }: Props) {
  const reduce = useReducedMotion();
  const first = useRef(true);
  const mv = useMotionValue(reduce ? value : 0);
  const fmt = useMemo(
    () => new Intl.NumberFormat("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }),
    [decimals]
  );
  const text = useTransform(mv, (v) => `${prefix}${fmt.format(v)}${suffix}`);

  useEffect(() => {
    if (reduce) {
      mv.set(value);
      first.current = false;
      return;
    }
    const controls = animate(mv, value, { duration: first.current ? duration : Math.min(duration, 0.5), ease: easeOut });
    first.current = false;
    return () => controls.stop();
  }, [value, reduce, duration, mv]);

  return <motion.span className={className}>{text}</motion.span>;
}
