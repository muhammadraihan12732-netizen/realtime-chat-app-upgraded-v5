"use client";

import { motion } from "framer-motion";
import { Zap } from "lucide-react";
import { MotionProvider } from "@/components/motion/MotionProvider";
import { easeOut } from "@/components/motion/presets";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <MotionProvider>
      <div className="flex min-h-screen items-center justify-center p-4">
        <motion.div
          className="card w-full max-w-md p-8"
          initial={{ opacity: 0, y: 24, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.45, ease: easeOut }}
        >
          <div className="mb-6 flex items-center gap-3">
            <motion.span
              className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-violet-500 text-white"
              initial={{ rotate: -90, scale: 0.5, opacity: 0 }}
              animate={{ rotate: 0, scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 260, damping: 18, delay: 0.15 }}
            >
              <Zap size={22} fill="currentColor" />
            </motion.span>
            <span className="text-2xl font-bold">RealTime</span>
          </div>
          {children}
        </motion.div>
      </div>
    </MotionProvider>
  );
}
