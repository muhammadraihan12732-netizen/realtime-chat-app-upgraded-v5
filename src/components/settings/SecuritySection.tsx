"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { DEMO } from "@/lib/config";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { useAuth } from "@/store/auth";
import { toast } from "@/store/toast";
import { EmailModal } from "./EmailModal";
import { PasswordModal } from "./PasswordModal";
import { SessionsList } from "./SessionsList";
import { SettingRow } from "./SettingRow";

export function SecuritySection() {
  const router = useRouter();
  const logout = useAuth((s) => s.logout);
  const [pw, setPw] = useState(false);
  const [em, setEm] = useState(false);
  const [busy, setBusy] = useState(false);

  const logoutAll = async () => {
    setBusy(true);
    try {
      if (!DEMO) await api("/auth/logout-all", { method: "POST" });
      await logout();
      toast.info("Semua sesi dikeluarkan.");
      router.replace("/login");
    } catch {
      toast.error("Gagal keluar dari semua perangkat");
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="card divide-y p-5" style={{ borderColor: "var(--border)" }}>
        <h2 className="pb-3 font-bold">Akun</h2>
        <SettingRow title="Password" desc="Ganti password akunmu">
          <button className="btn-ghost" onClick={() => setPw(true)}>Ganti</button>
        </SettingRow>
        <SettingRow title="Email" desc="Butuh konfirmasi lewat email baru">
          <button className="btn-ghost" onClick={() => setEm(true)}>Ganti</button>
        </SettingRow>
      </div>
      <div className="card space-y-3 p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-bold">Sesi login</h2>
          <SubmitButton variant="ghost" loading={busy} onClick={logoutAll}>Keluar dari semua perangkat</SubmitButton>
        </div>
        <SessionsList />
      </div>
      <PasswordModal open={pw} onClose={() => setPw(false)} />
      <EmailModal open={em} onClose={() => setEm(false)} />
    </div>
  );
}
