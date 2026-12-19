import { cn } from "@/lib/utils";

/** Placeholder loading dengan kilau (shimmer) — hanya transform, jadi ringan. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("relative overflow-hidden rounded-xl bg-slate-200/70 dark:bg-white/5", className)}>
      <span className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/70 to-transparent dark:via-white/10" />
    </div>
  );
}
