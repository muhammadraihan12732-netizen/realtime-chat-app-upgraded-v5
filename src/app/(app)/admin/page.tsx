"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Search } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Avatar } from "@/components/ui/Avatar";
import { people, type Person } from "@/lib/data";
import { cn } from "@/lib/utils";
import { StaggerBody, StaggerTr } from "@/components/motion/Stagger";
import { Tabs } from "@/components/ui/Tabs";
import { ReportsPanel } from "@/components/admin/ReportsPanel";

const roles = ["Super Admin", "Admin", "Moderator", "Staff", "User"];

export default function AdminPage() {
  const [view, setView] = useState<"users" | "reports">("users");
  const [users, setUsers] = useState<Person[]>(people);
  const [q, setQ] = useState("");
  const [sortAsc, setSortAsc] = useState(true);

  const shown = useMemo(
    () =>
      users
        .filter((u) => (u.name + u.email).toLowerCase().includes(q.toLowerCase()))
        .sort((a, b) => (sortAsc ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name))),
    [users, q, sortAsc]
  );

  const patch = (id: string, p: Partial<Person>) => setUsers((l) => l.map((u) => (u.id === id ? { ...u, ...p } : u)));

  return (
    <>
      <PageHeader title="Admin Panel" subtitle="Kelola pengguna, role, dan moderasi" />
      <Tabs
        className="mb-4"
        value={view}
        onChange={setView}
        tabs={[
          { id: "users", label: "Pengguna" },
          { id: "reports", label: "Laporan" },
        ]}
      />
      {view === "reports" ? (
        <ReportsPanel />
      ) : (
      <>
      <div className="card mb-4 flex items-center gap-3 px-4 py-2.5">
        <Search size={16} className="muted" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari pengguna..." className="w-full bg-transparent text-sm outline-none" />
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="muted border-b text-left" style={{ borderColor: "var(--border)" }}>
              <th className="cursor-pointer p-4" onClick={() => setSortAsc((v) => !v)}>Pengguna {sortAsc ? "↑" : "↓"}</th>
              <th className="p-4">Role</th>
              <th className="p-4">Status</th>
              <th className="p-4 text-right">Aksi</th>
            </tr>
          </thead>
          <StaggerBody stagger={0.05}>
            {shown.map((u) => (
              <StaggerTr key={u.id} className="border-b last:border-0" style={{ borderColor: "var(--border)" }}>
                <td className="p-4">
                  <div className="flex items-center gap-3">
                    <Avatar name={u.name} size={36} online={u.online} />
                    <div>
                      <p className="font-semibold">{u.name}</p>
                      <p className="muted text-xs">{u.email}</p>
                    </div>
                  </div>
                </td>
                <td className="p-4">
                  <select value={u.role} onChange={(e) => patch(u.id, { role: e.target.value })} className="input !w-auto !py-1.5">
                    {roles.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </td>
                <td className="p-4">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={u.status}
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.8 }}
                      transition={{ duration: 0.15 }}
                      className={cn("inline-block rounded-full px-2.5 py-1 text-xs font-semibold", u.status === "active" ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700")}
                    >
                      {u.status === "active" ? "Aktif" : "Ditangguhkan"}
                    </motion.span>
                  </AnimatePresence>
                </td>
                <td className="p-4 text-right">
                  <button className="btn-ghost" onClick={() => patch(u.id, { status: u.status === "active" ? "suspended" : "active" })}>
                    {u.status === "active" ? "Tangguhkan" : "Aktifkan"}
                  </button>
                </td>
              </StaggerTr>
            ))}
          </StaggerBody>
        </table>
      </div>
      </>
      )}
    </>
  );
}
