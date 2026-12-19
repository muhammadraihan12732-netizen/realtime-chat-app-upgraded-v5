"use client";

import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { useToast, type ToastKind } from "@/store/toast";
import { springBouncy } from "@/components/motion/presets";
import { cn } from "@/lib/utils";

const ICON: Record<ToastKind, typeof Info> = { success: CheckCircle2, error: AlertTriangle, info: Info };
const TONE: Record<ToastKind, string> = {
  success: "text-emerald-500",
  error: "text-rose-500",
  info: "text-brand-500",
};

/** Tumpukan toast: masuk dari kanan dengan pegas, keluar menggeser; `layout` membuat sisanya turun mulus. */
export function Toaster() {
  const { toasts, dismiss } = useToast();
  return (
    <div
      className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[min(92vw,22rem)] flex-col gap-2"
      aria-live="polite"
      aria-atomic="false"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const Icon = ICON[t.kind];
          return (
            <motion.div
              key={t.id}
              layout
              role={t.kind === "error" ? "alert" : "status"}
              initial={{ opacity: 0, x: 48, scale: 0.95 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 48, scale: 0.95, transition: { duration: 0.18 } }}
              transition={springBouncy}
              className="card pointer-events-auto flex items-start gap-3 p-3.5 shadow-lg"
            >
              <Icon size={18} className={cn("mt-0.5 shrink-0", TONE[t.kind])} />
              <p className="flex-1 text-sm">{t.message}</p>
              <button onClick={() => dismiss(t.id)} aria-label="Tutup" className="muted shrink-0 rounded p-0.5 hover:text-current">
                <X size={14} />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
