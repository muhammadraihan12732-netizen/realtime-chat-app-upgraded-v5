"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { FormError } from "@/components/ui/FormError";
import { PasswordRules } from "@/components/ui/PasswordRules";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { api, ApiRequestError } from "@/lib/api";
import { DEMO } from "@/lib/config";
import { passwordValid } from "@/lib/validation";
import { toast } from "@/store/toast";

function ResetForm() {
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [errorN, setErrorN] = useState(0);
  const [loading, setLoading] = useState(false);
  const fail = (m: string) => {
    setError(m);
    setErrorN((n) => n + 1);
  };

  if (!token) {
    return (
      <div className="space-y-3 text-center">
        <h1 className="text-2xl font-bold">Tautan tidak valid</h1>
        <p className="muted text-sm">Tautan reset tidak lengkap. Minta tautan baru.</p>
        <Link href="/forgot-password" className="btn-primary inline-flex w-full justify-center">Minta tautan baru</Link>
      </div>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!passwordValid(password)) return fail("Password belum memenuhi semua syarat.");
    if (password !== confirm) return fail("Konfirmasi password tidak sama.");
    setLoading(true);
    setError("");
    try {
      if (!DEMO) await api("/auth/reset-password", { method: "POST", auth: false, body: { token, password } });
      toast.success("Password diubah. Silakan masuk dengan password baru.");
      router.replace("/login");
    } catch (err) {
      fail(err instanceof ApiRequestError ? err.fieldErrors().password ?? err.message : "Terjadi kesalahan. Coba lagi.");
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Password baru</h1>
        <p className="muted text-sm">Semua sesi login lama akan berakhir setelah password diganti.</p>
      </div>
      <input className="input" type="password" autoComplete="new-password" placeholder="Password baru" value={password} onChange={(e) => setPassword(e.target.value)} />
      <PasswordRules password={password} />
      <input className="input" type="password" autoComplete="new-password" placeholder="Ulangi password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      <FormError message={error} n={errorN} />
      <SubmitButton className="w-full" type="submit" loading={loading}>Simpan password</SubmitButton>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetForm />
    </Suspense>
  );
}
