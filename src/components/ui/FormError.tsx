"use client";

import { motion } from "framer-motion";

/** Pesan galat form; `n` dinaikkan tiap kegagalan supaya animasi shake terulang. */
export function FormError({ message, n }: { message: string; n: number }) {
  if (!message) return null;
  return (
    <motion.p
      key={n}
      role="alert"
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0, x: [0, -8, 8, -5, 5, 0] }}
      transition={{ duration: 0.45 }}
      className="text-sm text-rose-600"
    >
      {message}
    </motion.p>
  );
}
