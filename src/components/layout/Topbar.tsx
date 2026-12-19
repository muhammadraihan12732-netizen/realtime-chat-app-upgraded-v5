"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useAnimationControls } from "framer-motion";
import { Bell, ChevronDown, LogOut, Menu, Moon, Search, Settings, Sun, User } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { useUI } from "@/store/ui";
import { useAuth } from "@/store/auth";
import { useNotifs } from "@/store/notifications";
import { useDismiss } from "@/lib/useDismiss";
import { popover, springBouncy } from "@/components/motion/presets";

export function Topbar() {
  const { theme, toggleTheme, setMobileNav, setTheme } = useUI();
  const [menu, setMenu] = useState(false);
  const [bell, setBell] = useState(false);
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const name = user?.displayName ?? "Pengguna";
  const notifications = useNotifs((s) => s.items);
  const searchRef = useRef<HTMLInputElement>(null);
  const bellRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const bellControls = useAnimationControls();

  const closeBell = useCallback(() => setBell(false), []);
  const closeMenu = useCallback(() => setMenu(false), []);
  useDismiss(bellRef, bell, closeBell);
  useDismiss(menuRef, menu, closeMenu);

  // restore saved theme
  useEffect(() => {
    try {
      const saved = localStorage.getItem("rt-theme");
      if (saved === "dark" || saved === "light") setTheme(saved);
    } catch {}
  }, [setTheme]);

  // Ctrl/Cmd + K focuses global search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const unread = notifications.filter((n) => !n.read);

  // Lonceng bergoyang saat jumlah notifikasi belum dibaca bertambah (bukan saat render pertama)
  const prevUnread = useRef(unread.length);
  useEffect(() => {
    if (unread.length > prevUnread.current) {
      void bellControls.start({ rotate: [0, -18, 14, -10, 6, 0], transition: { duration: 0.6 } });
    }
    prevUnread.current = unread.length;
  }, [unread.length, bellControls]);

  return (
    <header className="flex items-center gap-3 px-4 py-4 sm:px-8">
      <button className="btn-ghost lg:hidden" onClick={() => setMobileNav(true)} aria-label="Buka menu">
        <Menu size={18} />
      </button>

      <div className="card flex flex-1 items-center gap-3 px-4 py-2.5 transition-shadow focus-within:ring-2 focus-within:ring-brand-500/20">
        <Search size={18} className="muted" />
        <input
          ref={searchRef}
          placeholder="Search anything..."
          className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
        />
        <kbd className="hidden rounded-md border px-2 py-0.5 text-xs muted sm:block" style={{ borderColor: "var(--border)" }}>
          Ctrl + K
        </kbd>
      </div>

      <motion.button
        whileTap={{ scale: 0.9 }}
        onClick={toggleTheme}
        className="btn-ghost !rounded-full !p-2.5 !transition-colors"
        aria-label="Ganti tema"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={theme}
            className="flex"
            initial={{ rotate: -90, opacity: 0, scale: 0.6 }}
            animate={{ rotate: 0, opacity: 1, scale: 1 }}
            exit={{ rotate: 90, opacity: 0, scale: 0.6 }}
            transition={{ duration: 0.18 }}
          >
            {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          </motion.span>
        </AnimatePresence>
      </motion.button>

      <div className="relative" ref={bellRef}>
        <motion.button
          whileTap={{ scale: 0.9 }}
          onClick={() => {
            setBell((v) => !v);
            setMenu(false);
          }}
          className="btn-ghost relative !rounded-full !p-2.5 !transition-colors"
          aria-label="Notifikasi"
          aria-expanded={bell}
        >
          <motion.span animate={bellControls} style={{ transformOrigin: "50% 10%" }} className="flex">
            <Bell size={18} />
          </motion.span>
          <AnimatePresence>
            {unread.length > 0 && (
              <motion.span
                key={unread.length}
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                exit={{ scale: 0 }}
                transition={springBouncy}
                className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white"
              >
                {unread.length}
              </motion.span>
            )}
          </AnimatePresence>
        </motion.button>
        <AnimatePresence>
          {bell && (
            <motion.div
              variants={popover}
              initial="hidden"
              animate="show"
              exit="exit"
              style={{ transformOrigin: "top right" }}
              className="card absolute right-0 z-50 mt-2 w-80 overflow-hidden"
            >
              <div className="border-b px-4 py-3 text-sm font-semibold" style={{ borderColor: "var(--border)" }}>
                Notifikasi
              </div>
              <ul className="max-h-72 overflow-y-auto scroll-thin">
                {notifications.slice(0, 4).map((n, i) => (
                  <motion.li
                    key={n.id}
                    initial={{ opacity: 0, x: 8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.04 * i, duration: 0.2 }}
                    className="border-b px-4 py-3 text-sm last:border-0"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <p className="font-medium">{n.title}</p>
                    <p className="muted text-xs">{n.body}</p>
                  </motion.li>
                ))}
              </ul>
              <Link
                href="/notifications"
                onClick={() => setBell(false)}
                className="block px-4 py-3 text-center text-sm font-semibold text-brand-600"
              >
                Lihat semua
              </Link>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="relative" ref={menuRef}>
        <button
          onClick={() => {
            setMenu((v) => !v);
            setBell(false);
          }}
          aria-expanded={menu}
          className="flex items-center gap-2 rounded-xl px-2 py-1.5 transition-colors hover:bg-brand-50 dark:hover:bg-white/5"
        >
          <Avatar name={name} size={36} online />
          <div className="hidden text-left sm:block">
            <p className="text-sm font-semibold leading-tight">{name}</p>
            <p className="text-xs text-emerald-600">Online</p>
          </div>
          <motion.span animate={{ rotate: menu ? 180 : 0 }} transition={{ duration: 0.2 }} className="flex">
            <ChevronDown size={16} className="muted" />
          </motion.span>
        </button>
        <AnimatePresence>
          {menu && (
            <motion.div
              variants={popover}
              initial="hidden"
              animate="show"
              exit="exit"
              style={{ transformOrigin: "top right" }}
              className="card absolute right-0 z-50 mt-2 w-52 p-1.5 text-sm"
            >
              <Link href="/settings" onClick={() => setMenu(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 transition-colors hover:bg-brand-50 dark:hover:bg-white/5">
                <User size={16} /> Profil
              </Link>
              <Link href="/settings" onClick={() => setMenu(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 transition-colors hover:bg-brand-50 dark:hover:bg-white/5">
                <Settings size={16} /> Pengaturan
              </Link>
              <button
                onClick={async () => {
                  setMenu(false);
                  await logout().catch(() => undefined);
                  router.push("/login");
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-rose-600 transition-colors hover:bg-rose-50 dark:hover:bg-white/5"
              >
                <LogOut size={16} /> Keluar
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </header>
  );
}
