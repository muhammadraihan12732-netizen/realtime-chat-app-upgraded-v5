import { describe, expect, it } from "vitest";
import { PERMISSIONS, ROLES, hasPermission, roleLevel } from "../../src/config/rbac";

describe("rbac", () => {
  it("urutan level: SUPER_ADMIN paling tinggi, role tak dikenal paling rendah", () => {
    expect(roleLevel("SUPER_ADMIN")).toBeLessThan(roleLevel("ADMIN"));
    expect(roleLevel("ADMIN")).toBeLessThan(roleLevel("USER"));
    expect(roleLevel("HACKER")).toBeGreaterThan(roleLevel("USER"));
  });
  it("USER tidak punya izin apa pun", () => {
    for (const p of Object.keys(PERMISSIONS)) expect(hasPermission("USER", p as never)).toBe(false);
  });
  it("SUPER_ADMIN punya semua izin", () => {
    for (const p of Object.keys(PERMISSIONS)) expect(hasPermission("SUPER_ADMIN", p as never)).toBe(true);
  });
  it("ADMIN tidak bisa mengubah pengaturan sistem", () => {
    expect(hasPermission("ADMIN", "settings:manage")).toBe(false);
    expect(hasPermission("ADMIN", "users:suspend")).toBe(true);
  });
  it("MODERATOR bisa moderasi tapi tidak bisa menangguhkan / ubah role", () => {
    expect(hasPermission("MODERATOR", "conversations:moderate")).toBe(true);
    expect(hasPermission("MODERATOR", "users:suspend")).toBe(false);
    expect(hasPermission("MODERATOR", "users:manage_roles")).toBe(false);
  });
  it("STAFF boleh membuat tracking untuk orang lain tapi tidak melihat audit", () => {
    expect(hasPermission("STAFF", "tracking:create_for_others")).toBe(true);
    expect(hasPermission("STAFF", "audit:view")).toBe(false);
  });
  it("role tak dikenal tidak punya izin", () => {
    expect(hasPermission("NOPE", "dashboard:view")).toBe(false);
    expect(ROLES.length).toBe(5);
  });
});
