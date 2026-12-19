import { AdvancedTtlCache } from "./advancedCache";

/**
 * Cache TTL + single-flight untuk data turunan modul insights.
 * Kunci selalu menyertakan userId sehingga data satu pengguna tidak pernah
 * tertukar dengan pengguna lain. Process-local; TTL pendek membatasi staleness.
 */
export const insightsCache = new AdvancedTtlCache(400);
const inflight = new Map<string, Promise<unknown>>();

export interface CachedInsightResult<T> {
  value: T;
  hit: boolean;
}

export async function cachedInsight<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<CachedInsightResult<T>> {
  const existingValue = insightsCache.get<T>(key);
  if (existingValue !== undefined) return { value: existingValue, hit: true };

  const existingFlight = inflight.get(key) as Promise<T> | undefined;
  if (existingFlight) return { value: await existingFlight, hit: true };

  const flight = loader()
    .then((value) => {
      insightsCache.set(key, value, ttlMs);
      return value;
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, flight);
  return { value: await flight, hit: false };
}

export function clearInsightsCache(): void {
  insightsCache.clear();
  inflight.clear();
}

export function insightsCacheInfo(): { entries: number; inflight: number } {
  return { entries: insightsCache.size, inflight: inflight.size };
}
