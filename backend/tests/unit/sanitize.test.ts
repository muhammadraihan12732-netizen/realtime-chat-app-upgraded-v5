import { describe, expect, it } from "vitest";
import {
  detectInjection,
  escapeHtml,
  inspectPayload,
  sanitizeFileName,
  sanitizePlainText,
  stripControlChars,
} from "../../src/utils/sanitize";

describe("sanitize", () => {
  it("meng-escape entitas HTML", () => {
    expect(escapeHtml(`<a href="x">Tom & Jerry's</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&#39;s&lt;/a&gt;");
    expect(escapeHtml("")).toBe("");
  });

  it("membersihkan karakter kontrol dan memotong teks", () => {
    const raw = "Halo\u0000 dunia\u0007 ini\tuji";
    expect(stripControlChars(raw)).toBe("Halo dunia ini\tuji");
    expect(sanitizePlainText("  teks   dengan   spasi  ", 8)).toBe("teks den");
    expect(sanitizePlainText("a\n\n\n\n\nb")).toBe("a\n\nb");
  });

  it("membuat nama berkas aman tanpa path traversal", () => {
    expect(sanitizeFileName("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFileName("..\\..\\rahasia?.txt")).toBe("rahasia_.txt");
    expect(sanitizeFileName("...")).toBe("file");
    expect(sanitizeFileName("laporan penjualan 2026.pdf")).toBe("laporan penjualan 2026.pdf");
  });

  it("mendeteksi pola injeksi umum", () => {
    expect(detectInjection("<script>alert(1)</script>")).toContain("xss");
    expect(detectInjection("javascript:alert(1)")).toContain("xss");
    expect(detectInjection("1' OR '1'='1")).toContain("sql");
    expect(detectInjection("1 UNION SELECT password FROM users")).toContain("sql");
    expect(detectInjection('{"$ne": null}')).toContain("nosql");
    expect(detectInjection("../../etc/passwd")).toContain("path_traversal");
    expect(detectInjection("{{7*7}}")).toContain("template");
    expect(detectInjection("${process.env.SECRET}")).toContain("template");
    expect(detectInjection("abc\u0000def")).toContain("null_byte");
    expect(detectInjection("x\r\nSet-Cookie: a=b")).toContain("header_injection");
  });

  it("tidak menandai teks normal pengguna", () => {
    const benign = [
      "Halo, apa kabar?",
      "Rapat jam 10:00 di ruang B",
      "Harga naik 50% dari Rp10.000",
      "Tolong kirim laporan Q3 (final).pdf",
      "Desain baru — revisi ke-2",
    ];
    for (const text of benign) expect(detectInjection(text)).toEqual([]);
  });

  it("memeriksa payload bersarang: XSS, prototype pollution, batas panjang/kedalaman", () => {
    expect(inspectPayload({ q: "halo", page: 2, filters: { from: "2026-01-01" } })).toEqual([]);

    const xss = inspectPayload({ body: { q: "<script>alert(1)</script>" } });
    expect(xss.some((v) => v.reason === "suspicious_content")).toBe(true);
    expect(xss[0].path).toBe("payload.body.q");

    const polluted = inspectPayload(JSON.parse('{"__proto__":{"polluted":true}}'));
    expect(polluted.some((v) => v.reason === "prototype_pollution")).toBe(true);

    const long = inspectPayload({ q: "a".repeat(50) }, { maxStringLength: 20 });
    expect(long[0].reason).toBe("string_too_long");

    const deep = inspectPayload({ a: { b: { c: { d: 1 } } } }, { maxDepth: 2 });
    expect(deep.some((v) => v.reason === "too_deep")).toBe(true);

    const many = inspectPayload({ list: Array.from({ length: 10 }, (_, i) => i) }, { maxArrayLength: 3 });
    expect(many.some((v) => v.reason === "array_too_long")).toBe(true);

    const circular: Record<string, unknown> = {};
    circular.self = circular;
    const circularFindings = inspectPayload(circular);
    expect(circularFindings.some((v) => v.detail === "circular_reference")).toBe(true);
  });
});
