"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, CheckCheck, MapPin, MessageCircle, Megaphone, Trash2, UserPlus, Users } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { useNotifs } from "@/store/notifications";
import { EmptyState } from "@/components/ui/EmptyState";
import { cn } from "@/lib/utils";
import { useFirstPaint } from "@/components/motion/useFirstPaint";
import { easeOut, spring, springBouncy } from "@/components/motion/presets";

const icons = { message: MessageCircle, group: Users, contact: UserPlus, tracking: MapPin, system: Megaphone };
const filters = ["all", "message", "group", "contact", "tracking", "system"] as const;

export default function NotificationsPage() {
  const { items, loaded, load, markRead, markAllRead, remove } = useNotifs();
  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);
  const [filter, setFilter] = useState<(typeof filters)[number]>("all");
  const firstPaint = useFirstPaint();

  const shown = items.filter((n) => filter === "all" || n.category === filter);
  const unread = items.filter((n) => !n.read).length;

  return (
    <>
      <PageHeader
        title="Notifications"
        subtitle={`${unread} belum dibaca`}
        actions={
          <button className="btn-ghost" onClick={() => void markAllRead()}>
            <CheckCheck size={16} /> Tandai semua dibaca
          </button>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {filters.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={cn(
              "relative rounded-full px-4 py-1.5 text-sm font-medium capitalize transition-colors",
              filter === f ? "text-white" : "card"
            )}
          >
            {filter === f && (
              <motion.span layoutId="notif-filter" transition={spring} className="absolute inset-0 rounded-full bg-brand-600" />
            )}
            <span className="relative">{f === "all" ? "Semua" : f}</span>
          </button>
        ))}
      </div>
      <div className="card divide-y" style={{ borderColor: "var(--border)" }}>
        {shown.length === 0 && <EmptyState icon={Bell} title="Tidak ada notifikasi" hint="Notifikasi baru akan muncul di sini secara realtime." />}
        <AnimatePresence mode="popLayout">
        {shown.map((n, i) => {
          const Icon = icons[n.category];
          return (
            <motion.div
              key={n.id}
              layout
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: 80 }}
              transition={{
                layout: spring,
                duration: 0.25,
                ease: easeOut,
                delay: firstPaint.current ? Math.min(i, 8) * 0.05 : 0,
              }}
              className="flex items-center gap-4 bg-[var(--card)] p-4"
              style={{ borderColor: "var(--border)" }}
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-100 text-brand-600">
                <Icon size={20} />
              </span>
              <button
                className="min-w-0 flex-1 text-left"
                onClick={() => void markRead(n.id)}
              >
                <p className={cn("text-sm", n.read ? "font-medium" : "font-bold")}>{n.title}</p>
                <p className="muted truncate text-sm">{n.body}</p>
              </button>
              <span className="muted hidden text-xs sm:block">{n.time}</span>
              <AnimatePresence initial={false}>
                {!n.read && (
                  <motion.span
                    key="dot"
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    exit={{ scale: 0 }}
                    transition={springBouncy}
                    className="h-2.5 w-2.5 rounded-full bg-brand-600"
                  />
                )}
              </AnimatePresence>
              <motion.button
                aria-label="Hapus"
                whileHover={{ scale: 1.15 }}
                whileTap={{ scale: 0.85 }}
                onClick={() => void remove(n.id)}
                className="muted transition-colors hover:text-rose-500"
              >
                <Trash2 size={16} />
              </motion.button>
            </motion.div>
          );
        })}
        </AnimatePresence>
      </div>
    </>
  );
}
