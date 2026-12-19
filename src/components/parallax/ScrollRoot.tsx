"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { useMotionValue, useReducedMotion, type MotionValue } from "framer-motion";

/**
 * Mesin scroll untuk animasi parallax di Beranda.
 *
 * Area scroll di app ini adalah elemen <main> (bukan window), jadi semua animasi
 * "scroll-linked" membaca posisi scroll dari <main> lewat <AppMain>.
 * Satu listener scroll dipakai bersama oleh semua komponen → ringan.
 */
interface ScrollRootValue {
  el: HTMLElement | null;
  /** scrollTop <main> (px) */
  scrollY: MotionValue<number>;
  /** naik tiap kali layout berubah (resize / DOM berganti) → hook progress menghitung ulang */
  layoutTick: MotionValue<number>;
  /** tinggi area scroll yang terlihat (px); 0 sebelum diukur */
  height: number;
  /** pengguna meminta "reduce motion" */
  reduce: boolean;
}

const Ctx = createContext<ScrollRootValue | null>(null);

export function AppMain({ children }: { children: ReactNode }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [height, setHeight] = useState(0);
  const scrollY = useMotionValue(0);
  const layoutTick = useMotionValue(0);
  const reduce = !!useReducedMotion();

  useEffect(() => {
    if (!el) return;
    let raf = 0;
    const onScroll = () => scrollY.set(el.scrollTop);
    const bump = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        layoutTick.set(layoutTick.get() + 1);
      });
    };
    const measure = () => {
      setHeight(el.clientHeight);
      bump();
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    // Halaman berganti / skeleton → konten: hitung ulang posisi section
    const mo = new MutationObserver(bump);
    mo.observe(el, { childList: true, subtree: true });
    measure();
    onScroll();
    return () => {
      el.removeEventListener("scroll", onScroll);
      ro.disconnect();
      mo.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [el, scrollY, layoutTick]);

  const value = useMemo<ScrollRootValue>(
    () => ({ el, scrollY, layoutTick, height, reduce }),
    [el, scrollY, layoutTick, height, reduce]
  );

  return (
    <Ctx.Provider value={value}>
      <main ref={setEl} id="app-scroll" className="flex-1 overflow-y-auto px-4 pb-8 sm:px-8 scroll-thin">
        {children}
      </main>
    </Ctx.Provider>
  );
}

export function useScrollRoot(): ScrollRootValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useScrollRoot harus dipakai di dalam <AppMain>.");
  return v;
}

export const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);

/** Membungkus nilai ke rentang [min, max) — untuk marquee tanpa putus. */
export const wrap = (min: number, max: number, v: number) => {
  const range = max - min;
  return ((((v - min) % range) + range) % range) + min;
};

export type ProgressMode =
  /** section tinggi dengan panel sticky: 0 saat atas section menyentuh atas viewport, 1 saat bawahnya menyentuh bawah viewport */
  | "sticky"
  /** 0 saat atas section masuk dari bawah, 1 saat bawah section keluar di atas */
  | "pass"
  /** 0 saat atas section masuk dari bawah, 1 saat atas section sampai di atas viewport */
  | "enter";

/**
 * Progres scroll (0–1) sebuah elemen terhadap area scroll <main>, sebagai MotionValue.
 * `staticValue` dipakai bila pengguna memilih reduce motion (animasi dibekukan di nilai itu).
 */
export function useElementProgress(
  ref: RefObject<HTMLElement>,
  mode: ProgressMode,
  staticValue = 1
): MotionValue<number> {
  const { el, scrollY, layoutTick, reduce } = useScrollRoot();
  const progress = useMotionValue(reduce ? staticValue : 0);

  useEffect(() => {
    const target = ref.current;
    if (!el || !target) return;
    if (reduce) {
      progress.set(staticValue);
      return;
    }
    const compute = () => {
      const c = el.getBoundingClientRect();
      const r = target.getBoundingClientRect();
      const vh = c.height;
      const top = r.top - c.top;
      let p: number;
      if (mode === "sticky") {
        const total = r.height - vh;
        p = total > 0 ? -top / total : top <= 0 ? 1 : 0;
      } else if (mode === "pass") {
        p = (vh - top) / (vh + r.height);
      } else {
        p = (vh - top) / vh;
      }
      progress.set(clamp01(p));
    };
    compute();
    const offScroll = scrollY.on("change", compute);
    const offLayout = layoutTick.on("change", compute);
    return () => {
      offScroll();
      offLayout();
    };
  }, [el, mode, progress, ref, reduce, scrollY, layoutTick, staticValue]);

  return progress;
}

/** Gaya untuk section "runway" + panel sticky (tinggi panel = tinggi area scroll). */
export function usePane(runway: number): { reduce: boolean; section: CSSProperties; pane: CSSProperties } {
  const { height, reduce } = useScrollRoot();
  if (reduce) return { reduce, section: {}, pane: {} };
  return {
    reduce,
    section: { height: height ? height * runway : `${runway * 100}vh` },
    pane: { height: height || "calc(100vh - 5.5rem)" },
  };
}

export function useViewportWidth(): number {
  const [w, setW] = useState(1280);
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return w;
}
