"use client";

import { AnimatePresence, motion, type MotionStyle } from "framer-motion";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onDrag" | "onDragStart" | "onDragEnd" | "onAnimationStart" | "style"> {
  loading?: boolean;
  variant?: "primary" | "ghost";
  /** Tetap memakai tipe CSSProperties standar; dikonversi aman ke MotionStyle milik framer-motion. */
  style?: React.CSSProperties;
}

/** Tombol dengan spinner yang masuk-keluar; dinonaktifkan saat loading (cegah kirim ganda). */
export function SubmitButton({ loading, variant = "primary", className, children, disabled, style, ...rest }: Props) {
  return (
    <motion.button
      whileTap={{ scale: loading || disabled ? 1 : 0.97 }}
      className={cn(variant === "primary" ? "btn-primary" : "btn-ghost", "relative", (loading || disabled) && "opacity-70", className)}
      disabled={loading || disabled}
      style={style as unknown as MotionStyle}
      {...rest}
    >
      <AnimatePresence initial={false}>
        {loading && (
          <motion.span
            key="spin"
            initial={{ width: 0, opacity: 0, marginRight: 0 }}
            animate={{ width: 16, opacity: 1, marginRight: 8 }}
            exit={{ width: 0, opacity: 0, marginRight: 0 }}
            className="inline-flex overflow-hidden"
          >
            <Loader2 size={16} className="animate-spin" />
          </motion.span>
        )}
      </AnimatePresence>
      {children}
    </motion.button>
  );
}
