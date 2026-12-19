export type QueryControls = {
  page: number;
  pageSize: number;
  skip: number;
  sort: "asc" | "desc";
  search?: string;
};

const integerInRange = (value: unknown, fallback: number, min: number, max: number) => {
  const parsed = typeof value === "string" || typeof value === "number" ? Number(value) : NaN;
  return Number.isInteger(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
};

/** Shared safe pagination parsing for new list endpoints. */
export function parseQueryControls(query: Record<string, unknown>): QueryControls {
  const page = integerInRange(query.page, 1, 1, 1_000_000);
  const pageSize = integerInRange(query.pageSize, 20, 1, 100);
  const rawSort = query.sort;
  const search = typeof query.search === "string" ? query.search.trim().slice(0, 120) : undefined;
  return {
    page,
    pageSize,
    skip: (page - 1) * pageSize,
    sort: rawSort === "asc" ? "asc" : "desc",
    ...(search ? { search } : {}),
  };
}
