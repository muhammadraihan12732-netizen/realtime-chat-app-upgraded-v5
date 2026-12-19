"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Zap } from "lucide-react";
import { useAuth } from "@/store/auth";
import { toast } from "@/store/toast";
import { RealtimeBridge } from "@/components/RealtimeBridge";

/**
 * Penjaga halaman yang butuh login. Mode demo: langsung lolos. Mode live: pulihkan sesi dari cookie refresh;
 * bila gagal → /login?next=<halaman ini>. Catatan: ini hanya kenyamanan UI — otorisasi sebenarnya selalu di backend.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const { status, bootstrap, signedOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    if (status === "anonymous") {
      if (signedOut) {
        router.replace("/login"); // keluar atas kemauan sendiri: tanpa toast & tanpa ?next
      } else {
        toast.info("Sesi berakhir atau belum masuk. Silakan masuk.");
        router.replace(`/login?next=${encodeURIComponent(pathname)}`);
      }
    }
  }, [status, signedOut, router, pathname]);

  return (
    <>
      <AnimatePresence mode="wait">
        {status !== "authenticated" && (
          <motion.div
            key="gate"
            className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg)]"
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
          >
            <motion.span
              className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-violet-500 text-white"
              animate={{ scale: [1, 1.12, 1], rotate: [0, 8, 0] }}
              transition={{ duration: 1.2, repeat: Infinity, ease: "easeInOut" }}
            >
              <Zap size={26} fill="currentColor" />
            </motion.span>
          </motion.div>
        )}
      </AnimatePresence>
      {status === "authenticated" ? (
        <>
          <RealtimeBridge />
          {children}
        </>
      ) : null}
    </>
  );
}
