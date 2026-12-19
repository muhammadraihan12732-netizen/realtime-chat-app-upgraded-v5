"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { FormError } from "@/components/ui/FormError";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { api, ApiRequestError } from "@/lib/api";
import { DEMO } from "@/lib/config";
import { emailValid } from "@/lib/validation";
import { toast } from "@/store/toast";

export function EmailModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [errorN, setErrorN] = useState(0);
  const fail = (m: string) => {
    setError(m);
    setErrorN((n) => n + 1);
  };
  const close = () => {
    setEmail("");
    setPw("");
    setError("");
    onClose();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!emailValid(email)) return fail("Masukkan email yang valid.");
    if (!pw) return fail("Password wajib diisi untuk konfirmasi.");
    setLoading(true);
    setError("");
    try {
      if (!DEMO) await api("/users/me/email", { method: "POST", body: { newEmail: email.trim(), password: pw } });
      toast.success("Tautan konfirmasi dikirim ke email baru (bila tersedia).");
      close();
    } catch (err) {
      fail(err instanceof ApiRequestError ? err.message : "Terjadi kesalahan.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={open} onClose={close} title="Ganti email">
      <form onSubmit={submit} noValidate className="space-y-3">
        <p className="muted text-sm">Email baru baru berlaku setelah kamu membuka tautan konfirmasi yang kami kirim ke sana.</p>
        <input className="input" type="email" autoComplete="email" placeholder="Email baru" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="input" type="password" autoComplete="current-password" placeholder="Password saat ini" value={pw} onChange={(e) => setPw(e.target.value)} />
        <FormError message={error} n={errorN} />
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn-ghost" onClick={close}>Batal</button>
          <SubmitButton type="submit" loading={loading}>Kirim konfirmasi</SubmitButton>
        </div>
      </form>
    </Modal>
  );
}
