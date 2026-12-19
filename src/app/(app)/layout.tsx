import { Sidebar } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
import { AuthGate } from "@/components/AuthGate";
import { MotionProvider } from "@/components/motion/MotionProvider";
import { AppMain } from "@/components/parallax";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <MotionProvider>
      <AuthGate>
      <div className="flex h-screen overflow-hidden">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar />
          <AppMain>{children}</AppMain>
        </div>
      </div>
      </AuthGate>
    </MotionProvider>
  );
}
