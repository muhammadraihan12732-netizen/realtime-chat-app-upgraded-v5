import { create } from "zustand";
import { autoReplies, conversations as seed, type Conversation, type Message } from "@/lib/data";
import { nowTime } from "@/lib/utils";

export type ChatTab = "all" | "direct" | "group";

interface ChatState {
  conversations: Conversation[];
  activeId: string;
  tab: ChatTab;
  query: string;
  typing: Record<string, string | null>; // conversationId -> who is typing
  setActive: (id: string) => void;
  setTab: (t: ChatTab) => void;
  setQuery: (q: string) => void;
  react: (convId: string, msgId: string, emoji: string) => void;
  send: (id: string, msg: Omit<Message, "id" | "from" | "time" | "status">) => void;
  totalUnread: () => number;
}

let counter = 100;
const uid = () => `m${++counter}`;

export const useChat = create<ChatState>((set, get) => ({
  conversations: seed,
  activeId: "c1",
  tab: "all",
  query: "",
  typing: {},

  setActive: (id) =>
    set((s) => ({
      activeId: id,
      conversations: s.conversations.map((c) => (c.id === id ? { ...c, unread: 0 } : c)),
    })),
  setTab: (tab) => set({ tab }),
  setQuery: (query) => set({ query }),

  // Reaksi: menekan emoji yang sama lagi = batal. Disimpan lokal (chat belum terhubung ke backend).
  react: (convId, msgId, emoji) =>
    set((s) => ({
      conversations: s.conversations.map((c) =>
        c.id !== convId
          ? c
          : {
              ...c,
              messages: c.messages.map((m) => {
                if (m.id !== msgId) return m;
                const cur = { ...(m.reactions ?? {}) };
                const e = cur[emoji];
                if (e?.mine) {
                  if (e.count <= 1) delete cur[emoji];
                  else cur[emoji] = { count: e.count - 1, mine: false };
                } else cur[emoji] = { count: (e?.count ?? 0) + 1, mine: true };
                return { ...m, reactions: cur };
              }),
            }
      ),
    })),

  send: (id, partial) => {
    const message: Message = { id: uid(), from: "me", time: nowTime(), status: "sent", ...partial };
    const preview =
      partial.kind === "text" ? partial.text ?? "" : partial.kind === "image" ? "📷 Foto" : `📎 ${partial.fileName}`;

    set((s) => ({
      conversations: s.conversations
        .map((c) =>
          c.id === id ? { ...c, messages: [...c.messages, message], preview: `Kamu: ${preview}`, time: message.time } : c
        )
        .sort((a, b) => (a.id === id ? -1 : b.id === id ? 1 : 0)),
    }));

    // Simulasi alur realtime: delivered -> typing -> balasan -> read.
    // Saat backend Socket.IO tersedia, ganti blok ini dengan emit "message:send".
    const convo = get().conversations.find((c) => c.id === id);
    const peer = convo?.type === "group" ? "Andi Pratama" : convo?.name ?? "";

    const patchStatus = (status: Message["status"]) =>
      set((s) => ({
        conversations: s.conversations.map((c) =>
          c.id === id
            ? { ...c, messages: c.messages.map((m) => (m.id === message.id ? { ...m, status } : m)) }
            : c
        ),
      }));

    setTimeout(() => patchStatus("delivered"), 600);
    setTimeout(() => set((s) => ({ typing: { ...s.typing, [id]: peer } })), 1000);
    setTimeout(() => {
      const reply: Message = {
        id: uid(),
        from: peer,
        kind: "text",
        text: autoReplies[Math.floor(Math.random() * autoReplies.length)],
        time: nowTime(),
      };
      patchStatus("read");
      set((s) => ({
        typing: { ...s.typing, [id]: null },
        conversations: s.conversations.map((c) =>
          c.id === id
            ? {
                ...c,
                messages: [...c.messages, reply],
                preview: `${convo?.type === "group" ? peer.split(" ")[0] + ": " : ""}${reply.text}`,
                time: reply.time,
                unread: s.activeId === id ? 0 : c.unread + 1,
              }
            : c
        ),
      }));
    }, 2800);
  },

  totalUnread: () => get().conversations.reduce((n, c) => n + c.unread, 0),
}));
