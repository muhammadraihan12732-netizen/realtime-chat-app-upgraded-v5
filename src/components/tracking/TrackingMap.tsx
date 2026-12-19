"use client";

import { useCallback, useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

interface Props {
  route: [number, number][];
  position: [number, number];
  label: string;
  walked: [number, number][];
}

const dotIcon = (color: string, size = 16) =>
  L.divIcon({
    className: "",
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35)"></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });

const courierIcon = (label: string) =>
  L.divIcon({
    className: "",
    html: `<div style="transform:translate(-50%,-100%);background:#fff;color:#14142b;padding:6px 10px;border-radius:10px;box-shadow:0 4px 14px rgba(0,0,0,.25);font:600 12px Inter,system-ui,sans-serif;white-space:nowrap;display:flex;gap:6px;align-items:center"><span style="width:8px;height:8px;border-radius:9999px;background:#22c55e"></span>${label}</div>`,
    iconSize: [0, 0],
  });

/** Lama interpolasi marker antar-update GPS (interval simulasi 1,5 dtk → selesai sebelum update berikutnya). */
const MOVE_MS = 1200;

export default function TrackingMap({ route, position, label, walked }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.Marker | null>(null);
  const walkedLine = useRef<L.Polyline | null>(null);
  const layers = useRef<L.LayerGroup | null>(null);
  const displayed = useRef<[number, number]>(position); // posisi marker yang sedang tampil (di tengah animasi)
  const raf = useRef<number | null>(null);
  const reduce = useReducedMotion();

  const stopAnim = useCallback(() => {
    if (raf.current !== null) {
      cancelAnimationFrame(raf.current);
      raf.current = null;
    }
  }, []);

  // init once
  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: false }).setView(position, 14);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(m);
    L.control.zoom({ position: "bottomright" }).addTo(m);
    layers.current = L.layerGroup().addTo(m);
    map.current = m;
    return () => {
      stopAnim();
      m.remove();
      map.current = null;
      marker.current = null;
      walkedLine.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // redraw route when courier changes
  useEffect(() => {
    const m = map.current;
    const g = layers.current;
    if (!m || !g) return;
    stopAnim();
    displayed.current = position; // marker baru langsung di posisi saat ini (tanpa meluncur dari kurir sebelumnya)
    g.clearLayers();
    L.polyline(route, { color: "#93a5fb", weight: 5, opacity: 0.7, dashArray: "8 8" }).addTo(g);
    L.marker(route[0], { icon: dotIcon("#22c55e", 18) }).addTo(g);
    L.marker(route[route.length - 1], { icon: dotIcon("#ef4444", 18) }).addTo(g);
    walkedLine.current = L.polyline([], { color: "#4f46e5", weight: 6 }).addTo(g);
    marker.current = L.marker(position, { icon: courierIcon(label) }).addTo(g);
    m.fitBounds(L.latLngBounds(route), { padding: [60, 60] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route]);

  // Gerakkan marker dengan mulus: interpolasi dari posisi yang sedang tampil ke posisi baru via requestAnimationFrame.
  // Animasi sebelumnya dibatalkan (cleanup) sehingga update beruntun tidak saling bertumpuk.
  useEffect(() => {
    const mk = marker.current;
    const line = walkedLine.current;
    if (!mk || !line) return;
    mk.setIcon(courierIcon(label));

    const from = displayed.current;
    const to = position;
    const base = walked.slice(0, -1); // titik rute yang sudah dilewati; elemen terakhir `walked` = posisi target
    const apply = (p: [number, number]) => {
      displayed.current = p;
      mk.setLatLng(p);
      line.setLatLngs([...base, p]);
    };

    if (reduce || (from[0] === to[0] && from[1] === to[1])) {
      apply(to);
      return;
    }

    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / MOVE_MS);
      apply([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]);
      raf.current = t < 1 ? requestAnimationFrame(step) : null;
    };
    raf.current = requestAnimationFrame(step);
    return stopAnim;
  }, [position, label, walked, reduce, stopAnim]);

  return <div ref={el} className="h-full w-full" />;
}
