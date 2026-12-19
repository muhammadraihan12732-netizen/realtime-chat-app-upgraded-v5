import { Avatar } from "@/components/ui/Avatar";
import type { MockKind } from "./content";

const barH = [40, 65, 50, 80, 95, 70, 100];
const line = "rounded-full bg-slate-300/80 dark:bg-white/15";

/** Visual mini untuk kartu mockup (bukan data nyata — hanya ilustrasi antarmuka). */
export function MockVisual({ kind }: { kind: MockKind }) {
  switch (kind) {
    case "chat":
      return (
        <div className="space-y-1.5">
          <div className="w-4/5 rounded-2xl rounded-bl-sm bg-slate-200/80 px-3 py-1.5 text-[11px] dark:bg-white/10">Desain dashboard-nya sudah aku review</div>
          <div className="ml-auto w-3/5 rounded-2xl rounded-br-sm bg-brand-600 px-3 py-1.5 text-[11px] text-white">Sip, ada catatan?</div>
          <div className="flex w-14 items-center gap-1 rounded-2xl rounded-bl-sm bg-slate-200/80 px-3 py-2 dark:bg-white/10">
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-1.5 w-1.5 animate-bounceDot rounded-full bg-slate-500" style={{ animationDelay: `${i * 0.15}s` }} />
            ))}
          </div>
        </div>
      );
    case "map":
      return (
        <div className="relative h-full min-h-[84px] overflow-hidden rounded-lg border border-dashed" style={{ borderColor: "var(--border)" }}>
          <div className="grid-bg absolute inset-0 opacity-80" />
          <svg viewBox="0 0 200 84" className="absolute inset-0 h-full w-full" aria-hidden>
            <path d="M10 66 C 50 66, 60 22, 100 36 S 160 64, 190 20" fill="none" stroke="#6366f1" strokeWidth="2.5" strokeLinecap="round" className="dash-flow" />
          </svg>
          <span className="absolute right-3 top-2 h-3 w-3 animate-pulseRing rounded-full bg-emerald-500" />
        </div>
      );
    case "chart":
      return (
        <div className="flex h-full min-h-[84px] items-end gap-1.5">
          {barH.map((h, i) => (
            <div key={i} className="flex-1 rounded-t-md bg-gradient-to-t from-brand-600 to-brand-400" style={{ height: `${h}%`, opacity: 0.5 + i * 0.07 }} />
          ))}
        </div>
      );
    case "notif":
      return (
        <ul className="space-y-2">
          {[
            ["bg-violet-500", "w-3/4"],
            ["bg-emerald-500", "w-2/3"],
            ["bg-orange-500", "w-1/2"],
          ].map(([dot, w], i) => (
            <li key={i} className="flex items-center gap-2">
              <span className={`h-2.5 w-2.5 rounded-full ${dot}`} />
              <span className={`h-2 ${line} ${w}`} />
            </li>
          ))}
        </ul>
      );
    case "group":
      return (
        <div>
          <div className="flex items-center">
            {["Sarah Wijaya", "Budi Santoso", "Andi Pratama", "Rina Devita"].map((n, i) => (
              <span key={n} className={`rounded-full ring-2 ring-[color:var(--card)] ${i ? "-ml-2" : ""}`}>
                <Avatar name={n} size={30} />
              </span>
            ))}
            <span className="-ml-2 flex h-[30px] w-[30px] items-center justify-center rounded-full bg-brand-100 text-[10px] font-bold text-brand-700 ring-2 ring-[color:var(--card)]">+4</span>
          </div>
          <div className="mt-2.5 flex items-center gap-2 text-[11px] muted">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> 3 sedang online
          </div>
        </div>
      );
    case "privacy":
      return (
        <div className="space-y-2.5">
          {[true, true, false].map((on, i) => (
            <div key={i} className="flex items-center justify-between">
              <span className={`h-2 w-2/5 ${line}`} />
              <span className={`flex h-4 w-7 items-center rounded-full p-0.5 ${on ? "justify-end bg-brand-600" : "justify-start bg-slate-300 dark:bg-white/20"}`}>
                <span className="h-3 w-3 rounded-full bg-white" />
              </span>
            </div>
          ))}
        </div>
      );
    case "admin":
      return (
        <div className="space-y-2">
          {["bg-violet-400", "bg-emerald-400", "bg-orange-400"].map((c, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className={`h-5 w-5 rounded-full ${c}`} />
              <span className={`h-2 flex-1 ${line}`} />
              <span className="rounded-full bg-brand-100 px-2 py-0.5 text-[9px] font-semibold text-brand-700">{["Admin", "Staff", "User"][i]}</span>
            </div>
          ))}
        </div>
      );
    default:
      return null;
  }
}
