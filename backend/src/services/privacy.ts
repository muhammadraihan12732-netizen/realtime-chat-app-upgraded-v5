import { prisma } from "../config/prisma";

export { DEFAULT_PREFS, decideVisibility, type UserPrefs, type Visibility } from "./privacyCore";
import { DEFAULT_PREFS, decideVisibility, type UserPrefs, type Visibility } from "./privacyCore";

export async function getUserPrefs(userId: string): Promise<UserPrefs> {
  const row = await prisma.userSettings.findUnique({ where: { userId } });
  return row
    ? {
        lastSeenVisibility: row.lastSeenVisibility,
        showOnline: row.showOnline,
        readReceipts: row.readReceipts,
        allowContactRequests: row.allowContactRequests,
        language: row.language,
        timezone: row.timezone,
      }
    : { ...DEFAULT_PREFS };
}

/** Apa yang boleh dilihat SATU viewer terhadap banyak target (daftar chat, anggota grup, kontak, profil). */
export async function visibilityForViewer(viewerId: string, targetIds: string[]): Promise<Map<string, Visibility>> {
  const out = new Map<string, Visibility>();
  const ids = [...new Set(targetIds)];
  if (ids.length === 0) return out;
  const [settings, contacts] = await Promise.all([
    prisma.userSettings.findMany({ where: { userId: { in: ids } }, select: { userId: true, lastSeenVisibility: true, showOnline: true } }),
    // "kontak" = target menyimpan viewer di daftar kontaknya
    prisma.contact.findMany({ where: { ownerId: { in: ids }, contactId: viewerId }, select: { ownerId: true } }),
  ]);
  const byUser = new Map(settings.map((s) => [s.userId, s]));
  const contactOf = new Set(contacts.map((c) => c.ownerId));
  for (const id of ids) {
    const p = byUser.get(id) ?? DEFAULT_PREFS;
    out.set(id, decideVisibility(p, { isSelf: id === viewerId, isContact: contactOf.has(id) }));
  }
  return out;
}

/** Kebalikannya: apa yang boleh dilihat BANYAK viewer terhadap SATU target (siaran user:online / user:offline). */
export async function visibilityForTarget(targetId: string, viewerIds: string[]): Promise<Map<string, Visibility>> {
  const out = new Map<string, Visibility>();
  const ids = [...new Set(viewerIds)];
  if (ids.length === 0) return out;
  const [prefs, contacts] = await Promise.all([
    getUserPrefs(targetId),
    prisma.contact.findMany({ where: { ownerId: targetId, contactId: { in: ids } }, select: { contactId: true } }),
  ]);
  const isContact = new Set(contacts.map((c) => c.contactId));
  for (const id of ids) out.set(id, decideVisibility(prefs, { isSelf: id === targetId, isContact: isContact.has(id) }));
  return out;
}
