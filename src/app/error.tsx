"use client";

import { BigNumber } from "@/components/motion/BigNumber";
import { FadeIn } from "@/components/motion/FadeIn";
import { MotionProvider } from "@/components/motion/MotionProvider";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <MotionProvider>
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 text-center">
        <BigNumber value="500" className="text-7xl font-extrabold text-rose-500" />
        <FadeIn delay={0.35} className="flex flex-col items-center gap-3">
          <h1 className="text-2xl font-bold">Terjadi kesalahan</h1>
          <p className="muted">Ada yang salah di sisi kami. Silakan coba lagi.</p>
          <button onClick={reset} className="btn-primary mt-2">
            Coba lagi
          </button>
        </FadeIn>
      </div>
    </MotionProvider>
  );
}
