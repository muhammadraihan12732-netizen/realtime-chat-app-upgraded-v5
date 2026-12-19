"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { easeOut } from "./presets";

/** Dipakai di template.tsx → dipasang ulang tiap navigasi, jadi animasi masuk berjalan di setiap halaman. */
export function PageTransition({ children, y = 12 }: { children: ReactNode; y?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: easeOut }}
    >
      {children}
    </motion.div>
  );
}
