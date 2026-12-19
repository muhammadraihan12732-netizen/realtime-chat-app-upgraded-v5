import { io, type Socket } from "socket.io-client";
import { DEMO, SOCKET_URL } from "./config";
import { getAccessToken, refreshSession, setAccessToken } from "./api";

let socket: Socket | null = null;

/**
 * Koneksi Socket.IO tunggal. Hanya websocket (nginx mem-proxy /socket.io/ dan tidak butuh sticky session).
 * Token dikirim lewat `auth` dan diperbarui otomatis saat server mengirim `auth:expired`.
 * Di mode demo tidak membuat koneksi apa pun.
 */
export function connectSocket(): Socket | null {
  if (DEMO) return null;
  if (socket) return socket;

  const s = io(SOCKET_URL || undefined, {
    path: "/socket.io",
    transports: ["websocket"],
    // dievaluasi ulang pada setiap (re)connect → selalu memakai token terbaru
    auth: (cb) => cb({ token: getAccessToken() }),
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10_000,
  });

  s.on("auth:expired", async () => {
    // token kedaluwarsa di tengah koneksi: refresh lalu kirim token baru (server men-handle "auth:refresh")
    if (await refreshSession()) s.emit("auth:refresh", { token: getAccessToken() });
    else disconnectSocket();
  });
  s.on("auth:revoked", () => {
    setAccessToken(null);
    disconnectSocket();
  });
  s.on("connect_error", async (err) => {
    // handshake ditolak karena token basah → coba refresh sekali; reconnection bawaan akan memakai token baru
    if (/expired|invalid|unauthor/i.test(err.message) && (await refreshSession())) s.connect();
  });

  socket = s;
  return s;
}

export function getSocket(): Socket | null {
  return socket;
}

export function disconnectSocket() {
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
}
