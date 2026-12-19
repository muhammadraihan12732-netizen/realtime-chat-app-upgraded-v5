"use client";

import { MotionConfig } from "framer-motion";
import type { ReactNode } from "react";

/**
 * Membungkus aplikasi: `reducedMotion="user"` membuat semua animasi transform/layout
 * dimatikan otomatis bila pengguna mengaktifkan "Reduce motion" di OS (opacity tetap).
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
