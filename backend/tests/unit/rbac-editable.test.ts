import { afterEach, describe, expect, it } from "vitest";
import {
  PERMISSIONS, ROLE_PERMISSIONS, getEffectivePermissions, hasPermission, resetEffectivePermissions,
  sanitizeRolePermissions, setEffectivePermissions,
} from "../../src/config/rbac";

afterEach(() => resetEffectivePermissions());

describe("RBAC yang bisa diedit", () => {
  it("SUPER_ADMIN selalu memegang semua izin, apa pun permintaannya", () => {
    expect(sanitizeRolePermissions("SUPER_ADMIN", [])).toEqual(Object.keys(PERMISSIONS));
  });
  it("izin khusus SUPER_ADMIN (settings:manage) dibuang untuk role lain", () => {
    expect(sanitizeRolePermissions("ADMIN", ["settings:manage", "users:suspend"])).toEqual(["users:suspend"]);
  });
  it("kunci tak dikenal dibuang & duplikat dihapus", () => {
    expect(sanitizeRolePermissions("MODERATOR", ["dashboard:view", "dashboard:view", "hack:all"])).toEqual(["dashboard:view"]);
  });
  it("default kode berlaku sebelum data DB dimuat", () => {
    expect(getEffectivePermissions("MODERATOR").sort()).toEqual([...ROLE_PERMISSIONS.MODERATOR].sort());
  });
  it("izin dari DB menggantikan default dan langsung dipakai hasPermission", () => {
    setEffectivePermissions({ MODERATOR: ["dashboard:view"], USER: ["analytics:view"] });
    expect(hasPermission("MODERATOR", "conversations:moderate")).toBe(false);
    expect(hasPermission("USER", "analytics:view")).toBe(true);
  });
  it("role yang tidak ada di DB memakai default", () => {
    setEffectivePermissions({ USER: [] });
    expect(hasPermission("ADMIN", "users:suspend")).toBe(true);
  });
  it("DB tidak bisa memberi settings:manage ke ADMIN atau mengurangi SUPER_ADMIN", () => {
    setEffectivePermissions({ ADMIN: ["settings:manage"], SUPER_ADMIN: [] });
    expect(hasPermission("ADMIN", "settings:manage")).toBe(false);
    expect(hasPermission("SUPER_ADMIN", "settings:manage")).toBe(true);
  });
  it("role tak dikenal tidak pernah punya izin", () => {
    setEffectivePermissions({ HACKER: ["dashboard:view"] });
    expect(hasPermission("HACKER", "dashboard:view")).toBe(false);
  });
});
