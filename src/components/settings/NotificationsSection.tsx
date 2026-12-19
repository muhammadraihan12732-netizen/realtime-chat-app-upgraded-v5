"use client";

import { Toggle } from "@/components/ui/Toggle";
import { Skeleton } from "@/components/motion/Skeleton";
import { useRemoteState } from "@/lib/useRemoteState";
import { SettingRow } from "./SettingRow";

interface Prefs {
  inApp: boolean;
  push: boolean;
  sound: boolean;
  soundName: "default" | "chime" | "pop" | "ding";
  mutedTypes: string[];
}

const DEMO_PREFS: Prefs = { inApp: true, push: true, sound: true, soundName: "default", mutedTypes: [] };
const SOUNDS: Prefs["soundName"][] = ["default", "chime", "pop", "ding"];

export function NotificationsSection() {
  const { value: p, loading, error, patch } = useRemoteState<Prefs>("/notifications/preferences", DEMO_PREFS);

  if (loading) return <Skeleton className="h-56 w-full" />;
  return (
    <div className="card divide-y p-5" style={{ borderColor: "var(--border)" }}>
      <h2 className="pb-3 font-bold">Notifikasi</h2>
      {error && <p className="pb-3 text-sm text-rose-600">Gagal memuat pengaturan dari server.</p>}
      <SettingRow title="Notifikasi di aplikasi" desc="Tampilkan notifikasi di lonceng & toast">
        <Toggle on={p.inApp} label="Notifikasi di aplikasi" onChange={(v) => patch({ inApp: v })} />
      </SettingRow>
      <SettingRow title="Notifikasi push" desc="Terima notifikasi di browser saat aplikasi ditutup">
        <Toggle on={p.push} label="Notifikasi push" onChange={(v) => patch({ push: v })} />
      </SettingRow>
      <SettingRow title="Suara notifikasi" desc="Putar suara saat ada notifikasi baru">
        <Toggle on={p.sound} label="Suara notifikasi" onChange={(v) => patch({ sound: v })} />
      </SettingRow>
      <SettingRow title="Nada" desc="Pilih nada notifikasi">
        <select className="input !w-auto" value={p.soundName} disabled={!p.sound} aria-label="Nada" onChange={(e) => patch({ soundName: e.target.value as Prefs["soundName"] })}>
          {SOUNDS.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </SettingRow>
    </div>
  );
}
