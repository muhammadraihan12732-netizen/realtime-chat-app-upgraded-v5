import { create } from "zustand";
import { api, ApiRequestError, refreshSession, setAccessToken, setAuthLostHandler } from "@/lib/api";
import { DEMO } from "@/lib/config";
import { connectSocket, disconnectSocket } from "@/lib/socket";

export interface Me {
  id: string;
  email: string;
  username: string;
  displayName: string;
  role: string;
  emailVerified: boolean;
  avatarUrl: string | null;
  bio: string | null;
  phone: string | null;
}

/** Pengguna contoh untuk mode demo (tanpa backend). */
export const DEMO_USER: Me = {
  id: "demo",
  email: "demo@example.com",
  username: "hampa",
  displayName: "Ham Pa",
  role: "ADMIN",
  emailVerified: true,
  avatarUrl: null,
  bio: null,
  phone: null,
};

type Status = "loading" | "authenticated" | "anonymous";

interface AuthState {
  user: Me | null;
  status: Status;
  /** true bila status anonim karena pengguna sendiri yang keluar (bukan sesi berakhir) */
  signedOut: boolean;
  /** Pulihkan sesi dari cookie refresh (dipanggil sekali saat aplikasi dimuat). */
  bootstrap: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (input: { email: string; username: string; displayName: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  setUser: (u: Me) => void;
}

let booting: Promise<void> | null = null;

export const useAuth = create<AuthState>((set, get) => ({
  user: null,
  status: "loading",
  signedOut: false,

  bootstrap: () => {
    if (get().status === "authenticated") return Promise.resolve(); // sudah login (mis. baru dari halaman masuk): jangan merotasi refresh token lagi
    if (booting) return booting;
    booting = (async () => {
      if (DEMO) return set({ user: DEMO_USER, status: "authenticated" });
      if (!(await refreshSession())) return set({ user: null, status: "anonymous" });
      try {
        const user = await api<Me>("/auth/me");
        set({ user, status: "authenticated" });
        connectSocket();
      } catch {
        set({ user: null, status: "anonymous" });
      }
    })().finally(() => {
      booting = null;
    });
    return booting;
  },

  login: async (email, password) => {
    if (DEMO) return set({ user: DEMO_USER, status: "authenticated" });
    const r = await api<{ accessToken: string; user: Me }>("/auth/login", { method: "POST", body: { email, password }, auth: false });
    setAccessToken(r.accessToken);
    set({ user: r.user, status: "authenticated", signedOut: false });
    connectSocket();
  },

  register: async (input) => {
    if (DEMO) return;
    await api("/auth/register", { method: "POST", body: input, auth: false });
  },

  logout: async () => {
    if (!DEMO) {
      try {
        await api("/auth/logout", { method: "POST", auth: false });
      } catch (e) {
        if (!(e instanceof ApiRequestError)) throw e; // galat server tetap dianggap logout di sisi klien
      }
    }
    disconnectSocket();
    setAccessToken(null);
    set({ user: DEMO ? get().user : null, status: DEMO ? "authenticated" : "anonymous", signedOut: true });
  },

  setUser: (user) => set({ user }),
}));

// Sesi tidak bisa dipulihkan lagi (refresh gagal di tengah pemakaian) → kembali ke keadaan anonim.
// Didaftarkan di tingkat modul agar berlaku juga untuk sesi yang dimulai lewat halaman masuk.
setAuthLostHandler(() => {
  disconnectSocket();
  useAuth.setState({ user: null, status: "anonymous", signedOut: false });
});
