import Link from "next/link";
import { BigNumber } from "@/components/motion/BigNumber";
import { FadeIn } from "@/components/motion/FadeIn";
import { MotionProvider } from "@/components/motion/MotionProvider";

export default function NotFound() {
  return (
    <MotionProvider>
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 text-center">
        <BigNumber value="404" className="text-7xl font-extrabold text-brand-600" />
        <FadeIn delay={0.35} className="flex flex-col items-center gap-3">
          <h1 className="text-2xl font-bold">Halaman tidak ditemukan</h1>
          <p className="muted">Halaman yang kamu cari tidak ada atau sudah dipindahkan.</p>
          <Link href="/dashboard" className="btn-primary mt-2">
            Kembali ke Dashboard
          </Link>
        </FadeIn>
      </div>
    </MotionProvider>
  );
}
