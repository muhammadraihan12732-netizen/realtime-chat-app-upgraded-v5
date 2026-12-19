import { z } from "zod";
import { prisma } from "../config/prisma";
import { logger } from "../config/logger";

/**
 * Pengaturan sistem yang BENAR-BENAR ditegakkan di kode (bukan sekadar disimpan):
 *  - registration.enabled           → POST /auth/register
 *  - maintenance.enabled/.message   → middleware `maintenanceGate` + koneksi socket
 *  - chat.max_group_size            → buat grup, tambah anggota, gabung via undangan
 *  - tracking.auto_stop_minutes     → job `autoStopStale`
 *  - tracking.location_retention_days / notifications.retention_days → job pembersihan
 */
export const SETTING_SCHEMAS = {
  "registration.enabled": z.boolean(),
  "maintenance.enabled": z.boolean(),
  "maintenance.message": z.string().max(300),
  "chat.max_group_size": z.number().int().min(2).max(1000),
  "tracking.auto_stop_minutes": z.number().int().min(5).max(240),
  "tracking.location_retention_days": z.number().int().min(1).max(365),
  "notifications.retention_days": z.number().int().min(7).max(730),
} as const;

export type SettingKey = keyof typeof SETTING_SCHEMAS;
export type Settings = { [K in SettingKey]: z.infer<(typeof SETTING_SCHEMAS)[K]> };

export const SETTING_DEFAULTS: Settings = {
  "registration.enabled": true,
  "maintenance.enabled": false,
  "maintenance.message": "Sedang pemeliharaan, coba lagi sebentar lagi.",
  "chat.max_group_size": 256,
  "tracking.auto_stop_minutes": 15,
  "tracking.location_retention_days": 30,
  "notifications.retention_days": 90,
};

export const isSettingKey = (k: string): k is SettingKey => Object.prototype.hasOwnProperty.call(SETTING_SCHEMAS, k);

/**
 * Menggabungkan baris DB dengan default. Nilai yang tipenya salah / di luar rentang (mis. diedit manual
 * lewat SQL) DIABAIKAN dan jatuh ke default, sehingga data rusak tidak bisa mematikan fitur.
 * Fungsi murni → mudah diuji.
 */
export function resolveSettings(rows: { key: string; value: unknown }[]): Settings {
  const out: Record<string, unknown> = { ...SETTING_DEFAULTS };
  for (const r of rows) {
    if (!isSettingKey(r.key)) continue;
    const parsed = SETTING_SCHEMAS[r.key].safeParse(r.value);
    if (parsed.success) out[r.key] = parsed.data;
  }
  return out as Settings;
}

// Cache dalam-proses dengan TTL pendek: tiap request tidak menembak DB, namun perubahan dari admin
// sampai ke instance API lain paling lambat TTL detik. Instance yang menulis langsung memperbarui cache-nya.
const TTL_MS = 5_000;
let cache: { at: number; values: Settings } | null = null;

export function invalidateSettingsCache() {
  cache = null;
}

export async function getSettings(): Promise<Settings> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.values;
  try {
    const rows = await prisma.systemSetting.findMany();
    cache = { at: Date.now(), values: resolveSettings(rows) };
    return cache.values;
  } catch (err) {
    // DB bermasalah: pakai nilai terakhir yang diketahui (walau basi), kalau belum ada → default.
    logger.warn({ err: (err as Error).message }, "gagal membaca system settings, memakai cache/default");
    return cache?.values ?? SETTING_DEFAULTS;
  }
}

export async function getSetting<K extends SettingKey>(key: K): Promise<Settings[K]> {
  return (await getSettings())[key];
}
