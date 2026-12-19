"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { FormError } from "@/components/ui/FormError";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { api, apiBlob, ApiRequestError } from "@/lib/api";
import { DEMO } from "@/lib/config";
import { useAuth } from "@/store/auth";
import { toast } from "@/store/toast";
import { SettingRow } from "./SettingRow";

export function DataSection() {
  const router = useRouter();
  const logout = useAuth((s) => s.logout);
  const [exporting, setExporting] = useState(false);
  const [del, setDel] = useState(false);
  const [pw, setPw] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [errorN, setErrorN] = useState(0);

  const exportData = async () => {
    setExporting(true);
    try {
      const blob = DEMO ? new Blob([JSON.stringify({ demo: true }, null, 2)], { type: "application/json" }) : await apiBlob("/users/me/export");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "data-saya.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast.success("Data diunduh");
    } catch (e) {
      toast.error(e instanceof ApiRequestError && e.status === 429 ? "Terlalu sering. Coba lagi nanti." : "Gagal mengunduh data");
    } finally {
      setExporting(false);
    }
  };

  const deleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleting) return;
    if (!pw) {
      setError("Password wajib diisi.");
      return setErrorN((n) => n + 1);
    }
    setDeleting(true);
    setError("");
    try {
      if (!DEMO) await api("/users/me", { method: "DELETE", body: { password: pw } });
      await logout().catch(() => undefined);
      toast.info("Akunmu dihapus.");
      router.replace("/login");
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Terjadi kesalahan.");
      setErrorN((n) => n + 1);
      setDeleting(false);
    }
  };

  return (
    <div className="card divide-y p-5" style={{ borderColor: "var(--border)" }}>
      <h2 className="pb-3 font-bold">Data & akun</h2>
      <SettingRow title="Unduh data saya" desc="Salinan profil, pengaturan, dan datamu dalam format JSON">
        <SubmitButton variant="ghost" loading={exporting} onClick={exportData}>
          <Download size={16} className="mr-1.5" /> Unduh
        </SubmitButton>
      </SettingRow>
      <SettingRow title="Hapus akun" desc="Akun dinonaktifkan & data pribadi dianonimkan. Tidak bisa dibatalkan.">
        <button className="btn-ghost text-rose-600" onClick={() => setDel(true)}>
          <Trash2 size={16} className="mr-1.5" /> Hapus
        </button>
      </SettingRow>

      <Modal open={del} onClose={() => !deleting && setDel(false)} title="Hapus akun?">
        <form onSubmit={deleteAccount} noValidate className="space-y-3">
          <p className="muted text-sm">Semua sesi akan keluar dan datamu dianonimkan. Masukkan password untuk melanjutkan.</p>
          <input className="input" type="password" autoComplete="current-password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} />
          <FormError message={error} n={errorN} />
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className="btn-ghost" onClick={() => setDel(false)} disabled={deleting}>Batal</button>
            <SubmitButton type="submit" loading={deleting} className="!bg-rose-600 hover:!bg-rose-500">Hapus akun saya</SubmitButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
