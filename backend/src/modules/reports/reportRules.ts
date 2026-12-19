export type ReportStatusName = "OPEN" | "REVIEWING" | "RESOLVED" | "DISMISSED";

export const FINAL: ReportStatusName[] = ["RESOLVED", "DISMISSED"];

/** Alur status laporan (fungsi murni): OPEN → REVIEWING → RESOLVED|DISMISSED; status akhir tidak bisa dibuka lagi. */
export function canTransition(from: ReportStatusName, to: ReportStatusName): boolean {
  if (FINAL.includes(from)) return false;
  if (from === to) return false;
  return to === "REVIEWING" || FINAL.includes(to);
}
