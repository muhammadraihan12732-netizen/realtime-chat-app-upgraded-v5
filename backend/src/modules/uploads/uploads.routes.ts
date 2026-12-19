import { Router } from "express";
import { z } from "zod";
import { authenticate, me } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { rateLimit } from "../../middleware/rateLimit";
import { asyncHandler, ok } from "../../utils/http";
import { forbidden } from "../../utils/errors";
import { presignUpload, signedGetUrl } from "../../services/storage";
import { authorizeAttachmentAccess } from "../conversations/chat.service";

export const uploadsRouter = Router();
uploadsRouter.use(authenticate);

/**
 * Langkah 1: klien meminta POST policy bertanda tangan. Server memaksa tipe & batas ukuran di sisi S3.
 * Langkah 2: klien meng-upload langsung ke S3/MinIO (tanpa melewati API).
 * Langkah 3: klien memakai `key` saat mengirim pesan / memperbarui avatar; server memverifikasi objeknya.
 */
uploadsRouter.post(
  "/presign",
  rateLimit({ name: "presign", windowSec: 60, max: 30, by: "user" }),
  validate({
    body: z
      .object({
        purpose: z.enum(["avatar", "chat-image", "chat-file", "chat-audio"]),
        mimeType: z.string().min(3).max(100),
        size: z.number().int().positive(),
      })
      .strict(),
  }),
  asyncHandler(async (req, res) => {
    const { purpose, mimeType, size } = req.body;
    ok(res, await presignUpload(purpose, me(req).id, mimeType, size));
  })
);

/** URL unduh sementara untuk file chat — hanya untuk anggota percakapan terkait atau pemilik file. */
uploadsRouter.get(
  "/download",
  validate({ query: z.object({ key: z.string().min(5).max(200) }) }),
  asyncHandler(async (req, res) => {
    const key = (req.query as { key: string }).key;
    if (key.includes("..")) throw forbidden();
    if (!key.startsWith("public/")) {
      if (!key.startsWith(`chat/${me(req).id}/`)) await authorizeAttachmentAccess(me(req).id, key);
    }
    ok(res, { url: await signedGetUrl(key, 300), expiresInSeconds: 300 });
  })
);
