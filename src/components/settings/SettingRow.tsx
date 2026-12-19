import type { ReactNode } from "react";

export function SettingRow({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        {desc && <p className="muted text-sm">{desc}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}
