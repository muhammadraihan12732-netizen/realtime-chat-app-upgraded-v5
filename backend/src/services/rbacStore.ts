import { prisma } from "../config/prisma";
import { logger } from "../config/logger";
import { setEffectivePermissions } from "../config/rbac";

/** Memuat izin tiap role dari database ke cache proses. Gagal → cache lama tetap dipakai. */
export async function refreshPermissions(): Promise<boolean> {
  try {
    const roles = await prisma.role.findMany({ select: { name: true, permissions: { select: { key: true } } } });
    setEffectivePermissions(Object.fromEntries(roles.map((r) => [r.name, r.permissions.map((p) => p.key)])));
    return true;
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "gagal memuat izin role dari database, memakai cache sebelumnya");
    return false;
  }
}

/**
 * Perubahan izin dari instance lain sampai ke proses ini paling lambat `intervalMs` (default 30 dtk).
 * Instance yang menyimpan perubahan memanggil `refreshPermissions()` langsung sehingga berlaku seketika.
 */
export function startPermissionRefresh(intervalMs = 30_000): NodeJS.Timeout {
  const t = setInterval(() => void refreshPermissions(), intervalMs);
  t.unref();
  return t;
}
