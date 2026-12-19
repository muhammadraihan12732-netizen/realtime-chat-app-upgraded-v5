"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { FormError } from "@/components/ui/FormError";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { ApiRequestError } from "@/lib/api";
import { DEMO } from "@/lib/config";
import { emailValid, safeNext } from "@/lib/validation";
import { useAuth } from "@/store/auth";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const login = useAuth((s) => s.login);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [errorN, setErrorN] = useState(0); // naik tiap gagal → pesan di-remount sehingga animasi shake selalu terulang
  const [loading, setLoading] = useState(false);
  const fail = (msg: string) => {
    setError(msg);
    setErrorN((n) => n + 1);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!emailValid(email)) return fail("Masukkan email yang valid.");
    if (!password) return fail("Password wajib diisi.");
    setLoading(true);
    setError("");
    try {
      await login(email.trim(), password);
      router.replace(safeNext(params.get("next")));
    } catch (err) {
      fail(err instanceof ApiRequestError ? err.message : "Terjadi kesalahan. Coba lagi.");
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <h1 className="text-2xl font-bold">Masuk</h1>
        <p className="muted text-sm">Selamat datang kembali!</p>
      </div>
      {DEMO && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
          Mode demo: backend tidak terhubung, data contoh dipakai. Isi email &amp; password apa saja.
        </p>
      )}
      <input className="input" type="email" autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <input className="input" type="password" autoComplete="current-password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <div className="-mt-2 text-right text-sm">
        <Link href="/forgot-password" className="font-semibold text-brand-600">Lupa password?</Link>
      </div>
      <FormError message={error} n={errorN} />
      <SubmitButton className="w-full" type="submit" loading={loading}>Masuk</SubmitButton>
      <p className="muted text-center text-sm">
        Belum punya akun? <Link href="/register" className="font-semibold text-brand-600">Daftar</Link>
      </p>
    </form>
  );
}

export default function LoginPage() {
  // useSearchParams wajib dibungkus Suspense agar halaman tetap bisa di-prerender
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
