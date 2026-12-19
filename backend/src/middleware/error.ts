import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";
import { ApiError } from "../utils/errors";
import { logger } from "../config/logger";
import { reportError } from "../services/errorReporter";

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({
    success: false,
    error: { code: "NOT_FOUND", message: `Rute ${req.method} ${req.path} tidak ada` },
  });
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof ApiError) {
    return res
      .status(err.status)
      .json({ success: false, error: { code: err.code, message: err.message, details: err.details } });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Input tidak valid",
        details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
    });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return res.status(409).json({ success: false, error: { code: "CONFLICT", message: "Data sudah ada" } });
    }
    if (err.code === "P2025") {
      return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Data tidak ditemukan" } });
    }
  }

  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ success: false, error: { code: "BAD_JSON", message: "JSON tidak valid" } });
  }
  if (err?.type === "entity.too.large") {
    return res.status(413).json({ success: false, error: { code: "PAYLOAD_TOO_LARGE", message: "Payload terlalu besar" } });
  }

  // Error tak terduga: detail hanya ke log, klien menerima pesan generik.
  logger.error({ err, path: req.path, method: req.method }, "unhandled error");
  void reportError(err, { method: req.method, path: req.path, userId: req.user?.id, kind: "http" });
  res.status(500).json({ success: false, error: { code: "INTERNAL", message: "Terjadi kesalahan pada server" } });
};
