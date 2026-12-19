import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { UserStatus, VerificationType } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { randomToken, sha256, signAccessToken } from "../../utils/crypto";
import { ApiError, conflict, forbidden, unauthorized, badRequest } from "../../utils/errors";
import { sendMail } from "../../services/mailer";
import { revokeAccessTokens } from "../../middleware/auth";
import { publicUrl } from "../../services/storage";
import { audit } from "../../services/audit";
import { recordActivity } from "../../services/activity";
import { getSetting } from "../../services/settings";

const BCRYPT_COST = 12;
// hash palsu → waktu respons login tetap sama baik email ada maupun tidak (anti user enumeration)
const DUMMY_HASH = bcrypt.hashSync("dummy-password-for-timing", BCRYPT_COST);

export interface ClientMeta {
  ip?: string;
  userAgent?: string;
}

const userForClient = {
  id: true,
  email: true,
  username: true,
  status: true,
  emailVerifiedAt: true,
  createdAt: true,
  role: { select: { name: true } },
  profile: { select: { displayName: true, avatarKey: true, bio: true, phone: true } },
} as const;

export async function presentSelf(userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: userForClient });
  if (!u) throw unauthorized();
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    status: u.status,
    emailVerified: !!u.emailVerifiedAt,
    role: u.role.name,
    displayName: u.profile?.displayName ?? u.username,
    avatarUrl: publicUrl(u.profile?.avatarKey),
    bio: u.profile?.bio ?? null,
    phone: u.profile?.phone ?? null,
    createdAt: u.createdAt,
  };
}

async function createVerificationToken(userId: string, type: VerificationType, ttlMinutes: number) {
  const raw = randomToken(32);
  await prisma.$transaction([
    // satu token aktif per jenis
    prisma.verificationToken.deleteMany({ where: { userId, type, usedAt: null } }),
    prisma.verificationToken.create({
      data: { userId, type, tokenHash: sha256(raw), expiresAt: new Date(Date.now() + ttlMinutes * 60_000) },
    }),
  ]);
  return raw;
}

/** Konfirmasi ganti email: token terikat ke user + alamat baru yang diminta. */
export async function requestEmailChange(userId: string, newEmail: string, password: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, passwordHash: true } });
  if (!u || !(await bcrypt.compare(password, u.passwordHash))) throw forbidden("Password salah");
  if (newEmail === u.email) throw badRequest("Email baru sama dengan email saat ini");

  // Respons sama untuk "tersedia" dan "sudah dipakai" → fitur ini tidak bisa dipakai menebak email terdaftar.
  const taken = await prisma.user.findUnique({ where: { email: newEmail }, select: { id: true } });
  if (taken) return;

  const raw = randomToken(32);
  await prisma.$transaction([
    prisma.verificationToken.deleteMany({ where: { userId, type: "EMAIL_CHANGE", usedAt: null } }),
    prisma.verificationToken.create({ data: { userId, type: "EMAIL_CHANGE", tokenHash: sha256(raw), newEmail, expiresAt: new Date(Date.now() + 60 * 60_000) } }),
  ]);
  await sendMail(newEmail, "Konfirmasi email baru RealTime", `Klik untuk mengonfirmasi email baru kamu (berlaku 1 jam):\n${env.APP_URL}/confirm-email-change?token=${raw}\n\nAbaikan jika bukan kamu.`);
  // pemberitahuan keamanan ke alamat LAMA: pemilik asli tahu bila ada yang mencoba mengubahnya
  await sendMail(u.email, "Permintaan ganti email RealTime", `Ada permintaan mengganti email akunmu menjadi ${newEmail}.\nJika itu bukan kamu, segera ganti password.`);
}

export async function confirmEmailChange(userId: string, currentSessionId: string, rawToken: string) {
  const t = await prisma.verificationToken.findUnique({ where: { tokenHash: sha256(rawToken) } });
  if (!t || t.type !== "EMAIL_CHANGE" || t.userId !== userId || t.usedAt || t.expiresAt < new Date() || !t.newEmail) {
    throw badRequest("Token tidak valid atau kedaluwarsa");
  }
  const claimed = await prisma.verificationToken.updateMany({ where: { id: t.id, usedAt: null }, data: { usedAt: new Date() } });
  if (claimed.count === 0) throw badRequest("Token sudah dipakai");
  try {
    await prisma.user.update({ where: { id: userId }, data: { email: t.newEmail, emailVerifiedAt: new Date() } });
  } catch (err) {
    if ((err as { code?: string }).code === "P2002") throw conflict("Email sudah dipakai akun lain"); // direbut orang lain di antara permintaan & konfirmasi
    throw err;
  }
  // sesi di perangkat lain dicabut: email adalah jalur pemulihan akun, jadi perubahannya = peristiwa keamanan
  await prisma.session.updateMany({ where: { userId, revokedAt: null, id: { not: currentSessionId } }, data: { revokedAt: new Date() } });
  await audit({ actorId: userId, action: "user.email_change", entity: "User", entityId: userId });
  return t.newEmail;
}

async function sendVerificationEmail(userId: string, email: string) {
  const token = await createVerificationToken(userId, "EMAIL_VERIFY", 60 * 24);
  await sendMail(
    email,
    "Verifikasi email RealTime",
    `Klik tautan berikut untuk memverifikasi email kamu (berlaku 24 jam):\n${env.APP_URL}/verify-email?token=${token}`
  );
}

export async function register(input: { email: string; username: string; displayName: string; password: string }) {
  if (!(await getSetting("registration.enabled"))) throw forbidden("Pendaftaran akun baru sedang ditutup");
  const [emailTaken, nameTaken] = await Promise.all([
    prisma.user.findUnique({ where: { email: input.email }, select: { id: true } }),
    prisma.user.findUnique({ where: { username: input.username }, select: { id: true } }),
  ]);
  if (emailTaken) throw conflict("Email sudah terdaftar");
  if (nameTaken) throw conflict("Username sudah dipakai");

  const role = await prisma.role.findUnique({ where: { name: "USER" } });
  if (!role) throw new ApiError(500, "NOT_SEEDED", "Role USER belum ada. Jalankan `npm run seed`.");

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
  const user = await prisma.user.create({
    data: {
      email: input.email,
      username: input.username,
      passwordHash,
      roleId: role.id,
      status: env.REQUIRE_EMAIL_VERIFICATION ? UserStatus.PENDING_VERIFICATION : UserStatus.ACTIVE,
      emailVerifiedAt: env.REQUIRE_EMAIL_VERIFICATION ? null : new Date(),
      profile: { create: { displayName: input.displayName } },
      notificationPreference: { create: {} },
    },
    select: { id: true, email: true },
  });

  if (env.REQUIRE_EMAIL_VERIFICATION) await sendVerificationEmail(user.id, user.email);
  void recordActivity({
    type: "USER_EVENT",
    message: `Pengguna baru bergabung: ${input.displayName}`,
    actorId: user.id,
    recipientId: null,
    data: { kind: "user.registered" },
  });
  return { id: user.id, verificationRequired: env.REQUIRE_EMAIL_VERIFICATION };
}

async function issueSession(user: { id: string; role: string }, meta: ClientMeta, family?: string) {
  const refreshToken = randomToken(48);
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
  const session = await prisma.session.create({
    data: {
      userId: user.id,
      refreshTokenHash: sha256(refreshToken),
      family: family ?? crypto.randomUUID(),
      userAgent: meta.userAgent?.slice(0, 255),
      ip: meta.ip,
      expiresAt,
    },
  });
  const accessToken = signAccessToken({ sub: user.id, role: user.role, sid: session.id });
  return { accessToken, refreshToken, refreshExpiresAt: expiresAt, expiresIn: env.ACCESS_TOKEN_TTL_SECONDS };
}

export async function login(email: string, password: string, meta: ClientMeta) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, passwordHash: true, status: true, role: { select: { name: true } } },
  });
  const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid || user.status === "DELETED") throw unauthorized("Email atau password salah");

  if (user.status === "SUSPENDED") throw forbidden("Akun ditangguhkan. Hubungi administrator.");
  if (user.status === "PENDING_VERIFICATION") throw forbidden("Verifikasi email dulu sebelum login");

  const tokens = await issueSession({ id: user.id, role: user.role.name }, meta);
  await audit({ actorId: user.id, action: "auth.login", entity: "User", entityId: user.id });
  return { ...tokens, user: await presentSelf(user.id) };
}

/**
 * Rotasi refresh token. Token lama langsung dicabut; bila token yang SUDAH dicabut dipakai lagi
 * (indikasi pencurian), seluruh keluarga token itu dimatikan.
 */
export async function refresh(rawToken: string, meta: ClientMeta) {
  const hash = sha256(rawToken);
  const session = await prisma.session.findUnique({
    where: { refreshTokenHash: hash },
    include: { user: { select: { id: true, status: true, role: { select: { name: true } } } } },
  });
  if (!session) throw unauthorized("Refresh token tidak valid");

  if (session.revokedAt) {
    await prisma.session.updateMany({ where: { family: session.family, revokedAt: null }, data: { revokedAt: new Date() } });
    await revokeAccessTokens(session.userId, env.ACCESS_TOKEN_TTL_SECONDS);
    await audit({ actorId: session.userId, action: "auth.refresh_reuse_detected", entity: "Session", entityId: session.id });
    throw unauthorized("Sesi tidak valid, silakan login ulang");
  }
  if (session.expiresAt < new Date()) throw unauthorized("Sesi kedaluwarsa, silakan login ulang");
  if (session.user.status !== "ACTIVE") throw forbidden("Akun tidak aktif");

  // pencabutan atomik: hanya satu request paralel yang berhasil memakai token ini
  const revoked = await prisma.session.updateMany({
    where: { id: session.id, revokedAt: null },
    data: { revokedAt: new Date(), lastUsedAt: new Date() },
  });
  if (revoked.count === 0) throw unauthorized("Refresh token sudah dipakai");

  return issueSession({ id: session.user.id, role: session.user.role.name }, meta, session.family);
}

export async function logout(rawToken: string | undefined) {
  if (!rawToken) return;
  await prisma.session.updateMany({ where: { refreshTokenHash: sha256(rawToken), revokedAt: null }, data: { revokedAt: new Date() } });
}

export async function logoutAll(userId: string) {
  await prisma.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  await revokeAccessTokens(userId, env.ACCESS_TOKEN_TTL_SECONDS);
}

export const listSessions = (userId: string, currentId: string) =>
  prisma.session
    .findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: "desc" },
      select: { id: true, userAgent: true, ip: true, createdAt: true, lastUsedAt: true },
    })
    .then((rows) => rows.map((s) => ({ ...s, current: s.id === currentId })));

export async function revokeSession(userId: string, sessionId: string) {
  const r = await prisma.session.updateMany({ where: { id: sessionId, userId, revokedAt: null }, data: { revokedAt: new Date() } });
  if (r.count === 0) throw new ApiError(404, "NOT_FOUND", "Sesi tidak ditemukan");
}

async function consumeToken(raw: string, type: VerificationType) {
  const t = await prisma.verificationToken.findUnique({ where: { tokenHash: sha256(raw) } });
  if (!t || t.type !== type || t.usedAt || t.expiresAt < new Date()) throw badRequest("Token tidak valid atau kedaluwarsa");
  // tandai terpakai secara atomik
  const r = await prisma.verificationToken.updateMany({ where: { id: t.id, usedAt: null }, data: { usedAt: new Date() } });
  if (r.count === 0) throw badRequest("Token sudah dipakai");
  return t.userId;
}

export async function verifyEmail(token: string) {
  const userId = await consumeToken(token, "EMAIL_VERIFY");
  await prisma.user.updateMany({
    where: { id: userId, status: "PENDING_VERIFICATION" },
    data: { status: "ACTIVE", emailVerifiedAt: new Date() },
  });
  await prisma.user.updateMany({ where: { id: userId, emailVerifiedAt: null }, data: { emailVerifiedAt: new Date() } });
}

/** Selalu "berhasil" ke klien supaya tidak bisa dipakai menebak email yang terdaftar. */
export async function resendVerification(email: string) {
  const u = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, status: true } });
  if (u && u.status === "PENDING_VERIFICATION") await sendVerificationEmail(u.id, u.email);
}

export async function forgotPassword(email: string) {
  const u = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, status: true } });
  if (!u || u.status === "DELETED") return;
  const token = await createVerificationToken(u.id, "PASSWORD_RESET", 30);
  await sendMail(u.email, "Reset password RealTime", `Reset password (berlaku 30 menit):\n${env.APP_URL}/reset-password?token=${token}\n\nAbaikan email ini jika bukan kamu.`);
}

export async function resetPassword(token: string, password: string) {
  const userId = await consumeToken(token, "PASSWORD_RESET");
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
    prisma.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
  await revokeAccessTokens(userId, env.ACCESS_TOKEN_TTL_SECONDS);
  await audit({ actorId: userId, action: "auth.password_reset", entity: "User", entityId: userId });
}

export async function changePassword(userId: string, currentSessionId: string, current: string, next: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if (!u || !(await bcrypt.compare(current, u.passwordHash))) throw forbidden("Password saat ini salah");
  const passwordHash = await bcrypt.hash(next, BCRYPT_COST);
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
    // sesi lain dikeluarkan, sesi yang sedang dipakai tetap hidup
    prisma.session.updateMany({ where: { userId, revokedAt: null, id: { not: currentSessionId } }, data: { revokedAt: new Date() } }),
  ]);
  await audit({ actorId: userId, action: "auth.password_change", entity: "User", entityId: userId });
}

export async function verifyPassword(userId: string, password: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  return !!u && (await bcrypt.compare(password, u.passwordHash));
}
