"use client";

import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { springBouncy } from "@/components/motion/presets";

/** Keadaan kosong beranimasi: ikon membal masuk lalu mengambang pelan. */
export function EmptyState({ icon: Icon, title, hint }: { icon: LucideIcon; title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
      <motion.div initial={{ scale: 0, rotate: -12 }} animate={{ scale: 1, rotate: 0 }} transition={springBouncy}>
        <motion.div
          animate={{ y: [0, -5, 0] }}
          transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
          className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-white/5"
        >
          <Icon size={26} />
        </motion.div>
      </motion.div>
      <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }} className="font-semibold">
        {title}
      </motion.p>
      {hint && (
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }} className="muted max-w-xs text-sm">
          {hint}
        </motion.p>
      )}
    </div>
  );
}
