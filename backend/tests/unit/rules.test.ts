import { describe, expect, it } from "vitest";
import { canTransition } from "../../src/modules/reports/reportRules";
import { exceedsCapacity, inviteUsable } from "../../src/modules/groups/inviteRules";
import { retentionCutoff } from "../../src/utils/retention";
import { errorFingerprint } from "../../src/utils/fingerprint";

describe("alur status laporan", () => {
  it("OPEN boleh ke REVIEWING / RESOLVED / DISMISSED", () => {
    for (const to of ["REVIEWING", "RESOLVED", "DISMISSED"] as const) expect(canTransition("OPEN", to)).toBe(true);
  });
  it("REVIEWING boleh diselesaikan tapi tidak 'ditinjau' dua kali", () => {
    expect(canTransition("REVIEWING", "RESOLVED")).toBe(true);
    expect(canTransition("REVIEWING", "REVIEWING")).toBe(false);
  });
  it("status akhir tidak bisa dibuka lagi", () => {
    for (const from of ["RESOLVED", "DISMISSED"] as const) for (const to of ["OPEN", "REVIEWING", "RESOLVED", "DISMISSED"] as const) expect(canTransition(from, to)).toBe(false);
  });
  it("tidak bisa kembali ke OPEN", () => {
    expect(canTransition("REVIEWING", "OPEN")).toBe(false);
  });
});

describe("tautan undangan grup", () => {
  const base = { revokedAt: null, expiresAt: null, maxUses: null, uses: 0 };
  const now = new Date("2026-01-01T00:00:00Z");
  it("tautan biasa bisa dipakai", () => expect(inviteUsable(base, now)).toBe(true));
  it("dicabut → tidak bisa", () => expect(inviteUsable({ ...base, revokedAt: now }, now)).toBe(false));
  it("kedaluwarsa (tepat di batas pun) → tidak bisa", () => {
    expect(inviteUsable({ ...base, expiresAt: new Date("2025-12-31T23:59:59Z") }, now)).toBe(false);
    expect(inviteUsable({ ...base, expiresAt: now }, now)).toBe(false);
    expect(inviteUsable({ ...base, expiresAt: new Date("2026-01-01T00:00:01Z") }, now)).toBe(true);
  });
  it("kuota pemakaian habis → tidak bisa", () => {
    expect(inviteUsable({ ...base, maxUses: 3, uses: 2 }, now)).toBe(true);
    expect(inviteUsable({ ...base, maxUses: 3, uses: 3 }, now)).toBe(false);
  });
});

describe("kapasitas grup", () => {
  it("tepat di batas masih boleh, lebih satu tidak", () => {
    expect(exceedsCapacity(9, 1, 10)).toBe(false);
    expect(exceedsCapacity(10, 1, 10)).toBe(true);
    expect(exceedsCapacity(0, 11, 10)).toBe(true);
  });
});

describe("retensi data", () => {
  it("batas = sekarang dikurangi N hari", () => {
    const now = Date.parse("2026-03-31T00:00:00Z");
    expect(retentionCutoff(30, now).toISOString()).toBe("2026-03-01T00:00:00.000Z");
    expect(retentionCutoff(1, now).toISOString()).toBe("2026-03-30T00:00:00.000Z");
  });
});

describe("sidik error", () => {
  const mk = (msg: string, frame: string) => ({ name: "TypeError", message: msg, stack: `TypeError: ${msg}\n    at ${frame}\n    at other` });
  it("error sama dari lokasi sama → sidik sama walau pesan berbeda", () => {
    expect(errorFingerprint(mk("x is undefined (id=1)", "fn (/app/a.ts:10:5)"))).toBe(errorFingerprint(mk("x is undefined (id=2)", "fn (/app/a.ts:10:5)")));
  });
  it("lokasi berbeda → sidik berbeda", () => {
    expect(errorFingerprint(mk("m", "fn (/app/a.ts:10:5)"))).not.toBe(errorFingerprint(mk("m", "fn (/app/b.ts:99:1)")));
  });
  it("sidik 12 karakter hex", () => {
    expect(errorFingerprint(mk("m", "f (/x.ts:1:1)"))).toMatch(/^[0-9a-f]{12}$/);
  });
});
