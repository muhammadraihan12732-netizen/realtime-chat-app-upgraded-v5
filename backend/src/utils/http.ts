import type { NextFunction, Request, RequestHandler, Response } from "express";

/** Meneruskan error async ke error handler terpusat. */
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

export interface PageMeta {
  nextCursor?: string | null;
  page?: number;
  pageSize?: number;
  total?: number;
  hasMore?: boolean;
  /** Field meta tambahan untuk endpoint baru (mis. totalPages, cacheHit, tookMs). */
  [key: string]: unknown;
}

export function ok<T>(res: Response, data: T, meta?: PageMeta, status = 200) {
  return res.status(status).json({ success: true, data, ...(meta ? { meta } : {}) });
}

export const created = <T>(res: Response, data: T) => ok(res, data, undefined, 201);

export const noContent = (res: Response) => res.status(204).end();

/** Pagination berbasis halaman (admin/list kecil). */
export function pageParams(q: { page?: unknown; pageSize?: unknown }, maxSize = 100) {
  const page = Math.max(1, Number(q.page) || 1);
  const pageSize = Math.min(maxSize, Math.max(1, Number(q.pageSize) || 20));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

/** Cursor opaque = base64url("<ISO date>|<id>") untuk keyset pagination. */
export const encodeCursor = (d: Date, id: string) =>
  Buffer.from(`${d.toISOString()}|${id}`).toString("base64url");

export function decodeCursor(c?: string | null): { date: Date; id: string } | null {
  if (!c) return null;
  try {
    const [iso, id] = Buffer.from(c, "base64url").toString().split("|");
    const date = new Date(iso);
    if (!id || Number.isNaN(date.getTime())) return null;
    return { date, id };
  } catch {
    return null;
  }
}

export const clientIp = (req: Request) => req.ip ?? req.socket.remoteAddress ?? undefined;
