"use client";

import { motion } from "framer-motion";
import { Zap } from "lucide-react";
import { MotionProvider } from "@/components/motion/MotionProvider";
import { easeOut } from "@/components/motion/presets";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <MotionProvider>
      <div className="flex min-h-screen flex-col">
        <header className="flex items-center gap-2 px-4 py-4 sm:px-8">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-violet-500 text-white">
            <Zap size={18} fill="currentColor" />
          </span>
          <span className="text-lg font-bold">RealTime</span>
        </header>
        <motion.main
          className="flex flex-1 flex-col items-center justify-center p-4"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: easeOut }}
        >
          {children}
        </motion.main>
      </div>
    </MotionProvider>
  );
}
