import crypto from "node:crypto";

/**
 * Sidik error: nama + baris stack pertama (tanpa nomor baris dinamis pada pesan), supaya error yang sama
 * dari ribuan request dihitung SATU kali. Fungsi murni → mudah diuji.
 */
export function errorFingerprint(err: { name?: string; stack?: string; message?: string }): string {
  const firstFrame = (err.stack ?? "").split("\n").find((l) => l.trim().startsWith("at ")) ?? err.message ?? "";
  return crypto.createHash("sha1").update(`${err.name ?? "Error"}|${firstFrame.trim()}`).digest("hex").slice(0, 12);
}
