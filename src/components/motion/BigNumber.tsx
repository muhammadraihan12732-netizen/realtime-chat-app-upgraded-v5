"use client";

import { motion } from "framer-motion";
import { springBouncy } from "./presets";

/** Angka besar (404 / 500) — tiap digit masuk berurutan dengan spring. */
export function BigNumber({ value, className }: { value: string; className?: string }) {
  return (
    <p className={className} aria-label={value}>
      {value.split("").map((d, i) => (
        <motion.span
          key={i}
          aria-hidden
          className="inline-block"
          initial={{ opacity: 0, y: 40, scale: 0.6 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ ...springBouncy, delay: 0.08 * i }}
        >
          {d}
        </motion.span>
      ))}
    </p>
  );
}
