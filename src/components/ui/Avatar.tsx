import { cn, gradientFor, initials } from "@/lib/utils";

interface Props {
  name: string;
  size?: number;
  online?: boolean;
  className?: string;
}

export function Avatar({ name, size = 40, online, className }: Props) {
  return (
    <div className={cn("relative shrink-0", className)} style={{ width: size, height: size }}>
      <div
        className={cn(
          "flex h-full w-full items-center justify-center rounded-full bg-gradient-to-br font-semibold text-white",
          gradientFor(name)
        )}
        style={{ fontSize: size * 0.38 }}
        aria-label={name}
      >
        {initials(name)}
      </div>
      {online !== undefined && (
        <span
          className={cn(
            "absolute bottom-0 right-0 block rounded-full border-2 border-white dark:border-[#16162d]",
            online ? "bg-emerald-500" : "bg-slate-300"
          )}
          style={{ width: size * 0.28, height: size * 0.28 }}
        />
      )}
    </div>
  );
}
