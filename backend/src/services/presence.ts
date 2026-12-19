import { redis } from "../config/redis";

/**
 * Presence multi-device & multi-instance:
 * set Redis `presence:<userId>` berisi id socket aktif. Online bila set tidak kosong.
 * Key diberi TTL dan diperbarui heartbeat; jika sebuah instance mati mendadak,
 * entri basi hilang sendiri tanpa membuat user "online selamanya".
 */
const key = (userId: string) => `presence:${userId}`;
const TTL = 90;

export async function addSocket(userId: string, socketId: string): Promise<boolean> {
  const before = await redis.scard(key(userId));
  await redis.multi().sadd(key(userId), socketId).expire(key(userId), TTL).exec();
  return before === 0; // true = baru saja menjadi online
}

export async function refreshSocket(userId: string, socketId: string) {
  await redis.multi().sadd(key(userId), socketId).expire(key(userId), TTL).exec();
}

export async function removeSocket(userId: string, socketId: string): Promise<boolean> {
  await redis.srem(key(userId), socketId);
  return (await redis.scard(key(userId))) === 0; // true = sekarang offline
}

export async function isOnline(userId: string): Promise<boolean> {
  return (await redis.scard(key(userId))) > 0;
}

export async function onlineSet(userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const pipe = redis.pipeline();
  userIds.forEach((id) => pipe.scard(key(id)));
  const res = await pipe.exec();
  const out = new Set<string>();
  res?.forEach((r, i) => {
    if (!r[0] && Number(r[1]) > 0) out.add(userIds[i]);
  });
  return out;
}

/** Hitung user online secara global (SCAN, dipakai dashboard & di-cache oleh pemanggil). */
export async function countOnline(): Promise<number> {
  let cursor = "0";
  let n = 0;
  do {
    const [next, keys] = await redis.scan(cursor, "MATCH", "presence:*", "COUNT", 500);
    cursor = next;
    if (keys.length) {
      const pipe = redis.pipeline();
      keys.forEach((k) => pipe.scard(k));
      const res = await pipe.exec();
      res?.forEach((r) => {
        if (!r[0] && Number(r[1]) > 0) n++;
      });
    }
  } while (cursor !== "0");
  return n;
}
