import { publicUrl } from "./storage";

/** Bentuk user yang aman dilihat orang lain: tanpa email, hash, atau data privat. */
export const publicUserSelect = {
  id: true,
  username: true,
  lastSeenAt: true,
  profile: { select: { displayName: true, avatarKey: true, bio: true } },
} as const;

export const miniUserSelect = {
  id: true,
  username: true,
  profile: { select: { displayName: true, avatarKey: true } },
} as const;

type MiniUser = {
  id: string;
  username: string;
  profile: { displayName: string; avatarKey: string | null } | null;
};

export const presentMini = (u: MiniUser | null | undefined) =>
  u
    ? {
        id: u.id,
        username: u.username,
        displayName: u.profile?.displayName ?? u.username,
        avatarUrl: publicUrl(u.profile?.avatarKey),
      }
    : null;

/**
 * `vis` berasal dari pengaturan privasi user yang bersangkutan (services/privacy.ts).
 * Tanpa `vis` semuanya terlihat (dipakai untuk melihat diri sendiri).
 */
export const presentPublicUser = (
  u: MiniUser & { lastSeenAt: Date | null; profile: (MiniUser["profile"] & { bio?: string | null }) | null },
  online = false,
  vis: { online: boolean; lastSeen: boolean } = { online: true, lastSeen: true }
) => {
  const showOnline = online && vis.online;
  return {
    ...presentMini(u)!,
    bio: u.profile?.bio ?? null,
    online: showOnline,
    lastSeenAt: showOnline || !vis.lastSeen ? null : u.lastSeenAt,
  };
};
