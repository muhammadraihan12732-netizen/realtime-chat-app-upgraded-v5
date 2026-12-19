"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ShieldCheck } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Tabs } from "@/components/ui/Tabs";
import { Skeleton } from "@/components/motion/Skeleton";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { api, apiFull, ApiRequestError } from "@/lib/api";
import { DEMO } from "@/lib/config";
import { spring } from "@/components/motion/presets";
import { cn, timeAgo } from "@/lib/utils";
import { toast } from "@/store/toast";

type Status = "OPEN" | "REVIEWING" | "RESOLVED" | "DISMISSED";
interface Report {
  id: string;
  targetType: "MESSAGE" | "USER" | "CONVERSATION";
  targetId: string;
  reason: string;
  details: string | null;
  snapshot: { content?: string | null; username?: string; displayName?: string | null; name?: string | null } | null;
  status: Status;
  reporter: { displayName?: string; username?: string } | null;
  createdAt: string;
}

const DEMO_REPORTS: Report[] = [
  { id: "r1", targetType: "MESSAGE", targetId: "m1", reason: "SPAM", details: "Promosi berulang", snapshot: { content: "Beli follower murah!!! klik link" }, status: "OPEN", reporter: { displayName: "Sarah Wijaya" }, createdAt: new Date(Date.now() - 3_600_000).toISOString() },
  { id: "r2", targetType: "USER", targetId: "u9", reason: "IMPERSONATION", details: null, snapshot: { username: "admin_resmi", displayName: "Admin Resmi" }, status: "REVIEWING", reporter: { displayName: "Budi Santoso" }, createdAt: new Date(Date.now() - 86_400_000).toISOString() },
];

const STATUS_TABS: { id: Status; label: string }[] = [
  { id: "OPEN", label: "Baru" },
  { id: "REVIEWING", label: "Ditinjau" },
  { id: "RESOLVED", label: "Selesai" },
  { id: "DISMISSED", label: "Diabaikan" },
];

const REASON_LABEL: Record<string, string> = { SPAM: "Spam", HARASSMENT: "Pelecehan", INAPPROPRIATE: "Tidak pantas", IMPERSONATION: "Menyamar", OTHER: "Lainnya" };

function summary(r: Report) {
  const s = r.snapshot;
  if (r.targetType === "MESSAGE") return s?.content ? `“${s.content.slice(0, 160)}”` : "(pesan tanpa teks)";
  if (r.targetType === "USER") return `@${s?.username ?? "?"}${s?.displayName ? ` · ${s.displayName}` : ""}`;
  return s?.name ?? "Percakapan";
}

export function ReportsPanel() {
  const [status, setStatus] = useState<Status>("OPEN");
  const [items, setItems] = useState<Report[] | null>(null);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(
    async (p: number, append: boolean) => {
      try {
        if (DEMO) {
          setItems(DEMO_REPORTS.filter((r) => r.status === status));
          setHasMore(false);
          return;
        }
        const r = await apiFull<Report[]>("/admin/reports", { query: { status, page: p, pageSize: 20 } });
        setItems((cur) => (append && cur ? [...cur, ...r.data] : r.data));
        setHasMore(!!(r.meta as { hasMore?: boolean } | undefined)?.hasMore);
        setPage(p);
        setError("");
      } catch (e) {
        setError(e instanceof ApiRequestError && e.status === 403 ? "Kamu tidak punya izin moderasi." : "Gagal memuat laporan.");
        setItems([]);
      }
    },
    [status]
  );

  useEffect(() => {
    setItems(null);
    void load(1, false);
  }, [load]);

  const act = async (r: Report, next: "REVIEWING" | "RESOLVED" | "DISMISSED", deleteMessage = false) => {
    setBusy(r.id + next + deleteMessage);
    try {
      if (!DEMO) await api(`/admin/reports/${r.id}`, { method: "PATCH", body: { status: next, ...(deleteMessage ? { deleteMessage: true } : {}) } });
      setItems((l) => l?.filter((x) => x.id !== r.id) ?? l); // pindah ke tab status lain
      toast.success(next === "REVIEWING" ? "Laporan ditandai ditinjau" : next === "RESOLVED" ? "Laporan diselesaikan" : "Laporan diabaikan");
    } catch (e) {
      toast.error(e instanceof ApiRequestError ? e.message : "Gagal memperbarui laporan");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <Tabs tabs={STATUS_TABS} value={status} onChange={setStatus} className="overflow-x-auto" />
      {error && <p className="text-sm text-rose-600">{error}</p>}
      {items === null ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : items.length === 0 ? (
        <div className="card">
          <EmptyState icon={ShieldCheck} title="Tidak ada laporan" hint="Laporan dari pengguna akan muncul di sini." />
        </div>
      ) : (
        <ul className="space-y-3">
          <AnimatePresence initial={false}>
            {items.map((r) => (
              <motion.li key={r.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 60 }} transition={spring} className="card space-y-2 p-4">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-brand-100 px-2 py-0.5 font-semibold text-brand-700">{r.targetType}</span>
                  <span className={cn("rounded-full px-2 py-0.5 font-semibold", "bg-amber-100 text-amber-700")}>{REASON_LABEL[r.reason] ?? r.reason}</span>
                  <span className="muted">oleh {r.reporter?.displayName ?? r.reporter?.username ?? "?"} · {timeAgo(r.createdAt)}</span>
                </div>
                <p className="text-sm">{summary(r)}</p>
                {r.details && <p className="muted text-sm">Catatan pelapor: {r.details}</p>}
                {(r.status === "OPEN" || r.status === "REVIEWING") && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {r.status === "OPEN" && (
                      <SubmitButton variant="ghost" loading={busy === r.id + "REVIEWING" + false} onClick={() => act(r, "REVIEWING")}>Tinjau</SubmitButton>
                    )}
                    <SubmitButton loading={busy === r.id + "RESOLVED" + false} onClick={() => act(r, "RESOLVED")}>Selesaikan</SubmitButton>
                    {r.targetType === "MESSAGE" && (
                      <SubmitButton variant="ghost" className="text-rose-600" loading={busy === r.id + "RESOLVED" + true} onClick={() => act(r, "RESOLVED", true)}>
                        Hapus pesan & selesaikan
                      </SubmitButton>
                    )}
                    <SubmitButton variant="ghost" loading={busy === r.id + "DISMISSED" + false} onClick={() => act(r, "DISMISSED")}>Abaikan</SubmitButton>
                  </div>
                )}
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      {hasMore && <button className="btn-ghost w-full" onClick={() => void load(page + 1, true)}>Muat lagi</button>}
    </div>
  );
}
