"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { MailCheck } from "lucide-react";
import { FormError } from "@/components/ui/FormError";
import { PasswordRules } from "@/components/ui/PasswordRules";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { api, ApiRequestError } from "@/lib/api";
import { DEMO } from "@/lib/config";
import { emailValid, passwordValid, suggestUsername, usernameValid } from "@/lib/validation";
import { springBouncy } from "@/components/motion/presets";
import { toast } from "@/store/toast";
import { useAuth } from "@/store/auth";

export default function RegisterPage() {
  const router = useRouter();
  const register = useAuth((s) => s.register);
  const [form, setForm] = useState({ name: "", username: "", email: "", password: "" });
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [error, setError] = useState("");
  const [errorN, setErrorN] = useState(0);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState<null | { verificationRequired: boolean }>(null);
  const fail = (msg: string) => {
    setError(msg);
    setErrorN((n) => n + 1);
  };

  const username = usernameTouched ? form.username : form.name ? suggestUsername(form.name) : "";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!form.name.trim()) return fail("Nama wajib diisi.");
    if (!usernameValid(username)) return fail("Username 3-30 karakter: huruf kecil, angka, underscore.");
    if (!emailValid(form.email)) return fail("Masukkan email yang valid.");
    if (!passwordValid(form.password)) return fail("Password belum memenuhi semua syarat.");
    setLoading(true);
    setError("");
    try {
      if (DEMO) {
        await register({ email: form.email, username, displayName: form.name.trim(), password: form.password });
        toast.success("Mode demo: akun tidak benar-benar dibuat.");
        router.replace("/login");
        return;
      }
      const r = await api<{ verificationRequired: boolean }>("/auth/register", {
        method: "POST",
        auth: false,
        body: { email: form.email.trim(), username, displayName: form.name.trim(), password: form.password },
      });
      setDone(r);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        const fields = err.fieldErrors();
        fail(Object.values(fields)[0] ?? err.message);
      } else fail("Terjadi kesalahan. Coba lagi.");
      setLoading(false);
    }
  };

  return (
    <AnimatePresence mode="wait" initial={false}>
      {done ? (
        <motion.div
          key="done"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-4 text-center"
        >
          <motion.span
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={springBouncy}
            className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600"
          >
            <MailCheck size={26} />
          </motion.span>
          <h1 className="text-2xl font-bold">Akun dibuat</h1>
          <p className="muted text-sm">
            {done.verificationRequired
              ? "Kami mengirim tautan verifikasi ke emailmu. Buka tautan itu, lalu masuk."
              : "Akunmu sudah aktif. Silakan masuk."}
          </p>
          <Link href="/login" className="btn-primary inline-flex w-full justify-center">Ke halaman masuk</Link>
        </motion.div>
      ) : (
        <motion.form key="form" onSubmit={submit} className="space-y-4" noValidate exit={{ opacity: 0, y: -8 }}>
          <div>
            <h1 className="text-2xl font-bold">Buat akun</h1>
            <p className="muted text-sm">Mulai terhubung secara real-time.</p>
          </div>
          <input className="input" placeholder="Nama lengkap" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input
            className="input"
            placeholder="Username"
            autoComplete="username"
            value={username}
            onChange={(e) => {
              setUsernameTouched(true);
              setForm({ ...form, username: e.target.value.toLowerCase() });
            }}
          />
          <input className="input" type="email" placeholder="Email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <input className="input" type="password" placeholder="Password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <PasswordRules password={form.password} />
          <FormError message={error} n={errorN} />
          <SubmitButton className="w-full" type="submit" loading={loading}>Daftar</SubmitButton>
          <p className="muted text-center text-sm">
            Sudah punya akun? <Link href="/login" className="font-semibold text-brand-600">Masuk</Link>
          </p>
        </motion.form>
      )}
    </AnimatePresence>
  );
}
