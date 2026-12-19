import dns from "node:dns/promises";
import net from "node:net";
import { Router } from "express";
import { z } from "zod";
import { request } from "undici";
import { authenticate } from "../../middleware/auth";
import { rateLimit } from "../../middleware/rateLimit";
import { validate } from "../../middleware/validate";
import { redis } from "../../config/redis";
import { sha256 } from "../../utils/crypto";
import { badRequest } from "../../utils/errors";
import { asyncHandler, ok } from "../../utils/http";

export const linksRouter = Router();
linksRouter.use(authenticate);

/** Blokir alamat privat/loopback/link-local agar endpoint ini tidak bisa dipakai untuk SSRF. */
function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 10 || a === 127 || a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    );
  }
  const v = ip.toLowerCase();
  return v === "::1" || v === "::" || v.startsWith("fe80") || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("::ffff:");
}

async function assertPublicUrl(raw: string): Promise<URL> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw badRequest("URL tidak valid");
  }
  if (!["http:", "https:"].includes(u.protocol)) throw badRequest("Hanya http/https");
  if (u.username || u.password) throw badRequest("URL tidak boleh berisi kredensial");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true }).catch(() => []);
  if (addrs.length === 0 || addrs.some((a) => isPrivateIp(a.address))) throw badRequest("URL tidak dapat diakses");
  return u;
}

const meta = (html: string, names: string[]) => {
  for (const n of names) {
    const re = new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]*content=["']([^"']*)["']`, "i");
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${n}["']`, "i");
    const m = html.match(re) ?? html.match(re2);
    if (m?.[1]) return decode(m[1]);
  }
  return null;
};
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").slice(0, 300);

linksRouter.get(
  "/preview",
  rateLimit({ name: "link-preview", windowSec: 60, max: 20, by: "user" }),
  validate({ query: z.object({ url: z.string().url().max(2000) }) }),
  asyncHandler(async (req, res) => {
    const target = (req.query as { url: string }).url;
    const cacheKey = `linkprev:${sha256(target)}`;
    const cached = await redis.get(cacheKey).catch(() => null);
    if (cached) return ok(res, JSON.parse(cached));

    const url = await assertPublicUrl(target);
    let result: { url: string; title: string | null; description: string | null; image: string | null; siteName: string } = {
      url: url.toString(), title: null, description: null, image: null, siteName: url.hostname,
    };
    try {
      // redirect TIDAK diikuti otomatis (maxRedirections=0) → tidak bisa dialihkan ke alamat internal
      const r = await request(url.toString(), {
        method: "GET",
        maxRedirections: 0,
        headersTimeout: 4000,
        bodyTimeout: 4000,
        headers: { "user-agent": "RealTimeBot/1.0 (link preview)", accept: "text/html" },
      });
      const type = String(r.headers["content-type"] ?? "");
      if (r.statusCode === 200 && type.includes("text/html")) {
        let html = "";
        for await (const chunk of r.body) {
          html += chunk.toString("utf8");
          if (html.length > 200_000) break; // cukup membaca <head>
        }
        r.body.destroy();
        const imgRaw = meta(html, ["og:image", "twitter:image"]);
        let image: string | null = null;
        try {
          if (imgRaw) {
            const abs = new URL(imgRaw, url);
            if (abs.protocol === "https:" || abs.protocol === "http:") image = abs.toString();
          }
        } catch { /* abaikan */ }
        result = {
          ...result,
          title: meta(html, ["og:title", "twitter:title"]) ?? decode(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? "") ?? null,
          description: meta(html, ["og:description", "description", "twitter:description"]),
          image,
          siteName: meta(html, ["og:site_name"]) ?? url.hostname,
        };
      } else {
        r.body.destroy();
      }
    } catch {
      /* gagal → tetap kembalikan hasil minimal */
    }
    await redis.set(cacheKey, JSON.stringify(result), "EX", 3600).catch(() => undefined);
    ok(res, result);
  })
);
