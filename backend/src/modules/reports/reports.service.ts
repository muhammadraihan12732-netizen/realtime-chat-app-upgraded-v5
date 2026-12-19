import { Prisma, type ReportReason, type ReportStatus, type ReportTarget } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { ROLES, hasPermission } from "../../config/rbac";
import { badRequest, conflict, notFound } from "../../utils/errors";
import { notify } from "../../services/notify";
import { audit } from "../../services/audit";
import { miniUserSelect, presentMini } from "../../services/present";
import { requireMember } from "../conversations/chat.service";

import { FINAL, canTransition } from "./reportRules";
export { canTransition };

export interface CreateReportInput {
  targetType: ReportTarget;
  targetId: string;
  reason: ReportReason;
  details?: string;
}

export async function createReport(reporterId: string, input: CreateReportInput) {
  let snapshot: Prisma.InputJsonValue;

  if (input.targetType === "MESSAGE") {
    const m = await prisma.message.findUnique({
      where: { id: input.targetId },
      select: { id: true, content: true, type: true, senderId: true, conversationId: true, createdAt: true, deletedAt: true },
    });
    // pelapor harus anggota percakapan; kalau bukan → 404 (tidak membocorkan keberadaan pesan)
    if (!m) throw notFound("Pesan tidak ditemukan");
    await requireMember(m.conversationId, reporterId);
    if (m.senderId === reporterId) throw badRequest("Tidak bisa melaporkan pesan sendiri");
    if (m.deletedAt) throw notFound("Pesan tidak ditemukan");
    // Snapshot = bukti: pengirim bisa mengedit/menghapus pesan setelah dilaporkan.
    snapshot = { content: m.content?.slice(0, 2000) ?? null, type: m.type, senderId: m.senderId, conversationId: m.conversationId, sentAt: m.createdAt.toISOString() };
  } else if (input.targetType === "USER") {
    if (input.targetId === reporterId) throw badRequest("Tidak bisa melaporkan diri sendiri");
    const u = await prisma.user.findFirst({ where: { id: input.targetId, deletedAt: null }, select: { id: true, username: true, profile: { select: { displayName: true } } } });
    if (!u) throw notFound("Pengguna tidak ditemukan");
    snapshot = { username: u.username, displayName: u.profile?.displayName ?? null };
  } else {
    const c = await requireMember(input.targetId, reporterId);
    snapshot = { name: c.conversation.name, type: c.conversation.type };
  }

  const dup = await prisma.report.findFirst({
    where: { reporterId, targetType: input.targetType, targetId: input.targetId, status: { in: ["OPEN", "REVIEWING"] } },
    select: { id: true },
  });
  if (dup) throw conflict("Kamu sudah melaporkan ini dan laporannya masih ditinjau");

  const report = await prisma.report.create({
    data: { reporterId, targetType: input.targetType, targetId: input.targetId, reason: input.reason, details: input.details || null, snapshot },
  });
  await audit({ actorId: reporterId, action: "report.create", entity: "Report", entityId: report.id, metadata: { targetType: input.targetType, reason: input.reason } });

  // beri tahu moderator (role dengan izin moderasi) — gagal notifikasi tidak menggagalkan laporan
  const modRoles = ROLES.filter((r) => hasPermission(r, "conversations:moderate"));
  const mods = await prisma.user.findMany({ where: { role: { name: { in: modRoles } }, status: "ACTIVE", id: { not: reporterId } }, select: { id: true }, take: 50 });
  for (const m of mods) void notify({ userId: m.id, type: "SYSTEM", title: "Laporan baru perlu ditinjau", body: `${input.targetType} · ${input.reason}`, data: { reportId: report.id } });

  return { id: report.id, status: report.status, createdAt: report.createdAt };
}

export async function listMyReports(reporterId: string) {
  const rows = await prisma.report.findMany({ where: { reporterId }, orderBy: { createdAt: "desc" }, take: 50 });
  // Catatan penyelesaian internal moderator tidak ditampilkan ke pelapor; hanya statusnya.
  return rows.map((r) => ({ id: r.id, targetType: r.targetType, reason: r.reason, status: r.status, createdAt: r.createdAt, resolvedAt: r.resolvedAt }));
}

// ───────────────────────── Sisi moderator ─────────────────────────

export async function listReports(opts: { status?: ReportStatus; targetType?: ReportTarget; skip: number; take: number }) {
  const where: Prisma.ReportWhereInput = { ...(opts.status ? { status: opts.status } : {}), ...(opts.targetType ? { targetType: opts.targetType } : {}) };
  const [total, rows] = await prisma.$transaction([
    prisma.report.count({ where }),
    prisma.report.findMany({
      where,
      skip: opts.skip,
      take: opts.take,
      orderBy: { createdAt: "desc" },
      include: { reporter: { select: miniUserSelect }, resolvedBy: { select: miniUserSelect } },
    }),
  ]);
  return {
    total,
    items: rows.map((r) => ({
      id: r.id,
      targetType: r.targetType,
      targetId: r.targetId,
      reason: r.reason,
      details: r.details,
      snapshot: r.snapshot,
      status: r.status,
      resolution: r.resolution,
      reporter: presentMini(r.reporter),
      resolvedBy: presentMini(r.resolvedBy),
      resolvedAt: r.resolvedAt,
      createdAt: r.createdAt,
    })),
  };
}

export async function reviewReport(
  actorId: string,
  reportId: string,
  input: { status: Extract<ReportStatus, "REVIEWING" | "RESOLVED" | "DISMISSED">; resolution?: string },
  req?: Parameters<typeof audit>[0]["req"]
) {
  const r = await prisma.report.findUnique({ where: { id: reportId } });
  if (!r) throw notFound("Laporan tidak ditemukan");
  if (!canTransition(r.status, input.status)) throw conflict(`Laporan berstatus ${r.status} tidak bisa diubah ke ${input.status}`);

  const final = FINAL.includes(input.status);
  // updateMany bersyarat status lama → dua moderator yang menutup laporan sama bersamaan tidak saling menimpa
  const res = await prisma.report.updateMany({
    where: { id: reportId, status: r.status },
    data: { status: input.status, resolution: input.resolution ?? r.resolution, resolvedById: final ? actorId : r.resolvedById, resolvedAt: final ? new Date() : r.resolvedAt },
  });
  if (res.count === 0) throw conflict("Laporan sudah diubah moderator lain");

  await audit({ actorId, req, action: "report.review", entity: "Report", entityId: reportId, metadata: { from: r.status, to: input.status } });
  if (final) {
    void notify({
      userId: r.reporterId,
      type: "SYSTEM",
      title: input.status === "RESOLVED" ? "Laporanmu sudah ditindaklanjuti" : "Laporanmu sudah ditinjau",
      body: "Terima kasih sudah membantu menjaga komunitas tetap aman.",
      data: { reportId },
    });
  }
  return { id: reportId, status: input.status };
}
