"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";

/**
 * Garis progres tipis di atas layar setiap kali rute berganti. App Router tidak punya event "mulai navigasi",
 * jadi ini sengaja sederhana: muncul sebentar saat pathname berubah (umpan balik visual, bukan ukuran muat sebenarnya).
 */
export function RouteProgress() {
  const pathname = usePathname();
  const first = useRef(true);
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setRun((n) => n + 1);
    const t = setTimeout(() => setRun(0), 700);
    return () => clearTimeout(t);
  }, [pathname]);

  return (
    <AnimatePresence>
      {run > 0 && (
        <motion.div
          key={run}
          aria-hidden
          className="pointer-events-none fixed inset-x-0 top-0 z-[110] h-0.5 origin-left bg-gradient-to-r from-brand-500 via-violet-500 to-brand-400"
          initial={{ scaleX: 0, opacity: 1 }}
          animate={{ scaleX: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.25 } }}
          transition={{ duration: 0.55, ease: "easeOut" }}
        />
      )}
    </AnimatePresence>
  );
}
