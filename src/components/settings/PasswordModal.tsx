"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { FormError } from "@/components/ui/FormError";
import { PasswordRules } from "@/components/ui/PasswordRules";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { api, ApiRequestError } from "@/lib/api";
import { DEMO } from "@/lib/config";
import { passwordValid } from "@/lib/validation";
import { toast } from "@/store/toast";

export function PasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [errorN, setErrorN] = useState(0);
  const fail = (m: string) => {
    setError(m);
    setErrorN((n) => n + 1);
  };
  const close = () => {
    setCur("");
    setNext("");
    setAgain("");
    setError("");
    onClose();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!cur) return fail("Password saat ini wajib diisi.");
    if (!passwordValid(next)) return fail("Password baru belum memenuhi semua syarat.");
    if (next !== again) return fail("Konfirmasi password tidak sama.");
    setLoading(true);
    setError("");
    try {
      if (!DEMO) await api("/users/me/password", { method: "POST", body: { currentPassword: cur, newPassword: next } });
      toast.success("Password diubah");
      close();
    } catch (err) {
      fail(err instanceof ApiRequestError ? err.fieldErrors().newPassword ?? err.message : "Terjadi kesalahan.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={open} onClose={close} title="Ganti password">
      <form onSubmit={submit} noValidate className="space-y-3">
        <input className="input" type="password" autoComplete="current-password" placeholder="Password saat ini" value={cur} onChange={(e) => setCur(e.target.value)} />
        <input className="input" type="password" autoComplete="new-password" placeholder="Password baru" value={next} onChange={(e) => setNext(e.target.value)} />
        <PasswordRules password={next} />
        <input className="input" type="password" autoComplete="new-password" placeholder="Ulangi password baru" value={again} onChange={(e) => setAgain(e.target.value)} />
        <FormError message={error} n={errorN} />
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn-ghost" onClick={close}>Batal</button>
          <SubmitButton type="submit" loading={loading}>Simpan</SubmitButton>
        </div>
      </form>
    </Modal>
  );
}
