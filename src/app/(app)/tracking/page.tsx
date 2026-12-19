"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Link2, Navigation, Play, ShieldCheck, Square } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Avatar } from "@/components/ui/Avatar";
import { couriers, routes } from "@/lib/data";
import { cn, haversineKm } from "@/lib/utils";
import { CountUp } from "@/components/motion/CountUp";
import { Stagger, StaggerItem } from "@/components/motion/Stagger";
import { spring } from "@/components/motion/presets";

const TrackingMap = dynamic(() => import("@/components/tracking/TrackingMap"), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center muted">Memuat peta…</div>,
});

interface Live {
  seg: number; // index segmen saat ini
  t: number; // 0..1 progres dalam segmen
  speed: number;
}

const lerp = (a: [number, number], b: [number, number], t: number): [number, number] => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];

export default function TrackingPage() {
  const [activeId, setActiveId] = useState(couriers[0].id);
  const [tracking, setTracking] = useState<Record<string, boolean>>({ d1: true, d2: true, d3: false });
  const [live, setLive] = useState<Record<string, Live>>({
    d1: { seg: 2, t: 0.3, speed: 32 },
    d2: { seg: 1, t: 0.5, speed: 28 },
    d3: { seg: 0, t: 0, speed: 0 },
  });
  const [history, setHistory] = useState<{ id: number; time: string; pos: [number, number] }[]>([]);
  const historyId = useRef(0);
  const [copied, setCopied] = useState(false);
  const lastUpdate = useRef<Date>(new Date());

  // Simulasi GPS (ganti dengan event socket "tracking:location-changed").
  // Hanya sesi yang sudah di-start yang bergerak.
  useEffect(() => {
    const timer = setInterval(() => {
      setLive((prev) => {
        const next = { ...prev };
        for (const c of couriers) {
          if (!tracking[c.id]) continue;
          const route = routes[c.id];
          let { seg, t } = next[c.id];
          t += 0.08;
          if (t >= 1) {
            if (seg < route.length - 2) {
              seg += 1;
              t = 0;
            } else {
              t = 1; // sudah sampai tujuan
            }
          }
          next[c.id] = { seg, t, speed: Math.max(10, Math.round(prev[c.id].speed + (Math.random() - 0.5) * 6)) || 30 };
        }
        return next;
      });
      lastUpdate.current = new Date();
    }, 1500);
    return () => clearInterval(timer);
  }, [tracking]);

  const courier = couriers.find((c) => c.id === activeId)!;
  const route = routes[activeId];
  const state = live[activeId];
  const position = useMemo(() => lerp(route[state.seg], route[state.seg + 1], Math.min(state.t, 1)), [route, state]);
  const walked = useMemo(() => [...route.slice(0, state.seg + 1), position], [route, state, position]);

  const remaining = useMemo(() => {
    let d = haversineKm(position, route[state.seg + 1]);
    for (let i = state.seg + 1; i < route.length - 1; i++) d += haversineKm(route[i], route[i + 1]);
    return d;
  }, [position, route, state.seg]);

  const isOn = !!tracking[activeId];
  const speed = isOn ? state.speed : 0;
  const eta = speed > 0 ? Math.max(1, Math.round((remaining / speed) * 60)) : null;

  // riwayat lokasi (maks 6 entri terakhir) untuk kurir aktif
  useEffect(() => {
    setHistory([]);
  }, [activeId]);
  useEffect(() => {
    if (!isOn) return;
    const time = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
    setHistory((h) => [{ id: ++historyId.current, time, pos: position }, ...h].slice(0, 6));
  }, [position, isOn]);

  const share = async () => {
    const url = `${window.location.origin}/tracking?session=${activeId}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {}
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const ago = Math.max(0, Math.round((Date.now() - lastUpdate.current.getTime()) / 60000));

  return (
    <>
      <PageHeader
        title="Live Tracking"
        subtitle="Pantau lokasi secara real-time"
        actions={
          <div className="flex gap-2">
            <button onClick={share} className="btn-ghost">
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={copied ? "ok" : "idle"}
                  className="inline-flex items-center gap-2"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.15 }}
                >
                  {copied ? "Tautan disalin ✓" : "Share Location"} <Link2 size={15} />
                </motion.span>
              </AnimatePresence>
            </button>
            <button
              onClick={() => setTracking((t) => ({ ...t, [activeId]: !t[activeId] }))}
              className={isOn ? "btn-ghost !border-rose-300 !text-rose-600" : "btn-primary"}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={isOn ? "stop" : "start"}
                  className="inline-flex items-center gap-2"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.15 }}
                >
                  {isOn ? <Square size={14} /> : <Play size={14} />} {isOn ? "Stop Tracking" : "Start Tracking"}
                </motion.span>
              </AnimatePresence>
            </button>
          </div>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="card relative h-[520px] overflow-hidden p-1.5">
          <TrackingMap route={route} position={position} label={`${courier.vehicle} • ${Math.round(speed)} km/h`} walked={walked} />
        </div>

        <Stagger className="space-y-5" delay={0.1}>
          <StaggerItem className="card p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-bold">Detail Tracking</h2>
              <span className={cn("flex items-center gap-1.5 text-xs font-semibold transition-colors", isOn ? "text-emerald-600" : "muted")}>
                <span className={cn("h-2 w-2 rounded-full transition-colors", isOn ? "animate-pulseRing bg-emerald-500" : "bg-slate-300")} />
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={isOn ? "on" : "off"}
                    initial={{ opacity: 0, x: 6 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -6 }}
                    transition={{ duration: 0.15 }}
                  >
                    {isOn ? "Active" : "Stopped"}
                  </motion.span>
                </AnimatePresence>
              </span>
            </div>
            <div className="flex flex-col items-center gap-1 text-center">
              <Avatar name={courier.name} size={84} online={isOn} />
              <p className="mt-2 text-lg font-bold">{courier.name}</p>
              <p className="muted text-sm">Driver #{courier.code}</p>
            </div>
            <dl className="mt-5 space-y-3 text-sm">
              {(
                [
                  { k: "Kecepatan", v: <CountUp value={Math.round(speed)} suffix=" km/h" duration={0.6} /> },
                  { k: "Jarak", v: <CountUp value={remaining} decimals={1} suffix=" km" duration={0.6} /> },
                  { k: "ETA", v: eta ? <CountUp value={eta} suffix=" min" duration={0.6} /> : "—" },
                  { k: "Pesanan", v: courier.order },
                  {
                    k: "Terakhir Update",
                    v: isOn
                      ? `${new Date(lastUpdate.current).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", hour12: false })} • ${ago} min lalu`
                      : "Tidak aktif",
                  },
                ] satisfies { k: string; v: ReactNode }[]
              ).map(({ k, v }) => (
                <div key={k} className="flex justify-between gap-3">
                  <dt className="muted">{k}</dt>
                  <dd className="text-right font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
          </StaggerItem>

          <StaggerItem className="card p-5">
            <h2 className="mb-3 font-bold">Kurir</h2>
            <ul className="space-y-1">
              {couriers.map((c) => (
                <li key={c.id}>
                  <button
                    onClick={() => setActiveId(c.id)}
                    className={cn(
                      "relative flex w-full items-center gap-3 rounded-xl p-2 text-left transition-colors",
                      c.id !== activeId && "hover:bg-brand-50 dark:hover:bg-white/5"
                    )}
                  >
                    {c.id === activeId && (
                      <motion.span
                        layoutId="courier-active"
                        transition={spring}
                        className="absolute inset-0 rounded-xl bg-brand-100/70 dark:bg-brand-600/20"
                      />
                    )}
                    <span className="relative">
                      <Avatar name={c.name} size={34} online={!!tracking[c.id]} />
                    </span>
                    <div className="relative flex-1 text-sm">
                      <p className="font-semibold">{c.name}</p>
                      <p className="muted text-xs">{c.code} • {c.order}</p>
                    </div>
                    <Navigation size={14} className={cn("relative transition-colors", tracking[c.id] ? "text-emerald-500" : "muted")} />
                  </button>
                </li>
              ))}
            </ul>
          </StaggerItem>

          <StaggerItem className="card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-bold">Riwayat Lokasi</h2>
              <span className="text-xs font-semibold text-brand-600">Live</span>
            </div>
            {history.length === 0 ? (
              <p className="muted text-sm">Belum ada data. Tekan Start Tracking.</p>
            ) : (
              <ol className="space-y-3 border-l-2 pl-4" style={{ borderColor: "var(--border)" }}>
                <AnimatePresence initial={false}>
                  {history.map((h, i) => (
                    <motion.li
                      key={h.id}
                      layout="position"
                      initial={{ opacity: 0, y: -12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ ...spring, opacity: { duration: 0.2 } }}
                      className="relative text-xs"
                    >
                      <span className={cn("absolute -left-[22px] top-1 h-2.5 w-2.5 rounded-full transition-colors", i === 0 ? "bg-brand-600" : "bg-slate-300")} />
                      <span className="font-semibold">{h.time}</span>{" "}
                      <span className="muted">{Math.abs(h.pos[0]).toFixed(4)} S, {h.pos[1].toFixed(4)} E</span>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ol>
            )}
          </StaggerItem>

          <p className="muted flex items-start gap-2 px-1 text-xs">
            <ShieldCheck size={14} className="mt-0.5 shrink-0 text-emerald-500" />
            Lokasi hanya dibagikan saat sesi tracking dimulai dan bisa dihentikan kapan saja.
          </p>
        </Stagger>
      </div>
    </>
  );
}
