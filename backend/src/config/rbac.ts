export const ROLES = ["SUPER_ADMIN", "ADMIN", "MODERATOR", "STAFF", "USER"] as const;
export type RoleName = (typeof ROLES)[number];

/** Makin kecil indeks, makin tinggi level. */
export const roleLevel = (r: string) => {
  const i = ROLES.indexOf(r as RoleName);
  return i === -1 ? 999 : i;
};

export const PERMISSIONS = {
  "dashboard:view": "Melihat dashboard sistem",
  "analytics:view": "Melihat analitik",
  "users:read_all": "Melihat semua pengguna",
  "users:suspend": "Menangguhkan pengguna",
  "users:manage_roles": "Mengubah role pengguna",
  "conversations:moderate": "Memoderasi percakapan & pesan",
  "groups:manage_all": "Mengelola semua grup",
  "notifications:broadcast": "Mengirim pengumuman sistem",
  "tracking:view_all": "Melihat semua sesi tracking",
  "tracking:create_for_others": "Membuat sesi tracking untuk user lain (butuh consent mereka)",
  "audit:view": "Melihat audit log",
  "settings:manage": "Mengubah pengaturan sistem",
} as const;
export type PermissionKey = keyof typeof PERMISSIONS;

const all = Object.keys(PERMISSIONS) as PermissionKey[];

export const ROLE_PERMISSIONS: Record<RoleName, PermissionKey[]> = {
  SUPER_ADMIN: all,
  ADMIN: all.filter((p) => p !== "settings:manage"),
  MODERATOR: ["dashboard:view", "users:read_all", "conversations:moderate", "groups:manage_all", "tracking:view_all"],
  STAFF: ["dashboard:view", "tracking:create_for_others"],
  USER: [],
};

/**
 * Izin yang HANYA boleh dimiliki SUPER_ADMIN. Izin ini juga yang dibutuhkan untuk mengedit izin role,
 * jadi tidak boleh bisa diberikan ke role lain (mencegah eskalasi hak akses).
 */
export const SUPER_ONLY_PERMISSIONS: readonly PermissionKey[] = ["settings:manage"];

/**
 * Menormalkan daftar izin sebuah role (fungsi murni):
 *  - SUPER_ADMIN selalu memegang semua izin (tidak bisa dikurangi → tidak bisa mengunci diri sendiri keluar).
 *  - Kunci yang tidak dikenal dibuang; duplikat dihapus; izin khusus SUPER_ADMIN dibuang untuk role lain.
 */
export function sanitizeRolePermissions(role: string, requested: readonly string[]): PermissionKey[] {
  if (role === "SUPER_ADMIN") return [...all];
  return [...new Set(requested)].filter((p): p is PermissionKey => p in PERMISSIONS && !SUPER_ONLY_PERMISSIONS.includes(p as PermissionKey));
}

const build = (src: Partial<Record<string, readonly string[]>>) =>
  Object.fromEntries(ROLES.map((r) => [r, new Set(sanitizeRolePermissions(r, src[r] ?? ROLE_PERMISSIONS[r]))])) as Record<RoleName, Set<PermissionKey>>;

/**
 * Izin EFEKTIF. Awalnya = default di atas; saat server berjalan di-refresh dari database
 * (services/rbacStore.ts) sehingga Super Admin bisa mengubah izin role tanpa deploy ulang.
 */
let effective = build({});

export const setEffectivePermissions = (fromDb: Partial<Record<string, readonly string[]>>) => {
  effective = build(fromDb);
};
export const resetEffectivePermissions = () => {
  effective = build({});
};
export const getEffectivePermissions = (role: string): PermissionKey[] => [...(effective[role as RoleName] ?? [])];
export const hasPermission = (role: string, perm: PermissionKey) => effective[role as RoleName]?.has(perm) ?? false;
