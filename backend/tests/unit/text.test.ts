import { describe, expect, it } from "vitest";
import { extractMentions, isEmoji, sanitizeText, snippet } from "../../src/utils/text";

describe("text", () => {
  it("membuang karakter kontrol tapi mempertahankan newline", () => {
    expect(sanitizeText("  hai\u0000 dunia\u0007\nbaris2 ")).toBe("hai dunia\nbaris2");
  });
  it("mention unik, huruf kecil, dan hanya yang valid", () => {
    expect(extractMentions("halo @Alice dan @bob_1 serta @alice lagi, email a@b.com")).toEqual(["alice", "bob_1"]);
  });
  it("snippet memotong dengan elipsis", () => {
    expect(snippet("abcdefghij", 5)).toBe("abcd…");
    expect(snippet(null)).toBe("");
  });
  it("isEmoji menerima emoji dan menolak teks", () => {
    expect(isEmoji("👍")).toBe(true);
    expect(isEmoji("❤️")).toBe(true);
    expect(isEmoji("👨‍👩‍👧")).toBe(true);
    expect(isEmoji("abc")).toBe(false);
    expect(isEmoji("<script>")).toBe(false);
    expect(isEmoji("")).toBe(false);
  });
});
