"use client";

import { motion } from "framer-motion";
import { Check, Circle } from "lucide-react";
import { passwordRules } from "@/lib/validation";
import { springBouncy } from "@/components/motion/presets";
import { cn } from "@/lib/utils";

/** Daftar syarat password; centang membal saat terpenuhi. */
export function PasswordRules({ password }: { password: string }) {
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
      {passwordRules(password).map((r) => (
        <li key={r.id} className={cn("flex items-center gap-1.5 transition-colors", r.ok ? "text-emerald-600" : "muted")}>
          {r.ok ? (
            <motion.span key="ok" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={springBouncy} className="flex">
              <Check size={13} />
            </motion.span>
          ) : (
            <Circle size={13} />
          )}
          {r.label}
        </li>
      ))}
    </ul>
  );
}
