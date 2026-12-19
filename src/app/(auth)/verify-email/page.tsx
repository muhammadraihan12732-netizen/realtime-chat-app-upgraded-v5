"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { api, ApiRequestError } from "@/lib/api";
import { DEMO } from "@/lib/config";
import { springBouncy } from "@/components/motion/presets";

type State = "loading" | "ok" | "error";

function Verify() {
  const token = useSearchParams().get("token") ?? "";
  const [state, setState] = useState<State>(token ? "loading" : "error");
  const [msg, setMsg] = useState(token ? "" : "Tautan verifikasi tidak lengkap.");
  const ran = useRef(false); // token sekali pakai: cegah panggilan ganda (mis. React StrictMode di dev)

  useEffect(() => {
    if (!token || ran.current) return;
    ran.current = true;
    (async () => {
      try {
        if (!DEMO) await api("/auth/verify-email", { method: "POST", auth: false, body: { token } });
        setState("ok");
      } catch (e) {
        setMsg(e instanceof ApiRequestError ? e.message : "Terjadi kesalahan. Coba lagi.");
        setState("error");
      }
    })();
  }, [token]);

  return (
    <div className="space-y-4 text-center">
      {state === "loading" && (
        <>
          <Loader2 size={36} className="mx-auto animate-spin text-brand-600" />
          <p className="muted text-sm">Memverifikasi emailmu…</p>
        </>
      )}
      {state === "ok" && (
        <>
          <motion.span initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={springBouncy} className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 size={28} />
          </motion.span>
          <h1 className="text-2xl font-bold">Email terverifikasi</h1>
          <p className="muted text-sm">Akunmu aktif. Silakan masuk.</p>
          <Link href="/login" className="btn-primary inline-flex w-full justify-center">Masuk</Link>
        </>
      )}
      {state === "error" && (
        <>
          <motion.span initial={{ scale: 0 }} animate={{ scale: 1, x: [0, -6, 6, -4, 4, 0] }} transition={{ ...springBouncy, x: { duration: 0.45, delay: 0.15 } }} className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-100 text-rose-600">
            <XCircle size={28} />
          </motion.span>
          <h1 className="text-2xl font-bold">Verifikasi gagal</h1>
          <p className="muted text-sm">{msg}</p>
          <Link href="/login" className="btn-ghost inline-flex w-full justify-center">Ke halaman masuk</Link>
        </>
      )}
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={null}>
      <Verify />
    </Suspense>
  );
}
