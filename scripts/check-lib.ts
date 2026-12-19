/**
 * Pemeriksaan cepat logika murni frontend (tanpa test runner): `npx tsx scripts/check-lib.ts`
 */
import assert from "node:assert/strict";
import { emailValid, passwordRules, passwordValid, safeNext, suggestUsername, usernameValid } from "../src/lib/validation";
import { timeAgo } from "../src/lib/time";

// password: cerminan aturan backend (min 10, huruf kecil/besar, angka)
assert.equal(passwordValid("Abcdefghi1"), true);
assert.equal(passwordValid("abcdefghi1"), false); // tanpa huruf besar
assert.equal(passwordValid("Abcdefgh1"), false); // 9 karakter
assert.equal(passwordValid("ABCDEFGHI1"), false); // tanpa huruf kecil
assert.equal(passwordValid("Abcdefghij"), false); // tanpa angka
assert.equal(passwordRules("").every((r) => !r.ok), true);

assert.equal(emailValid("a@b.co"), true);
assert.equal(emailValid("a@b"), false);
assert.equal(emailValid("a b@c.de"), false);

assert.equal(usernameValid("ham_pa1"), true);
assert.equal(usernameValid("Ham"), false);
assert.equal(usernameValid("ab"), false);
assert.equal(suggestUsername("Ham Pa"), "ham_pa");
assert.equal(suggestUsername("Dewi Lestarí"), "dewi_lestari");
assert.equal(usernameValid(suggestUsername("é")), true); // selalu menghasilkan username valid
assert.equal(usernameValid(suggestUsername("!!")), true);

// open redirect
assert.equal(safeNext("/chat"), "/chat");
assert.equal(safeNext("//evil.com"), "/dashboard");
assert.equal(safeNext("/\\evil.com"), "/dashboard");
assert.equal(safeNext("https://evil.com"), "/dashboard");
assert.equal(safeNext(null), "/dashboard");
assert.equal(safeNext(undefined, "/x"), "/x");

// waktu relatif
const now = Date.parse("2026-11-19T00:00:00Z");
assert.equal(timeAgo(new Date(now - 10_000), now), "baru saja");
assert.equal(timeAgo(new Date(now - 5 * 60_000), now), "5 menit lalu");
assert.equal(timeAgo(new Date(now - 3 * 3_600_000), now), "3 jam lalu");
assert.equal(timeAgo(new Date(now - 2 * 86_400_000), now), "2 hari lalu");
assert.equal(timeAgo("bukan tanggal", now), "");

console.log("check-lib: semua pemeriksaan lolos");
