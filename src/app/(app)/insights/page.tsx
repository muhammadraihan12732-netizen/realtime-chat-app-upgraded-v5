import type { Metadata } from "next";
import { InsightsWorkbench } from "@/components/upgrade/InsightsWorkbench";

export const metadata: Metadata = {
  title: "Insights — RealTime",
  description: "Pencarian fuzzy lintas data, katalog media interaktif, dan ekspor workspace RealTime.",
};

export default function InsightsPage() {
  return <InsightsWorkbench />;
}
