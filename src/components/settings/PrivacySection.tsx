"use client";

import { Toggle } from "@/components/ui/Toggle";
import { Skeleton } from "@/components/motion/Skeleton";
import { useRemoteState } from "@/lib/useRemoteState";
import { SettingRow } from "./SettingRow";

interface Prefs {
  lastSeenVisibility: "EVERYONE" | "CONTACTS" | "NOBODY";
  showOnline: boolean;
  readReceipts: boolean;
  allowContactRequests: boolean;
  language: "id" | "en";
  timezone: string;
}

const DEMO_PREFS: Prefs = {
  lastSeenVisibility: "CONTACTS",
  showOnline: true,
  readReceipts: true,
  allowContactRequests: true,
  language: "id",
  timezone: "Asia/Jakarta",
};

const ZONES = ["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura", "Asia/Singapore", "UTC", "Europe/London", "America/New_York"];

export function PrivacySection() {
  const { value: p, loading, error, patch } = useRemoteState<Prefs>("/settings", DEMO_PREFS);

  if (loading) return <Skeleton className="h-72 w-full" />;
  const zones = ZONES.includes(p.timezone) ? ZONES : [p.timezone, ...ZONES];
  return (
    <div className="card divide-y p-5" style={{ borderColor: "var(--border)" }}>
      <h2 className="pb-3 font-bold">Privasi & preferensi</h2>
      {error && <p className="pb-3 text-sm text-rose-600">Gagal memuat pengaturan dari server.</p>}
      <SettingRow title="Terakhir dilihat" desc="Siapa yang boleh melihat kapan kamu terakhir online">
        <select className="input !w-auto" value={p.lastSeenVisibility} aria-label="Terakhir dilihat" onChange={(e) => patch({ lastSeenVisibility: e.target.value as Prefs["lastSeenVisibility"] })}>
          <option value="EVERYONE">Semua orang</option>
          <option value="CONTACTS">Kontak saja</option>
          <option value="NOBODY">Tidak ada</option>
        </select>
      </SettingRow>
      <SettingRow title="Tampilkan status online" desc="Matikan untuk tampil offline ke orang lain">
        <Toggle on={p.showOnline} label="Tampilkan status online" onChange={(v) => patch({ showOnline: v })} />
      </SettingRow>
      <SettingRow title="Tanda sudah dibaca" desc="Jika dimatikan, kamu juga tidak melihat tanda baca orang lain">
        <Toggle on={p.readReceipts} label="Tanda sudah dibaca" onChange={(v) => patch({ readReceipts: v })} />
      </SettingRow>
      <SettingRow title="Terima permintaan kontak" desc="Izinkan orang lain mengirim permintaan pertemanan">
        <Toggle on={p.allowContactRequests} label="Terima permintaan kontak" onChange={(v) => patch({ allowContactRequests: v })} />
      </SettingRow>
      <SettingRow title="Bahasa">
        <select className="input !w-auto" value={p.language} aria-label="Bahasa" onChange={(e) => patch({ language: e.target.value as Prefs["language"] })}>
          <option value="id">Indonesia</option>
          <option value="en">English</option>
        </select>
      </SettingRow>
      <SettingRow title="Zona waktu">
        <select className="input !w-auto" value={p.timezone} aria-label="Zona waktu" onChange={(e) => patch({ timezone: e.target.value })}>
          {zones.map((z) => (
            <option key={z} value={z}>{z}</option>
          ))}
        </select>
      </SettingRow>
    </div>
  );
}
