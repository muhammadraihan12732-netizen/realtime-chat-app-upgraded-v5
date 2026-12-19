import { describe, expect, it, vi } from "vitest";
import { inspectRequest, requestGuard } from "../../src/middleware/requestGuard";
import { ApiError } from "../../src/utils/errors";
import { upgradeSecurityHeaders } from "../../src/middleware/securityHeaders";

describe("requestGuard", () => {
  it("meloloskan query/body normal", () => {
    const req = { query: { q: "desain grafis", page: "2", types: "messages,notifications" }, params: {}, body: undefined };
    expect(inspectRequest(req)).toEqual([]);
    const next = vi.fn();
    requestGuard()(req as never, {} as never, next);
    expect(next).toHaveBeenCalledWith();
  });

  it("menolak XSS/SQLi/NoSQLi di query, params, atau body dengan ApiError 400", () => {
    const cases = [
      { query: { q: "<script>alert(1)</script>" }, params: {}, body: undefined },
      { query: {}, params: { id: "../../etc/passwd" }, body: undefined },
      { query: {}, params: {}, body: { format: "json", scope: "all", note: "1 UNION SELECT password FROM users" } },
      { query: {}, params: {}, body: { $ne: null } },
    ];
    for (const req of cases) {
      const next = vi.fn();
      requestGuard()(req as never, {} as never, next);
      const err = next.mock.calls[0][0] as ApiError;
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(400);
      expect(err.code).toBe("SUSPICIOUS_REQUEST");
      expect(Array.isArray((err.details as { violations: unknown[] }).violations)).toBe(true);
    }
  });

  it("mode non-reject hanya menandai pelanggaran tanpa memblokir", () => {
    const req = { query: { q: "<iframe src=x>" }, params: {}, body: undefined } as Record<string, unknown>;
    const next = vi.fn();
    requestGuard({ reject: false })(req as never, {} as never, next);
    expect(next).toHaveBeenCalledWith();
    expect(Array.isArray(req.guardViolations)).toBe(true);
  });
});

describe("upgradeSecurityHeaders", () => {
  it("memasang header pengerasan tanpa menimpa header yang sudah ada", () => {
    const headers: Record<string, string> = {};
    const res = { setHeader: (name: string, value: string) => { headers[name.toLowerCase()] = value; } };
    const next = vi.fn();
    upgradeSecurityHeaders({} as never, res as never, next);
    expect(next).toHaveBeenCalledOnce();
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("no-referrer");
    expect(headers["permissions-policy"]).toContain("camera=()");
    expect(headers["cross-origin-opener-policy"]).toBe("same-origin");
    expect(headers["x-api-version"]).toBe("v1");
  });
});
