import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import { randomToken, sha256, signAccessToken, verifyAccessToken } from "../../src/utils/crypto";

describe("crypto", () => {
  it("access token round-trip", () => {
    const t = signAccessToken({ sub: "u1", role: "USER", sid: "s1" });
    const p = verifyAccessToken(t);
    expect(p).toMatchObject({ sub: "u1", role: "USER", sid: "s1" });
    expect(p.exp! - p.iat!).toBe(900);
  });
  it("token yang diubah ditolak", () => {
    const t = signAccessToken({ sub: "u1", role: "USER", sid: "s1" });
    const [h, , s] = t.split(".");
    const forged = `${h}.${Buffer.from(JSON.stringify({ sub: "u1", role: "SUPER_ADMIN", sid: "s1" })).toString("base64url")}.${s}`;
    expect(() => verifyAccessToken(forged)).toThrow();
  });
  it("token alg=none ditolak", () => {
    const none = jwt.sign({ sub: "u1", role: "SUPER_ADMIN", sid: "s" }, "", { algorithm: "none" as never });
    expect(() => verifyAccessToken(none)).toThrow();
  });
  it("token dengan secret lain ditolak", () => {
    const t = jwt.sign({ sub: "u1", role: "USER", sid: "s" }, "secret-lain-secret-lain-secret-lain-12345");
    expect(() => verifyAccessToken(t)).toThrow();
  });
  it("sha256 deterministik, randomToken unik", () => {
    expect(sha256("a")).toBe(sha256("a"));
    expect(sha256("a")).not.toBe(sha256("b"));
    expect(randomToken()).not.toBe(randomToken());
    expect(randomToken(32).length).toBeGreaterThanOrEqual(40);
  });
});
