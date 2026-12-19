import type { AddressInfo } from "node:net";
import http from "node:http";
import { io as ioc, type Socket } from "socket.io-client";
import request from "supertest";
import { createApp } from "../../src/app";
import { createSocketServer } from "../../src/sockets";
import { prisma } from "../../src/config/prisma";

export interface TestServer {
  url: string;
  http: http.Server;
  close: () => Promise<void>;
}

export async function startServer(): Promise<TestServer> {
  const server = http.createServer(createApp());
  const io = createSocketServer(server);
  await new Promise<void>((r) => server.listen(0, r));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    http: server,
    close: () => new Promise<void>((r) => { io.close(() => r()); }),
  };
}

export const PASSWORD = "Str0ngPassw0rd!";
const uniq = () => Math.random().toString(36).slice(2, 8);

export interface TestUser {
  id: string;
  email: string;
  token: string;
  cookie: string;
}

export async function ensureRoles() {
  const { ROLES, PERMISSIONS, ROLE_PERMISSIONS } = await import("../../src/config/rbac");
  for (const [key, description] of Object.entries(PERMISSIONS)) {
    await prisma.permission.upsert({ where: { key }, create: { key, description }, update: {} });
  }
  for (const name of ROLES) {
    await prisma.role.upsert({ where: { name }, create: { name, permissions: { connect: ROLE_PERMISSIONS[name].map((key) => ({ key })) } }, update: {} });
  }
}

export async function makeUser(server: TestServer, role?: "STAFF" | "MODERATOR" | "ADMIN"): Promise<TestUser> {
  const s = uniq();
  const email = `t_${s}@test.local`;
  const reg = await request(server.url).post("/api/v1/auth/register").send({ email, username: `t_${s}`, displayName: `Tester ${s}`, password: PASSWORD });
  if (reg.status !== 201) throw new Error(`register gagal: ${reg.status} ${JSON.stringify(reg.body)}`);
  if (role) {
    const r = await prisma.role.findUniqueOrThrow({ where: { name: role } });
    await prisma.user.update({ where: { email }, data: { roleId: r.id } });
  }
  const login = await request(server.url).post("/api/v1/auth/login").send({ email, password: PASSWORD });
  if (login.status !== 200) throw new Error(`login gagal: ${login.status}`);
  const cookie = (login.headers["set-cookie"] as unknown as string[]).find((c) => c.startsWith("rt_refresh="))!.split(";")[0];
  return { id: login.body.data.user.id, email, token: login.body.data.accessToken, cookie };
}

export const auth = (t: TestUser) => ({ Authorization: `Bearer ${t.token}` });

export function connect(server: TestServer, token?: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const s = ioc(server.url, { auth: token ? { token } : {}, transports: ["websocket"], reconnection: false, forceNew: true });
    // tunggu "ready": room sudah dimasuki, kalau tidak pesan pertama bisa terlewat
    s.on("ready", () => resolve(s));
    s.on("connect_error", (e) => { s.close(); reject(e); });
  });
}

export const emitAck = <T = any>(s: Socket, event: string, data: unknown): Promise<T> =>
  new Promise((resolve) => s.emit(event, data, resolve));

export const waitFor = <T = any>(s: Socket, event: string, ms = 3000): Promise<T> =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout menunggu event ${event}`)), ms);
    s.once(event, (d: T) => { clearTimeout(t); resolve(d); });
  });

/** Memastikan event TIDAK diterima dalam jangka waktu tertentu. */
export const expectNoEvent = (s: Socket, event: string, ms = 600): Promise<void> =>
  new Promise((resolve, reject) => {
    const h = () => reject(new Error(`event ${event} tidak seharusnya diterima`));
    s.once(event, h);
    setTimeout(() => { s.off(event, h); resolve(); }, ms);
  });
