import crypto from "node:crypto";
import type { Request } from "express";
import { Prisma, TrackingEventType, type DeliveryStatus, type TrackingSession } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { redis } from "../../config/redis";
import { hasPermission } from "../../config/rbac";
import { badRequest, conflict, forbidden, notFound, tooMany } from "../../utils/errors";
import { decimate, etaSeconds, evaluateFences, haversineM, validLat, validLng, type FenceState, type LatLng } from "../../utils/geo";
import { logger } from "../../config/logger";
import { randomToken, sha256 } from "../../utils/crypto";
import { miniUserSelect, presentMini } from "../../services/present";
import { emitToUser, getIO, joinUserToRoom, removeUserFromRoom, rooms } from "../../services/io";
import { notify } from "../../services/notify";
import { recordActivity } from "../../services/activity";
import { audit } from "../../services/audit";
import { getSetting } from "../../services/settings";

/**
 * ───── MODEL PRIVASI ─────
 * 1. Sesi dibuat dalam status PENDING_CONSENT. Tidak ada koordinat yang diterima/disimpan.
 * 2. Hanya `trackedUserId` yang bisa menyetujui (ACTIVE) atau menolak (DECLINED).
 * 3. Koordinat hanya diterima dari `trackedUserId` selama status ACTIVE.
 * 4. Dia bisa STOP kapan saja; setelah itu tidak ada lagi koordinat yang diterima.
 * 5. Melihat sesi: pelacak, orang yang di-tracking, viewer yang diundang, admin (izin khusus),
 *    atau pemegang tautan berbagi yang belum kedaluwarsa/dicabut. Selain itu → 404.
 */

export const sessionInclude = {
  trackedUser: { select: miniUserSelect },
  createdBy: { select: miniUserSelect },
  viewers: { select: { userId: true } },
} satisfies Prisma.TrackingSessionInclude;

type SessionFull = Prisma.TrackingSessionGetPayload<{ include: typeof sessionInclude }>;

export interface Viewer {
  id: string;
  role: string;
}

export function canView(s: SessionFull | (TrackingSession & { viewers: { userId: string }[] }), v: Viewer) {
  return (
    s.trackedUserId === v.id ||
    s.createdById === v.id ||
    s.viewers.some((x) => x.userId === v.id) ||
    hasPermission(v.role, "tracking:view_all")
  );
}

export async function loadViewable(sessionId: string, viewer: Viewer) {
  const s = await prisma.trackingSession.findUnique({ where: { id: sessionId }, include: sessionInclude });
  if (!s || !canView(s, viewer)) throw notFound("Sesi tracking tidak ditemukan");
  return s;
}

/** Koordinat terakhir hanya dikirim bila sesi aktif atau baru dihentikan (riwayat) dan consent sudah ada. */
export function presentSession(s: SessionFull, opts: { includeLocation?: boolean } = {}) {
  const hasConsent = !!s.consentAt;
  const showLoc = opts.includeLocation !== false && hasConsent && s.lastLat != null && s.lastLng != null;
  const dest: LatLng | null = s.destLat != null && s.destLng != null ? [s.destLat, s.destLng] : null;
  const remaining = showLoc && dest ? haversineM([s.lastLat!, s.lastLng!], dest) : null;
  return {
    id: s.id,
    title: s.title,
    orderRef: s.orderRef,
    vehicleType: s.vehicleType,
    status: s.status,
    deliveryStatus: s.deliveryStatus,
    trackedUser: presentMini(s.trackedUser),
    createdBy: presentMini(s.createdBy),
    consentAt: s.consentAt,
    destination: dest ? { lat: dest[0], lng: dest[1], radiusM: s.destRadiusM } : null,
    insideGeofence: s.insideGeofence,
    shareActive: !!s.shareTokenHash && !!s.shareExpiresAt && s.shareExpiresAt > new Date(),
    shareExpiresAt: s.shareExpiresAt,
    startedAt: s.startedAt,
    endedAt: s.endedAt,
    createdAt: s.createdAt,
    distanceTravelledM: Math.round(s.distanceMeters),
    lastLocation: showLoc
      ? {
          lat: s.lastLat, lng: s.lastLng, accuracyM: s.lastAccuracyM, speedMps: s.lastSpeedMps,
          recordedAt: s.lastRecordedAt,
          stale: s.status === "ACTIVE" && !!s.lastRecordedAt && Date.now() - s.lastRecordedAt.getTime() > 120_000,
        }
      : null,
    remainingDistanceM: remaining != null ? Math.round(remaining) : null,
    etaSeconds: remaining != null && s.status === "ACTIVE" ? etaSeconds(remaining, s.lastSpeedMps) : null,
  };
}

/** Admin yang melihat lokasi orang lain (bukan pelacak/yang dilacak/viewer) → selalu tercatat di audit log. */
export function auditPrivilegedView(viewer: Viewer, s: SessionFull, req?: Request) {
  const related = s.trackedUserId === viewer.id || s.createdById === viewer.id || s.viewers.some((x) => x.userId === viewer.id);
  if (!related) void audit({ actorId: viewer.id, action: "tracking.admin_view", entity: "TrackingSession", entityId: s.id, req });
}

export async function logEvent(sessionId: string, type: TrackingEventType, message?: string, data?: Prisma.InputJsonValue) {
  return prisma.trackingEvent.create({ data: { sessionId, type, message, data } });
}

/** Siaran status ke room tracking + ke pihak yang berkepentingan. Tanpa koordinat. */
export function broadcastStatus(s: SessionFull, extra: Record<string, unknown> = {}) {
  const payload = { sessionId: s.id, status: s.status, deliveryStatus: s.deliveryStatus, insideGeofence: s.insideGeofence, ...extra };
  getIO()?.to(rooms.tracking(s.id)).emit("tracking:status-changed", payload);
  emitToUser(s.trackedUserId, "tracking:status-changed", payload);
  emitToUser(s.createdById, "tracking:status-changed", payload);
}

// ───────────────────────── Membuat sesi ─────────────────────────

export interface CreateInput {
  title: string;
  orderRef?: string | null;
  vehicleType?: string | null;
  trackedUserId?: string; // default: diri sendiri
  destination?: { lat: number; lng: number; radiusM?: number } | null;
  viewerIds?: string[];
}

export async function createSession(creator: Viewer, input: CreateInput) {
  const trackedUserId = input.trackedUserId ?? creator.id;
  const selfTracking = trackedUserId === creator.id;

  if (!selfTracking) {
    // Melacak orang lain hanya untuk staf berizin DAN tetap menunggu consent orang itu.
    if (!hasPermission(creator.role, "tracking:create_for_others")) throw forbidden("Kamu tidak boleh membuat sesi tracking untuk pengguna lain");
    const target = await prisma.user.findFirst({ where: { id: trackedUserId, status: "ACTIVE" }, select: { id: true } });
    const blocked = await prisma.userBlock.findFirst({
      where: { OR: [{ blockerId: trackedUserId, blockedId: creator.id }, { blockerId: creator.id, blockedId: trackedUserId }] },
    });
    if (!target || blocked) throw notFound("Pengguna tidak ditemukan");
  }

  const viewerIds = [...new Set(input.viewerIds ?? [])].filter((v) => v !== creator.id && v !== trackedUserId).slice(0, 20);
  const viewers = viewerIds.length
    ? await prisma.user.findMany({ where: { id: { in: viewerIds }, status: "ACTIVE" }, select: { id: true } })
    : [];

  const s = await prisma.trackingSession.create({
    data: {
      title: input.title,
      orderRef: input.orderRef ?? null,
      vehicleType: input.vehicleType ?? null,
      trackedUserId,
      createdById: creator.id,
      destLat: input.destination?.lat,
      destLng: input.destination?.lng,
      destRadiusM: input.destination?.radiusM ?? 100,
      viewers: { create: viewers.map((v) => ({ userId: v.id })) },
      events: { create: { type: "CREATED", message: selfTracking ? "Sesi dibuat" : "Sesi dibuat, menunggu persetujuan" } },
    },
    include: sessionInclude,
  });

  if (!selfTracking) {
    void notify({
      userId: trackedUserId,
      type: "TRACKING_UPDATE",
      title: "Permintaan berbagi lokasi",
      body: `${presentMini(s.createdBy)?.displayName} meminta kamu membagikan lokasi untuk "${s.title}". Kamu bisa menolak atau menghentikannya kapan saja.`,
      data: { sessionId: s.id, action: "consent_required" },
    });
    emitToUser(trackedUserId, "tracking:consent-requested", { sessionId: s.id, title: s.title, requestedBy: presentMini(s.createdBy) });
  }
  for (const v of viewers) {
    void notify({ userId: v.id, type: "TRACKING_UPDATE", title: "Kamu diundang melihat tracking", body: s.title, data: { sessionId: s.id } });
  }
  return s;
}

// ───────────────────────── Siklus hidup (consent → start → stop) ─────────────────────────

async function mustBeTracked(sessionId: string, userId: string) {
  const s = await prisma.trackingSession.findUnique({ where: { id: sessionId }, include: sessionInclude });
  // bukan orang yang dilacak → 404, bukan 403 (tidak membocorkan keberadaan sesi)
  if (!s || s.trackedUserId !== userId) throw notFound("Sesi tracking tidak ditemukan");
  return s;
}

/** Orang yang dilacak menyetujui (explicit consent) dan memulai berbagi lokasi. */
export async function grantConsentAndStart(userId: string, sessionId: string) {
  const s = await mustBeTracked(sessionId, userId);
  if (s.status === "ACTIVE") return s;
  if (!["PENDING_CONSENT", "STOPPED"].includes(s.status)) throw conflict("Sesi ini sudah selesai");

  const now = new Date();
  const updated = await prisma.trackingSession.update({
    where: { id: sessionId },
    data: { status: "ACTIVE", consentAt: s.consentAt ?? now, startedAt: s.startedAt ?? now, endedAt: null },
    include: sessionInclude,
  });
  await logEvent(sessionId, s.consentAt ? "STARTED" : "CONSENT_GRANTED", s.consentAt ? "Berbagi lokasi dilanjutkan" : "Persetujuan diberikan, berbagi lokasi dimulai");
  broadcastStatus(updated);
  void notify({ userId: updated.createdById === userId ? updated.trackedUserId : updated.createdById, type: "TRACKING_UPDATE", title: "Tracking dimulai", body: updated.title, data: { sessionId } });
  void recordActivity({ type: "TRACKING", message: `Tracking "${updated.title}" dimulai`, actorId: userId, recipientId: updated.createdById, data: { sessionId } });
  void emitDashboardTracking();
  return updated;
}

export async function declineConsent(userId: string, sessionId: string) {
  const s = await mustBeTracked(sessionId, userId);
  if (s.status !== "PENDING_CONSENT") throw conflict("Sesi sudah diproses");
  const updated = await prisma.trackingSession.update({ where: { id: sessionId }, data: { status: "DECLINED", endedAt: new Date() }, include: sessionInclude });
  await logEvent(sessionId, "CONSENT_DECLINED", "Permintaan ditolak");
  broadcastStatus(updated);
  void notify({ userId: updated.createdById, type: "TRACKING_UPDATE", title: "Permintaan tracking ditolak", body: updated.title, data: { sessionId } });
  return updated;
}

/** Berhenti berbagi — selalu boleh bagi orang yang dilacak. Pelacak juga boleh mengakhiri sesinya. */
export async function stopSession(viewer: Viewer, sessionId: string, reason: "manual" | "auto" = "manual") {
  const s = await loadViewable(sessionId, viewer);
  const isTracked = s.trackedUserId === viewer.id;
  const isOwner = s.createdById === viewer.id;
  if (!isTracked && !isOwner && !hasPermission(viewer.role, "tracking:view_all")) throw forbidden("Kamu tidak bisa menghentikan sesi ini");
  if (!["ACTIVE", "PENDING_CONSENT"].includes(s.status)) return s;

  const updated = await prisma.trackingSession.update({
    where: { id: sessionId },
    data: { status: "STOPPED", endedAt: new Date(), shareTokenHash: null, shareExpiresAt: null },
    include: sessionInclude,
  });
  await logEvent(sessionId, reason === "auto" ? "AUTO_STOPPED" : "STOPPED", reason === "auto" ? "Dihentikan otomatis (tidak ada pembaruan)" : "Berbagi lokasi dihentikan");
  broadcastStatus(updated);
  getIO()?.to(rooms.tracking(sessionId)).emit("tracking:stopped", { sessionId });
  // tautan berbagi dimatikan saat berhenti → putuskan pemegang tautan yang masih terhubung
  getIO()?.of("/public").in(publicRoom(sessionId)).disconnectSockets(true);
  await redis.del(lastSeqKey(sessionId)).catch(() => undefined);
  void emitDashboardTracking();
  return updated;
}

export async function updateDeliveryStatus(viewer: Viewer, sessionId: string, status: DeliveryStatus) {
  const s = await loadViewable(sessionId, viewer);
  // yang boleh mengubah status pengiriman: pelacak (pembuat), orang yang dilacak (kurir), admin
  if (s.createdById !== viewer.id && s.trackedUserId !== viewer.id && !hasPermission(viewer.role, "tracking:view_all")) throw forbidden();
  const terminal = ["DELIVERED", "FAILED"].includes(status);
  const updated = await prisma.trackingSession.update({
    where: { id: sessionId },
    data: { deliveryStatus: status, ...(terminal && s.status === "ACTIVE" ? { status: "COMPLETED", endedAt: new Date() } : {}) },
    include: sessionInclude,
  });
  await logEvent(sessionId, "STATUS_CHANGED", `Status pengiriman: ${status}`, { status });
  broadcastStatus(updated);
  const notifyId = viewer.id === s.createdById ? s.trackedUserId : s.createdById;
  void notify({ userId: notifyId, type: "DELIVERY_UPDATE", title: `Status pengiriman: ${status.replace(/_/g, " ").toLowerCase()}`, body: s.title, data: { sessionId, status } });
  void recordActivity({ type: "DELIVERY", message: `Pengiriman "${s.title}": ${status}`, actorId: viewer.id, recipientId: s.createdById, data: { sessionId, status } });
  if (terminal) void emitDashboardTracking();
  return updated;
}

// ───────────────────────── Menerima lokasi ─────────────────────────

const lastSeqKey = (id: string) => `trk:last:${id}`;

export interface LocationInput {
  sessionId: string;
  lat: number;
  lng: number;
  accuracyM?: number | null;
  speedMps?: number | null;
  headingDeg?: number | null;
  recordedAt?: Date;
}

/**
 * Validasi di BACKEND (bukan hanya klien):
 *  - pengirim = orang yang dilacak, sesi ACTIVE dan consent tercatat
 *  - rate limit per sesi (maks 1 update/detik)
 *  - timestamp tidak boleh di masa depan / terlalu lama; update lebih lama dari yang terakhir diabaikan (idempoten)
 *  - lompatan mustahil (>~200 m/s) ditolak
 */
export async function recordLocation(userId: string, input: LocationInput) {
  const s = await prisma.trackingSession.findUnique({ where: { id: input.sessionId }, include: sessionInclude });
  if (!s || s.trackedUserId !== userId) throw notFound("Sesi tracking tidak ditemukan");
  if (s.status !== "ACTIVE" || !s.consentAt) throw forbidden("Berbagi lokasi tidak aktif untuk sesi ini");

  const gate = await redis.set(`trk:rl:${s.id}`, "1", "PX", 900, "NX");
  if (gate !== "OK") throw tooMany("Update lokasi terlalu sering");

  const now = Date.now();
  const at = input.recordedAt ?? new Date(now);
  if (at.getTime() > now + 30_000) throw badRequest("Timestamp lokasi di masa depan");
  if (at.getTime() < now - 10 * 60_000) throw badRequest("Timestamp lokasi terlalu lama");
  if (s.lastRecordedAt && at <= s.lastRecordedAt) return { accepted: false as const, reason: "stale" };

  const point: LatLng = [input.lat, input.lng];
  let segment = 0;
  if (s.lastLat != null && s.lastLng != null && s.lastRecordedAt) {
    segment = haversineM([s.lastLat, s.lastLng], point);
    const dt = Math.max(1, (at.getTime() - s.lastRecordedAt.getTime()) / 1000);
    if (segment / dt > 200) throw badRequest("Lompatan lokasi tidak masuk akal");
  }

  // geofence tujuan
  let inside = s.insideGeofence;
  let geofenceEvent: "enter" | "exit" | null = null;
  if (s.destLat != null && s.destLng != null) {
    const d = haversineM(point, [s.destLat, s.destLng]);
    inside = d <= s.destRadiusM;
    if (inside && !s.insideGeofence) geofenceEvent = "enter";
    else if (!inside && s.insideGeofence) geofenceEvent = "exit";
  }

  const [, updated] = await prisma.$transaction([
    prisma.trackingLocation.create({
      data: { sessionId: s.id, lat: input.lat, lng: input.lng, accuracyM: input.accuracyM, speedMps: input.speedMps, headingDeg: input.headingDeg, recordedAt: at },
    }),
    prisma.trackingSession.update({
      where: { id: s.id },
      data: {
        lastLat: input.lat, lastLng: input.lng, lastAccuracyM: input.accuracyM, lastSpeedMps: input.speedMps, lastRecordedAt: at,
        distanceMeters: { increment: segment },
        insideGeofence: inside,
        ...(geofenceEvent === "enter" && s.deliveryStatus !== "DELIVERED" ? { deliveryStatus: "ARRIVED" as const } : {}),
      },
      include: sessionInclude,
    }),
  ]);

  const remaining = s.destLat != null && s.destLng != null ? haversineM(point, [s.destLat, s.destLng]) : null;
  // payload koordinat hanya masuk ke room tracking yang keanggotaannya sudah diotorisasi
  getIO()?.to(rooms.tracking(s.id)).emit("tracking:location-changed", {
    sessionId: s.id,
    lat: input.lat,
    lng: input.lng,
    accuracyM: input.accuracyM ?? null,
    speedMps: input.speedMps ?? null,
    headingDeg: input.headingDeg ?? null,
    recordedAt: at,
    remainingDistanceM: remaining != null ? Math.round(remaining) : null,
    etaSeconds: remaining != null ? etaSeconds(remaining, input.speedMps) : null,
    distanceTravelledM: Math.round(updated.distanceMeters),
  });

  // pemegang tautan publik hanya mendapat posisi + waktu: tanpa akurasi, kecepatan, jarak, atau identitas
  if (updated.shareTokenHash && updated.shareExpiresAt && updated.shareExpiresAt > new Date()) {
    getIO()?.of("/public").to(publicRoom(s.id)).emit("tracking:location-changed", { lat: input.lat, lng: input.lng, recordedAt: at });
  }

  if (geofenceEvent) {
    await logEvent(s.id, geofenceEvent === "enter" ? "GEOFENCE_ENTER" : "GEOFENCE_EXIT", geofenceEvent === "enter" ? "Tiba di area tujuan" : "Meninggalkan area tujuan");
    broadcastStatus(updated, { geofence: geofenceEvent });
    if (geofenceEvent === "enter") {
      void notify({ userId: s.createdById, type: "TRACKING_UPDATE", title: "Sudah dekat tujuan", body: s.title, data: { sessionId: s.id, geofence: "enter" } });
      void recordActivity({ type: "TRACKING", message: `"${s.title}" tiba di area tujuan`, actorId: userId, recipientId: s.createdById, data: { sessionId: s.id } });
    }
  }
  // Geofence tambahan: dijalankan SETELAH titik tersimpan; kegagalannya tidak boleh menggagalkan penerimaan lokasi.
  await processGeofences(s, point).catch((err) => logger.warn({ err: (err as Error).message, sessionId: s.id }, "evaluasi geofence gagal"));
  return { accepted: true as const };
}

// ───────────────────────── Geofence tambahan & fleet ─────────────────────────

const MAX_FENCES = 10;
const fenceKey = (sessionId: string) => `trk:fences:${sessionId}`;

interface CachedFence extends FenceState {
  name: string;
  notifyOnEnter: boolean;
  notifyOnExit: boolean;
}

/** Cache Redis 10 menit; dihapus saat geofence diubah atau status `inside` berpindah. */
async function loadFences(sessionId: string): Promise<CachedFence[]> {
  const hit = await redis.get(fenceKey(sessionId));
  if (hit) return JSON.parse(hit) as CachedFence[];
  const rows = await prisma.trackingGeofence.findMany({
    where: { sessionId },
    select: { id: true, name: true, lat: true, lng: true, radiusM: true, notifyOnEnter: true, notifyOnExit: true, inside: true },
  });
  await redis.set(fenceKey(sessionId), JSON.stringify(rows), "EX", 600);
  return rows;
}

async function processGeofences(s: { id: string; title: string; createdById: string; trackedUserId: string }, point: LatLng) {
  const fences = await loadFences(s.id);
  if (fences.length === 0) return;
  const results = evaluateFences(point, fences);
  const changed = results.filter((r) => r.transition);
  if (changed.length === 0) return;

  await prisma.$transaction(changed.map((r) => prisma.trackingGeofence.update({ where: { id: r.id }, data: { inside: r.inside } })));
  await redis.del(fenceKey(s.id)); // state berubah → muat ulang pada update berikutnya

  for (const r of changed) {
    const f = fences.find((x) => x.id === r.id)!;
    const enter = r.transition === "enter";
    await logEvent(s.id, enter ? "GEOFENCE_ENTER" : "GEOFENCE_EXIT", `${enter ? "Masuk" : "Keluar"} area "${f.name}"`, { fenceId: f.id });
    getIO()?.to(rooms.tracking(s.id)).emit("tracking:geofence", { sessionId: s.id, fenceId: f.id, name: f.name, transition: r.transition });
    if ((enter && f.notifyOnEnter) || (!enter && f.notifyOnExit)) {
      void notify({
        userId: s.createdById,
        type: "TRACKING_UPDATE",
        title: `${enter ? "Masuk" : "Keluar"} area "${f.name}"`,
        body: s.title,
        data: { sessionId: s.id, fenceId: f.id, transition: r.transition },
      });
    }
  }
}

export interface FenceInput {
  name: string;
  lat: number;
  lng: number;
  radiusM: number;
  notifyOnEnter?: boolean;
  notifyOnExit?: boolean;
}

/** Hanya pembuat sesi (atau admin dengan tracking:view_all) yang mengelola geofence; yang dilacak hanya boleh MELIHATNYA. */
async function loadManageableSession(viewer: Viewer, sessionId: string) {
  const s = await loadViewable(sessionId, viewer);
  if (s.createdById !== viewer.id && !hasPermission(viewer.role, "tracking:view_all")) throw forbidden("Hanya pembuat sesi yang bisa mengelola geofence");
  return s;
}

export async function createGeofence(viewer: Viewer, sessionId: string, input: FenceInput) {
  const s = await loadManageableSession(viewer, sessionId);
  if (!["PENDING_CONSENT", "ACTIVE"].includes(s.status)) throw conflict("Sesi sudah berakhir");
  if (!validLat(input.lat) || !validLng(input.lng)) throw badRequest("Koordinat tidak valid");
  if ((await prisma.trackingGeofence.count({ where: { sessionId } })) >= MAX_FENCES) throw badRequest(`Maksimal ${MAX_FENCES} geofence per sesi`);
  const f = await prisma.trackingGeofence.create({
    data: { sessionId, name: input.name, lat: input.lat, lng: input.lng, radiusM: input.radiusM, notifyOnEnter: input.notifyOnEnter ?? true, notifyOnExit: input.notifyOnExit ?? false },
  });
  await redis.del(fenceKey(sessionId));
  return f;
}

export async function listGeofences(viewer: Viewer, sessionId: string) {
  await loadViewable(sessionId, viewer); // yang dilacak pun boleh melihat apa saja yang dipantau (transparansi)
  return prisma.trackingGeofence.findMany({ where: { sessionId }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, lat: true, lng: true, radiusM: true, notifyOnEnter: true, notifyOnExit: true, inside: true } });
}

export async function deleteGeofence(viewer: Viewer, sessionId: string, fenceId: string) {
  await loadManageableSession(viewer, sessionId);
  const r = await prisma.trackingGeofence.deleteMany({ where: { id: fenceId, sessionId } });
  if (r.count === 0) throw notFound("Geofence tidak ditemukan");
  await redis.del(fenceKey(sessionId));
}

/**
 * Peta armada: posisi terakhir semua sesi AKTIF yang boleh dilihat viewer, dalam satu panggilan.
 * Hanya sesi dengan consent. Admin (tracking:view_all) yang melihat sesi orang lain dicatat di audit log
 * sebagai SATU entri per panggilan (bukan per sesi) agar log tidak banjir.
 */
export async function getFleet(viewer: Viewer, req?: Request) {
  const all = hasPermission(viewer.role, "tracking:view_all");
  const mine: Prisma.TrackingSessionWhereInput = { OR: [{ trackedUserId: viewer.id }, { createdById: viewer.id }, { viewers: { some: { userId: viewer.id } } }] };
  const rows = await prisma.trackingSession.findMany({
    where: { status: "ACTIVE", consentAt: { not: null }, ...(all ? {} : mine) },
    include: sessionInclude,
    orderBy: [{ lastRecordedAt: { sort: "desc", nulls: "last" } }],
    take: 200,
  });
  const foreign = rows.filter((r) => !(r.trackedUserId === viewer.id || r.createdById === viewer.id || r.viewers.some((v) => v.userId === viewer.id)));
  if (all && foreign.length > 0) {
    void audit({ actorId: viewer.id, action: "tracking.admin_fleet_view", entity: "TrackingSession", metadata: { sessions: foreign.length }, req });
  }
  const sessions = rows.map((r) => presentSession(r));
  return {
    summary: {
      active: sessions.length,
      moving: sessions.filter((x) => (x.lastLocation?.speedMps ?? 0) > 1).length,
      stale: sessions.filter((x) => x.lastLocation?.stale).length,
      arrived: sessions.filter((x) => x.insideGeofence).length,
    },
    sessions,
  };
}

// ───────────────────────── Riwayat, timeline, daftar ─────────────────────────

export async function getHistory(viewer: Viewer, sessionId: string, opts: { limit: number; since?: Date }) {
  const s = await loadViewable(sessionId, viewer);
  if (!s.consentAt) return { points: [] as { lat: number; lng: number; accuracyM: number | null; speedMps: number | null; recordedAt: Date }[] };
  const rows = await prisma.trackingLocation.findMany({
    where: { sessionId, ...(opts.since ? { recordedAt: { gt: opts.since } } : {}) },
    orderBy: { recordedAt: "desc" },
    take: opts.limit,
    select: { lat: true, lng: true, accuracyM: true, speedMps: true, recordedAt: true },
  });
  const ordered = rows.reverse();
  // polyline rute disederhanakan supaya ringan dirender
  const route = decimate(ordered.map((r) => [r.lat, r.lng] as LatLng), 10);
  return { points: ordered, route };
}

export async function getTimeline(viewer: Viewer, sessionId: string, limit = 100) {
  await loadViewable(sessionId, viewer);
  return prisma.trackingEvent.findMany({
    where: { sessionId },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { id: true, type: true, message: true, data: true, createdAt: true },
  });
}

export async function listSessions(
  viewer: Viewer,
  opts: { status?: string; role?: "tracked" | "owner" | "viewer" | "all"; q?: string; page: number; pageSize: number; sort: "recent" | "title" }
) {
  const base: Prisma.TrackingSessionWhereInput[] = [];
  const mine: Prisma.TrackingSessionWhereInput =
    opts.role === "tracked" ? { trackedUserId: viewer.id }
    : opts.role === "owner" ? { createdById: viewer.id }
    : opts.role === "viewer" ? { viewers: { some: { userId: viewer.id } } }
    : { OR: [{ trackedUserId: viewer.id }, { createdById: viewer.id }, { viewers: { some: { userId: viewer.id } } }] };
  // admin dengan izin boleh melihat semua bila meminta "all"; selain itu terbatas pada miliknya
  base.push(opts.role === "all" && hasPermission(viewer.role, "tracking:view_all") ? {} : mine);
  if (opts.status) base.push({ status: opts.status as TrackingSession["status"] });
  if (opts.q) base.push({ OR: [{ title: { contains: opts.q, mode: "insensitive" } }, { orderRef: { contains: opts.q, mode: "insensitive" } }] });

  const where: Prisma.TrackingSessionWhereInput = { AND: base };
  const [total, rows] = await prisma.$transaction([
    prisma.trackingSession.count({ where }),
    prisma.trackingSession.findMany({
      where,
      include: sessionInclude,
      orderBy: opts.sort === "title" ? { title: "asc" } : { createdAt: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
  ]);
  return { total, items: rows.map((r) => presentSession(r)) };
}

// ───────────────────────── Viewer & tautan berbagi ─────────────────────────

export async function addViewers(viewer: Viewer, sessionId: string, userIds: string[]) {
  const s = await loadViewable(sessionId, viewer);
  if (s.createdById !== viewer.id && s.trackedUserId !== viewer.id) throw forbidden("Hanya pembuat atau orang yang dilacak yang bisa mengundang");
  const users = await prisma.user.findMany({ where: { id: { in: userIds }, status: "ACTIVE" }, select: { id: true } });
  await prisma.trackingViewer.createMany({ data: users.map((u) => ({ sessionId, userId: u.id })), skipDuplicates: true });
  for (const u of users) void notify({ userId: u.id, type: "TRACKING_UPDATE", title: "Kamu diundang melihat tracking", body: s.title, data: { sessionId } });
  return users.length;
}

export async function removeViewer(viewer: Viewer, sessionId: string, userId: string) {
  const s = await loadViewable(sessionId, viewer);
  if (s.createdById !== viewer.id && s.trackedUserId !== viewer.id && userId !== viewer.id) throw forbidden();
  await prisma.trackingViewer.deleteMany({ where: { sessionId, userId } });
  removeUserFromRoom(userId, rooms.tracking(sessionId));
}

/**
 * Tautan berbagi dibuat HANYA oleh orang yang dilacak (pemilik data lokasinya), berlaku terbatas,
 * dan bisa dicabut. Hanya hash token yang disimpan di database.
 */
export async function createShareLink(userId: string, sessionId: string, ttlMinutes: number) {
  const s = await mustBeTracked(sessionId, userId);
  if (s.status !== "ACTIVE") throw conflict("Tautan hanya bisa dibuat saat sesi aktif");
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + ttlMinutes * 60_000);
  await prisma.trackingSession.update({ where: { id: sessionId }, data: { shareTokenHash: sha256(token), shareExpiresAt: expiresAt } });
  await logEvent(sessionId, "SHARE_LINK_CREATED", `Tautan berbagi dibuat (${ttlMinutes} menit)`);
  await audit({ actorId: userId, action: "tracking.share_link_create", entity: "TrackingSession", entityId: sessionId });
  return { token, expiresAt };
}

export async function revokeShareLink(userId: string, sessionId: string) {
  await mustBeTracked(sessionId, userId);
  await prisma.trackingSession.update({ where: { id: sessionId }, data: { shareTokenHash: null, shareExpiresAt: null } });
  await logEvent(sessionId, "SHARE_LINK_REVOKED", "Tautan berbagi dicabut");
  // putuskan siapa pun yang sedang memakai tautan
  getIO()?.of("/public").in(publicRoom(sessionId)).disconnectSockets(true);
}

export const publicRoom = (sessionId: string) => `${rooms.tracking(sessionId)}:public`;

/** Untuk handshake namespace publik: token → id sesi (valid, belum kedaluwarsa). */
export async function resolveShareTokenSession(token: string) {
  const s = await prisma.trackingSession.findUnique({ where: { shareTokenHash: sha256(token) }, select: { id: true, shareExpiresAt: true } });
  if (!s || !s.shareExpiresAt || s.shareExpiresAt < new Date()) throw notFound("Tautan tidak valid atau kedaluwarsa");
  return s;
}

/** Tampilan publik terbatas lewat tautan: posisi + status saja, tanpa identitas, riwayat, atau data lain. */
export async function resolveShareToken(token: string) {
  const s = await prisma.trackingSession.findUnique({ where: { shareTokenHash: sha256(token) }, include: sessionInclude });
  if (!s || !s.shareExpiresAt || s.shareExpiresAt < new Date()) throw notFound("Tautan tidak valid atau kedaluwarsa");
  const active = s.status === "ACTIVE";
  return {
    title: s.title,
    status: s.status,
    deliveryStatus: s.deliveryStatus,
    destination: s.destLat != null && s.destLng != null ? { lat: s.destLat, lng: s.destLng } : null,
    lastLocation: active && s.lastLat != null && s.lastLng != null
      ? { lat: s.lastLat, lng: s.lastLng, recordedAt: s.lastRecordedAt }
      : null,
    expiresAt: s.shareExpiresAt,
  };
}

/** Pemeriksaan otorisasi untuk join room socket. Mengembalikan true bila boleh. */
export async function canJoinTrackingRoom(viewer: Viewer, sessionId: string): Promise<boolean> {
  const s = await prisma.trackingSession.findUnique({
    where: { id: sessionId },
    select: { id: true, trackedUserId: true, createdById: true, viewers: { select: { userId: true } } },
  });
  if (!s) return false;
  return canView(s as never, viewer);
}

// ───────────────────────── Housekeeping ─────────────────────────

/** Sesi ACTIVE tanpa update lebih lama dari `tracking.auto_stop_minutes` (default 15) dihentikan otomatis. */
export async function autoStopStale() {
  const minutes = await getSetting("tracking.auto_stop_minutes");
  const cutoff = new Date(Date.now() - minutes * 60_000);
  const stale = await prisma.trackingSession.findMany({
    where: { status: "ACTIVE", OR: [{ lastRecordedAt: { lt: cutoff } }, { lastRecordedAt: null, startedAt: { lt: cutoff } }] },
    select: { id: true, trackedUserId: true, createdById: true, title: true },
    take: 200,
  });
  for (const s of stale) {
    await stopSession({ id: s.trackedUserId, role: "USER" }, s.id, "auto").catch(() => undefined);
    void notify({ userId: s.trackedUserId, type: "TRACKING_UPDATE", title: "Berbagi lokasi dihentikan otomatis", body: `"${s.title}" tidak menerima pembaruan lokasi`, data: { sessionId: s.id } });
  }
  return stale.length;
}

export async function emitDashboardTracking() {
  const [active, deliveries] = await Promise.all([
    prisma.trackingSession.count({ where: { status: "ACTIVE" } }),
    prisma.trackingSession.count({ where: { status: "ACTIVE", deliveryStatus: { in: ["PICKED_UP", "ON_THE_WAY"] } } }),
  ]);
  getIO()?.to(rooms.dashboard).emit("dashboard:update", { kind: "tracking", activeTracking: active, activeDeliveries: deliveries });
}

export { crypto, joinUserToRoom };
