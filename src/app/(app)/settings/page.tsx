"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { PageHeader } from "@/components/layout/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { useUI } from "@/store/ui";
import { cn } from "@/lib/utils";
import { spring } from "@/components/motion/presets";
import { ProfileSection } from "@/components/settings/ProfileSection";
import { NotificationsSection } from "@/components/settings/NotificationsSection";
import { PrivacySection } from "@/components/settings/PrivacySection";
import { SecuritySection } from "@/components/settings/SecuritySection";
import { DataSection } from "@/components/settings/DataSection";

type Tab = "profile" | "notifications" | "privacy" | "security" | "data";

function Appearance() {
  const { theme, setTheme } = useUI();
  return (
    <div className="card p-5">
      <h2 className="mb-2 font-bold">Tampilan</h2>
      <div className="flex gap-2">
        {(["light", "dark"] as const).map((t) => (
          <button key={t} onClick={() => setTheme(t)} className={cn("relative rounded-xl px-4 py-2 text-sm font-medium capitalize transition-colors", theme === t ? "text-white" : "btn-ghost")}>
            {theme === t && <motion.span layoutId="theme-pill" transition={spring} className="absolute inset-0 rounded-xl bg-brand-600" />}
            <span className="relative">{t === "light" ? "Terang" : "Gelap"}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const [tab, setTab] = useState<Tab>("profile");

  return (
    <>
      <PageHeader title="Settings" subtitle="Atur profil, notifikasi, privasi, dan keamanan" />
      <div className="max-w-3xl space-y-5">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "profile", label: "Profil" },
            { id: "notifications", label: "Notifikasi" },
            { id: "privacy", label: "Privasi" },
            { id: "security", label: "Keamanan" },
            { id: "data", label: "Data" },
          ]}
          className="overflow-x-auto"
        />
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6, transition: { duration: 0.1 } }}
            transition={{ duration: 0.2 }}
            className="space-y-5"
          >
            {tab === "profile" && (
              <>
                <ProfileSection />
                <Appearance />
              </>
            )}
            {tab === "notifications" && <NotificationsSection />}
            {tab === "privacy" && <PrivacySection />}
            {tab === "security" && <SecuritySection />}
            {tab === "data" && <DataSection />}
          </motion.div>
        </AnimatePresence>
      </div>
    </>
  );
}
