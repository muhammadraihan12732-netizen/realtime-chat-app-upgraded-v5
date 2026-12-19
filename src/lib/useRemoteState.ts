"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { DEMO } from "@/lib/config";
import { toast } from "@/store/toast";

/**
 * State yang tersimpan di server dengan penyimpanan OPTIMISTIS per-perubahan:
 * UI langsung berubah, PATCH dikirim, dan bila gagal nilai dikembalikan + toast galat.
 * Mode demo: hanya state lokal.
 *
 * `patch` dikirim berurutan per field supaya respons lama tidak menimpa perubahan yang lebih baru.
 */
export function useRemoteState<T extends object>(path: string, demoDefault: T, patchPath = path) {
  const [value, setValue] = useState<T>(demoDefault);
  const [loading, setLoading] = useState(!DEMO);
  const [error, setError] = useState(false);
  const chain = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    if (DEMO) return;
    let cancelled = false;
    api<T>(path)
      .then((v) => !cancelled && setValue(v))
      .catch(() => !cancelled && setError(true))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [path]);

  const patch = useCallback(
    (change: Partial<T>) => {
      let prev: T | undefined;
      setValue((v) => {
        prev = v;
        return { ...v, ...change };
      });
      if (DEMO) return;
      chain.current = chain.current.then(async () => {
        try {
          const saved = await api<T>(patchPath, { method: "PATCH", body: change });
          setValue(saved);
        } catch (e) {
          // kembalikan HANYA field yang gagal (perubahan lain yang sudah sukses tidak ikut terbatalkan)
          setValue((v) => {
            const reverted = { ...v };
            for (const k of Object.keys(change) as (keyof T)[]) if (prev) reverted[k] = prev[k];
            return reverted;
          });
          toast.error((e as Error).message || "Gagal menyimpan pengaturan");
        }
      });
    },
    [patchPath]
  );

  return { value, loading, error, patch };
}
