import { describe, expect, it } from "vitest";
import { decimate, etaSeconds, haversineM, validLat, validLng } from "../../src/utils/geo";

describe("geo", () => {
  it("1 derajat lintang ≈ 111 km", () => {
    const d = haversineM([0, 0], [1, 0]);
    expect(d).toBeGreaterThan(110_500);
    expect(d).toBeLessThan(111_800);
  });
  it("jarak titik yang sama = 0", () => {
    expect(haversineM([-6.2, 106.8], [-6.2, 106.8])).toBe(0);
  });
  it("Monas → Bundaran HI sekitar 2 km", () => {
    const d = haversineM([-6.1754, 106.8272], [-6.1953, 106.8229]);
    expect(d).toBeGreaterThan(2000);
    expect(d).toBeLessThan(2500);
  });
  it("ETA memakai kecepatan terukur bila > 1 m/s", () => {
    expect(etaSeconds(1000, 10)).toBe(100);
  });
  it("ETA jatuh ke kecepatan default bila diam / tidak ada data", () => {
    const def = etaSeconds(1000, null);
    expect(etaSeconds(1000, 0.2)).toBe(def);
    expect(def).toBeGreaterThan(100);
  });
  it("kecepatan absurd dibatasi", () => {
    expect(etaSeconds(4000, 5000)).toBe(100); // dibatasi 40 m/s
  });
  it("decimate mempertahankan ujung dan membuang titik rapat", () => {
    const pts: [number, number][] = [[0, 0], [0, 0.000001], [0, 0.000002], [0, 0.01]];
    const out = decimate(pts, 15);
    expect(out[0]).toEqual([0, 0]);
    expect(out[out.length - 1]).toEqual([0, 0.01]);
    expect(out.length).toBe(2);
  });
  it("validasi koordinat", () => {
    expect(validLat(91)).toBe(false);
    expect(validLng(-181)).toBe(false);
    expect(validLat(NaN)).toBe(false);
    expect(validLat(-6.2) && validLng(106.8)).toBe(true);
  });
});
