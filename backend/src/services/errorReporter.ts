import { env } from "../config/env";
import { logger } from "../config/logger";
import { hit } from "../middleware/rateLimit";

import { errorFingerprint } from "../utils/fingerprint";
export { errorFingerprint };

export interface ErrorContext {
  method?: string;
  path?: string;
  userId?: string;
  kind?: "http" | "unhandledRejection" | "uncaughtException";
}

/**
 * Kirim error tak terduga ke webhook (Slack/Discord/Teams-compatible `text`), BILA ERROR_WEBHOOK_URL diisi.
 *  - Satu sidik error dikirim maksimal sekali per 5 menit; total maksimal 20 pesan/menit (anti banjir).
 *  - Yang dikirim: nama, pesan (dipotong), 5 baris stack, method + path (tanpa query string), id user.
 *    TIDAK pernah: body/header/cookie/token request.
 *  - Tidak pernah melempar: pelaporan error tidak boleh menimbulkan error baru.
 */
export async function reportError(err: unknown, ctx: ErrorContext = {}): Promise<boolean> {
  const url = env.ERROR_WEBHOOK_URL;
  if (!url) return false;
  try {
    const e = err instanceof Error ? err : new Error(String(err));
    const fp = errorFingerprint(e);
    if ((await hit(`err:wh:${fp}`, 300)) > 1) return false;
    if ((await hit("err:wh:all", 60)) > 20) return false;

    const stack = (e.stack ?? "").split("\n").slice(0, 6).join("\n");
    const where = ctx.path ? `${ctx.method ?? ""} ${ctx.path.split("?")[0]}` : ctx.kind ?? "";
    const text = `🔥 *${e.name}* di ${env.NODE_ENV} — ${e.message.slice(0, 300)}\n${where ? `lokasi: ${where}\n` : ""}${ctx.userId ? `user: ${ctx.userId}\n` : ""}sidik: ${fp}\n\`\`\`${stack}\`\`\``;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, content: text }), // `text` untuk Slack/Teams, `content` untuk Discord
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) logger.warn({ status: res.status }, "webhook error menolak laporan");
    return res.ok;
  } catch (reportErr) {
    logger.warn({ err: (reportErr as Error).message }, "gagal mengirim laporan error");
    return false;
  }
}
