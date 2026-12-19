"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence } from "framer-motion";
import { MessageCircle, Search, UserMinus } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Avatar } from "@/components/ui/Avatar";
import { people } from "@/lib/data";
import { Stagger, StaggerItem } from "@/components/motion/Stagger";

export default function ContactsPage() {
  const [q, setQ] = useState("");
  const [list, setList] = useState(people);
  const shown = list.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <>
      <PageHeader title="Contacts" subtitle={`${list.length} kontak`} />
      <div className="card mb-4 flex items-center gap-3 px-4 py-2.5">
        <Search size={16} className="muted" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari kontak..." className="w-full bg-transparent text-sm outline-none" />
      </div>
      <Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" stagger={0.05}>
        <AnimatePresence>
        {shown.map((p) => (
          <StaggerItem
            key={p.id}
            lift
            layout
            exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
            className="card flex items-center gap-4 p-4"
          >
            <Avatar name={p.name} size={52} online={p.online} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{p.name}</p>
              <p className="muted truncate text-xs">{p.email}</p>
            </div>
            <Link href="/chat" className="btn-ghost !p-2" aria-label="Kirim pesan"><MessageCircle size={16} /></Link>
            <button className="btn-ghost !p-2 hover:!text-rose-600" aria-label="Hapus kontak" onClick={() => setList((l) => l.filter((x) => x.id !== p.id))}>
              <UserMinus size={16} />
            </button>
          </StaggerItem>
        ))}
        </AnimatePresence>
        {shown.length === 0 && <p className="muted col-span-full p-8 text-center">Kontak tidak ditemukan.</p>}
      </Stagger>
    </>
  );
}
