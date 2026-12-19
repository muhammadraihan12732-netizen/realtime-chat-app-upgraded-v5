/**
 * Toast stack aditif (v5) — terpisah dari `store/toast` & `<Toaster />` lama.
 * Berbasis pub/sub sederhana tanpa dependensi, aman dipanggil dari mana saja
 * (event handler, modul non-React) selama di sisi klien.
 */

export type UpgradeToastKind = "success" | "error" | "info" | "warning";

export interface UpgradeToastPayload {
  id: string;
  kind: UpgradeToastKind;
  title: string;
  description?: string;
  durationMs: number;
  createdAt: number;
}

type UpgradeToastListener = (payload: UpgradeToastPayload) => void;

const listeners = new Set<UpgradeToastListener>();
let sequence = 0;

function emit(kind: UpgradeToastKind, title: string, description: string | undefined, durationMs: number): string {
  sequence += 1;
  const payload: UpgradeToastPayload = {
    id: `rtu-toast-${Date.now()}-${sequence}`,
    kind,
    title,
    description,
    durationMs: Math.max(1200, durationMs),
    createdAt: Date.now(),
  };
  listeners.forEach((listener) => {
    try {
      listener(payload);
    } catch {
      /* listener rusak tidak boleh mengganggu pemanggil */
    }
  });
  return payload.id;
}

export const upgradeToast = {
  success(title: string, description?: string, durationMs = 4500): string {
    return emit("success", title, description, durationMs);
  },
  error(title: string, description?: string, durationMs = 6500): string {
    return emit("error", title, description, durationMs);
  },
  info(title: string, description?: string, durationMs = 4200): string {
    return emit("info", title, description, durationMs);
  },
  warning(title: string, description?: string, durationMs = 5500): string {
    return emit("warning", title, description, durationMs);
  },
  subscribe(listener: UpgradeToastListener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
