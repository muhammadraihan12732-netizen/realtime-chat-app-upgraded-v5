"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { FormError } from "@/components/ui/FormError";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { api, ApiRequestError } from "@/lib/api";
import { DEMO } from "@/lib/config";
import { cn } from "@/lib/utils";
import { toast } from "@/store/toast";

export type ReportTarget = "MESSAGE" | "USER" | "CONVERSATION";
const REASONS = [
  { id: "SPAM", label: "Spam" },
  { id: "HARASSMENT", label: "Pelecehan / bullying" },
  { id: "INAPPROPRIATE", label: "Konten tidak pantas" },
  { id: "IMPERSONATION", label: "Menyamar sebagai orang lain" },
  { id: "OTHER", label: "Lainnya" },
] as const;

export function ReportModal({ open, onClose, targetType, targetId }: { open: boolean; onClose: () => void; targetType: ReportTarget; targetId: string }) {
  const [reason, setReason] = useState<(typeof REASONS)[number]["id"]>("SPAM");
  const [details, setDetails] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [errorN, setErrorN] = useState(0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      if (!DEMO) await api("/reports", { method: "POST", body: { targetType, targetId, reason, ...(details.trim() ? { details: details.trim() } : {}) } });
      toast.success("Laporan terkirim. Terima kasih sudah membantu menjaga komunitas.");
      setDetails("");
      onClose();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Terjadi kesalahan.");
      setErrorN((n) => n + 1);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Laporkan">
      <form onSubmit={submit} className="space-y-3">
        <div role="radiogroup" aria-label="Alasan" className="space-y-1.5">
          {REASONS.map((r) => (
            <label key={r.id} className={cn("flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm transition-colors", reason === r.id ? "border-brand-500 bg-brand-50 dark:bg-white/5" : "hover:bg-brand-50/50 dark:hover:bg-white/5")} style={reason === r.id ? undefined : { borderColor: "var(--border)" }}>
              <input type="radio" name="reason" className="accent-brand-600" checked={reason === r.id} onChange={() => setReason(r.id)} />
              {r.label}
            </label>
          ))}
        </div>
        <textarea className="input min-h-20 resize-y" placeholder="Detail tambahan (opsional)" maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
        <FormError message={error} n={errorN} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Batal</button>
          <SubmitButton type="submit" loading={loading}>Kirim laporan</SubmitButton>
        </div>
      </form>
    </Modal>
  );
}
