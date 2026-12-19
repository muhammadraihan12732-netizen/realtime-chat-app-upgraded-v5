import { describe, expect, it } from "vitest";
import { evaluateFences, haversineM, type FenceState } from "../../src/utils/geo";

const CENTER: [number, number] = [-6.2, 106.8];
// 0.001° lintang ≈ 111 m
const north = (m: number): [number, number] => [CENTER[0] + m / 111_195, CENTER[1]];
const fence = (inside: boolean, radiusM = 100): FenceState => ({ id: "f1", lat: CENTER[0], lng: CENTER[1], radiusM, inside });

describe("evaluateFences", () => {
  it("masuk saat jarak ≤ radius", () => {
    const [r] = evaluateFences(north(80), [fence(false)]);
    expect(r).toEqual({ id: "f1", inside: true, transition: "enter" });
  });
  it("di luar radius tetap di luar (tanpa transisi)", () => {
    const [r] = evaluateFences(north(150), [fence(false)]);
    expect(r).toEqual({ id: "f1", inside: false, transition: null });
  });
  it("histeresis: sedikit di luar radius TIDAK dianggap keluar (anti-flapping GPS)", () => {
    // radius 100 m → keluar baru setelah 110 m; 105 m masih dianggap di dalam
    const [r] = evaluateFences(north(105), [fence(true)]);
    expect(r.transition).toBeNull();
    expect(r.inside).toBe(true);
  });
  it("keluar setelah melewati radius + margin", () => {
    const [r] = evaluateFences(north(130), [fence(true)]);
    expect(r).toEqual({ id: "f1", inside: false, transition: "exit" });
  });
  it("radius kecil memakai margin minimal 10 m", () => {
    const [near] = evaluateFences(north(25), [fence(true, 20)]); // exitAt = 30
    expect(near.transition).toBeNull();
    const [far] = evaluateFences(north(35), [fence(true, 20)]);
    expect(far.transition).toBe("exit");
  });
  it("beberapa geofence dievaluasi independen", () => {
    const rs = evaluateFences(north(50), [
      { ...fence(false), id: "a" },
      { id: "b", lat: CENTER[0] + 0.1, lng: CENTER[1], radiusM: 100, inside: true },
    ]);
    expect(rs.find((r) => r.id === "a")?.transition).toBe("enter");
    expect(rs.find((r) => r.id === "b")?.transition).toBe("exit");
  });
  it("sanity: helper jarak konsisten", () => {
    expect(Math.abs(haversineM(CENTER, north(100)) - 100)).toBeLessThan(1);
  });
});
