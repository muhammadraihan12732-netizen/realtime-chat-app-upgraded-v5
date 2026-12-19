import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { redis } from "../../src/config/redis";
import { prisma } from "../../src/config/prisma";
import { auth, connect, emitAck, ensureRoles, expectNoEvent, makeUser, startServer, waitFor, type TestServer, type TestUser } from "./helpers";

const run = process.env.RUN_INTEGRATION ? describe : describe.skip;

run("chat & socket (integrasi)", () => {
  let server: TestServer;
  let alice: TestUser, bob: TestUser, mallory: TestUser;
  let convId: string;

  beforeAll(async () => {
    await ensureRoles();
    server = await startServer();
    [alice, bob, mallory] = [await makeUser(server), await makeUser(server), await makeUser(server)];
    const r = await request(server.url).post("/api/v1/conversations/direct").set(auth(alice)).send({ userId: bob.id });
    expect(r.status).toBe(200);
    convId = r.body.data.id;
  });
  afterAll(async () => { await server.close(); await prisma.$disconnect(); redis.disconnect(); });

  it("DM antara dua user yang sama selalu menghasilkan percakapan yang sama", async () => {
    const again = await request(server.url).post("/api/v1/conversations/direct").set(auth(bob)).send({ userId: alice.id });
    expect(again.body.data.id).toBe(convId);
  });

  it("IDOR: non-anggota mendapat 404 untuk baca, kirim, dan cari", async () => {
    expect((await request(server.url).get(`/api/v1/conversations/${convId}`).set(auth(mallory))).status).toBe(404);
    expect((await request(server.url).get(`/api/v1/conversations/${convId}/messages`).set(auth(mallory))).status).toBe(404);
    expect((await request(server.url).post(`/api/v1/conversations/${convId}/messages`).set(auth(mallory)).send({ content: "hai" })).status).toBe(404);
  });

  it("kirim pesan idempoten lewat clientId (tidak ada pesan ganda)", async () => {
    const clientId = `cid-${Date.now()}-abcdef`;
    const a = await request(server.url).post(`/api/v1/conversations/${convId}/messages`).set(auth(alice)).send({ content: "satu", clientId });
    const b = await request(server.url).post(`/api/v1/conversations/${convId}/messages`).set(auth(alice)).send({ content: "satu", clientId });
    expect(a.status).toBe(201);
    expect(b.status).toBe(200);
    expect(b.body.data.id).toBe(a.body.data.id);
    expect(await prisma.message.count({ where: { conversationId: convId, clientId } })).toBe(1);
  });

  it("socket tanpa / dengan token palsu ditolak", async () => {
    await expect(connect(server)).rejects.toThrow();
    await expect(connect(server, "token-palsu")).rejects.toThrow();
  });

  it("pesan realtime: penerima dapat message:new, pengirim mendapat ack; pihak luar TIDAK menerima", async () => {
    const [sa, sb, sm] = [await connect(server, alice.token), await connect(server, bob.token), await connect(server, mallory.token)];
    try {
      const got = waitFor(sb, "message:new");
      const leak = expectNoEvent(sm, "message:new");
      const ack = await emitAck(sa, "message:send", { conversationId: convId, content: "halo realtime", clientId: `rt-${Date.now()}-xyz12` });
      expect(ack.ok).toBe(true);
      const msg = await got;
      expect(msg.content).toBe("halo realtime");
      // payload broadcast tidak boleh membawa status receipt (privasi: siapa yang sudah baca)
      expect(msg.delivery).toBeUndefined();
      await leak;
    } finally { [sa, sb, sm].forEach((s) => s.close()); }
  });

  it("socket: validasi payload & otorisasi room", async () => {
    const [sa, sm] = [await connect(server, alice.token), await connect(server, mallory.token)];
    try {
      const bad = await emitAck(sa, "message:send", { conversationId: convId, content: "x".repeat(5000) });
      expect(bad).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
      const notMember = await emitAck(sm, "message:send", { conversationId: convId, content: "nyelonong" });
      expect(notMember).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
      const join = await emitAck(sm, "conversation:join", { conversationId: convId });
      expect(join.ok).toBe(false);
      const typing = await emitAck(sm, "message:typing", { conversationId: convId });
      expect(typing).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    } finally { [sa, sm].forEach((s) => s.close()); }
  });

  it("read receipt: pengirim mendapat message:read, status berubah menjadi 'read'", async () => {
    const sa = await connect(server, alice.token);
    try {
      const sent = await request(server.url).post(`/api/v1/conversations/${convId}/messages`).set(auth(alice)).send({ content: "baca ini" });
      const evt = waitFor(sa, "message:read");
      const read = await request(server.url).post(`/api/v1/conversations/${convId}/read`).set(auth(bob)).send({});
      expect(read.status).toBe(200);
      const e = await evt;
      expect(e.messageIds).toContain(sent.body.data.id);
      const list = await request(server.url).get(`/api/v1/conversations/${convId}/messages?limit=5`).set(auth(alice));
      expect(list.body.data.find((m: any) => m.id === sent.body.data.id).delivery.status).toBe("read");
    } finally { sa.close(); }
  });

  it("hanya pengirim yang boleh mengedit; pesan terhapus tidak membocorkan isi", async () => {
    const sent = await request(server.url).post(`/api/v1/conversations/${convId}/messages`).set(auth(alice)).send({ content: "rahasia" });
    const id = sent.body.data.id;
    expect((await request(server.url).patch(`/api/v1/messages/${id}`).set(auth(bob)).send({ content: "diubah" })).status).toBe(403);
    expect((await request(server.url).patch(`/api/v1/messages/${id}`).set(auth(alice)).send({ content: "diedit" })).status).toBe(200);
    expect((await request(server.url).delete(`/api/v1/messages/${id}`).set(auth(alice))).status).toBe(204);
    const list = await request(server.url).get(`/api/v1/conversations/${convId}/messages?limit=10`).set(auth(bob));
    const m = list.body.data.find((x: any) => x.id === id);
    expect(m.deleted).toBe(true);
    expect(m.content).toBeNull();
  });

  it("blokir: pesan baru ditolak dan pengguna tak terlihat di pencarian", async () => {
    const [x, y] = [await makeUser(server), await makeUser(server)];
    const c = await request(server.url).post("/api/v1/conversations/direct").set(auth(x)).send({ userId: y.id });
    expect((await request(server.url).post(`/api/v1/users/${x.id}/block`).set(auth(y)).send()).status).toBe(204);
    // x tak bisa lagi mengirim ke y
    const send = await request(server.url).post(`/api/v1/conversations/${c.body.data.id}/messages`).set(auth(x)).send({ content: "halo?" });
    expect(send.status).toBe(403);
    const search = await request(server.url).get("/api/v1/users/search?q=" + encodeURIComponent(x.email.split("@")[0])).set(auth(y));
    expect(search.body.data.find((u: any) => u.id === x.id)).toBeUndefined();
  });

  it("lampiran: key milik user lain ditolak (IDOR upload)", async () => {
    const r = await request(server.url).post(`/api/v1/conversations/${convId}/messages`).set(auth(alice)).send({
      type: "IMAGE",
      attachments: [{ key: `chat/${bob.id}/punya-bob.png`, fileName: "x.png", mimeType: "image/png", size: 100 }],
    });
    expect(r.status).toBe(403);
  });
});
