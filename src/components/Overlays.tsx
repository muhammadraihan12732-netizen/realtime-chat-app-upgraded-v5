"use client";

import { MotionProvider } from "@/components/motion/MotionProvider";
import { Toaster } from "@/components/ui/Toaster";
import { RouteProgress } from "@/components/ui/RouteProgress";

/** Elemen global (toast, progres rute) — dipasang sekali di root layout. */
export function Overlays() {
  return (
    <MotionProvider>
      <RouteProgress />
      <Toaster />
    </MotionProvider>
  );
}
