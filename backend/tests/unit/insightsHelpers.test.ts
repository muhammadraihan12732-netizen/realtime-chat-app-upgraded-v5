import { describe, expect, it } from "vitest";
import {
  buildPageMeta,
  clampInt,
  dateRangeFilter,
  isoDateOnly,
  mimeToMediaKind,
  parseBooleanFlag,
  parseCsvEnum,
  parseDateBoundary,
} from "../../src/helpers/queryHelpers";

describe("queryHelpers", () => {
  it("mengklasifikasikan MIME ke jenis media", () => {
    expect(mimeToMediaKind("image/png")).toBe("image");
    expect(mimeToMediaKind("IMAGE/JPEG; charset=binary")).toBe("image");
    expect(mimeToMediaKind("video/mp4")).toBe("video");
    expect(mimeToMediaKind("audio/mpeg")).toBe("audio");
    expect(mimeToMediaKind("application/pdf")).toBe("document");
    expect(mimeToMediaKind("text/plain")).toBe("document");
    expect(mimeToMediaKind(null)).toBe("document");
    expect(mimeToMediaKind("")).toBe("document");
  });

  it("mem-parsing enum CSV/array sesuai urutan yang diizinkan", () => {
    const allowed = ["image", "video", "audio", "document"] as const;
    expect(parseCsvEnum("video, image ,video", allowed)).toEqual(["image", "video"]);
    expect(parseCsvEnum(["document", "image", "asing"], allowed)).toEqual(["image", "document"]);
    expect(parseCsvEnum(undefined, allowed)).toEqual([]);
    expect(parseCsvEnum("", allowed)).toEqual([]);
    expect(parseCsvEnum("asing", allowed)).toEqual([]);
  });

  it("mem-parsing boolean flag secara ketat", () => {
    expect(parseBooleanFlag(true)).toBe(true);
    expect(parseBooleanFlag("true")).toBe(true);
    expect(parseBooleanFlag("1")).toBe(true);
    expect(parseBooleanFlag("false")).toBe(false);
    expect(parseBooleanFlag("0")).toBe(false);
    expect(parseBooleanFlag("yes")).toBeUndefined();
    expect(parseBooleanFlag(undefined)).toBeUndefined();
  });

  it("membatasi integer ke rentang", () => {
    expect(clampInt("5", 1, 1, 10)).toBe(5);
    expect(clampInt(99, 1, 1, 10)).toBe(10);
    expect(clampInt(-3, 1, 1, 10)).toBe(1);
    expect(clampInt("2.5", 4, 1, 10)).toBe(4);
    expect(clampInt("abc", 4, 1, 10)).toBe(4);
    expect(clampInt(undefined, 4, 1, 10)).toBe(4);
  });

  it("mem-parsing batas tanggal termasuk akhir hari untuk tanggal polos", () => {
    expect(parseDateBoundary("2026-12-19", true)?.toISOString()).toBe("2026-12-19T23:59:59.999Z");
    expect(parseDateBoundary("2026-12-19", false)?.toISOString()).toBe("2026-12-19T00:00:00.000Z");
    expect(parseDateBoundary("2026-12-19T10:00:00.000Z")?.toISOString()).toBe("2026-12-19T10:00:00.000Z");
    expect(parseDateBoundary("bukan tanggal")).toBeUndefined();
    expect(parseDateBoundary("")).toBeUndefined();
    expect(parseDateBoundary(null)).toBeUndefined();
    const now = new Date();
    expect(parseDateBoundary(now)).toBe(now);
  });

  it("membangun meta pagination yang konsisten", () => {
    expect(buildPageMeta(0, 1, 20)).toEqual({ page: 1, pageSize: 20, total: 0, totalPages: 1, hasMore: false });
    expect(buildPageMeta(45, 2, 20)).toEqual({ page: 2, pageSize: 20, total: 45, totalPages: 3, hasMore: true });
    expect(buildPageMeta(40, 2, 20)).toEqual({ page: 2, pageSize: 20, total: 40, totalPages: 2, hasMore: false });
    expect(buildPageMeta(-5, 0, 0)).toEqual({ page: 1, pageSize: 1, total: 0, totalPages: 1, hasMore: false });
  });

  it("membuat filter rentang tanggal dan format tanggal berkas", () => {
    const from = new Date("2026-01-01T00:00:00.000Z");
    const to = new Date("2026-01-31T23:59:59.999Z");
    expect(dateRangeFilter()).toBeUndefined();
    expect(dateRangeFilter(from)).toEqual({ gte: from });
    expect(dateRangeFilter(undefined, to)).toEqual({ lte: to });
    expect(dateRangeFilter(from, to)).toEqual({ gte: from, lte: to });
    expect(isoDateOnly(to)).toBe("2026-01-31");
  });
});
