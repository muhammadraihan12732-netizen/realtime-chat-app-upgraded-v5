import { describe, expect, it } from "vitest";
import { LightweightEventQueue } from "../../src/services/eventQueue";

describe("LightweightEventQueue", () => {
  it("memproses event, handler wildcard, dan mencatat statistik", async () => {
    const queue = new LightweightEventQueue({ maxRecent: 3, maxDeadLetters: 2, maxAttempts: 2, handlerTimeoutMs: 200 });
    const seen: string[] = [];
    const offWildcard = queue.on("*", (event) => {
      seen.push(`*:${event.type}`);
    });
    const offSearch = queue.on<{ count: number }>("search", (event) => {
      seen.push(`search:${event.payload.count}`);
    });

    queue.publish("search", { count: 2 });
    queue.publish("export", { rows: 1 });
    queue.publish("search", { count: 3 });
    queue.publish("overflow", {});
    await queue.flush();

    expect(seen).toContain("search:2");
    expect(seen).toContain("search:3");
    expect(seen.filter((s) => s === "*:overflow")).toHaveLength(1);
    const stats = queue.stats();
    expect(stats.enqueued).toBe(4);
    expect(stats.processed).toBe(4);
    expect(stats.failedAttempts).toBe(0);
    expect(stats.deadLettered).toBe(0);
    expect(stats.pending).toBe(0);
    expect(stats.recent).toHaveLength(3);
    expect(stats.recent[0].type).toBe("export");

    offSearch();
    offWildcard();
    queue.publish("search", { count: 9 });
    await queue.flush();
    expect(seen).not.toContain("search:9");
    expect(queue.stats().handlers).toBe(0);
  });

  it("melakukan retry lalu memindahkan event gagal ke dead-letter", async () => {
    const queue = new LightweightEventQueue({ maxAttempts: 2, handlerTimeoutMs: 200 });
    let attempts = 0;
    let shouldFail = true;
    queue.on("flaky", () => {
      attempts += 1;
      if (shouldFail) throw new Error("gagal sementara");
    });
    queue.publish("flaky", {});
    await queue.flush();
    let stats = queue.stats();
    expect(attempts).toBe(2);
    expect(stats.deadLettered).toBe(1);
    expect(stats.failedAttempts).toBe(2);
    expect(stats.deadLetters).toHaveLength(1);
    expect(stats.deadLetters[0].attempts).toBe(2);

    shouldFail = false;
    queue.publish("flaky", {});
    await queue.flush();
    stats = queue.stats();
    expect(stats.processed).toBe(1);
    expect(stats.deadLettered).toBe(1);
  });

  it("menghentikan handler yang menggantung lewat timeout", async () => {
    const queue = new LightweightEventQueue({ maxAttempts: 1, handlerTimeoutMs: 15 });
    queue.on("slow", () => new Promise<void>(() => {}));
    queue.publish("slow", {});
    await queue.flush(1_000);
    const stats = queue.stats();
    expect(stats.deadLettered).toBe(1);
    expect(stats.failedAttempts).toBe(1);
  });

  it("menolak tipe event kosong dan bisa di-reset", async () => {
    const queue = new LightweightEventQueue();
    expect(() => queue.publish("  ", {})).toThrow();
    expect(() => queue.on("", () => {})).toThrow();
    queue.publish("ok", {});
    await queue.flush();
    queue.reset();
    expect(queue.stats().enqueued).toBe(0);
    expect(queue.stats().recent).toEqual([]);
  });
});
