"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

interface Props {
  position: [number, number] | null;
  destination: [number, number] | null;
  active: boolean;
}

// Cincin berdenyut dibuat dengan CSS keyframes inline (divIcon tidak melewati Tailwind). Dimatikan saat reduced-motion.
const STYLE_ID = "pub-track-pulse";
function ensureStyle(reduce: boolean) {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement("style");
  st.id = STYLE_ID;
  st.textContent = `@keyframes pubPulse{0%{transform:scale(.6);opacity:.7}100%{transform:scale(2.6);opacity:0}}${
    reduce ? ".pub-ring{animation:none!important;opacity:.25}" : ""
  }`;
  document.head.appendChild(st);
}

const posIcon = () =>
  L.divIcon({
    className: "",
    html: `<div style="position:relative;width:18px;height:18px"><span class="pub-ring" style="position:absolute;inset:0;border-radius:9999px;background:#4f46e5;animation:pubPulse 1.8s ease-out infinite"></span><span style="position:absolute;inset:0;border-radius:9999px;background:#4f46e5;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35)"></span></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });

const destIcon = () =>
  L.divIcon({
    className: "",
    html: `<div style="width:18px;height:18px;border-radius:9999px;background:#ef4444;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35)"></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });

/** Peta hanya-baca untuk tautan berbagi: satu marker posisi (bergerak mulus) + tujuan. Tanpa identitas apa pun. */
export default function PublicTrackMap({ position, destination, active }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.Marker | null>(null);
  const dest = useRef<L.Marker | null>(null);
  const shown = useRef<[number, number] | null>(null);
  const raf = useRef<number | null>(null);
  const fitted = useRef(false);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (!el.current || map.current) return;
    ensureStyle(!!reduce);
    const m = L.map(el.current, { zoomControl: false }).setView(position ?? destination ?? [-6.2, 106.816], 14);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "&copy; OpenStreetMap contributors", maxZoom: 19 }).addTo(m);
    L.control.zoom({ position: "bottomright" }).addTo(m);
    map.current = m;
    return () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
      m.remove();
      map.current = null;
      marker.current = null;
      dest.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (destination) {
      if (dest.current) dest.current.setLatLng(destination);
      else dest.current = L.marker(destination, { icon: destIcon() }).addTo(m);
    }
  }, [destination]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!active || !position) {
      marker.current?.remove();
      marker.current = null;
      shown.current = null;
      return;
    }
    if (!marker.current) {
      marker.current = L.marker(position, { icon: posIcon() }).addTo(m);
      shown.current = position;
    }
    if (!fitted.current) {
      fitted.current = true;
      const pts = destination ? [position, destination] : [position];
      if (pts.length > 1) m.fitBounds(L.latLngBounds(pts), { padding: [60, 60], maxZoom: 16 });
      else m.setView(position, 16);
    }
    const from = shown.current ?? position;
    const mk = marker.current;
    if (raf.current !== null) cancelAnimationFrame(raf.current);
    if (reduce) {
      mk.setLatLng(position);
      shown.current = position;
      return;
    }
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / 900);
      const p: [number, number] = [from[0] + (position[0] - from[0]) * t, from[1] + (position[1] - from[1]) * t];
      mk.setLatLng(p);
      shown.current = p;
      raf.current = t < 1 ? requestAnimationFrame(step) : null;
    };
    raf.current = requestAnimationFrame(step);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, active, reduce]);

  return <div ref={el} className="h-full w-full" />;
}
