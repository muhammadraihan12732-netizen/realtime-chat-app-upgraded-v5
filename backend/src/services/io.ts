import type { Server } from "socket.io";

/**
 * Singleton Socket.IO supaya service REST bisa memancarkan event realtime
 * tanpa import melingkar. Dengan Redis adapter, emit dari instance mana pun
 * tetap sampai ke socket di instance lain.
 */
let _io: Server | null = null;

export const setIO = (io: Server) => {
  _io = io;
};

export const getIO = (): Server | null => _io;

export const rooms = {
  user: (id: string) => `user:${id}`,
  conversation: (id: string) => `conv:${id}`,
  tracking: (id: string) => `tracking:${id}`,
  dashboard: "dashboard",
};

export function emitToUser(userId: string, event: string, payload: unknown) {
  _io?.to(rooms.user(userId)).emit(event, payload);
}

export function emitToConversation(conversationId: string, event: string, payload: unknown) {
  _io?.to(rooms.conversation(conversationId)).emit(event, payload);
}

/** Sertakan semua socket milik user ke room (dipakai saat user ditambahkan ke grup baru). */
export function joinUserToRoom(userId: string, room: string) {
  _io?.in(rooms.user(userId)).socketsJoin(room);
}

export function removeUserFromRoom(userId: string, room: string) {
  _io?.in(rooms.user(userId)).socketsLeave(room);
}
