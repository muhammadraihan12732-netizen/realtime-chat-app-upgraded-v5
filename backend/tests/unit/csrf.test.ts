import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../src/utils/errors";
import { CSRF_COOKIE, CSRF_HEADER, CSRF_TTL_SECONDS, createCsrfToken, csrfGuard, signCsrfNonce, verifyCsrfToken } from "../../src/middleware/csrfGuard";

describe("csrfGuard", () => {
  it("menerbitkan token bertanda tangan dengan masa berlaku", () => {
    const now = 1_800_000_000_000;
    const { token, expiresAt } = createCsrfToken(now);
    expect(expiresAt).toBe(now + CSRF_TTL_SECONDS * 1000);
    expect(token.split(".")).toHaveLength(3);
    expect(verifyCsrfToken(token, now + 1000)).toBe(true);
    expect(verifyCsrfToken(token, expiresAt + 1)).toBe(false);
  });

  it("menolak token yang dimanipulasi atau cacat", () => {
    const { token } = createCsrfToken();
    const [exp, nonce, sig] = token.split(".");
    expect(verifyCsrfToken(`${exp}.${nonce}.${sig.slice(0, -1)}A`)).toBe(false);
    expect(verifyCsrfToken(`${Number(exp) + 5000}.${nonce}.${sig}`)).toBe(false);
    expect(verifyCsrfToken(`${exp}.${nonce}.${signCsrfNonce(`${Number(exp) + 1}.${nonce}`)}`)).toBe(false);
    expect(verifyCsrfToken("bukan-token")).toBe(false);
    expect(verifyCsrfToken("a.b")).toBe(false);
    expect(verifyCsrfToken(undefined)).toBe(false);
    expect(verifyCsrfToken(123)).toBe(false);
  });

  it("meloloskan request dengan cookie dan header yang cocok & valid", () => {
    const { token } = createCsrfToken();
    const next = vi.fn();
    const req = { cookies: { [CSRF_COOKIE]: token }, headers: { [CSRF_HEADER]: token } } as never;
    csrfGuard(req, {} as never, next);
    expect(next).toHaveBeenCalledWith();
  });

  it("menolak cookie/header tidak cocok, hilang, atau token kedaluwarsa", () => {
    const { token } = createCsrfToken();
    const other = createCsrfToken().token;

    const cases = [
      { cookies: { [CSRF_COOKIE]: token }, headers: { [CSRF_HEADER]: other } },
      { cookies: { [CSRF_COOKIE]: token }, headers: {} },
      { cookies: {}, headers: { [CSRF_HEADER]: token } },
      { cookies: { [CSRF_COOKIE]: "abc" }, headers: { [CSRF_HEADER]: "abc" } },
      { cookies: { [CSRF_COOKIE]: `${token}x` }, headers: { [CSRF_HEADER]: `${token}x` } },
    ];

    for (const req of cases) {
      const next = vi.fn();
      csrfGuard(req as never, {} as never, next);
      const err = next.mock.calls[0][0] as ApiError;
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(403);
      expect(err.code).toBe("FORBIDDEN");
    }
  });
});
