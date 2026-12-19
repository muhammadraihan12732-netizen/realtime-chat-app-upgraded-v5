import type { Metadata } from "next";
import "./globals.css";
import "@/styles/experience-enhancements.css";
import "@/styles/upgrade-modern.css";
import { Overlays } from "@/components/Overlays";
import { ExperienceEnhancer } from "@/components/experience/ExperienceEnhancer";
import { UpgradeExperience } from "@/components/upgrade/UpgradeExperience";

export const metadata: Metadata = {
  title: "RealTime — Chat, Tracking & Dashboard",
  description: "Realtime communication platform frontend",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <body>
        {children}
        <Overlays />
        <ExperienceEnhancer />
        <UpgradeExperience />
      </body>
    </html>
  );
}
