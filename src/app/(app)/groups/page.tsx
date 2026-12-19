"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Plus, Users } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Avatar } from "@/components/ui/Avatar";
import { useChat } from "@/store/chat";
import { Stagger, StaggerItem } from "@/components/motion/Stagger";
import { spring } from "@/components/motion/presets";

export default function GroupsPage() {
  const { conversations } = useChat();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [extra, setExtra] = useState<string[]>([]);
  const groups = conversations.filter((c) => c.type === "group");

  return (
    <>
      <PageHeader
        title="Groups"
        subtitle={`${groups.length + extra.length} grup`}
        actions={
          <button className="btn-primary" onClick={() => setCreating(true)}>
            <Plus size={16} /> Buat Grup
          </button>
        }
      />
      <AnimatePresence>
      {creating && (
        <motion.div
          key="form"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10, transition: { duration: 0.15 } }}
          transition={{ duration: 0.22 }}
          className="card mb-5 flex flex-wrap items-center gap-3 p-4"
        >
          <input className="input max-w-sm" placeholder="Nama grup" value={name} onChange={(e) => setName(e.target.value)} />
          <button
            className="btn-primary"
            onClick={() => {
              if (name.trim()) setExtra((l) => [name.trim(), ...l]);
              setName("");
              setCreating(false);
            }}
          >
            Simpan
          </button>
          <button className="btn-ghost" onClick={() => setCreating(false)}>Batal</button>
        </motion.div>
      )}
      </AnimatePresence>
      <Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" stagger={0.06}>
        {/* Grup baru: masuk dengan spring dari kiri atas, kartu lain bergeser halus (layout) */}
        {extra.map((n) => (
          <motion.div
            key={n}
            layout
            initial={{ opacity: 0, scale: 0.8, y: -16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={spring}
            className="card flex items-center gap-4 p-4"
          >
            <Avatar name={n} size={52} />
            <div className="flex-1">
              <p className="font-semibold">{n}</p>
              <p className="muted flex items-center gap-1 text-xs"><Users size={12} /> 1 anggota</p>
            </div>
          </motion.div>
        ))}
        {groups.map((g) => (
          <StaggerItem key={g.id} lift layout>
            <Link href="/chat" className="card flex items-center gap-4 p-4 transition-colors hover:border-brand-300">
              <Avatar name={g.name} size={52} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{g.name}</p>
                <p className="muted flex items-center gap-1 text-xs"><Users size={12} /> {g.members} anggota • {g.onlineMembers} online</p>
              </div>
            </Link>
          </StaggerItem>
        ))}
      </Stagger>
    </>
  );
}
