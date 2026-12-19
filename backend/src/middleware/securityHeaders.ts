import type { RequestHandler } from "express";

/**
 * Header keamanan tambahan (aditif di atas Helmet) untuk seluruh respons API.
 * Tidak mengubah perilaku CORS/CSP yang sudah ada; hanya memperkuat kebijakan browser.
 */
export const upgradeSecurityHeaders: RequestHandler = (_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
  res.setHeader("X-DNS-Prefetch-Control", "off");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Resource-Policy", "same-site");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()");
  res.setHeader("X-API-Version", "v1");
  next();
};
