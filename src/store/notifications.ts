import { create } from "zustand";
import { notifications as seed, type Notif } from "@/lib/data";
import { api, ApiRequestError } from "@/lib/api";
import { DEMO } from "@/lib/config";
import { timeAgo } from "@/lib/utils";
import { toast } from "@/store/toast";

/** Bentuk dari backend (presentNotification). */
interface ApiNotif {
  id: string;
  category: Notif["category"];
  title: string;
  body: string | null;
  read: boolean;
  createdAt: string;
}

export const fromApi = (n: ApiNotif): Notif => ({
  id: n.id,
  title: n.title,
  body: n.body ?? "",
  category: n.category,
  read: n.read,
  createdAt: n.createdAt,
  time: timeAgo(n.createdAt),
});

interface State {
  items: Notif[];
  loaded: boolean;
  load: () => Promise<void>;
  /** Dipakai handler socket `notification:new` */
  receive: (n: ApiNotif) => void;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  remove: (id: string) => Promise<void>;
  applyRead: (id: string) => void;
  applyReadAll: () => void;
}

export const useNotifs = create<State>((set, get) => ({
  items: DEMO ? seed : [],
  loaded: DEMO,

  load: async () => {
    if (DEMO) return;
    try {
      const rows = await api<ApiNotif[]>("/notifications", { query: { limit: 30 } });
      set({ items: rows.map(fromApi), loaded: true });
    } catch (e) {
      set({ loaded: true });
      if (e instanceof ApiRequestError && e.status !== 401) toast.error("Gagal memuat notifikasi");
    }
  },

  receive: (n) =>
    set((s) => (s.items.some((x) => x.id === n.id) ? s : { items: [fromApi(n), ...s.items].slice(0, 100) })),

  applyRead: (id) => set((s) => ({ items: s.items.map((x) => (x.id === id ? { ...x, read: true } : x)) })),
  applyReadAll: () => set((s) => ({ items: s.items.map((x) => ({ ...x, read: true })) })),

  // Optimistis: UI berubah dulu; bila server menolak, kembalikan keadaan semula + beri tahu.
  markRead: async (id) => {
    const before = get().items;
    get().applyRead(id);
    if (DEMO) return;
    try {
      await api(`/notifications/${id}/read`, { method: "POST" });
    } catch {
      set({ items: before });
      toast.error("Gagal menandai dibaca");
    }
  },
  markAllRead: async () => {
    const before = get().items;
    get().applyReadAll();
    if (DEMO) return;
    try {
      await api("/notifications/read-all", { method: "POST" });
    } catch {
      set({ items: before });
      toast.error("Gagal menandai semua dibaca");
    }
  },
  remove: async (id) => {
    const before = get().items;
    set({ items: before.filter((x) => x.id !== id) });
    if (DEMO) return;
    try {
      await api(`/notifications/${id}`, { method: "DELETE" });
    } catch {
      set({ items: before });
      toast.error("Gagal menghapus notifikasi");
    }
  },
}));
