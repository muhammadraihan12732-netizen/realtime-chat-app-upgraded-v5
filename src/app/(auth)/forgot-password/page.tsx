"use client";

import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { MailCheck } from "lucide-react";
import { FormError } from "@/components/ui/FormError";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { api, ApiRequestError } from "@/lib/api";
import { DEMO } from "@/lib/config";
import { emailValid } from "@/lib/validation";
import { springBouncy } from "@/components/motion/presets";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [errorN, setErrorN] = useState(0);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const fail = (m: string) => {
    setError(m);
    setErrorN((n) => n + 1);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!emailValid(email)) return fail("Masukkan email yang valid.");
    setLoading(true);
    setError("");
    try {
      if (!DEMO) await api("/auth/forgot-password", { method: "POST", auth: false, body: { email: email.trim() } });
      setSent(true); // pesan sama baik email terdaftar maupun tidak (tidak membocorkan akun)
    } catch (err) {
      fail(err instanceof ApiRequestError ? err.message : "Terjadi kesalahan. Coba lagi.");
      setLoading(false);
    }
  };

  return (
    <AnimatePresence mode="wait" initial={false}>
      {sent ? (
        <motion.div key="sent" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-4 text-center">
          <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={springBouncy} className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <MailCheck size={26} />
          </motion.span>
          <h1 className="text-2xl font-bold">Cek emailmu</h1>
          <p className="muted text-sm">Jika email terdaftar, tautan untuk mengatur ulang password sudah dikirim. Tautan berlaku singkat.</p>
          <Link href="/login" className="btn-primary inline-flex w-full justify-center">Kembali ke masuk</Link>
        </motion.div>
      ) : (
        <motion.form key="form" onSubmit={submit} noValidate className="space-y-4" exit={{ opacity: 0, y: -8 }}>
          <div>
            <h1 className="text-2xl font-bold">Lupa password</h1>
            <p className="muted text-sm">Masukkan email akunmu, kami kirim tautan reset.</p>
          </div>
          <input className="input" type="email" autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <FormError message={error} n={errorN} />
          <SubmitButton className="w-full" type="submit" loading={loading}>Kirim tautan reset</SubmitButton>
          <p className="muted text-center text-sm">
            <Link href="/login" className="font-semibold text-brand-600">Kembali ke masuk</Link>
          </p>
        </motion.form>
      )}
    </AnimatePresence>
  );
}
