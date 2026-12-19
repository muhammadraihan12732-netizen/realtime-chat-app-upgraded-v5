"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Crown, X, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { navItems } from "./nav";
import { Avatar } from "@/components/ui/Avatar";
import { useUI } from "@/store/ui";
import { useAuth } from "@/store/auth";
import { useNotifs } from "@/store/notifications";
import { springBouncy, spring } from "@/components/motion/presets";

function SidebarContent({ pillId, onNavigate, onClose }: { pillId: string; onNavigate: () => void; onClose?: () => void }) {
  const pathname = usePathname();
  const user = useAuth((s) => s.user);
  const name = user?.displayName ?? "Pengguna";
  const unread = useNotifs((s) => s.items.filter((n) => !n.read).length);

  return (
    <>
      <div className="flex items-center justify-between px-5 py-6">
        <Link href="/dashboard" className="flex items-center gap-3">
          <motion.span
            whileHover={{ rotate: 12, scale: 1.06 }}
            transition={spring}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-violet-500 text-white"
          >
            <Zap size={20} fill="currentColor" />
          </motion.span>
          <span className="text-xl font-bold text-white">RealTime</span>
        </Link>
        {onClose && (
          <button className="lg:hidden" onClick={onClose} aria-label="Tutup menu">
            <X size={20} />
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 scroll-thin">
        {navItems.map(({ href, label, icon: Icon, badge }) => {
          const active = pathname === href || pathname.startsWith(href + "/");
          return (
            <motion.div key={href} whileHover={{ x: 3 }} whileTap={{ scale: 0.97 }} transition={spring}>
              <Link
                href={href}
                onClick={onNavigate}
                className={cn(
                  "relative flex items-center gap-3 rounded-xl px-4 py-3 text-[15px] font-medium transition-colors",
                  active ? "text-white" : "hover:bg-white/5 hover:text-white"
                )}
              >
                {active && (
                  <motion.span
                    layoutId={pillId}
                    className="absolute inset-0 rounded-xl bg-brand-600/25"
                    transition={spring}
                  />
                )}
                <Icon size={19} className={cn("relative", active && "text-brand-300")} />
                <span className="relative flex-1">{label}</span>
                {badge && unread > 0 && (
                  <motion.span
                    key={unread}
                    initial={{ scale: 0.4 }}
                    animate={{ scale: 1 }}
                    transition={springBouncy}
                    className="relative flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[11px] font-bold text-white"
                  >
                    {unread > 99 ? "99+" : unread}
                  </motion.span>
                )}
              </Link>
            </motion.div>
          );
        })}
      </nav>

      <div className="m-3 rounded-2xl bg-white/5 p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Crown size={16} className="text-amber-400" /> Upgrade to Pro
        </div>
        <p className="mt-0.5 text-xs text-slate-400">Unlock more features</p>
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          className="mt-3 w-full rounded-xl bg-brand-600 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-500"
        >
          Upgrade
        </motion.button>
      </div>

      <div className="flex items-center gap-3 border-t border-white/10 px-4 py-4">
        <Avatar name={name} size={38} online />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-white">{name}</p>
          <p className="text-xs text-slate-400">Online</p>
        </div>
      </div>
    </>
  );
}

export function Sidebar() {
  const { mobileNav, setMobileNav } = useUI();
  const close = () => setMobileNav(false);

  // Escape menutup drawer mobile
  useEffect(() => {
    if (!mobileNav) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMobileNav(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileNav, setMobileNav]);

  return (
    <>
      {/* Desktop: sidebar statis */}
      <aside className="hidden w-64 shrink-0 flex-col bg-navy-900 text-slate-300 lg:flex">
        <SidebarContent pillId="nav-pill-desktop" onNavigate={() => {}} />
      </aside>

      {/* Mobile: drawer dengan backdrop */}
      <AnimatePresence>
        {mobileNav && (
          <div key="mobile-nav" className="lg:hidden">
            <motion.div
              key="backdrop"
              className="fixed inset-0 z-30 bg-black/50"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={close}
            />
            <motion.aside
              key="drawer"
              className="fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-navy-900 text-slate-300"
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 36 }}
            >
              <SidebarContent pillId="nav-pill-mobile" onNavigate={close} onClose={close} />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
