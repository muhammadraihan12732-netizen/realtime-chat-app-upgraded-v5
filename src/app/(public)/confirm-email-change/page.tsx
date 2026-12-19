"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { api, ApiRequestError } from "@/lib/api";
import { DEMO } from "@/lib/config";
import { springBouncy } from "@/components/motion/presets";
import { useRequireLogin } from "@/lib/useRequireLogin";
import { useAuth } from "@/store/auth";

function Confirm() {
  const token = useSearchParams().get("token") ?? "";
  const status = useRequireLogin();
  const user = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);
  const [state, setState] = useState<"loading" | "ok" | "error">(token ? "loading" : "error");
  const [msg, setMsg] = useState(token ? "" : "Tautan konfirmasi tidak lengkap.");
  const ran = useRef(false); // token sekali pakai

  useEffect(() => {
    if (!token || status !== "authenticated" || ran.current) return;
    ran.current = true;
    (async () => {
      try {
        if (!DEMO) {
          const r = await api<{ email: string }>("/users/me/email/confirm", { method: "POST", body: { token } });
          if (user) setUser({ ...user, email: r.email });
        }
        setState("ok");
      } catch (e) {
        setMsg(e instanceof ApiRequestError ? e.message : "Terjadi kesalahan. Coba lagi.");
        setState("error");
      }
    })();
  }, [token, status, user, setUser]);

  return (
    <div className="card w-full max-w-md space-y-4 p-6 text-center">
      {state === "loading" && (
        <>
          <Loader2 size={36} className="mx-auto animate-spin text-brand-600" />
          <p className="muted text-sm">Mengonfirmasi email baru…</p>
        </>
      )}
      {state === "ok" && (
        <>
          <motion.span initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={springBouncy} className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 size={28} />
          </motion.span>
          <h1 className="text-xl font-bold">Email diperbarui</h1>
          <p className="muted text-sm">Sesi di perangkat lain berakhir demi keamanan.</p>
          <Link href="/settings" className="btn-primary inline-flex w-full justify-center">Ke pengaturan</Link>
        </>
      )}
      {state === "error" && (
        <>
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-100 text-rose-600">
            <XCircle size={28} />
          </span>
          <h1 className="text-xl font-bold">Konfirmasi gagal</h1>
          <p className="muted text-sm">{msg}</p>
          <Link href="/settings" className="btn-ghost inline-flex w-full justify-center">Ke pengaturan</Link>
        </>
      )}
    </div>
  );
}

export default function ConfirmEmailChangePage() {
  return (
    <Suspense fallback={null}>
      <Confirm />
    </Suspense>
  );
}
