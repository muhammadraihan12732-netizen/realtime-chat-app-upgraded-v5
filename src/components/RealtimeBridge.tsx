"use client";

import { useEffect } from "react";
import { useAuth } from "@/store/auth";
import { useNotifs } from "@/store/notifications";
import { connectSocket } from "@/lib/socket";
import { toast } from "@/store/toast";

/**
 * Menghubungkan event socket ke store. Tidak merender apa pun.
 * Mode demo: connectSocket() mengembalikan null → tidak ada yang terpasang.
 */
export function RealtimeBridge() {
  const status = useAuth((s) => s.status);

  useEffect(() => {
    if (status !== "authenticated") return;
    void useNotifs.getState().load();
    const s = connectSocket();
    if (!s) return;

    const onNew = (n: Parameters<ReturnType<typeof useNotifs.getState>["receive"]>[0]) => {
      useNotifs.getState().receive(n);
      toast.info(n.title);
    };
    const onRead = ({ id }: { id: string }) => useNotifs.getState().applyRead(id);
    const onReadAll = () => useNotifs.getState().applyReadAll();
    const onRevoked = () => toast.error("Sesimu dicabut oleh administrator.");

    s.on("notification:new", onNew);
    s.on("notification:read", onRead);
    s.on("notification:read-all", onReadAll);
    s.on("auth:revoked", onRevoked);
    return () => {
      s.off("notification:new", onNew);
      s.off("notification:read", onRead);
      s.off("notification:read-all", onReadAll);
      s.off("auth:revoked", onRevoked);
    };
  }, [status]);

  return null;
}
