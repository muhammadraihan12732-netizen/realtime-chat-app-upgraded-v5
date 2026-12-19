import type { Variants } from "framer-motion";

/** Kurva ease-out halus (tuple mutable → kompatibel dengan tipe Easing framer-motion). */
export const easeOut: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const spring = { type: "spring", stiffness: 420, damping: 32, mass: 0.8 } as const;
export const springSoft = { type: "spring", stiffness: 260, damping: 28 } as const;
export const springBouncy = { type: "spring", stiffness: 500, damping: 18 } as const;

/** Durasi (detik) — pendek supaya UI terasa responsif. */
export const dur = { fast: 0.15, base: 0.25, slow: 0.4 } as const;

/** Varian untuk popover/dropdown (scale + fade dari pojok kanan atas). */
export const popover: Variants = {
  hidden: { opacity: 0, scale: 0.95, y: -6 },
  show: { opacity: 1, scale: 1, y: 0, transition: { duration: dur.fast, ease: easeOut } },
  exit: { opacity: 0, scale: 0.95, y: -6, transition: { duration: 0.12 } },
};
