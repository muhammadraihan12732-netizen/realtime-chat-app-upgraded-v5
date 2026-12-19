import { describe, expect, it } from "vitest";
import { fuzzyScore, makeSnippet, normalizeSearchText, scoreField, tokenizeSearchQuery } from "../../src/helpers/fuzzySearch";

describe("fuzzySearch", () => {
  it("menormalisasi diakritik, huruf besar, dan karakter kontrol", () => {
    expect(normalizeSearchText("  Café\tDéjà\u0000VU  ")).toBe("cafe deja vu");
    expect(normalizeSearchText("")).toBe("");
  });

  it("memecah query menjadi token unik dan membatasi jumlah term", () => {
    expect(tokenizeSearchQuery("Halo halo DUNIA")).toEqual(["halo", "dunia"]);
    const many = tokenizeSearchQuery("a b c d e f g h i j k", 4);
    expect(many).toHaveLength(4);
  });

  it("memberi skor bertingkat: exact > prefix > word-prefix > substring > subsequence", () => {
    const exact = scoreField("desain", "desain");
    const prefix = scoreField("des", "desain");
    const wordPrefix = scoreField("chat", "tim chat ops");
    const substring = scoreField("sain", "desain");
    const fuzzy = scoreField("dsn", "desain grafis");
    expect(exact).toBe(1);
    expect(exact).toBeGreaterThan(prefix);
    expect(prefix).toBeGreaterThan(wordPrefix);
    expect(wordPrefix).toBeGreaterThan(substring);
    expect(substring).toBeGreaterThan(fuzzy);
    expect(fuzzy).toBeGreaterThan(0);
    expect(scoreField("zzz", "desain")).toBe(0);
  });

  it("menggabungkan kecocokan lintas bidang berbobot", () => {
    const full = fuzzyScore("alice design", [
      { name: "username", value: "alice", weight: 1.1 },
      { name: "bio", value: "Suka design dan kopi", weight: 0.7 },
    ]);
    expect(full.matchedTerms).toBe(2);
    expect(full.totalTerms).toBe(2);
    expect(full.matchedFields).toEqual(expect.arrayContaining(["username", "bio"]));
    expect(full.score).toBeGreaterThan(0.5);

    const partial = fuzzyScore("alice quantum", [
      { name: "username", value: "alice" },
      { name: "bio", value: "Suka design" },
    ]);
    expect(partial.matchedTerms).toBe(1);
    expect(partial.score).toBeLessThan(full.score);

    const none = fuzzyScore("zzzz", [{ name: "username", value: "alice" }]);
    expect(none.score).toBe(0);
    expect(none.matchedTerms).toBe(0);
  });

  it("memberi bonus frasa persis dan menangani input kosong", () => {
    const phrase = fuzzyScore("chat ops", [{ name: "name", value: "Tim Chat Ops" }]);
    const separated = fuzzyScore("chat ops", [{ name: "name", value: "ops untuk chat" }]);
    expect(phrase.exactPhrase).toBe(true);
    expect(phrase.score).toBeGreaterThan(separated.score);
    expect(fuzzyScore("   ", [{ name: "a", value: "b" }]).score).toBe(0);
    expect(fuzzyScore("a", []).score).toBe(0);
  });

  it("membuat snippet di sekitar kecocokan dengan batas panjang", () => {
    const long = `${"awal ".repeat(40)}kata penting desain grafis ${"akhir ".repeat(40)}`;
    const snippet = makeSnippet(long, "desain", 20, 80);
    expect(snippet).toContain("desain");
    expect(snippet.length).toBeLessThanOrEqual(82);
    expect(snippet.startsWith("…")).toBe(true);
    expect(snippet.endsWith("…")).toBe(true);
    expect(makeSnippet("pendek", "x", 20, 80)).toBe("pendek");
    expect(makeSnippet(null, "x")).toBe("");
    expect(makeSnippet(long, "tidakada", 20, 60)).toContain("…");
  });
});
