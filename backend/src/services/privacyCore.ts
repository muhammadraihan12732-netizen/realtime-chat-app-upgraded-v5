import type { LastSeenVisibility } from "@prisma/client";

export interface UserPrefs {
  lastSeenVisibility: LastSeenVisibility;
  showOnline: boolean;
  readReceipts: boolean;
  allowContactRequests: boolean;
  language: string;
  timezone: string;
}

/** Nilai bila user belum pernah menyimpan pengaturan (baris UserSettings dibuat lazily). */
export const DEFAULT_PREFS: UserPrefs = {
  lastSeenVisibility: "EVERYONE",
  showOnline: true,
  readReceipts: true,
  allowContactRequests: true,
  language: "id",
  timezone: "Asia/Jakarta",
};

export interface Visibility {
  /** Boleh melihat indikator "online"? */
  online: boolean;
  /** Boleh melihat "terakhir dilihat"? */
  lastSeen: boolean;
}

/**
 * Aturan privasi presence (fungsi murni):
 *  - Diri sendiri selalu melihat semuanya.
 *  - showOnline=false → orang lain TIDAK melihat online maupun terakhir dilihat
 *    (kalau "terakhir dilihat" tetap tampil, orang bisa menyimpulkan kapan user online).
 *  - lastSeenVisibility membatasi siapa yang boleh melihat "terakhir dilihat": EVERYONE / CONTACTS / NOBODY.
 */
export function decideVisibility(prefs: Pick<UserPrefs, "lastSeenVisibility" | "showOnline">, rel: { isSelf: boolean; isContact: boolean }): Visibility {
  if (rel.isSelf) return { online: true, lastSeen: true };
  if (!prefs.showOnline) return { online: false, lastSeen: false };
  const lastSeen =
    prefs.lastSeenVisibility === "EVERYONE" ? true : prefs.lastSeenVisibility === "CONTACTS" ? rel.isContact : false;
  return { online: true, lastSeen };
}
