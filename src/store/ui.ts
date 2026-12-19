import { create } from "zustand";

type Theme = "light" | "dark";

interface UIState {
  theme: Theme;
  setTheme: (t: Theme) => void;
  toggleTheme: () => void;
  mobileNav: boolean;
  setMobileNav: (v: boolean) => void;
}

export const useUI = create<UIState>((set, get) => ({
  theme: "light",
  setTheme: (theme) => {
    set({ theme });
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("dark", theme === "dark");
      try {
        localStorage.setItem("rt-theme", theme);
      } catch {}
    }
  },
  toggleTheme: () => get().setTheme(get().theme === "light" ? "dark" : "light"),
  mobileNav: false,
  setMobileNav: (mobileNav) => set({ mobileNav }),
}));
