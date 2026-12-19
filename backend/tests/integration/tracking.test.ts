import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { redis } from "../../src/config/redis";
import { prisma } from "../../src/config/prisma";
import { auth, connect, emitAck, ensureRoles, expectNoEvent, makeUser, startServer, waitFor, type TestServer, type TestUser } from "./helpers";

const run = process.env.RUN_INTEGRATION ? describe : describe.skip;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

run("tracking: consent & privasi (integrasi)", () => {
  let server: TestServer;
  let staff: TestUser, courier: TestUser, outsider: TestUser, admin: TestUser;
  let sessionId: string;

  beforeAll(async () => {
    await ensureRoles();
    server = await startServer();
    staff = await makeUser(server, "STAFF");
    courier = await makeUser(server);
    outsider = await makeUser(server);
    admin = await makeUser(server, "ADMIN");
    const r = await request(server.url).post("/api/v1/tracking").set(auth(staff)).send({
      title: "Uji kirim", trackedUserId: courier.id, destination: { lat: -6.3, lng: 106.9, radiusM: 150 },
    });
    expect(r.status).toBe(201);
    sessionId = r.body.data.id;
  });
  afterAll(async () => { await server.close(); await prisma.$disconnect(); redis.disconnect(); });

  const send = (u: TestUser, lat: number, lng: number, extra: object = {}) =>
    request(server.url).post(`/api/v1/tracking/${sessionId}/locations`).set(auth(u)).send({ lat, lng, ...extra });

  it("user biasa tidak boleh membuat sesi untuk orang lain", async () => {
    const r = await request(server.url).post("/api/v1/tracking").set(auth(outsider)).send({ title: "x", trackedUserId: courier.id });
    expect(r.status).toBe(403);
  });

  it("sebelum consent: status PENDING_CONSENT dan TIDAK ada koordinat yang diterima", async () => {
    const s = await request(server.url).get(`/api/v1/tracking/${sessionId}`).set(auth(staff));
    expect(s.body.data.status).toBe("PENDING_CONSENT");
    expect(s.body.data.lastLocation).toBeNull();
    const r = await send(courier, -6.25, 106.8);
    expect(r.status).toBe(403);
    expect(await prisma.trackingLocation.count({ where: { sessionId } })).toBe(0);
  });

  it("pembuat sesi TIDAK bisa menyetujui atas nama kurir", async () => {
    const r = await request(server.url).post(`/api/v1/tracking/${sessionId}/consent`).set(auth(staff));
    expect(r.status).toBe(404);
  });

  it("pihak luar tidak bisa melihat sesi, riwayat, atau join room (404/ditolak)", async () => {
    expect((await request(server.url).get(`/api/v1/tracking/${sessionId}`).set(auth(outsider))).status).toBe(404);
    expect((await request(server.url).get(`/api/v1/tracking/${sessionId}/history`).set(auth(outsider))).status).toBe(404);
    const so = await connect(server, outsider.token);
    try {
      const join = await emitAck(so, "tracking:join", { sessionId });
      expect(join.ok).toBe(false);
    } finally { so.close(); }
  });

  it("setelah consent: hanya kurir yang bisa mengirim lokasi, viewer berwenang menerimanya, pihak luar tidak", async () => {
    const sc = await connect(server, courier.token);
    const ss = await connect(server, staff.token);
    const so = await connect(server, outsider.token);
    try {
      const started = await emitAck(sc, "tracking:start", { sessionId });
      expect(started.ok).toBe(true);
      expect(started.data.session.status).toBe("ACTIVE");

      expect((await emitAck(ss, "tracking:join", { sessionId })).ok).toBe(true);
      await emitAck(so, "tracking:join", { sessionId });

      // staf (pembuat) bukan yang dilacak → tidak boleh mengirim lokasi
      expect((await send(staff, -6.3, 106.8)).status).toBe(404);

      const got = waitFor(ss, "tracking:location-changed");
      const leak = expectNoEvent(so, "tracking:location-changed", 700);
      // titik pertama dicatat 9 menit lalu → titik berikutnya (tujuan, ±11 km) menghasilkan kecepatan wajar (~20 m/s)
      const first = new Date(Date.now() - 9 * 60_000).toISOString();
      const ack = await emitAck(sc, "tracking:location-update", { sessionId, lat: -6.25, lng: 106.81, accuracyM: 8, speedMps: 9, recordedAt: first });
      expect(ack).toMatchObject({ ok: true });
      const loc = await got;
      expect(loc).toMatchObject({ sessionId, lat: -6.25, lng: 106.81 });
      expect(typeof loc.etaSeconds).toBe("number");
      await leak;
    } finally { [sc, ss, so].forEach((s) => s.close()); }
  });

  it("validasi backend: koordinat tidak valid, timestamp masa depan, lompatan mustahil, dan update basi ditolak", async () => {
    await sleep(1000); // lewati rate-limit per sesi
    expect((await send(courier, 95, 106.8)).status).toBe(400);
    await sleep(1000);
    expect((await send(courier, -6.25, 106.8, { recordedAt: new Date(Date.now() + 3_600_000).toISOString() })).status).toBe(400);
    await sleep(1000);
    expect((await send(courier, 40, -70)).status).toBe(400); // lompat ~ belasan ribu km dalam detik
    await sleep(1000);
    const stale = await send(courier, -6.2501, 106.81, { recordedAt: new Date(Date.now() - 9.5 * 60_000).toISOString() }); // lebih lama dari titik terakhir
    expect(stale.body.data).toMatchObject({ accepted: false });
  });

  it("geofence: tiba di tujuan → status ARRIVED + event timeline", async () => {
    await sleep(1000);
    const r = await send(courier, -6.3, 106.9); // tepat di tujuan
    expect(r.status).toBe(200);
    const s = await request(server.url).get(`/api/v1/tracking/${sessionId}`).set(auth(staff));
    expect(s.body.data.insideGeofence).toBe(true);
    expect(s.body.data.deliveryStatus).toBe("ARRIVED");
    const tl = await request(server.url).get(`/api/v1/tracking/${sessionId}/timeline`).set(auth(staff));
    expect(tl.body.data.some((e: any) => e.type === "GEOFENCE_ENTER")).toBe(true);
  });

  it("tautan berbagi: hanya kurir yang bisa membuatnya; tampilan publik minimal; dicabut → tidak valid", async () => {
    expect((await request(server.url).post(`/api/v1/tracking/${sessionId}/share-link`).set(auth(staff)).send({})).status).toBe(404);
    const link = await request(server.url).post(`/api/v1/tracking/${sessionId}/share-link`).set(auth(courier)).send({ ttlMinutes: 30 });
    expect(link.status).toBe(201);
    const token = link.body.data.url.split("/track/")[1];
    const pub = await request(server.url).get(`/api/v1/tracking/share/${token}`);
    expect(pub.status).toBe(200);
    const body = JSON.stringify(pub.body);
    expect(body).not.toMatch(/trackedUser|createdBy|accuracy|speed|email|username/i);
    expect((await request(server.url).delete(`/api/v1/tracking/${sessionId}/share-link`).set(auth(courier))).status).toBe(204);
    expect((await request(server.url).get(`/api/v1/tracking/share/${token}`)).status).toBe(404);
  });

  it("kurir bisa berhenti berbagi kapan saja → lokasi baru tidak lagi diterima", async () => {
    const stop = await request(server.url).post(`/api/v1/tracking/${sessionId}/stop`).set(auth(courier));
    expect(stop.status).toBe(200);
    expect(stop.body.data.status).toBe("STOPPED");
    await sleep(1000);
    const before = await prisma.trackingLocation.count({ where: { sessionId } });
    expect((await send(courier, -6.21, 106.84)).status).toBe(403);
    expect(await prisma.trackingLocation.count({ where: { sessionId } })).toBe(before);
  });

  it("menolak permintaan consent: status DECLINED dan tidak ada lokasi", async () => {
    const r = await request(server.url).post("/api/v1/tracking").set(auth(staff)).send({ title: "Akan ditolak", trackedUserId: courier.id });
    const id = r.body.data.id;
    const d = await request(server.url).post(`/api/v1/tracking/${id}/decline`).set(auth(courier));
    expect(d.body.data.status).toBe("DECLINED");
    const c = await request(server.url).post(`/api/v1/tracking/${id}/consent`).set(auth(courier));
    expect(c.status).toBe(409);
  });

  it("admin dengan izin boleh melihat semua sesi dan akses itu TERCATAT di audit log; user biasa tidak", async () => {
    expect((await request(server.url).get(`/api/v1/tracking/${sessionId}`).set(auth(admin))).status).toBe(200);
    expect(await prisma.auditLog.count({ where: { action: "tracking.admin_view", entityId: sessionId, actorId: admin.id } })).toBeGreaterThan(0);
    expect((await request(server.url).get("/api/v1/admin/tracking").set(auth(outsider))).status).toBe(403);
  });
});
