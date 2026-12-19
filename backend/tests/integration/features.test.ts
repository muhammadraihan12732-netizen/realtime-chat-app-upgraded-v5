import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { redis } from "../../src/config/redis";
import { prisma } from "../../src/config/prisma";
import { invalidateSettingsCache } from "../../src/services/settings";
import { auth, connect, emitAck, ensureRoles, expectNoEvent, makeUser, startServer, waitFor, type TestServer, type TestUser } from "./helpers";

const run = process.env.RUN_INTEGRATION ? describe : describe.skip;
const api = (s: TestServer) => request(s.url);

async function setSetting(key: string, value: unknown) {
  await prisma.systemSetting.upsert({ where: { key }, create: { key, value: value as never }, update: { value: value as never } });
  invalidateSettingsCache();
}
async function clearSetting(key: string) {
  await prisma.systemSetting.deleteMany({ where: { key } });
  invalidateSettingsCache();
}

run("fitur lanjutan (integrasi)", () => {
  let server: TestServer;
  let alice: TestUser, bob: TestUser, carol: TestUser, admin: TestUser;

  beforeAll(async () => {
    await ensureRoles();
    server = await startServer();
    [alice, bob, carol] = [await makeUser(server), await makeUser(server), await makeUser(server)];
    admin = await makeUser(server, "ADMIN");
  });
  afterAll(async () => {
    await clearSetting("registration.enabled");
    await clearSetting("maintenance.enabled");
    await clearSetting("chat.max_group_size");
    await server.close();
    await prisma.$disconnect();
    redis.disconnect();
  });

  describe("pengaturan sistem benar-benar ditegakkan", () => {
    it("registration.enabled=false → pendaftaran ditolak 403", async () => {
      await setSetting("registration.enabled", false);
      const r = await api(server).post("/api/v1/auth/register").send({ email: "x@test.local", username: "x_user", displayName: "X", password: "Str0ngPassw0rd!" });
      expect(r.status).toBe(403);
      expect((await api(server).get("/api/v1/settings/public")).body.data.registrationEnabled).toBe(false);
      await clearSetting("registration.enabled");
    });

    it("maintenance: user biasa 503, admin tetap lolos, /settings/public terbuka", async () => {
      await setSetting("maintenance.enabled", true);
      expect((await api(server).get("/api/v1/users/me").set(auth(alice))).status).toBe(503);
      expect((await api(server).get("/api/v1/users/me").set(auth(admin))).status).toBe(200);
      const pub = await api(server).get("/api/v1/settings/public");
      expect(pub.status).toBe(200);
      expect(pub.body.data.maintenance.enabled).toBe(true);
      await clearSetting("maintenance.enabled");
      expect((await api(server).get("/api/v1/users/me").set(auth(alice))).status).toBe(200);
    });

    it("chat.max_group_size membatasi pembuatan grup", async () => {
      await setSetting("chat.max_group_size", 3);
      const tooBig = await api(server).post("/api/v1/conversations/groups").set(auth(alice)).send({ name: "Besar", memberIds: [bob.id, carol.id, admin.id] });
      expect(tooBig.status).toBe(400);
      const ok = await api(server).post("/api/v1/conversations/groups").set(auth(alice)).send({ name: "Pas", memberIds: [bob.id, carol.id] });
      expect(ok.status).toBe(201);
      await clearSetting("chat.max_group_size");
    });
  });

  describe("privasi", () => {
    it("lastSeenVisibility=NOBODY menyembunyikan terakhir dilihat; showOnline=false menyembunyikan online", async () => {
      const patch = await api(server).patch("/api/v1/settings").set(auth(bob)).send({ lastSeenVisibility: "NOBODY" });
      expect(patch.status).toBe(200);
      const view = await api(server).get(`/api/v1/users/${bob.id}`).set(auth(alice));
      expect(view.body.data.lastSeenAt).toBeNull();

      const sb = await connect(server, bob.token);
      try {
        expect((await api(server).get(`/api/v1/users/${bob.id}`).set(auth(alice))).body.data.online).toBe(true);
        await api(server).patch("/api/v1/settings").set(auth(bob)).send({ showOnline: false });
        expect((await api(server).get(`/api/v1/users/${bob.id}`).set(auth(alice))).body.data.online).toBe(false);
        // dirinya sendiri tetap melihat status sendiri
        expect((await api(server).get(`/api/v1/users/${bob.id}`).set(auth(bob))).body.data.online).toBe(true);
      } finally {
        sb.close();
        await api(server).patch("/api/v1/settings").set(auth(bob)).send({ showOnline: true, lastSeenVisibility: "EVERYONE" });
      }
    });

    it("pengaturan tak dikenal / zona waktu salah ditolak", async () => {
      expect((await api(server).patch("/api/v1/settings").set(auth(alice)).send({ admin: true })).status).toBe(400);
      expect((await api(server).patch("/api/v1/settings").set(auth(alice)).send({ timezone: "Mars/Olympus" })).status).toBe(400);
    });

    it("readReceipts=false: pengirim TIDAK mendapat message:read, tetapi unread penerima tetap turun", async () => {
      await api(server).patch("/api/v1/settings").set(auth(bob)).send({ readReceipts: false });
      const dm = await api(server).post("/api/v1/conversations/direct").set(auth(alice)).send({ userId: bob.id });
      const convId = dm.body.data.id;
      const [sa, sb] = [await connect(server, alice.token), await connect(server, bob.token)];
      try {
        const sent = await emitAck(sa, "message:send", { conversationId: convId, content: "dibaca nggak?", clientId: `rr-${Date.now()}-abc123` });
        expect(sent.ok).toBe(true);
        await waitFor(sb, "message:new");
        const noRead = expectNoEvent(sa, "message:read");
        const mark = await api(server).post(`/api/v1/conversations/${convId}/read`).set(auth(bob)).send({});
        expect(mark.status).toBeLessThan(300);
        await noRead;
        const list = await api(server).get("/api/v1/conversations").set(auth(bob));
        expect(list.body.data.find((c: { id: string }) => c.id === convId).unreadCount).toBe(0);
      } finally {
        sa.close(); sb.close();
        await api(server).patch("/api/v1/settings").set(auth(bob)).send({ readReceipts: true });
      }
    });

    it("allowContactRequests=false → permintaan kontak terlihat seperti 'pengguna tidak ada'", async () => {
      await api(server).patch("/api/v1/settings").set(auth(carol)).send({ allowContactRequests: false });
      const r = await api(server).post("/api/v1/contacts/requests").set(auth(alice)).send({ userId: carol.id });
      expect(r.status).toBe(404);
      await api(server).patch("/api/v1/settings").set(auth(carol)).send({ allowContactRequests: true });
    });
  });

  describe("undangan grup", () => {
    let groupId: string;
    beforeAll(async () => {
      const g = await api(server).post("/api/v1/conversations/groups").set(auth(alice)).send({ name: "Grup Undangan", memberIds: [bob.id] });
      groupId = g.body.data.id;
    });

    it("hanya admin grup yang membuat tautan; token mentah tidak disimpan", async () => {
      expect((await api(server).post(`/api/v1/groups/${groupId}/invites`).set(auth(bob)).send({})).status).toBe(403);
      const r = await api(server).post(`/api/v1/groups/${groupId}/invites`).set(auth(alice)).send({ maxUses: 1 });
      expect(r.status).toBe(201);
      const token = r.body.data.token as string;
      expect(await prisma.groupInvite.count({ where: { tokenHash: token } })).toBe(0);
      expect(await prisma.groupInvite.count({ where: { conversationId: groupId } })).toBe(1);

      const preview = await api(server).get(`/api/v1/groups/invites/${token}`).set(auth(carol));
      expect(preview.body.data.name).toBe("Grup Undangan");
      expect(preview.body.data.alreadyMember).toBe(false);
    });

    it("tautan sekali-pakai: pemakai pertama masuk, yang kedua ditolak", async () => {
      const r = await api(server).post(`/api/v1/groups/${groupId}/invites`).set(auth(alice)).send({ maxUses: 1 });
      const token = r.body.data.token as string;
      const first = await api(server).post(`/api/v1/groups/invites/${token}/join`).set(auth(carol)).send({});
      expect(first.status).toBe(200);
      expect(first.body.data.joined).toBe(true);
      const second = await api(server).post(`/api/v1/groups/invites/${token}/join`).set(auth(admin)).send({});
      expect(second.status).toBe(404);
    });

    it("tautan yang dicabut tidak bisa dipakai", async () => {
      const r = await api(server).post(`/api/v1/groups/${groupId}/invites`).set(auth(alice)).send({});
      const del = await api(server).delete(`/api/v1/groups/${groupId}/invites/${r.body.data.id}`).set(auth(alice));
      expect(del.status).toBe(204);
      expect((await api(server).post(`/api/v1/groups/invites/${r.body.data.token}/join`).set(auth(admin)).send({})).status).toBe(404);
    });

    it("menambahkan anggota yang sudah ada tidak menurunkan peran pemilik", async () => {
      await api(server).post(`/api/v1/conversations/${groupId}/members`).set(auth(alice)).send({ userIds: [alice.id] });
      const owner = await prisma.conversationMember.findFirstOrThrow({ where: { conversationId: groupId, userId: alice.id } });
      expect(owner.role).toBe("OWNER");
    });
  });

  describe("laporan & moderasi", () => {
    let messageId: string;
    let reportId: string;
    beforeAll(async () => {
      const dm = await api(server).post("/api/v1/conversations/direct").set(auth(alice)).send({ userId: bob.id });
      const m = await api(server).post(`/api/v1/conversations/${dm.body.data.id}/messages`).set(auth(bob)).send({ content: "pesan yang dilaporkan", clientId: `rp-${Date.now()}-abc123` });
      messageId = m.body.data.id;
    });

    it("anggota bisa melapor; snapshot menyimpan bukti; laporan ganda ditolak; pesan sendiri tidak bisa", async () => {
      const r = await api(server).post("/api/v1/reports").set(auth(alice)).send({ targetType: "MESSAGE", targetId: messageId, reason: "SPAM" });
      expect(r.status).toBe(201);
      reportId = r.body.data.id;
      const row = await prisma.report.findUniqueOrThrow({ where: { id: reportId } });
      expect((row.snapshot as { content: string }).content).toBe("pesan yang dilaporkan");
      expect((await api(server).post("/api/v1/reports").set(auth(alice)).send({ targetType: "MESSAGE", targetId: messageId, reason: "SPAM" })).status).toBe(409);
      expect((await api(server).post("/api/v1/reports").set(auth(bob)).send({ targetType: "MESSAGE", targetId: messageId, reason: "SPAM" })).status).toBe(400);
    });

    it("non-anggota tidak bisa melaporkan pesan (404, tidak bocor)", async () => {
      expect((await api(server).post("/api/v1/reports").set(auth(carol)).send({ targetType: "MESSAGE", targetId: messageId, reason: "SPAM" })).status).toBe(404);
    });

    it("user biasa tidak bisa membuka daftar laporan; admin bisa dan menutup laporan", async () => {
      expect((await api(server).get("/api/v1/admin/reports").set(auth(alice))).status).toBe(403);
      const list = await api(server).get("/api/v1/admin/reports?status=OPEN").set(auth(admin));
      expect(list.status).toBe(200);
      const done = await api(server).patch(`/api/v1/admin/reports/${reportId}`).set(auth(admin)).send({ status: "RESOLVED", resolution: "spam, pesan dihapus", deleteMessage: true });
      expect(done.status).toBe(200);
      expect((await prisma.message.findUniqueOrThrow({ where: { id: messageId } })).deletedAt).not.toBeNull();
      // status akhir tidak bisa diubah lagi
      expect((await api(server).patch(`/api/v1/admin/reports/${reportId}`).set(auth(admin)).send({ status: "DISMISSED" })).status).toBe(409);
    });
  });

  describe("RBAC bisa diedit", () => {
    it("ADMIN (tanpa settings:manage) tidak bisa mengubah izin role", async () => {
      const r = await api(server).put("/api/v1/admin/roles/MODERATOR/permissions").set(auth(admin)).send({ permissions: ["dashboard:view"] });
      expect(r.status).toBe(403);
    });
  });

  describe("ekspor data & ganti email", () => {
    it("ekspor berisi data milik sendiri dan tidak membocorkan hash/token", async () => {
      const r = await api(server).get("/api/v1/users/me/export").set(auth(alice));
      expect(r.status).toBe(200);
      expect(r.headers["content-disposition"]).toContain("attachment");
      const text = r.text;
      expect(text).not.toContain("passwordHash");
      expect(text).not.toContain("refreshTokenHash");
      expect(JSON.parse(text).account.email).toBe(alice.email);
    });

    it("ganti email butuh password yang benar", async () => {
      const r = await api(server).post("/api/v1/users/me/email").set(auth(alice)).send({ newEmail: "baru@test.local", password: "salah-salah-1A" });
      expect(r.status).toBe(403);
    });
  });
});
