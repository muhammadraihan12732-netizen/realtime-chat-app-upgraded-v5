import { API_URL, DEMO } from "./config";

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

/** Galat dari API (atau jaringan). `status` 0 = tidak ada respons sama sekali. */
export class ApiRequestError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
    this.name = "ApiRequestError";
  }
  /** Pesan per-field untuk galat validasi: { "password": "Harus ada angka" } */
  fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    if (Array.isArray(this.details)) {
      for (const d of this.details as { path?: string; message?: string }[]) {
        if (d?.path && d.message && !out[d.path]) out[d.path] = d.message;
      }
    }
    return out;
  }
}

// Access token HANYA di memori (bukan localStorage) → tidak bisa dibaca skrip pihak ketiga.
// Refresh token ada di cookie httpOnly yang dikelola server.
let accessToken: string | null = null;
let onAuthLost: (() => void) | null = null;
const tokenListeners = new Set<(t: string | null) => void>();

export const getAccessToken = () => accessToken;
export function setAccessToken(t: string | null) {
  accessToken = t;
  tokenListeners.forEach((fn) => fn(t));
}
export const onAccessToken = (fn: (t: string | null) => void) => {
  tokenListeners.add(fn);
  return () => void tokenListeners.delete(fn);
};
/** Dipanggil bila sesi tidak bisa dipulihkan lagi (refresh gagal). */
export const setAuthLostHandler = (fn: (() => void) | null) => void (onAuthLost = fn);

interface Envelope<T> {
  success: boolean;
  data?: T;
  meta?: unknown;
  error?: ApiErrorBody;
}

// Banyak request yang kena 401 bersamaan → hanya SATU refresh (refresh token berotasi; dua refresh paralel
// akan terdeteksi sebagai pemakaian ulang dan mencabut sesi).
let refreshing: Promise<boolean> | null = null;

export function refreshSession(): Promise<boolean> {
  if (DEMO) return Promise.resolve(false);
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const res = await fetch(`${API_URL}/auth/refresh`, { method: "POST", credentials: "include" });
        if (!res.ok) return false;
        const body = (await res.json()) as Envelope<{ accessToken: string }>;
        if (!body.success || !body.data?.accessToken) return false;
        setAccessToken(body.data.accessToken);
        return true;
      } catch {
        return false;
      } finally {
        setTimeout(() => (refreshing = null), 0);
      }
    })();
  }
  return refreshing;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  /** false = jangan kirim Authorization & jangan coba refresh (endpoint publik) */
  auth?: boolean;
  signal?: AbortSignal;
}

function buildUrl(path: string, query?: RequestOptions["query"]) {
  const qs = new URLSearchParams();
  if (query) for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  const s = qs.toString();
  return `${API_URL}${path}${s ? `?${s}` : ""}`;
}

async function parse<T>(res: Response): Promise<{ data: T; meta?: unknown }> {
  if (res.status === 204) return { data: undefined as T };
  let body: Envelope<T> | null = null;
  try {
    body = (await res.json()) as Envelope<T>;
  } catch {
    /* bukan JSON */
  }
  if (!res.ok || !body?.success) {
    const e = body?.error;
    throw new ApiRequestError(res.status, e?.code ?? "HTTP_ERROR", e?.message ?? `Permintaan gagal (${res.status})`, e?.details);
  }
  return { data: body.data as T, meta: body.meta };
}

/** Panggilan API dengan Authorization + retry SEKALI setelah refresh bila 401. Mengembalikan data & meta. */
export async function apiFull<T>(path: string, opts: RequestOptions = {}): Promise<{ data: T; meta?: unknown }> {
  if (DEMO) throw new ApiRequestError(0, "DEMO_MODE", "Mode demo: backend tidak dikonfigurasi");
  const { method = "GET", body, query, auth = true, signal } = opts;

  const send = () => {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
    return fetch(buildUrl(path, query), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: "include",
      signal,
    });
  };

  let res: Response;
  try {
    res = await send();
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiRequestError(0, "NETWORK", "Tidak bisa menghubungi server. Periksa koneksi internetmu.");
  }

  if (res.status === 401 && auth) {
    if (await refreshSession()) {
      try {
        res = await send();
      } catch {
        throw new ApiRequestError(0, "NETWORK", "Tidak bisa menghubungi server. Periksa koneksi internetmu.");
      }
    }
    if (res.status === 401) {
      setAccessToken(null);
      onAuthLost?.();
    }
  }
  return parse<T>(res);
}

export async function api<T>(path: string, opts?: RequestOptions): Promise<T> {
  return (await apiFull<T>(path, opts)).data;
}

/** Unduh respons mentah (bukan amplop JSON), mis. ekspor data. Auth + retry satu kali setelah refresh. */
export async function apiBlob(path: string): Promise<Blob> {
  if (DEMO) throw new ApiRequestError(0, "DEMO_MODE", "Mode demo: backend tidak dikonfigurasi");
  const send = () =>
    fetch(buildUrl(path), { headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {}, credentials: "include" });
  let res: Response;
  try {
    res = await send();
    if (res.status === 401 && (await refreshSession())) res = await send();
  } catch {
    throw new ApiRequestError(0, "NETWORK", "Tidak bisa menghubungi server. Periksa koneksi internetmu.");
  }
  if (!res.ok) {
    let e: ApiErrorBody | undefined;
    try {
      e = ((await res.json()) as Envelope<unknown>).error;
    } catch {
      /* bukan JSON */
    }
    throw new ApiRequestError(res.status, e?.code ?? "HTTP_ERROR", e?.message ?? `Permintaan gagal (${res.status})`, e?.details);
  }
  return res.blob();
}
