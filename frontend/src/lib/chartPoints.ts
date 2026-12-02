import type { ChartSpec, QueryResult } from "../api/schema";

type Row = QueryResult["rows"][number];

export type ChartPoint = {
  index: number;
  category: string;
  time: number | null;
  series: (number | null)[];
  original: Row[string][];
};

/** Keep source aliases out of Recharts property paths and keep original precision for tooltips. */
export function chartPoints(
  result: QueryResult,
  spec: ChartSpec,
  rows: Row[] = result.rows,
): ChartPoint[] {
  return rows.map((row, index) => {
    const category = spec.x ? row[spec.x] : null;
    const date =
      typeof category === "string" && /^\d{4}-\d{2}-\d{2}(?:$|T)/.test(category)
        ? Date.parse(category)
        : NaN;
    const original = spec.series.map(({ column }) => row[column] ?? null);
    return {
      index,
      category: String(category ?? "NULL"),
      time: Number.isFinite(date) ? date : null,
      series: original.map((value) => (value == null ? null : Number(value))),
      original,
    };
  });
}
