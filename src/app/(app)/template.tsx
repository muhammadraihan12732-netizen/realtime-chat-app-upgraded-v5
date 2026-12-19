import { PageTransition } from "@/components/motion/PageTransition";

/** template.tsx dipasang ulang di setiap navigasi → animasi masuk halaman selalu berjalan. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <PageTransition>{children}</PageTransition>;
}
