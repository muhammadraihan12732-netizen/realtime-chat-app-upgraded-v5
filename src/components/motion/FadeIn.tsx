"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { easeOut } from "./presets";

interface Props {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  duration?: number;
  /** true → animasi berjalan saat elemen masuk viewport (sekali). */
  inView?: boolean;
}

export function FadeIn({ children, className, delay = 0, y = 12, duration = 0.4, inView = false }: Props) {
  const transition = { duration, delay, ease: easeOut };
  if (inView) {
    return (
      <motion.div
        className={className}
        initial={{ opacity: 0, y }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={transition}
      >
        {children}
      </motion.div>
    );
  }
  return (
    <motion.div className={className} initial={{ opacity: 0, y }} animate={{ opacity: 1, y: 0 }} transition={transition}>
      {children}
    </motion.div>
  );
}
