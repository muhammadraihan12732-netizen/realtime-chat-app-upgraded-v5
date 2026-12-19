"use client";

import { type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import Link from "next/link";
import { motion, useMotionValue, useSpring, useTransform, type MotionValue } from "framer-motion";
import { ArrowRight, Bell, CheckCheck, MapPin, Paperclip } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { easeOut } from "@/components/motion/presets";
import { useScrollRoot } from "./ScrollRoot";

interface FloatProps {
  /** piksel yang "tertinggal" per piksel scroll — makin besar makin terasa dekat */
  speed: number;
  /** jarak geser mengikuti mouse (px) */
  depth: number;
  mx: MotionValue<number>;
  my: MotionValue<number>;
  delay: number;
  className: string;
  children: ReactNode;
}

/** 4 lapis: parallax scroll → parallax mouse → animasi masuk → melayang pelan (CSS). */
function Float({ speed, depth, mx, my, delay, className, children }: FloatProps) {
  const { scrollY, reduce } = useScrollRoot();
  const k = reduce ? 0 : 1;
  const sy = useTransform(scrollY, (v) => -v * speed * k);
  const px = useTransform(mx, (v) => v * depth * k);
  const py = useTransform(my, (v) => v * depth * k);
  return (
    <motion.div style={{ y: sy }} className={`absolute ${className}`}>
      <motion.div style={{ x: px, y: py }}>
        <motion.div
          initial={{ opacity: 0, scale: 0.85, y: 24 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.6, delay, ease: easeOut }}
        >
          <div className="animate-float" style={{ animationDelay: `${delay * 2}s` }}>
            {children}
          </div>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

const HEADLINE = ["Ngobrol,", "lacak,", "dan", "pantau", "tanpa", "jeda."];

export function ParallaxHero({ name }: { name?: string }) {
  const { scrollY, reduce } = useScrollRoot();
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const mx = useSpring(rawX, { stiffness: 90, damping: 20 });
  const my = useSpring(rawY, { stiffness: 90, damping: 20 });

  const k = reduce ? 0 : 1;
  const bgScale = useTransform(scrollY, (v) => 1 + Math.min(v, 600) * 0.0003 * k);
  const bgY = useTransform(scrollY, (v) => v * 0.25 * k);
  const orb1 = useTransform(scrollY, (v) => -v * 0.18 * k);
  const orb2 = useTransform(scrollY, (v) => v * 0.12 * k);
  const textY = useTransform(scrollY, (v) => -Math.min(v, 500) * 0.12 * k);
  const textOpacity = useTransform(scrollY, (v) => 1 - Math.min(Math.max(v - 60, 0) / 420, 0.75) * k);

  const onMove = (e: ReactPointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    rawX.set((e.clientX - r.left) / r.width - 0.5);
    rawY.set((e.clientY - r.top) / r.height - 0.5);
  };
  const onLeave = () => {
    rawX.set(0);
    rawY.set(0);
  };

  const chip = "glass rounded-2xl shadow-xl";

  return (
    <section
      id="hero"
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      className="relative mb-8 min-h-[400px] overflow-hidden rounded-3xl sm:min-h-[460px]"
    >
      {/* lapisan latar: gradien, pola titik (seperti chat-pattern), dan bola cahaya */}
      <motion.div style={{ scale: bgScale, y: bgY }} className="absolute inset-0 bg-gradient-to-br from-brand-600 via-brand-700 to-[#3b2a8f]" />
      <div
        className="absolute inset-0"
        style={{ backgroundImage: "radial-gradient(rgba(255,255,255,0.14) 1px, transparent 1px)", backgroundSize: "18px 18px" }}
      />
      <motion.div style={{ y: orb1 }} className="absolute -right-16 -top-20 h-72 w-72 rounded-full bg-violet-400/40 blur-3xl" />
      <motion.div style={{ y: orb2 }} className="absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-sky-400/30 blur-3xl" />

      {/* teks */}
      <motion.div style={{ y: textY, opacity: textOpacity }} className="relative z-10 flex max-w-xl flex-col gap-5 p-6 text-white sm:p-10 lg:p-12">
        <motion.span
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: easeOut }}
          className="inline-flex w-fit items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-medium backdrop-blur"
        >
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-300" />
          {name ? `Halo, ${name.split(" ")[0]}` : "Selamat datang"} — semua sistem berjalan
        </motion.span>
        <h2 className="text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl">
          {HEADLINE.map((w, i) => (
            <span key={w} className="inline-block overflow-hidden align-bottom">
              <motion.span
                className="inline-block"
                initial={{ y: "110%" }}
                animate={{ y: 0 }}
                transition={{ duration: 0.6, delay: 0.1 + i * 0.07, ease: easeOut }}
              >
                {w}&nbsp;
              </motion.span>
            </span>
          ))}
        </h2>
        <p className="max-w-md text-base text-white/80 sm:text-lg">
          Gulir ke bawah: modul, fitur, dan alur datanya bergerak mengikuti scroll-mu.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/chat"
            data-cursor="Buka chat"
            className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-brand-700 transition hover:bg-brand-50 active:scale-[0.98]"
          >
            Buka chat <ArrowRight size={16} />
          </Link>
          <Link
            href="/tracking"
            className="inline-flex items-center gap-2 rounded-xl border border-white/30 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10 active:scale-[0.98]"
          >
            Lihat tracking
          </Link>
        </div>
        <div className="mt-2 flex items-center gap-2 text-xs text-white/70" aria-hidden>
          <span className="flex h-7 w-4 justify-center rounded-full border border-white/40 pt-1.5">
            <span className="h-1.5 w-1 animate-cue rounded-full bg-white" />
          </span>
          Gulir untuk menjelajah
        </div>
      </motion.div>

      {/* kartu melayang — hanya dekorasi */}
      <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-[52%] md:block" aria-hidden>
        <Float speed={0.5} depth={22} mx={mx} my={my} delay={0.65} className="right-[7%] top-[5%]">
          <div className={`${chip} flex items-center gap-2.5 px-3 py-2`}>
            <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-orange-100 text-orange-600">
              <Bell size={16} />
              <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white">3</span>
            </span>
            <span className="text-xs font-semibold">3 notifikasi baru</span>
          </div>
        </Float>

        <Float speed={0.15} depth={14} mx={mx} my={my} delay={0.35} className="left-[2%] top-[18%]">
          <div className={`${chip} flex w-60 items-start gap-2.5 rounded-tl-sm p-3`}>
            <Avatar name="Sarah Wijaya" size={32} />
            <div className="min-w-0">
              <p className="text-xs font-semibold">Sarah Wijaya</p>
              <p className="muted text-xs">Desain dashboard-nya sudah aku review.</p>
            </div>
          </div>
        </Float>

        <Float speed={0.3} depth={18} mx={mx} my={my} delay={0.5} className="left-[16%] top-[40%]">
          <div className={`${chip} flex items-center gap-1 rounded-bl-sm px-4 py-3`}>
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-2 w-2 animate-bounceDot rounded-full bg-brand-500" style={{ animationDelay: `${i * 0.15}s` }} />
            ))}
          </div>
        </Float>

        <Float speed={0.22} depth={16} mx={mx} my={my} delay={0.45} className="right-[4%] top-[33%]">
          <div className="rounded-2xl rounded-br-sm bg-white px-3.5 py-2 text-xs font-medium text-brand-700 shadow-xl">
            Sip, ada catatan? <CheckCheck size={14} className="ml-1 inline text-sky-500" />
          </div>
        </Float>

        <Float speed={0.42} depth={20} mx={mx} my={my} delay={0.6} className="bottom-[14%] left-[0%]">
          <div className={`${chip} flex items-center gap-2.5 px-3 py-2.5`}>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-100 text-brand-600">
              <Paperclip size={16} />
            </span>
            <div>
              <p className="text-xs font-semibold">realtime-chat-v2.zip</p>
              <p className="muted text-[11px]">2.4 MB</p>
            </div>
          </div>
        </Float>

        <Float speed={0.6} depth={26} mx={mx} my={my} delay={0.75} className="bottom-[7%] right-[6%]">
          <div className={`${chip} flex items-center gap-2.5 px-3 py-2.5`}>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600">
              <MapPin size={16} />
            </span>
            <div>
              <p className="text-xs font-semibold">Kurir DR-042</p>
              <p className="muted flex items-center gap-1.5 text-[11px]">
                <span className="h-2 w-2 animate-pulseRing rounded-full bg-emerald-500" /> tiba sekitar 4 menit
              </p>
            </div>
          </div>
        </Float>
      </div>
    </section>
  );
}
