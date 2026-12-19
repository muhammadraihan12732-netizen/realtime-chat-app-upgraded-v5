import { randomUUID } from "node:crypto";
import { logger } from "../config/logger";

/**
 * Event queue ringan di dalam proses:
 * - ring buffer event terbaru (bounded) untuk observabilitas,
 * - handler sinkron/asinkron per tipe event (atau wildcard "*"),
 * - retry terbatas + dead-letter, timeout per handler,
 * - statistik untuk endpoint diagnostik.
 * Sengaja process-local & non-durable: bukan pengganti job queue persisten.
 * Payload tidak boleh memuat PII/rahasia; pemanggil hanya mengirim metadata agregat.
 */

export interface QueueEvent<T = unknown> {
  id: string;
  type: string;
  payload: T;
  createdAt: string;
  attempts: number;
}

export type EventHandler<T = unknown> = (event: QueueEvent<T>) => void | Promise<void>;

export interface EventQueueOptions {
  maxRecent?: number;
  maxDeadLetters?: number;
  maxAttempts?: number;
  handlerTimeoutMs?: number;
}

export interface EventQueueStats {
  enqueued: number;
  processed: number;
  failedAttempts: number;
  deadLettered: number;
  pending: number;
  handlers: number;
  recent: QueueEvent[];
  deadLetters: QueueEvent[];
}

export class LightweightEventQueue {
  private readonly handlers = new Map<string, EventHandler[]>();
  private readonly recent: QueueEvent[] = [];
  private readonly deadLetters: QueueEvent[] = [];
  private pending: QueueEvent[] = [];
  private processing = false;
  private enqueued = 0;
  private processed = 0;
  private failedAttempts = 0;
  private deadLettered = 0;
  private readonly maxRecent: number;
  private readonly maxDeadLetters: number;
  private readonly maxAttempts: number;
  private readonly handlerTimeoutMs: number;

  constructor(options: EventQueueOptions = {}) {
    this.maxRecent = Math.max(1, options.maxRecent ?? 150);
    this.maxDeadLetters = Math.max(1, options.maxDeadLetters ?? 30);
    this.maxAttempts = Math.max(1, options.maxAttempts ?? 2);
    this.handlerTimeoutMs = Math.max(10, options.handlerTimeoutMs ?? 750);
  }

  /** Daftarkan handler untuk tipe tertentu; "*" menerima semua event. Mengembalikan fungsi unregister. */
  on<T = unknown>(type: string, handler: EventHandler<T>): () => void {
    const key = type.trim();
    if (!key) throw new Error("Tipe event wajib diisi");
    const list = this.handlers.get(key) ?? [];
    list.push(handler as EventHandler);
    this.handlers.set(key, list);
    return () => {
      const current = this.handlers.get(key);
      if (!current) return;
      const next = current.filter((fn) => fn !== handler);
      if (next.length > 0) this.handlers.set(key, next);
      else this.handlers.delete(key);
    };
  }

  /** Publikasikan event; pemrosesan berjalan asinkron di latar (gunakan flush() di test). */
  publish<T>(type: string, payload: T): QueueEvent<T> {
    const cleanType = type.trim();
    if (!cleanType) throw new Error("Tipe event wajib diisi");
    const event: QueueEvent<T> = {
      id: `evt_${randomUUID()}`,
      type: cleanType,
      payload,
      createdAt: new Date().toISOString(),
      attempts: 0,
    };
    this.enqueued += 1;
    this.recent.push(event);
    while (this.recent.length > this.maxRecent) this.recent.shift();
    this.pending.push(event);
    void this.drain();
    return event;
  }

  private handlersFor(type: string): EventHandler[] {
    return [...(this.handlers.get(type) ?? []), ...(this.handlers.get("*") ?? [])];
  }

  private async runHandler(handler: EventHandler, event: QueueEvent): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        Promise.resolve().then(() => handler(event)),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`handler timeout after ${this.handlerTimeoutMs}ms`)), this.handlerTimeoutMs);
          timer.unref?.();
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async drain(): Promise<void> {
    if (this.processing) return;
    this.processing = true;
    try {
      while (this.pending.length > 0) {
        const event = this.pending.shift()!;
        const handlers = this.handlersFor(event.type);
        if (handlers.length === 0) {
          this.processed += 1;
          continue;
        }
        event.attempts += 1;
        let failed = false;
        for (const handler of handlers) {
          try {
            await this.runHandler(handler, event);
          } catch (err) {
            failed = true;
            this.failedAttempts += 1;
            const message = err instanceof Error ? err.message : String(err);
            logger.warn({ event: event.type, eventId: event.id, attempt: event.attempts, err: message }, "event handler gagal");
          }
        }
        if (!failed) {
          this.processed += 1;
          continue;
        }
        if (event.attempts >= this.maxAttempts) {
          this.deadLettered += 1;
          this.deadLetters.push(event);
          while (this.deadLetters.length > this.maxDeadLetters) this.deadLetters.shift();
        } else {
          // Retry setelah event lain di antrean, beri jeda satu tick agar tidak busy-loop.
          this.pending.push(event);
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
        }
      }
    } finally {
      this.processing = false;
    }
  }

  /** Tunggu sampai antrean saat ini selesai diproses (terutama untuk test/shutdown). */
  async flush(timeoutMs = 5_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (this.pending.length > 0 || this.processing) {
      if (Date.now() > deadline) throw new Error("flush event queue timeout");
      await new Promise<void>((resolve) => setTimeout(resolve, 1));
    }
  }

  stats(): EventQueueStats {
    return {
      enqueued: this.enqueued,
      processed: this.processed,
      failedAttempts: this.failedAttempts,
      deadLettered: this.deadLettered,
      pending: this.pending.length + (this.processing ? 1 : 0),
      handlers: [...this.handlers.values()].reduce((sum, list) => sum + list.length, 0),
      recent: this.recent.slice(-20).map((event) => ({ ...event })),
      deadLetters: this.deadLetters.slice(-10).map((event) => ({ ...event })),
    };
  }

  /** Reset total — hanya untuk unit test yang memakai instance sendiri. */
  reset(): void {
    this.handlers.clear();
    this.recent.length = 0;
    this.deadLetters.length = 0;
    this.pending = [];
    this.processing = false;
    this.enqueued = 0;
    this.processed = 0;
    this.failedAttempts = 0;
    this.deadLettered = 0;
  }
}

/** Antrean global untuk event operasional modul insights (payload non-sensitif). */
export const insightsQueue = new LightweightEventQueue({
  maxRecent: 150,
  maxDeadLetters: 30,
  maxAttempts: 2,
  handlerTimeoutMs: 750,
});

insightsQueue.on("*", (event) => {
  logger.debug({ eventType: event.type, attempts: event.attempts }, "insights event");
});
