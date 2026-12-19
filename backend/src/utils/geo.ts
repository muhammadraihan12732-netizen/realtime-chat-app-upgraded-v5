export type LatLng = [number, number];

const R = 6371000; // meter
const rad = (d: number) => (d * Math.PI) / 180;

export function haversineM(a: LatLng, b: LatLng): number {
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/**
 * Estimasi waktu tiba (detik). Memakai kecepatan terukur bila masuk akal (>1 m/s),
 * jika tidak jatuh ke kecepatan default 25 km/h. Kecepatan dibatasi supaya ETA tidak absurd.
 */
export function etaSeconds(distanceM: number, speedMps?: number | null): number {
  const DEFAULT = 25 / 3.6;
  const v = speedMps && speedMps > 1 ? Math.min(speedMps, 40) : DEFAULT;
  return Math.round(distanceM / v);
}

/** Mengurangi titik rute: buang titik yang kurang dari `minGapM` dari titik terakhir yang dipertahankan. */
export function decimate(points: LatLng[], minGapM = 15): LatLng[] {
  if (points.length <= 2) return points;
  const out: LatLng[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    if (haversineM(out[out.length - 1], points[i]) >= minGapM) out.push(points[i]);
  }
  out.push(points[points.length - 1]);
  return out;
}

export const validLat = (n: number) => Number.isFinite(n) && n >= -90 && n <= 90;
export const validLng = (n: number) => Number.isFinite(n) && n >= -180 && n <= 180;

export interface FenceState {
  id: string;
  lat: number;
  lng: number;
  radiusM: number;
  inside: boolean;
}

export interface FenceResult {
  id: string;
  inside: boolean;
  transition: "enter" | "exit" | null;
}

/**
 * Evaluasi geofence dengan histeresis: MASUK saat jarak ≤ radius, tetapi KELUAR baru saat jarak melewati
 * radius + margin (10% radius, minimal 10 m). Tanpa ini, GPS yang bergoyang di tepi area memicu
 * rentetan "masuk/keluar" palsu dan membanjiri notifikasi.
 */
export function evaluateFences(point: LatLng, fences: FenceState[]): FenceResult[] {
  return fences.map((f) => {
    const d = haversineM(point, [f.lat, f.lng]);
    const exitAt = f.radiusM + Math.max(10, f.radiusM * 0.1);
    const inside = f.inside ? d <= exitAt : d <= f.radiusM;
    return { id: f.id, inside, transition: inside === f.inside ? null : inside ? "enter" : "exit" };
  });
}
