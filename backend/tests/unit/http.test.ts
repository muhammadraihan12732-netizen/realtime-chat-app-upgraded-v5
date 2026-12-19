import { describe, expect, it } from "vitest";
import { decodeCursor, encodeCursor, pageParams } from "../../src/utils/http";

describe("http utils", () => {
  it("cursor round-trip", () => {
    const d = new Date("2026-01-02T03:04:05.678Z");
    const c = encodeCursor(d, "abc123");
    expect(decodeCursor(c)).toEqual({ date: d, id: "abc123" });
  });
  it("cursor rusak → null (bukan error)", () => {
    expect(decodeCursor("%%%")).toBeNull();
    expect(decodeCursor(Buffer.from("bukan-tanggal|x").toString("base64url"))).toBeNull();
    expect(decodeCursor(Buffer.from("2026-01-01T00:00:00.000Z").toString("base64url"))).toBeNull();
    expect(decodeCursor(undefined)).toBeNull();
  });
  it("pageParams dibatasi", () => {
    expect(pageParams({ page: "0", pageSize: "100000" })).toMatchObject({ page: 1, pageSize: 100, skip: 0, take: 100 });
    expect(pageParams({ page: "3", pageSize: "10" })).toMatchObject({ skip: 20, take: 10 });
    expect(pageParams({})).toMatchObject({ page: 1, pageSize: 20 });
  });
});
