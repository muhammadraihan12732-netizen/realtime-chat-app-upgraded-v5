import { create } from "zustand";

export type ToastKind = "success" | "error" | "info";
export interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastState {
  toasts: Toast[];
  push: (kind: ToastKind, message: string, ms?: number) => void;
  dismiss: (id: number) => void;
}

let seq = 0;
const MAX = 4;

export const useToast = create<ToastState>((set, get) => ({
  toasts: [],
  push: (kind, message, ms = 4000) => {
    const id = ++seq;
    set((s) => ({ toasts: [...s.toasts, { id, kind, message }].slice(-MAX) }));
    if (ms > 0) setTimeout(() => get().dismiss(id), ms);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

/** Pemakaian di luar komponen: toast.success("Tersimpan") */
export const toast = {
  success: (m: string) => useToast.getState().push("success", m),
  error: (m: string) => useToast.getState().push("error", m, 6000),
  info: (m: string) => useToast.getState().push("info", m),
};
