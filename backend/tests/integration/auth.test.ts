import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { redis } from "../../src/config/redis";
import { prisma } from "../../src/config/prisma";
import { PASSWORD, auth, ensureRoles, makeUser, startServer, type TestServer } from "./helpers";

const run = process.env.RUN_INTEGRATION ? describe : describe.skip;

run("auth (integrasi)", () => {
  let server: TestServer;
  beforeAll(async () => { await ensureRoles(); server = await startServer(); });
  afterAll(async () => { await server.close(); await prisma.$disconnect(); redis.disconnect(); });

  it("password lemah ditolak, tanggapan memakai format error seragam", async () => {
    const r = await request(server.url).post("/api/v1/auth/register").send({ email: "x@test.local", username: "xx_yy", displayName: "X", password: "abc" });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ success: false, error: { code: "VALIDATION_ERROR" } });
  });

  it("login: refresh token hanya di cookie httpOnly, bukan di body; hash tidak bocor", async () => {
    const u = await makeUser(server);
    const login = await request(server.url).post("/api/v1/auth/login").send({ email: u.email, password: PASSWORD });
    const body = JSON.stringify(login.body);
    expect(body).not.toMatch(/refresh/i);
    expect(body).not.toMatch(/passwordHash|\$2[aby]\$/);
    const cookie = (login.headers["set-cookie"] as unknown as string[]).join(";");
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
  });

  it("email salah & password salah memberi pesan yang sama (anti enumeration)", async () => {
    const u = await makeUser(server);
    const a = await request(server.url).post("/api/v1/auth/login").send({ email: u.email, password: "SalahSalah123" });
    const b = await request(server.url).post("/api/v1/auth/login").send({ email: "tidak.ada@test.local", password: "SalahSalah123" });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.error.message).toBe(b.body.error.message);
  });

  it("endpoint terlindungi menolak tanpa / dengan token palsu", async () => {
    expect((await request(server.url).get("/api/v1/auth/me")).status).toBe(401);
    expect((await request(server.url).get("/api/v1/auth/me").set("Authorization", "Bearer palsu")).status).toBe(401);
  });

  it("refresh token dirotasi; memakai token lama = terdeteksi reuse → seluruh keluarga token dicabut", async () => {
    const u = await makeUser(server);
    const r1 = await request(server.url).post("/api/v1/auth/refresh").set("Cookie", u.cookie);
    expect(r1.status).toBe(200);
    const newCookie = (r1.headers["set-cookie"] as unknown as string[]).find((c) => c.startsWith("rt_refresh="))!.split(";")[0];
    expect(newCookie).not.toBe(u.cookie);

    // pemakaian ulang token lama (pencurian) → ditolak ...
    const reuse = await request(server.url).post("/api/v1/auth/refresh").set("Cookie", u.cookie);
    expect(reuse.status).toBe(401);
    // ... dan token baru milik korban ikut mati
    const after = await request(server.url).post("/api/v1/auth/refresh").set("Cookie", newCookie);
    expect(after.status).toBe(401);
  });

  it("refresh dari Origin asing ditolak (CSRF)", async () => {
    const u = await makeUser(server);
    const r = await request(server.url).post("/api/v1/auth/refresh").set("Cookie", u.cookie).set("Origin", "https://evil.example");
    expect(r.status).toBe(403);
  });

  it("ganti password mencabut sesi lain", async () => {
    const u = await makeUser(server);
    const other = await request(server.url).post("/api/v1/auth/login").send({ email: u.email, password: PASSWORD });
    const otherCookie = (other.headers["set-cookie"] as unknown as string[])[0].split(";")[0];
    const ch = await request(server.url).post("/api/v1/users/me/password").set(auth(u)).send({ currentPassword: PASSWORD, newPassword: "An0therStr0ngPass!" });
    expect(ch.status).toBe(204);
    expect((await request(server.url).post("/api/v1/auth/refresh").set("Cookie", otherCookie)).status).toBe(401);
  });

  it("USER biasa tidak bisa mengakses admin & dashboard", async () => {
    const u = await makeUser(server);
    expect((await request(server.url).get("/api/v1/admin/users").set(auth(u))).status).toBe(403);
    expect((await request(server.url).get("/api/v1/dashboard/stats").set(auth(u))).status).toBe(403);
  });

  it("akun yang ditangguhkan: token lama langsung tidak berlaku dan tidak bisa login", async () => {
    const admin = await makeUser(server, "ADMIN");
    const victim = await makeUser(server);
    expect((await request(server.url).get("/api/v1/auth/me").set(auth(victim))).status).toBe(200);
    const s = await request(server.url).post(`/api/v1/admin/users/${victim.id}/suspend`).set(auth(admin)).send({ reason: "uji coba suspend" });
    expect(s.status).toBe(204);
    expect((await request(server.url).get("/api/v1/auth/me").set(auth(victim))).status).toBe(401);
    expect((await request(server.url).post("/api/v1/auth/login").send({ email: victim.email, password: PASSWORD })).status).toBe(403);
    const log = await prisma.auditLog.findFirst({ where: { action: "user.suspend", entityId: victim.id } });
    expect(log).not.toBeNull();
  });

  it("admin tidak bisa menaikkan role ke level setara/lebih tinggi dirinya (privilege escalation)", async () => {
    const admin = await makeUser(server, "ADMIN");
    const target = await makeUser(server);
    const r = await request(server.url).patch(`/api/v1/admin/users/${target.id}/role`).set(auth(admin)).send({ role: "SUPER_ADMIN" });
    expect(r.status).toBe(403);
    const ok = await request(server.url).patch(`/api/v1/admin/users/${target.id}/role`).set(auth(admin)).send({ role: "MODERATOR" });
    expect(ok.status).toBe(200);
  });
});
