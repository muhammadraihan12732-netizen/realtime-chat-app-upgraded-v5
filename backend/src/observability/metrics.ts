import { performance } from "node:perf_hooks";

type MetricSnapshot = {
  requests: number;
  errors: number;
  averageDurationMs: number;
  p95DurationMs: number;
  statusCounts: Record<string, number>;
  routes: Array<{ route: string; count: number; averageDurationMs: number }>;
  startedAt: string;
};

const MAX_SAMPLES = 2_000;
const samples: Array<{ route: string; status: number; durationMs: number; at: number }> = [];
const statusCounts: Record<string, number> = {};
let totalRequests = 0;
let totalErrors = 0;
let totalDuration = 0;
const startedAt = new Date().toISOString();

export function recordRequest(route: string, status: number, durationMs: number) {
  totalRequests += 1;
  if (status >= 500) totalErrors += 1;
  totalDuration += durationMs;
  const bucket = `${Math.floor(status / 100)}xx`;
  statusCounts[bucket] = (statusCounts[bucket] ?? 0) + 1;
  samples.push({ route, status, durationMs, at: Date.now() });
  if (samples.length > MAX_SAMPLES) samples.splice(0, samples.length - MAX_SAMPLES);
}

export function snapshotMetrics(): MetricSnapshot {
  const durations = samples.map((s) => s.durationMs).sort((a, b) => a - b);
  const p95Index = Math.min(durations.length - 1, Math.ceil(durations.length * 0.95) - 1);
  const grouped = new Map<string, { count: number; total: number }>();
  for (const sample of samples) {
    const current = grouped.get(sample.route) ?? { count: 0, total: 0 };
    current.count += 1;
    current.total += sample.durationMs;
    grouped.set(sample.route, current);
  }
  return {
    requests: totalRequests,
    errors: totalErrors,
    averageDurationMs: totalRequests ? Number((totalDuration / totalRequests).toFixed(2)) : 0,
    p95DurationMs: durations.length ? Number(durations[p95Index].toFixed(2)) : 0,
    statusCounts: { ...statusCounts },
    routes: [...grouped.entries()]
      .map(([route, value]) => ({ route, count: value.count, averageDurationMs: Number((value.total / value.count).toFixed(2)) }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20),
    startedAt,
  };
}

export function resetMetricsForTests() {
  samples.length = 0;
  for (const key of Object.keys(statusCounts)) delete statusCounts[key];
  totalRequests = 0;
  totalErrors = 0;
  totalDuration = 0;
}
