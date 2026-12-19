"use client";

import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Clock, MapPinOff, Navigation } from "lucide-react";
import { io } from "socket.io-client";
import { api, ApiRequestError } from "@/lib/api";
import { DEMO, SOCKET_URL } from "@/lib/config";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/motion/Skeleton";
import { timeAgo } from "@/lib/utils";

const PublicTrackMap = dynamic(() => import("@/components/tracking/PublicTrackMap"), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" />,
});

interface Shared {
  title: string;
  status: string;
  deliveryStatus: string | null;
  destination: { lat: number; lng: number } | null;
  lastLocation: { lat: number; lng: number; recordedAt: string | null } | null;
  expiresAt: string;
}

const DEMO_DATA: Shared = {
  title: "Pengantaran (demo)",
  status: "ACTIVE",
  deliveryStatus: null,
  destination: { lat: -6.2, lng: 106.83 },
  lastLocation: { lat: -6.21, lng: 106.81, recordedAt: null },
  expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
};

export default function PublicTrackPage() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<Shared | null>(null);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [, tick] = useState(0);
  const loaded = useRef(false);

  const load = useCallback(async () => {
    try {
      const d = DEMO ? DEMO_DATA : await api<Shared>(`/tracking/share/${encodeURIComponent(token)}`, { auth: false });
      setData(d);
      setError("");
      if (d.lastLocation?.recordedAt) setUpdatedAt(d.lastLocation.recordedAt);
    } catch (e) {
      setData(null);
      setError(e instanceof ApiRequestError ? e.message : "Tidak bisa memuat tautan. Coba lagi nanti.");
    } finally {
      loaded.current = true;
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  // pembaruan realtime lewat namespace publik (hanya-baca). Mode demo: gerak simulasi kecil.
  useEffect(() => {
    if (!data || data.status !== "ACTIVE") return;
    if (DEMO) {
      const id = setInterval(() => {
        setData((d) =>
          d?.lastLocation
            ? { ...d, lastLocation: { ...d.lastLocation, lat: d.lastLocation.lat + 0.0004, lng: d.lastLocation.lng + 0.0003 } }
            : d
        );
        setUpdatedAt(new Date().toISOString());
      }, 1500);
      return () => clearInterval(id);
    }
    const s = io(`${SOCKET_URL}/public`, { path: "/socket.io", transports: ["websocket"], auth: { token }, reconnection: true });
    s.on("tracking:location-changed", (p: { lat: number; lng: number; recordedAt: string }) => {
      setData((d) => (d ? { ...d, lastLocation: { lat: p.lat, lng: p.lng, recordedAt: p.recordedAt } } : d));
      setUpdatedAt(p.recordedAt);
    });
    // server memutus koneksi saat sesi berakhir / tautan dicabut → ambil status terbaru sekali
    s.on("disconnect", (reason) => {
      if (reason === "io server disconnect") void load();
    });
    return () => {
      s.removeAllListeners();
      s.disconnect();
    };
  }, [data?.status === "ACTIVE", token, load]); // eslint-disable-line react-hooks/exhaustive-deps

  // label "x menit lalu" diperbarui tiap 15 dtk
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 15_000);
    return () => clearInterval(id);
  }, []);

  if (error) {
    return (
      <div className="card w-full max-w-md p-6">
        <EmptyState icon={MapPinOff} title="Tautan tidak bisa dibuka" hint={error} />
      </div>
    );
  }

  const active = data?.status === "ACTIVE";
  const pos: [number, number] | null = data?.lastLocation ? [data.lastLocation.lat, data.lastLocation.lng] : null;
  const dest: [number, number] | null = data?.destination ? [data.destination.lat, data.destination.lng] : null;

  return (
    <div className="flex w-full max-w-3xl flex-col gap-3">
      <div className="card flex items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="muted text-xs">Berbagi lokasi</p>
          <h1 className="truncate text-lg font-bold">{data?.title ?? "Memuat…"}</h1>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          {data && (
            <motion.span
              key={active ? "live" : "ended"}
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              className={
                active
                  ? "flex items-center gap-2 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700"
                  : "rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600"
              }
            >
              {active && <span className="h-2 w-2 animate-pulseRing rounded-full bg-emerald-500" />}
              {active ? "Langsung" : "Selesai"}
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <div className="card relative h-[60vh] min-h-72 overflow-hidden">
        {data ? <PublicTrackMap position={pos} destination={dest} active={!!active} /> : <Skeleton className="h-full w-full" />}
        {data && !active && (
          <div className="absolute inset-0 z-[500] flex items-center justify-center bg-black/40 p-4">
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="card max-w-xs p-5 text-center">
              <Navigation size={24} className="mx-auto mb-2 text-brand-600" />
              <p className="font-semibold">Pembagian lokasi sudah berakhir</p>
              <p className="muted text-sm">Posisi tidak lagi ditampilkan demi privasi.</p>
            </motion.div>
          </div>
        )}
      </div>

      {active && (
        <p className="muted flex items-center gap-1.5 text-xs">
          <Clock size={13} />
          {updatedAt ? `Diperbarui ${timeAgo(updatedAt)}` : "Menunggu pembaruan lokasi…"}
        </p>
      )}
    </div>
  );
}
