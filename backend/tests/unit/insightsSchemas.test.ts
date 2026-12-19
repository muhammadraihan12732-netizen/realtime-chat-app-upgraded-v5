import { describe, expect, it } from "vitest";
import {
  insightsExportBodySchema,
  insightsMediaQuerySchema,
  insightsOverviewQuerySchema,
  insightsSearchQuerySchema,
  SEARCH_SOURCE_TYPES,
} from "../../src/validators/insights.schemas";

describe("insights schemas", () => {
  it("search: default semua sumber, parsing angka/boolean/tanggal, dan batas atas inklusif", () => {
    const parsed = insightsSearchQuerySchema.parse({ q: "  desain  ", page: "2", pageSize: "15", unread: "true", to: "2026-12-19" });
    expect(parsed.q).toBe("desain");
    expect(parsed.page).toBe(2);
    expect(parsed.pageSize).toBe(15);
    expect(parsed.sort).toBe("relevance");
    expect(parsed.types).toEqual([...SEARCH_SOURCE_TYPES]);
    expect(parsed.unread).toBe(true);
    expect(parsed.to?.toISOString()).toBe("2026-12-19T23:59:59.999Z");
  });

  it("search: menerima CSV/array tipe dan 'all'", () => {
    const parsed = insightsSearchQuerySchema.parse({ q: "x", types: "messages, users,messages" });
    expect(parsed.types).toEqual(["users", "messages"]);
    const all = insightsSearchQuerySchema.parse({ q: "x", types: "all" });
    expect(all.types).toEqual([...SEARCH_SOURCE_TYPES]);
    const arr = insightsSearchQuerySchema.parse({ q: "x", types: ["notifications", "contacts"] });
    expect(arr.types).toEqual(["contacts", "notifications"]);
  });

  it("search: menolak query kosong, tipe asing, properti tak dikenal, dan rentang terbalik", () => {
    expect(() => insightsSearchQuerySchema.parse({})).toThrow();
    expect(() => insightsSearchQuerySchema.parse({ q: "   " })).toThrow();
    expect(() => insightsSearchQuerySchema.parse({ q: "x", types: "messages,rahasia" })).toThrow();
    expect(() => insightsSearchQuerySchema.parse({ q: "x", extra: "1" })).toThrow();
    expect(() => insightsSearchQuerySchema.parse({ q: "x", pageSize: "500" })).toThrow();
    expect(() => insightsSearchQuerySchema.parse({ q: "x", from: "2026-12-20", to: "2026-12-01" })).toThrow();
    expect(() => insightsSearchQuerySchema.parse({ q: "x", from: "2020-01-01", to: "2026-12-01" })).toThrow();
    expect(() => insightsSearchQuerySchema.parse({ q: "x", conversationId: "../etc" })).toThrow();
    expect(() => insightsSearchQuerySchema.parse({ q: "x", from: "bukan-tanggal" })).toThrow();
  });

  it("media: default & validasi ukuran, MIME, dan jenis", () => {
    const parsed = insightsMediaQuerySchema.parse({});
    expect(parsed.kind).toBe("all");
    expect(parsed.pageSize).toBe(24);
    expect(parsed.sort).toBe("recent");

    const filtered = insightsMediaQuerySchema.parse({ kind: "document", mime: "application/pdf", minSize: "100", maxSize: "5000", sort: "largest" });
    expect(filtered.kind).toBe("document");
    expect(filtered.minSize).toBe(100);
    expect(filtered.maxSize).toBe(5000);
    expect(filtered.sort).toBe("largest");

    expect(() => insightsMediaQuerySchema.parse({ kind: "exe" })).toThrow();
    expect(() => insightsMediaQuerySchema.parse({ mime: "bukan mime" })).toThrow();
    expect(() => insightsMediaQuerySchema.parse({ minSize: 100, maxSize: 10 })).toThrow();
    expect(() => insightsMediaQuerySchema.parse({ pageSize: 1000 })).toThrow();
    expect(() => insightsMediaQuerySchema.parse({ unknown: "x" })).toThrow();
  });

  it("overview: days dibatasi 1..90", () => {
    expect(insightsOverviewQuerySchema.parse({}).days).toBe(7);
    expect(insightsOverviewQuerySchema.parse({ days: "30" }).days).toBe(30);
    expect(() => insightsOverviewQuerySchema.parse({ days: 0 })).toThrow();
    expect(() => insightsOverviewQuerySchema.parse({ days: 91 })).toThrow();
    expect(() => insightsOverviewQuerySchema.parse({ days: "abc" })).toThrow();
  });

  it("export: JSON semua cakupan; CSV wajib satu cakupan; rentang dibatasi", () => {
    const defaults = insightsExportBodySchema.parse({});
    expect(defaults).toEqual({ format: "json", scope: "all" });

    const csvMedia = insightsExportBodySchema.parse({ format: "csv", scope: "media" });
    expect(csvMedia.format).toBe("csv");
    expect(csvMedia.scope).toBe("media");

    expect(() => insightsExportBodySchema.parse({ format: "csv", scope: "all" })).toThrow();
    expect(() => insightsExportBodySchema.parse({ format: "xml" })).toThrow();
    expect(() => insightsExportBodySchema.parse({ scope: "rahasia" })).toThrow();
    expect(() => insightsExportBodySchema.parse({ from: "2026-12-10", to: "2026-12-01" })).toThrow();
    expect(() => insightsExportBodySchema.parse({ from: "2024-01-01", to: "2026-12-01" })).toThrow();
    expect(() => insightsExportBodySchema.parse({ extra: true })).toThrow();
  });
});
