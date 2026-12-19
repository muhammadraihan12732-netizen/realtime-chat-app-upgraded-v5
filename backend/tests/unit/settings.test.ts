import { describe, expect, it } from "vitest";
import { SETTING_DEFAULTS, isSettingKey, resolveSettings } from "../../src/services/settings";

describe("resolveSettings", () => {
  it("tanpa data DB → semua default", () => {
    expect(resolveSettings([])).toEqual(SETTING_DEFAULTS);
  });
  it("nilai valid dari DB menimpa default", () => {
    const s = resolveSettings([{ key: "chat.max_group_size", value: 50 }, { key: "maintenance.enabled", value: true }]);
    expect(s["chat.max_group_size"]).toBe(50);
    expect(s["maintenance.enabled"]).toBe(true);
    expect(s["tracking.auto_stop_minutes"]).toBe(SETTING_DEFAULTS["tracking.auto_stop_minutes"]);
  });
  it("nilai rusak (tipe salah / di luar rentang) diabaikan → default", () => {
    const s = resolveSettings([
      { key: "chat.max_group_size", value: "banyak" },
      { key: "tracking.auto_stop_minutes", value: 1 },
      { key: "registration.enabled", value: "false" },
    ]);
    expect(s["chat.max_group_size"]).toBe(SETTING_DEFAULTS["chat.max_group_size"]);
    expect(s["tracking.auto_stop_minutes"]).toBe(SETTING_DEFAULTS["tracking.auto_stop_minutes"]);
    expect(s["registration.enabled"]).toBe(true);
  });
  it("kunci tak dikenal diabaikan", () => {
    expect(resolveSettings([{ key: "evil.key", value: 1 }])).toEqual(SETTING_DEFAULTS);
    expect(isSettingKey("evil.key")).toBe(false);
    expect(isSettingKey("chat.max_group_size")).toBe(true);
  });
});
