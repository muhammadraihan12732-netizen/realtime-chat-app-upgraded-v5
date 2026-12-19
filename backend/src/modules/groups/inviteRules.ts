/** Batas anggota grup dari pengaturan sistem `chat.max_group_size` (admin bisa mengubahnya). */
export function exceedsCapacity(current: number, adding: number, max: number) {
  return current + adding > max;
}

/** Tautan masih bisa dipakai? (fungsi murni → mudah diuji) */
export function inviteUsable(
  inv: { revokedAt: Date | null; expiresAt: Date | null; maxUses: number | null; uses: number },
  now = new Date()
) {
  if (inv.revokedAt) return false;
  if (inv.expiresAt && inv.expiresAt <= now) return false;
  if (inv.maxUses != null && inv.uses >= inv.maxUses) return false;
  return true;
}
