"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, type Variants } from "framer-motion";
import {
  Check,
  CheckCheck,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  MoreHorizontal,
  Paperclip,
  Search,
  Send,
  Smile,
  UserPlus,
  Video,
  Users,
} from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { cn } from "@/lib/utils";
import { useChat, type ChatTab } from "@/store/chat";
import type { Message } from "@/lib/data";
import { useDismiss } from "@/lib/useDismiss";
import { useAuth } from "@/store/auth";
import { useFirstPaint } from "@/components/motion/useFirstPaint";
import { ReactionChips, ReactionPicker } from "@/components/chat/MessageExtras";
import { ReportModal } from "@/components/ui/ReportModal";
import { DEMO } from "@/lib/config";
import { easeOut, spring, springBouncy, springSoft } from "@/components/motion/presets";

const EMOJIS = ["😀", "😂", "😍", "👍", "🙏", "🔥", "🚀", "🎉", "❤️", "😎", "🤔", "✅"];

function Ticks({ status }: { status?: Message["status"] }) {
  if (status !== "sent" && status !== "delivered" && status !== "read") return null;
  // Transisi singkat tiap status berubah (sent → delivered → read)
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={status}
        className="inline-flex"
        initial={{ scale: 0.4, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.4, opacity: 0 }}
        transition={{ duration: 0.15 }}
      >
        {status === "sent" ? (
          <Check size={13} />
        ) : (
          <CheckCheck size={13} className={status === "read" ? "text-sky-200" : undefined} />
        )}
      </motion.span>
    </AnimatePresence>
  );
}

const sendVariants: Variants = { hover: { scale: 1.06 }, tap: { scale: 0.9 } };
const sendIconVariants: Variants = { hover: { x: 2, y: -2 }, tap: { x: 5, y: -5 } };

export default function ChatPage() {
  const myName = useAuth((s) => s.user?.displayName) ?? "Saya";
  const { conversations, activeId, tab, query, typing, setActive, setTab, setQuery, send, react } = useChat();
  const [reportId, setReportId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [emoji, setEmoji] = useState(false);
  const [mobileList, setMobileList] = useState(true);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLInputElement>(null);
  const emojiRef = useRef<HTMLDivElement>(null);
  const firstPaint = useFirstPaint();
  const closeEmoji = useCallback(() => setEmoji(false), []);
  useDismiss(emojiRef, emoji, closeEmoji);

  const active = conversations.find((c) => c.id === activeId)!;
  const typingWho = typing[activeId];

  const list = useMemo(
    () =>
      conversations.filter(
        (c) =>
          (tab === "all" || c.type === (tab === "direct" ? "direct" : "group")) &&
          c.name.toLowerCase().includes(query.toLowerCase())
      ),
    [conversations, tab, query]
  );

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [active.messages.length, typingWho, activeId]);

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    send(activeId, { kind: "text", text });
    setDraft("");
    setEmoji(false);
  };

  const onFile = (e: React.ChangeEvent<HTMLInputElement>, image: boolean) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) {
      alert("Ukuran file maksimal 10 MB");
    } else if (image) {
      send(activeId, { kind: "image", imageUrl: URL.createObjectURL(f) });
    } else {
      send(activeId, { kind: "file", fileName: f.name, fileSize: `${(f.size / 1024 / 1024).toFixed(1)} MB` });
    }
    e.target.value = "";
  };

  const tabs: { id: ChatTab; label: string }[] = [
    { id: "all", label: "All" },
    { id: "direct", label: "Direct" },
    { id: "group", label: "Groups" },
  ];

  return (
    <div className="card flex h-[calc(100vh-130px)] min-h-[480px] overflow-hidden">
      {/* Conversation list */}
      <aside className={cn("w-full shrink-0 flex-col border-r md:flex md:w-80", mobileList ? "flex" : "hidden")} style={{ borderColor: "var(--border)" }}>
        <div className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h1 className="text-2xl font-bold">Chat</h1>
            <kbd className="muted rounded-lg bg-brand-50 px-2.5 py-1 text-xs dark:bg-white/5">Ctrl + K</kbd>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-brand-50/60 px-3 py-2.5 dark:bg-white/5">
            <Search size={16} className="muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search conversations..."
              className="w-full bg-transparent text-sm outline-none"
            />
          </div>
          <div className="mt-3 flex gap-5 border-b text-sm font-medium" style={{ borderColor: "var(--border)" }}>
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={cn(
                  "-mb-px border-b-2 pb-2 transition-colors",
                  tab === t.id ? "border-brand-600 text-brand-600" : "muted border-transparent"
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <ul className="relative flex-1 overflow-y-auto px-2 pb-2 scroll-thin">
          {list.length === 0 && <li className="muted p-6 text-center text-sm">Tidak ada percakapan.</li>}
          <AnimatePresence mode="popLayout">
          {list.map((c, i) => (
            <motion.li
              key={c.id}
              layout
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{
                layout: spring,
                duration: 0.25,
                ease: easeOut,
                delay: firstPaint.current ? Math.min(i, 8) * 0.05 : 0,
              }}
            >
              <button
                onClick={() => {
                  setActive(c.id);
                  setMobileList(false);
                }}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl p-3 text-left transition-colors",
                  c.id === activeId ? "bg-brand-100/70 dark:bg-brand-600/20" : "hover:bg-brand-50 dark:hover:bg-white/5"
                )}
              >
                <Avatar name={c.name} size={46} online={c.type === "direct" ? !!c.online : undefined} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate font-semibold">{c.name}</p>
                    <span className="muted shrink-0 text-xs">{c.time}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="muted truncate text-sm">{c.preview}</p>
                    <AnimatePresence initial={false}>
                      {c.unread > 0 && (
                        <motion.span
                          key={c.unread}
                          initial={{ scale: 0.4, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          exit={{ scale: 0, opacity: 0 }}
                          transition={springBouncy}
                          className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 px-1.5 text-[11px] font-bold text-white"
                        >
                          {c.unread}
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              </button>
            </motion.li>
          ))}
          </AnimatePresence>
        </ul>
      </aside>

      {/* Conversation */}
      <section className={cn("min-w-0 flex-1 flex-col md:flex", mobileList ? "hidden" : "flex")}>
        <header className="flex items-center gap-3 border-b px-5 py-3" style={{ borderColor: "var(--border)" }}>
          <button className="btn-ghost md:hidden" onClick={() => setMobileList(true)}>
            ←
          </button>
          <motion.div
            key={active.id}
            className="flex min-w-0 flex-1 items-center gap-3"
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.22, ease: easeOut }}
          >
          <Avatar name={active.name} size={46} online={active.type === "direct" ? !!active.online : undefined} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-bold">{active.name}</p>
            <p className="muted text-sm">
              {active.type === "group"
                ? `${active.members} anggota • Aktif ${active.onlineMembers} online`
                : active.online
                ? "Online"
                : "Terakhir dilihat baru-baru ini"}
            </p>
          </div>
          </motion.div>
          <button className="btn-ghost !border-0 !p-2" aria-label="Cari"><Search size={18} /></button>
          <button className="btn-ghost !border-0 !p-2" aria-label="Video call"><Video size={18} /></button>
          <button className="btn-ghost !border-0 !p-2" aria-label="Anggota">
            {active.type === "group" ? <UserPlus size={18} /> : <Users size={18} />}
          </button>
          <button className="btn-ghost !border-0 !p-2" aria-label="Menu"><MoreHorizontal size={18} /></button>
        </header>

        <div className="chat-pattern flex-1 overflow-y-auto p-5 scroll-thin">
          {/* key=activeId → crossfade saat ganti percakapan; initial={false} → pesan lama tidak dianimasikan satu-satu */}
          <motion.div
            key={activeId}
            className="space-y-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.2 }}
          >
          <AnimatePresence initial={false}>
          {active.messages.map((m) => {
            const mine = m.from === "me";
            return (
              <motion.div
                key={m.id}
                layout="position"
                initial={{ opacity: 0, y: 24, x: mine ? 24 : -24, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, x: 0, scale: 1 }}
                transition={springSoft}
                style={{ transformOrigin: mine ? "bottom right" : "bottom left" }}
                className={cn("flex items-end gap-2", mine ? "justify-end" : "justify-start")}
              >
                {!mine && <Avatar name={m.from} size={36} />}
                <div
                  tabIndex={0}
                  className={cn(
                    "group relative max-w-[75%] rounded-2xl px-4 py-2.5 shadow-sm outline-none",
                    mine ? "rounded-br-sm bg-brand-600 text-white" : "rounded-bl-sm bg-white text-slate-900 dark:bg-[#1f1f3d] dark:text-slate-100"
                  )}
                >
                  <ReactionPicker
                    mine={mine}
                    onPick={(e) => react(active.id, m.id, e)}
                    // Pelaporan memanggil API dengan id pesan sungguhan; chat ini masih data contoh,
                    // jadi tombolnya hanya ditampilkan di mode demo (di mana tidak ada panggilan jaringan).
                    onReport={!mine && DEMO ? () => setReportId(m.id) : undefined}
                  />
                  {!mine && active.type === "group" && (
                    <p className="mb-0.5 text-sm font-semibold text-brand-600 dark:text-brand-300">{m.from}</p>
                  )}
                  {m.kind === "text" && <p className="whitespace-pre-line">{m.text}</p>}
                  {m.kind === "file" && (
                    <div className={cn("flex items-center gap-3 rounded-xl p-2", mine ? "bg-white/15" : "bg-slate-50 dark:bg-white/5")}>
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-500 text-white">
                        <FileText size={20} />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{m.fileName}</p>
                        <p className="text-xs opacity-70">{m.fileSize}</p>
                      </div>
                      <Download size={16} className="opacity-70" />
                      <ExternalLink size={16} className="opacity-70" />
                    </div>
                  )}
                  {m.kind === "image" && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.imageUrl} alt="Lampiran gambar" className="max-h-64 rounded-xl object-cover" />
                  )}
                  <ReactionChips reactions={m.reactions} mine={mine} onToggle={(e) => react(active.id, m.id, e)} />
                  <div className={cn("mt-1 flex items-center justify-end gap-1 text-[11px]", mine ? "text-white/70" : "muted")}>
                    {m.time} {mine && <Ticks status={m.status} />}
                  </div>
                </div>
                {mine && <Avatar name={myName} size={36} />}
              </motion.div>
            );
          })}
          </AnimatePresence>
          <AnimatePresence>
            {typingWho && (
              <motion.div
                key="typing"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                transition={{ duration: 0.2 }}
                className="muted flex items-center gap-2 text-sm"
              >
                <Avatar name={typingWho} size={26} />
                <span>{typingWho} is typing</span>
                <span className="flex gap-0.5">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="h-1.5 w-1.5 animate-bounceDot rounded-full bg-brand-500" style={{ animationDelay: `${i * 0.15}s` }} />
                  ))}
                </span>
              </motion.div>
            )}
          </AnimatePresence>
          <div ref={endRef} />
          </motion.div>
        </div>

        <footer className="relative flex items-center gap-2 border-t p-4" style={{ borderColor: "var(--border)" }}>
          <input ref={fileRef} type="file" hidden onChange={(e) => onFile(e, false)} />
          <input ref={imgRef} type="file" accept="image/*" hidden onChange={(e) => onFile(e, true)} />
          <button onClick={() => fileRef.current?.click()} className="btn-ghost !rounded-full !p-2.5" aria-label="Lampirkan file">
            <Paperclip size={18} className="text-brand-600" />
          </button>
          <button onClick={() => imgRef.current?.click()} className="btn-ghost !rounded-full !p-2.5" aria-label="Kirim gambar">
            <ImageIcon size={18} className="text-brand-600" />
          </button>
          <div className="relative" ref={emojiRef}>
            <motion.button
              whileTap={{ scale: 0.9 }}
              onClick={() => setEmoji((v) => !v)}
              className="btn-ghost !rounded-full !p-2.5 !transition-colors"
              aria-label="Emoji"
              aria-expanded={emoji}
            >
              <Smile size={18} className="text-brand-600" />
            </motion.button>
            <AnimatePresence>
              {emoji && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.8, y: 12 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9, y: 8, transition: { duration: 0.12 } }}
                  transition={spring}
                  style={{ transformOrigin: "bottom left" }}
                  className="card absolute bottom-14 left-0 z-20 grid w-52 grid-cols-6 gap-1 p-2"
                >
                  {EMOJIS.map((e) => (
                    <motion.button
                      key={e}
                      whileHover={{ scale: 1.25 }}
                      whileTap={{ scale: 0.85 }}
                      onClick={() => setDraft((d) => d + e)}
                      className="rounded-lg p-1.5 text-xl hover:bg-brand-50 dark:hover:bg-white/5"
                    >
                      {e}
                    </motion.button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && submit()}
            placeholder="Type a message..."
            className="input !rounded-full bg-brand-50/60 dark:bg-white/5"
          />
          <motion.button
            onClick={submit}
            variants={sendVariants}
            whileHover="hover"
            whileTap="tap"
            transition={spring}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white transition-colors hover:bg-brand-700"
            aria-label="Kirim"
          >
            <motion.span variants={sendIconVariants} transition={spring} className="flex">
              <Send size={18} />
            </motion.span>
          </motion.button>
        </footer>
      </section>
      <ReportModal open={reportId !== null} onClose={() => setReportId(null)} targetType="MESSAGE" targetId={reportId ?? ""} />
    </div>
  );
}
