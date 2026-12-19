import { describe, expect, it } from "vitest";
import { toCsv } from "../../src/utils/csv";

describe("csv", () => {
  it("menetralkan formula injection", () => {
    const out = toCsv([{ a: "=HYPERLINK(\"http://x\")", b: "+1", c: "-2", d: "@SUM(A1)", e: "aman" }]);
    const row = out.split("\n")[1];
    expect(row).toContain("'=HYPERLINK");
    expect(row).toContain("'+1");
    expect(row).toContain("'-2");
    expect(row).toContain("'@SUM");
    expect(row).toContain("aman");
  });
  it("mengutip koma, kutip, dan baris baru", () => {
    expect(toCsv([{ a: 'a,"b"\nc' }])).toBe('a\n"a,""b""\nc"');
  });
  it("tanggal jadi ISO, null jadi kosong, kosong → string kosong", () => {
    expect(toCsv([{ d: new Date("2026-01-01T00:00:00Z"), n: null }])).toBe("d,n\n2026-01-01T00:00:00.000Z,");
    expect(toCsv([])).toBe("");
  });
});
