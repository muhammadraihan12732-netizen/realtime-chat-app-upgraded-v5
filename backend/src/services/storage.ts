import crypto from "node:crypto";
import { GetObjectCommand, HeadObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../config/env";
import { badRequest } from "../utils/errors";

const common = {
  region: env.S3_REGION,
  forcePathStyle: env.S3_FORCE_PATH_STYLE,
  credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
};

/** Dipakai server untuk HeadObject dsb (alamat internal, mis. http://minio:9000). */
const internal = new S3Client({ ...common, endpoint: env.S3_ENDPOINT });
/** Dipakai hanya untuk membuat URL yang akan dibuka BROWSER. */
const external = new S3Client({ ...common, endpoint: env.S3_PUBLIC_ENDPOINT });

export type UploadPurpose = "avatar" | "chat-image" | "chat-file" | "chat-audio";

interface Rule {
  prefix: (userId: string) => string;
  maxBytes: number;
  mimes: string[];
}

const MB = 1024 * 1024;

export const UPLOAD_RULES: Record<UploadPurpose, Rule> = {
  avatar: {
    prefix: (u) => `public/avatars/${u}/`,
    maxBytes: 2 * MB,
    mimes: ["image/jpeg", "image/png", "image/webp"],
  },
  "chat-image": {
    prefix: (u) => `chat/${u}/`,
    maxBytes: 10 * MB,
    mimes: ["image/jpeg", "image/png", "image/webp", "image/gif"],
  },
  "chat-file": {
    prefix: (u) => `chat/${u}/`,
    maxBytes: 25 * MB,
    mimes: [
      "application/pdf",
      "application/zip",
      "application/json",
      "text/plain",
      "text/csv",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ],
  },
  "chat-audio": {
    prefix: (u) => `chat/${u}/`,
    maxBytes: 15 * MB,
    mimes: ["audio/mpeg", "audio/mp4", "audio/ogg", "audio/webm", "audio/wav"],
  },
};

const EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
  "application/pdf": "pdf", "application/zip": "zip", "application/json": "json",
  "text/plain": "txt", "text/csv": "csv", "audio/mpeg": "mp3", "audio/mp4": "m4a",
  "audio/ogg": "ogg", "audio/webm": "webm", "audio/wav": "wav",
};

/** Satu-satunya tempat yang menentukan key objek → ekstensi tidak pernah berasal dari input user. */
export function buildKey(purpose: UploadPurpose, userId: string, mime: string) {
  return `${UPLOAD_RULES[purpose].prefix(userId)}${crypto.randomUUID()}.${EXT[mime] ?? "bin"}`;
}

export async function presignUpload(purpose: UploadPurpose, userId: string, mime: string, size: number) {
  const rule = UPLOAD_RULES[purpose];
  if (!rule.mimes.includes(mime)) throw badRequest("Tipe file tidak diizinkan");
  if (size <= 0 || size > rule.maxBytes) {
    throw badRequest(`Ukuran file maksimal ${Math.round(rule.maxBytes / MB)} MB`);
  }
  const key = buildKey(purpose, userId, mime);
  // POST policy dapat MEMAKSA batas ukuran & Content-Type di sisi S3 (presigned PUT tidak bisa).
  const post = await createPresignedPost(external, {
    Bucket: env.S3_BUCKET,
    Key: key,
    Conditions: [
      ["content-length-range", 1, rule.maxBytes],
      ["eq", "$Content-Type", mime],
    ],
    Fields: { "Content-Type": mime },
    Expires: 300,
  });
  return { key, url: post.url, fields: post.fields, expiresInSeconds: 300 };
}

export const signedGetUrl = (key: string, expiresIn = 3600) =>
  getSignedUrl(external, new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: key }), { expiresIn });

export const publicUrl = (key: string | null | undefined) =>
  key && key.startsWith("public/") ? `${env.S3_PUBLIC_ENDPOINT}/${env.S3_BUCKET}/${key}` : null;

/** Memastikan objek benar-benar ada & ukurannya cocok (anti klaim palsu di payload pesan). */
export async function headObject(key: string): Promise<{ size: number; contentType?: string } | null> {
  try {
    const r = await internal.send(new HeadObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
    return { size: Number(r.ContentLength ?? 0), contentType: r.ContentType };
  } catch {
    return null;
  }
}
