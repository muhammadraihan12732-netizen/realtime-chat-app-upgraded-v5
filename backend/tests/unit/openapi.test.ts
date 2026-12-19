import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildOpenApi, routeTable } from "../../src/openapi";

/** Router → prefix mount (harus sama dengan src/app.ts). */
const MOUNT: Record<string, string> = {
  authRouter: "/auth", usersRouter: "/users", contactsRouter: "/contacts",
  conversationsRouter: "/conversations", messagesRouter: "/messages", uploadsRouter: "/uploads",
  linksRouter: "/links", notificationsRouter: "/notifications", trackingRouter: "/tracking",
  publicTrackingRouter: "/tracking", dashboardRouter: "/dashboard", analyticsRouter: "/analytics",
  activityRouter: "/activity", adminRouter: "/admin", groupsRouter: "/groups",
  settingsRouter: "/settings", reportsRouter: "/reports", insightsRouter: "/insights",
};
const FILES = [
  "auth/auth.routes.ts", "users/users.routes.ts", "contacts/contacts.routes.ts",
  "conversations/conversations.routes.ts", "uploads/uploads.routes.ts", "links/links.routes.ts",
  "notifications/notifications.routes.ts", "tracking/tracking.routes.ts",
  "dashboard/dashboard.routes.ts", "admin/admin.routes.ts", "groups/groups.routes.ts",
  "settings/settings.routes.ts", "reports/reports.routes.ts", "insights/insights.routes.ts",
];

export function actualRoutes(): Set<string> {
  const out = new Set<string>();
  const re = /\b(\w+Router)\s*\.\s*(get|post|put|patch|delete)\s*\(\s*"([^"]*)"/g;
  for (const f of FILES) {
    const src = readFileSync(join(__dirname, "../../src/modules", f), "utf8");
    for (const m of src.matchAll(re)) {
      const [, router, method, path] = m;
      const prefix = MOUNT[router];
      if (prefix === undefined) continue;
      const p = (prefix + (path === "/" ? "" : path)).replace(/:(\w+)/g, "{$1}");
      out.add(`${method.toUpperCase()} ${p}`);
    }
  }
  return out;
}

const documented = () => new Set(Object.values(routeTable).flat().map(([m, p]) => `${m.toUpperCase()} ${p}`));

describe("OpenAPI ↔ router", () => {
  it("setiap rute di kode terdokumentasi", () => {
    const missing = [...actualRoutes()].filter((r) => !documented().has(r));
    expect(missing).toEqual([]);
  });
  it("tidak ada rute dokumentasi yang tidak ada di kode", () => {
    const ghost = [...documented()].filter((r) => !actualRoutes().has(r));
    expect(ghost).toEqual([]);
  });
  it("spesifikasi valid: tiap path-param dideklarasikan, rute publik tanpa security", () => {
    const spec = buildOpenApi() as { paths: Record<string, Record<string, { parameters?: { name: string }[]; security?: unknown[] }>> };
    for (const [path, ops] of Object.entries(spec.paths)) {
      const names = [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
      for (const op of Object.values(ops)) expect((op.parameters ?? []).map((p) => p.name).sort()).toEqual(names.sort());
    }
    expect(spec.paths["/auth/login"].post.security).toEqual([]);
    expect(spec.paths["/users/me"].get.security).toBeUndefined();
  });
});
