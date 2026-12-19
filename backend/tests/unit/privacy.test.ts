import { describe, expect, it } from "vitest";
import { decideVisibility } from "../../src/services/privacyCore";

const prefs = (lastSeenVisibility: "EVERYONE" | "CONTACTS" | "NOBODY", showOnline = true) => ({ lastSeenVisibility, showOnline });

describe("decideVisibility", () => {
  it("diri sendiri selalu melihat semuanya, bahkan bila disembunyikan", () => {
    expect(decideVisibility(prefs("NOBODY", false), { isSelf: true, isContact: false })).toEqual({ online: true, lastSeen: true });
  });
  it("EVERYONE: semua orang melihat online & terakhir dilihat", () => {
    expect(decideVisibility(prefs("EVERYONE"), { isSelf: false, isContact: false })).toEqual({ online: true, lastSeen: true });
  });
  it("CONTACTS: hanya kontak yang melihat terakhir dilihat", () => {
    expect(decideVisibility(prefs("CONTACTS"), { isSelf: false, isContact: true }).lastSeen).toBe(true);
    expect(decideVisibility(prefs("CONTACTS"), { isSelf: false, isContact: false }).lastSeen).toBe(false);
  });
  it("NOBODY: terakhir dilihat disembunyikan, tapi online tetap tampil", () => {
    expect(decideVisibility(prefs("NOBODY"), { isSelf: false, isContact: true })).toEqual({ online: true, lastSeen: false });
  });
  it("showOnline=false menyembunyikan online DAN terakhir dilihat (mencegah inferensi)", () => {
    expect(decideVisibility(prefs("EVERYONE", false), { isSelf: false, isContact: true })).toEqual({ online: false, lastSeen: false });
  });
});
