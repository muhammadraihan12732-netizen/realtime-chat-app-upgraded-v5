/**
 * Konfigurasi runtime frontend.
 *
 * NEXT_PUBLIC_API_URL kosong  → MODE DEMO: tidak ada request jaringan, data contoh dipakai
 *                                (frontend tetap bisa dijalankan sendiri tanpa backend).
 * NEXT_PUBLIC_API_URL terisi  → MODE LIVE: login, pengaturan, laporan, dst. memakai backend.
 *   contoh: "/api/v1" (lewat nginx, satu origin — disarankan) atau "http://localhost:4000/api/v1".
 */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, "");
export const DEMO = API_URL === "";

/** URL Socket.IO. Kosong = origin yang sama dengan halaman (nginx mem-proxy /socket.io/). */
export const SOCKET_URL = (process.env.NEXT_PUBLIC_SOCKET_URL ?? "").replace(/\/+$/, "");
