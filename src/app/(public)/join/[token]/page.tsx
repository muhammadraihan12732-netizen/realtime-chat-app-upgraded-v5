"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { LinkIcon, Users } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormError } from "@/components/ui/FormError";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { Skeleton } from "@/components/motion/Skeleton";
import { api, ApiRequestError } from "@/lib/api";
import { DEMO } from "@/lib/config";
import { springBouncy } from "@/components/motion/presets";
import { useRequireLogin } from "@/lib/useRequireLogin";
import { toast } from "@/store/toast";

interface Preview {
  name: string | null;
  description: string | null;
  avatarUrl: string | null;
  memberCount: number;
  alreadyMember: boolean;
}

export default function JoinPage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const status = useRequireLogin();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [invalid, setInvalid] = useState("");
  const [error, setError] = useState("");
  const [errorN, setErrorN] = useState(0);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    (async () => {
      try {
        const p = DEMO
          ? { name: "Frontend Dev (demo)", description: "Grup contoh", avatarUrl: null, memberCount: 12, alreadyMember: false }
          : await api<Preview>(`/groups/invites/${encodeURIComponent(token)}`);
        if (!cancelled) setPreview(p);
      } catch (e) {
        if (!cancelled) setInvalid(e instanceof ApiRequestError ? e.message : "Tidak bisa memuat undangan.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status, token]);

  const join = async () => {
    if (joining) return;
    setJoining(true);
    setError("");
    try {
      if (!DEMO) await api(`/groups/invites/${encodeURIComponent(token)}/join`, { method: "POST" });
      toast.success(preview?.alreadyMember ? "Kamu sudah ada di grup ini." : "Berhasil bergabung ke grup!");
      router.replace("/chat");
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.message : "Gagal bergabung. Coba lagi.");
      setErrorN((n) => n + 1);
      setJoining(false);
    }
  };

  if (invalid) {
    return (
      <div className="card w-full max-w-md p-6">
        <EmptyState icon={LinkIcon} title="Undangan tidak bisa dipakai" hint={invalid} />
        <Link href="/chat" className="btn-ghost mt-2 flex w-full justify-center">Ke chat</Link>
      </div>
    );
  }

  return (
    <div className="card w-full max-w-md p-6 text-center">
      {!preview ? (
        <div className="space-y-3">
          <Skeleton className="mx-auto h-16 w-16 !rounded-full" />
          <Skeleton className="mx-auto h-5 w-40" />
          <Skeleton className="mx-auto h-4 w-24" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={springBouncy} className="flex justify-center">
            <Avatar name={preview.name ?? "Grup"} size={72} />
          </motion.div>
          <div>
            <p className="muted text-xs">Kamu diundang ke grup</p>
            <h1 className="text-xl font-bold">{preview.name}</h1>
            {preview.description && <p className="muted mt-1 text-sm">{preview.description}</p>}
          </div>
          <p className="muted flex items-center justify-center gap-1.5 text-sm">
            <Users size={14} /> {preview.memberCount} anggota
          </p>
          <FormError message={error} n={errorN} />
          <SubmitButton className="w-full" loading={joining} onClick={join}>
            {preview.alreadyMember ? "Buka grup" : "Gabung grup"}
          </SubmitButton>
        </motion.div>
      )}
    </div>
  );
}
