"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  ArrowUp,
  Bell,
  Calendar,
  ChevronDown,
  MessageCircle,
  Truck,
  UserPlus,
  Users,
  Zap,
  Activity as ActivityIcon,
} from "lucide-react";
import { useAuth } from "@/store/auth";
import { api } from "@/lib/api";
import { DEMO } from "@/lib/config";
import { PageHeader } from "@/components/layout/PageHeader";
import { Avatar } from "@/components/ui/Avatar";
import { activeUsersSeries, activities, messageSeries } from "@/lib/data";
import { CountUp } from "@/components/motion/CountUp";
import { FadeIn } from "@/components/motion/FadeIn";
import { Skeleton } from "@/components/motion/Skeleton";
import { Stagger, StaggerItem, StaggerLi, StaggerList } from "@/components/motion/Stagger";
import { popover } from "@/components/motion/presets";
import { useDismiss } from "@/lib/useDismiss";
import {
  ArchitectureFlow,
  ClosingCta,
  CursorFollower,
  FanOutCards,
  MessageJourney,
  ParallaxHero,
  ParallaxRows,
  ScrollProgressBar,
  SectionNav,
  StackedFeatures,
  TextReveal,
  VelocityMarquee,
} from "@/components/parallax";

const CHART_MS = 800;

function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Memuat dashboard">
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-[92px] !rounded-2xl" />
        ))}
      </section>
      <section className="mt-5 grid gap-5 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-80 !rounded-2xl" />
        ))}
      </section>
    </div>
  );
}

const ranges = ["Last 7 days", "Last 30 days", "Today"];

export default function DashboardPage() {
  const name = useAuth((s) => s.user?.displayName);
  const [range, setRange] = useState(ranges[0]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const rangeRef = useRef<HTMLDivElement>(null);
  const closeRange = useCallback(() => setOpen(false), []);
  useDismiss(rangeRef, open, closeRange);

  // Skeleton singkat saat pertama dimuat (ganti dengan state loading fetch sungguhan)
  useEffect(() => {
    const t = setTimeout(() => setLoading(false), 650);
    return () => clearTimeout(t);
  }, []);
  const [stats, setStats] = useState(DEMO ? { users: 12540, online: 2487, messages: 85230, unread: 348, tracking: 127 } : { users: 0, online: 0, messages: 0, unread: 0, tracking: 0 });

  // Mode demo: simulasi pembaruan statistik. Mode live: ambil /dashboard/stats tiap 10 dtk
  // (kartu statistik saja; grafik & daftar di bawah masih data contoh).
  useEffect(() => {
    if (DEMO) {
      const t = setInterval(() => {
        setStats((s) => ({
          ...s,
          online: Math.max(2000, s.online + Math.round((Math.random() - 0.45) * 12)),
          messages: s.messages + Math.floor(Math.random() * 6),
          tracking: Math.max(100, s.tracking + Math.round((Math.random() - 0.5) * 2)),
        }));
      }, 2000);
      return () => clearInterval(t);
    }
    let alive = true;
    const pull = async () => {
      try {
        const r = await api<{ totalUsers: number; onlineUsers: number; messagesToday: number; unreadNotifications: number; activeTracking: number }>("/dashboard/stats");
        if (alive) setStats({ users: r.totalUsers, online: r.onlineUsers, messages: r.messagesToday, unread: r.unreadNotifications, tracking: r.activeTracking });
      } catch {
        /* tanpa izin dashboard:view atau server sibuk: biarkan nilai terakhir */
      }
    };
    void pull();
    const t = setInterval(pull, 10_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const cards = [
    { label: "Total Users", value: stats.users, delta: "12.5%", icon: Users, tone: "bg-blue-100 text-blue-600" },
    { label: "Online Users", value: stats.online, delta: "8.2%", icon: ActivityIcon, tone: "bg-emerald-100 text-emerald-600" },
    { label: "Messages Sent", value: stats.messages, delta: "14.7%", icon: MessageCircle, tone: "bg-violet-100 text-violet-600" },
    { label: "Unread Notifications", value: stats.unread, delta: "6.1%", icon: Bell, tone: "bg-orange-100 text-orange-600" },
    { label: "Active Tracking", value: stats.tracking, delta: "11.3%", icon: Truck, tone: "bg-green-100 text-green-600" },
  ];

  const actIcon = { message: MessageCircle, group: Users, delivery: Truck, user: UserPlus } as const;

  return (
    <>
      <ScrollProgressBar />
      <CursorFollower />
      <SectionNav />
      <PageHeader
        title="Dashboard"
        subtitle={`Welcome back${name ? `, ${name}` : ""}! Here's what's happening today.`}
        actions={
          <div className="relative" ref={rangeRef}>
            <motion.button
              whileTap={{ scale: 0.97 }}
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              className="card flex items-center gap-2 px-4 py-2.5 text-sm font-medium"
            >
              <Calendar size={16} className="muted" /> {range}
              <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2 }} className="flex">
                <ChevronDown size={14} className="muted" />
              </motion.span>
            </motion.button>
            <AnimatePresence>
              {open && (
                <motion.div
                  variants={popover}
                  initial="hidden"
                  animate="show"
                  exit="exit"
                  style={{ transformOrigin: "top right" }}
                  className="card absolute right-0 z-20 mt-2 w-44 p-1.5 text-sm"
                >
                  {ranges.map((r) => (
                    <button
                      key={r}
                      onClick={() => {
                        setRange(r);
                        setOpen(false);
                      }}
                      className="block w-full rounded-lg px-3 py-2 text-left transition-colors hover:bg-brand-50 dark:hover:bg-white/5"
                    >
                      {r}
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        }
      />

      <ParallaxHero name={name} />

      <div id="stats">
      {loading ? (
        <DashboardSkeleton />
      ) : (
      <>
      <Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {cards.map(({ label, value, delta, icon: Icon, tone }) => (
          <StaggerItem key={label} lift className="card flex items-center gap-4 p-5">
            <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${tone}`}>
              <Icon size={22} />
            </span>
            <div className="min-w-0">
              <p className="muted truncate text-sm">{label}</p>
              <div className="flex items-baseline gap-2">
                <CountUp value={value} className="text-2xl font-bold tabular-nums" />
                <span className="flex items-center text-xs font-semibold text-emerald-600">
                  <ArrowUp size={12} />
                  {delta}
                </span>
              </div>
            </div>
          </StaggerItem>
        ))}
      </Stagger>

      <section className="mt-5 grid gap-5 lg:grid-cols-3">
        <FadeIn delay={0.15} className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <MessageCircle size={20} className="text-brand-600" /> Message Activity
            </h2>
            <span className="muted flex items-center gap-1.5 text-xs">
              <span className="h-2 w-2 rounded-full bg-brand-600" /> Messages
            </span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={messageSeries}>
                <defs>
                  <linearGradient id="msgFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6366f1" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#6366f1" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="rgba(120,120,160,0.15)" />
                <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis tickLine={false} axisLine={false} fontSize={12} tickFormatter={(v) => `${v / 1000}k`} />
                <Tooltip formatter={(v: number) => v.toLocaleString("en-US")} />
                <Area type="monotone" dataKey="value" stroke="#4f46e5" strokeWidth={2.5} fill="url(#msgFill)" isAnimationActive animationDuration={CHART_MS} animationEasing="ease-out" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </FadeIn>

        <FadeIn delay={0.25} className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <Zap size={20} className="text-emerald-500" /> Active Users
            </h2>
            <span className="muted flex items-center gap-1.5 text-xs">
              <span className="h-2 w-2 rounded-full bg-brand-600" /> Online
            </span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={activeUsersSeries}>
                <CartesianGrid vertical={false} stroke="rgba(120,120,160,0.15)" />
                <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis tickLine={false} axisLine={false} fontSize={12} />
                <Tooltip formatter={(v: number) => v.toLocaleString("en-US")} />
                <Bar dataKey="value" fill="#4f46e5" radius={[6, 6, 0, 0]} isAnimationActive animationDuration={CHART_MS} animationEasing="ease-out" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </FadeIn>

        <FadeIn delay={0.35} className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <Zap size={20} className="text-brand-600" /> Recent Activities
            </h2>
            <Link href="/analytics" className="flex items-center gap-1 text-sm font-semibold text-brand-600">
              View All <ArrowRight size={14} />
            </Link>
          </div>
          <StaggerList className="space-y-4" delay={0.45} stagger={0.07}>
            {activities.map((a) => {
              const Icon = actIcon[a.kind];
              return (
                <StaggerLi key={a.id} className="flex items-center gap-3">
                  {a.kind === "message" || a.kind === "group" ? (
                    <Avatar name={a.title.split(" sent")[0].split(" joined")[0]} size={44} />
                  ) : (
                    <span
                      className={`flex h-11 w-11 items-center justify-center rounded-full ${
                        a.kind === "delivery" ? "bg-emerald-100 text-emerald-600" : "bg-violet-100 text-violet-600"
                      }`}
                    >
                      <Icon size={20} />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{a.title}</p>
                    <p className="muted truncate text-xs">{a.subtitle}</p>
                  </div>
                  <span className="muted shrink-0 text-xs">{a.time}</span>
                </StaggerLi>
              );
            })}
          </StaggerList>
        </FadeIn>
      </section>
      </>
      )}
      </div>

      <TextReveal />
      <FanOutCards />
      <StackedFeatures />
      <ParallaxRows />
      <MessageJourney />
      <ArchitectureFlow />
      <VelocityMarquee />
      <ClosingCta />
    </>
  );
}
