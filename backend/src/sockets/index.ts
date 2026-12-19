import type { Server as HttpServer } from "node:http";
import { Server, type Socket } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { z, type ZodTypeAny } from "zod";
import { prisma } from "../config/prisma";
import { corsOrigins } from "../config/env";
import { logger } from "../config/logger";
import { createRedisClient } from "../config/redis";
import { hasPermission } from "../config/rbac";
import { ApiError, forbidden, tooMany, unauthorized } from "../utils/errors";
import { verifyTokenAndRevocation } from "../middleware/auth";
import { hit } from "../middleware/rateLimit";
import { setIO, rooms } from "../services/io";
import * as presence from "../services/presence";
import { broadcastOffline, broadcastOnline } from "../services/presenceBroadcast";
import { canBypassMaintenance } from "../middleware/maintenance";
import { getSetting } from "../services/settings";
import * as chat from "../modules/conversations/chat.service";
import * as tracking from "../modules/tracking/tracking.service";
import * as dashboard from "../modules/dashboard/dashboard.service";

interface SocketUser {
  id: string;
  role: string;
  exp: number;
}
type S = Socket & { data: { user: SocketUser } };

const id = z.string().min(1).max(40);

type Ack = (res: unknown) => void;

function errorPayload(err: unknown) {
  if (err instanceof ApiError) return { code: err.code, message: err.message };
  if (err instanceof z.ZodError) return { code: "VALIDATION_ERROR", message: err.issues[0]?.message ?? "Input tidak valid", details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) };
  logger.error({ err }, "socket handler error");
  return { code: "INTERNAL", message: "Terjadi kesalahan pada server" };
}

/** Rate limit per user per kelompok event (Redis → berlaku lintas instance). */
async function limit(userId: string, bucket: string, max: number, windowSec: number) {
  const n = await hit(`rl:ws:${bucket}:${userId}`, windowSec).catch(() => 0);
  if (n > max) throw tooMany("Terlalu banyak event, pelan-pelan");
}

/**
 * Pendaftaran event yang seragam: validasi zod → cek token belum kedaluwarsa → rate limit → handler → ack.
 * Setiap event WAJIB lewat sini, jadi tidak ada event yang lupa divalidasi.
 */
function on<T extends ZodTypeAny>(
  socket: S,
  event: string,
  schema: T,
  opts: { bucket?: string; max?: number; windowSec?: number },
  handler: (data: z.infer<T>, user: SocketUser) => Promise<unknown> | unknown
) {
  socket.on(event, async (raw: unknown, ack?: Ack) => {
    const reply = typeof ack === "function" ? ack : () => undefined;
    try {
      const user = socket.data.user;
      if (Date.now() / 1000 > user.exp + 30) {
        socket.emit("auth:expired", {});
        throw unauthorized("Token kedaluwarsa, kirim auth:refresh");
      }
      await limit(user.id, opts.bucket ?? "default", opts.max ?? 120, opts.windowSec ?? 10);
      const data = schema.parse(raw ?? {});
      reply({ ok: true, data: (await handler(data, user)) ?? null });
    } catch (err) {
      reply({ ok: false, error: errorPayload(err) });
    }
  });
}

async function joinConversationRooms(socket: S, userId: string) {
  const rows = await prisma.conversationMember.findMany({
    where: { userId, leftAt: null, conversation: { deletedAt: null } },
    select: { conversationId: true },
  });
  if (rows.length) socket.join(rows.map((r) => rooms.conversation(r.conversationId)));
}

export function createSocketServer(httpServer: HttpServer) {
  const io = new Server(httpServer, {
    path: "/socket.io",
    cors: { origin: corsOrigins, credentials: true },
    maxHttpBufferSize: 64 * 1024, // payload event kecil; file lewat S3
    pingInterval: 25_000,
    pingTimeout: 20_000,
    // Catatan: connectionStateRecovery TIDAK dipakai (tidak didukung adapter Redis klasik).
    // Setelah reconnect, klien memanggil GET /conversations/sync?since=<waktu terakhir> untuk catch-up.
  });

  // Redis adapter → emit dari instance mana pun sampai ke socket di instance lain (horizontal scaling).
  const pub = createRedisClient("socket-pub");
  const sub = pub.duplicate();
  sub.on("error", (e) => logger.error({ err: e.message }, "redis sub error"));
  io.adapter(createAdapter(pub, sub));
  setIO(io);

  // ───────── Autentikasi koneksi ─────────
  io.use(async (socket, next) => {
    try {
      const token = (socket.handshake.auth?.token as string | undefined) ?? undefined;
      if (!token) throw unauthorized("Token wajib diisi");
      const p = await verifyTokenAndRevocation(token);
      const u = await prisma.user.findUnique({ where: { id: p.sub }, select: { status: true } });
      if (!u || u.status !== "ACTIVE") throw forbidden("Akun tidak aktif");
      if (!canBypassMaintenance(p.role) && (await getSetting("maintenance.enabled"))) throw new ApiError(503, "MAINTENANCE", await getSetting("maintenance.message"));
      socket.data.user = { id: p.sub, role: p.role, exp: p.exp ?? 0 } satisfies SocketUser;
      next();
    } catch (err) {
      next(new Error(err instanceof ApiError ? err.message : "Autentikasi gagal"));
    }
  });

  io.on("connection", async (rawSocket) => {
    const socket = rawSocket as S;
    const user = socket.data.user;

    // heartbeat presence (TTL di Redis dijaga selama socket hidup)
    const beat = setInterval(() => void presence.refreshSocket(user.id, socket.id).catch(() => undefined), 30_000);


    // ───────── Auth ─────────
    on(socket, "auth:refresh", z.object({ token: z.string().min(20).max(2000) }), { bucket: "auth", max: 10, windowSec: 60 }, async ({ token }) => {
      const p = await verifyTokenAndRevocation(token);
      if (p.sub !== user.id) throw forbidden("Token milik pengguna lain");
      socket.data.user = { id: p.sub, role: p.role, exp: p.exp ?? 0 };
      return { exp: p.exp };
    });

    // ───────── Chat ─────────
    on(
      socket,
      "message:send",
      z.object({
        conversationId: id,
        type: z.enum(["TEXT", "IMAGE", "FILE", "AUDIO"]).default("TEXT"),
        content: z.string().max(4000).nullish(),
        clientId: z.string().min(8).max(64).nullish(), // idempotensi: kirim ulang setelah reconnect tidak menggandakan pesan
        replyToId: id.nullish(),
        attachments: z
          .array(z.object({ key: z.string().min(5).max(200), fileName: z.string().min(1).max(200), mimeType: z.string().min(3).max(100), size: z.number().int().positive(), width: z.number().int().positive().max(20000).optional(), height: z.number().int().positive().max(20000).optional(), durationMs: z.number().int().positive().max(3_600_000).optional() }))
          .max(5)
          .optional(),
      }),
      { bucket: "msg", max: 30, windowSec: 10 },
      async (data, u) => {
        const r = await chat.sendMessage(u.id, data);
        return { message: r.message, duplicate: r.duplicate };
      }
    );

    on(socket, "message:edit", z.object({ messageId: id, content: z.string().min(1).max(4000) }), { bucket: "msg", max: 30, windowSec: 10 }, async ({ messageId, content }, u) => ({
      message: await chat.editMessage(u.id, messageId, content),
    }));

    on(socket, "message:delete", z.object({ messageId: id }), { bucket: "msg", max: 30, windowSec: 10 }, async ({ messageId }, u) => {
      await chat.deleteMessage(u.id, messageId);
    });

    on(socket, "message:reaction", z.object({ messageId: id, emoji: z.string().min(1).max(32) }), { bucket: "react", max: 30, windowSec: 10 }, ({ messageId, emoji }, u) =>
      chat.toggleReaction(u.id, messageId, emoji)
    );

    on(socket, "message:read", z.object({ conversationId: id, upToMessageId: id.nullish() }), { bucket: "read", max: 60, windowSec: 10 }, ({ conversationId, upToMessageId }, u) =>
      chat.markRead(u.id, conversationId, upToMessageId)
    );

    on(socket, "message:delivered", z.object({ messageIds: z.array(id).min(1).max(200) }), { bucket: "read", max: 60, windowSec: 10 }, async ({ messageIds }, u) => ({
      updated: await chat.markDelivered(u.id, messageIds),
    }));

    // Typing: hanya diteruskan bila socket ini memang anggota room (otorisasi = keanggotaan room).
    const typing = (event: "message:typing" | "message:stop-typing") =>
      on(socket, event, z.object({ conversationId: id }), { bucket: "typing", max: 30, windowSec: 10 }, ({ conversationId }, u) => {
        if (!socket.rooms.has(rooms.conversation(conversationId))) throw forbidden("Bukan anggota percakapan ini");
        socket.to(rooms.conversation(conversationId)).emit(event, { conversationId, userId: u.id });
      });
    typing("message:typing");
    typing("message:stop-typing");

    // Join room percakapan secara eksplisit (mis. setelah ditambahkan ke grup saat koneksi berjalan).
    on(socket, "conversation:join", z.object({ conversationId: id }), { bucket: "join", max: 30, windowSec: 10 }, async ({ conversationId }, u) => {
      await chat.requireMember(conversationId, u.id); // 404 bila bukan anggota → tidak bisa join room orang lain
      await socket.join(rooms.conversation(conversationId));
    });

    // ───────── Tracking ─────────
    // Berlangganan pembaruan lokasi sebuah sesi — hanya bila viewer berwenang (pelacak/yang dilacak/viewer/admin).
    on(socket, "tracking:join", z.object({ sessionId: id }), { bucket: "trkjoin", max: 30, windowSec: 10 }, async ({ sessionId }, u) => {
      if (!(await tracking.canJoinTrackingRoom(u, sessionId))) throw forbidden("Tidak punya akses ke sesi ini");
      await socket.join(rooms.tracking(sessionId));
      const s = await tracking.loadViewable(sessionId, u);
      return { session: tracking.presentSession(s) };
    });

    on(socket, "tracking:leave", z.object({ sessionId: id }), {}, async ({ sessionId }) => {
      await socket.leave(rooms.tracking(sessionId));
    });

    // "tracking:start" = persetujuan eksplisit dari orang yang dilacak + mulai berbagi.
    on(socket, "tracking:start", z.object({ sessionId: id }), { bucket: "trkctl", max: 20, windowSec: 60 }, async ({ sessionId }, u) => ({
      session: tracking.presentSession(await tracking.grantConsentAndStart(u.id, sessionId)),
    }));

    on(socket, "tracking:stop", z.object({ sessionId: id }), { bucket: "trkctl", max: 20, windowSec: 60 }, async ({ sessionId }, u) => ({
      session: tracking.presentSession(await tracking.stopSession(u, sessionId)),
    }));

    on(
      socket,
      "tracking:location-update",
      z.object({
        sessionId: id,
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
        accuracyM: z.number().min(0).max(100_000).nullish(),
        speedMps: z.number().min(0).max(300).nullish(),
        headingDeg: z.number().min(0).max(360).nullish(),
        recordedAt: z.coerce.date().optional(),
      }),
      { bucket: "trkloc", max: 20, windowSec: 10 },
      (data, u) => tracking.recordLocation(u.id, data)
    );

    // ───────── Dashboard ─────────
    on(socket, "dashboard:subscribe", z.object({}), { bucket: "dash", max: 10, windowSec: 60 }, async (_d, u) => {
      if (!hasPermission(u.role, "dashboard:view")) throw forbidden("Izin tidak mencukupi");
      await socket.join(rooms.dashboard);
      return { stats: await dashboard.getStats() };
    });
    on(socket, "dashboard:unsubscribe", z.object({}), {}, async () => {
      await socket.leave(rooms.dashboard);
    });

    // ───────── Disconnect ─────────
    socket.on("disconnect", async () => {
      clearInterval(beat);
      try {
        const offline = await presence.removeSocket(user.id, socket.id);
        if (offline) {
          const lastSeenAt = new Date();
          await prisma.user.update({ where: { id: user.id }, data: { lastSeenAt } }).catch(() => undefined);
          await broadcastOffline(user.id, lastSeenAt);
        }
      } catch (err) {
        logger.error({ err }, "disconnect cleanup gagal");
      }
    });

    // ───────── Inisialisasi (async) ─────────
    // PENTING: semua handler event di atas sudah terdaftar secara sinkron, jadi tidak ada event
    // yang hilang walau klien langsung mengirim setelah "connect". Klien sebaiknya menunggu "ready".
    socket.join(rooms.user(user.id)); // room pribadi → notifikasi / sinkron antar perangkat milik user ini saja
    void (async () => {
      try {
        await joinConversationRooms(socket, user.id);
        const firstDevice = await presence.addSocket(user.id, socket.id);
        if (firstDevice) await broadcastOnline(user.id);
        // pesan yang tertunda selama offline → ditandai terkirim sekarang
        void chat.markDelivered(user.id).catch((e) => logger.warn({ err: e?.message }, "markDelivered on connect gagal"));
      } catch (err) {
        logger.error({ err }, "socket init gagal");
      }
      // "ready" = room sudah dimasuki; klien boleh mulai catch-up (GET /conversations/sync)
      socket.emit("ready", { userId: user.id, serverTime: new Date() });
    })();
  });

  // ───────── Namespace publik: tautan berbagi (hanya-baca, tanpa login) ─────────
  const pub_ns = io.of("/public");
  pub_ns.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token as string | undefined;
      if (!token || token.length > 100) throw new Error("Token wajib");
      const n = await hit(`rl:ws:pubconn:${socket.handshake.address}`, 60);
      if (n > 30) throw new Error("Terlalu banyak koneksi");
      const sess = await tracking.resolveShareTokenSession(token);
      socket.data.sessionId = sess.id;
      next();
    } catch {
      next(new Error("Tautan tidak valid atau kedaluwarsa"));
    }
  });
  pub_ns.on("connection", (socket) => {
    // satu-satunya room yang bisa dimasuki: sesi milik token yang divalidasi saat koneksi
    void socket.join(`${rooms.tracking(socket.data.sessionId)}:public`);
  });

  return io;
}

export { forbidden };
