"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Laptop, Smartphone } from "lucide-react";
import { api } from "@/lib/api";
import { DEMO } from "@/lib/config";
import { Skeleton } from "@/components/motion/Skeleton";
import { spring } from "@/components/motion/presets";
import { timeAgo } from "@/lib/utils";
import { toast } from "@/store/toast";

interface Sess {
  id: string;
  userAgent: string | null;
  ip: string | null;
  lastUsedAt: string;
  current: boolean;
}

const DEMO_SESSIONS: Sess[] = [
  { id: "s1", userAgent: "Chrome di Windows", ip: "203.0.113.5", lastUsedAt: new Date().toISOString(), current: true },
  { id: "s2", userAgent: "Safari di iPhone", ip: "203.0.113.9", lastUsedAt: new Date(Date.now() - 86_400_000).toISOString(), current: false },
];

/** Ringkas user-agent mentah jadi "Browser di OS" (heuristik sederhana, hanya untuk tampilan). */
export function describeAgent(ua: string | null): string {
  if (!ua) return "Perangkat tidak dikenal";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : null;
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : null;
  if (browser && os) return `${browser} di ${os}`;
  return browser ?? os ?? ua.slice(0, 40);
}

export function SessionsList() {
  const [items, setItems] = useState<Sess[] | null>(DEMO ? DEMO_SESSIONS : null);

  const load = useCallback(async () => {
    try {
      setItems(await api<Sess[]>("/auth/sessions"));
    } catch {
      setItems([]);
    }
  }, []);
  useEffect(() => {
    if (!DEMO) void load();
  }, [load]);

  const revoke = async (id: string) => {
    const before = items;
    setItems((l) => l?.filter((s) => s.id !== id) ?? l);
    if (DEMO) return;
    try {
      await api(`/auth/sessions/${id}`, { method: "DELETE" });
    } catch {
      setItems(before);
      toast.error("Gagal mencabut sesi");
    }
  };

  if (!items) return <Skeleton className="h-24 w-full" />;
  return (
    <ul className="space-y-2">
      <AnimatePresence initial={false}>
        {items.map((s) => {
          const Icon = /Android|iPhone|iPad/.test(s.userAgent ?? "") || /iPhone|Android/.test(describeAgent(s.userAgent)) ? Smartphone : Laptop;
          return (
            <motion.li
              key={s.id}
              layout
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: 40 }}
              transition={spring}
              className="flex items-center gap-3 rounded-xl border p-3"
              style={{ borderColor: "var(--border)" }}
            >
              <Icon size={20} className="muted shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {describeAgent(s.userAgent)}
                  {s.current && <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">Perangkat ini</span>}
                </p>
                <p className="muted truncate text-xs">{s.ip ?? "IP tidak diketahui"} · aktif {timeAgo(s.lastUsedAt)}</p>
              </div>
              {!s.current && (
                <button className="btn-ghost !px-3 !py-1.5 text-sm text-rose-600" onClick={() => void revoke(s.id)}>Cabut</button>
              )}
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}
