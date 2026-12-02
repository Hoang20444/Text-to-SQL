import type { ChartSpec, QueryResult } from "../api/schema";

type Row = QueryResult["rows"][number];

export type ChartPoint = {
  index: number;
  category: string;
  time: number | null;
  series: (number | null)[];
  original: Row[string][];
};

export function parseChartTime(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(?:$|[T ])/.test(value))
    return null;
  const day = value.slice(0, 10);
  const dayTimestamp = Date.parse(day);
  if (
    !Number.isFinite(dayTimestamp) ||
    new Date(dayTimestamp).toISOString().slice(0, 10) !== day
  )
    return null;
  if (value.length === 10) return dayTimestamp;
  const canonical = value.replace(" ", "T");
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/.test(
      canonical,
    )
  )
    return null;
  // Local timestamps are already expressed in the source warehouse's wall time.
  // Use a fixed coordinate system instead of re-interpreting them in the browser's zone.
  const instant = Date.parse(
    /(?:Z|[+-]\d{2}:?\d{2})$/.test(canonical) ? canonical : canonical + "Z",
  );
  return Number.isFinite(instant) ? instant : null;
}

/** Keep source aliases out of Recharts property paths and preserve decimals in tooltips. */
export function chartPoints(
  result: QueryResult,
  spec: ChartSpec,
  rows: Row[] = result.rows,
): ChartPoint[] {
  return rows.map((row, index) => {
    const category = spec.x ? row[spec.x] : null;
    const original = spec.series.map(({ column }) => row[column] ?? null);
    return {
      index,
      category: String(category ?? "NULL"),
      time: parseChartTime(category),
      series: original.map((value) => (value == null ? null : Number(value))),
      original,
    };
  });
}

export function rankChartPoints(points: ChartPoint[]): ChartPoint[] {
  return [...points].sort((left, right) => {
    const a = left.series[0];
    const b = right.series[0];
    if (a == null) return b == null ? left.index - right.index : 1;
    if (b == null) return -1;
    return b - a || left.index - right.index;
  });
}

export function chartNumberScale(points: ChartPoint[]) {
  let min = 0;
  let max = 0;
  for (const point of points) {
    for (const value of point.series) {
      if (value !== null && Number.isFinite(value)) {
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
    }
  }
  if (min === max) max = 1;

  const rawStep = (max - min) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const step =
    ([1, 2, 2.5, 5, 10].find((mark) => mark * magnitude >= rawStep) ?? 10) *
    magnitude;
  if (!step || !Number.isFinite(step))
    return { domain: [min, max], ticks: [min, max] };
  const lower = Math.floor(min / step);
  const upper = Math.ceil(max / step);
  const ticks = Array.from({ length: upper - lower + 1 }, (_, index) =>
    Number(((lower + index) * step).toPrecision(12)),
  );
  return { domain: [ticks[0], ticks[ticks.length - 1]], ticks };
}

/** Insert visual gaps only for explicitly daily series. The displayed row count excludes markers. */
export function breakDailyGaps(points: ChartPoint[]) {
  const result: ChartPoint[] = [];
  points.forEach((point, index) => {
    const previous = points[index - 1];
    if (
      previous?.time != null &&
      point.time != null &&
      point.time - previous.time > 86_400_000
    ) {
      result.push({
        index: -index,
        time: previous.time + 86_400_000,
        category: "",
        series: point.series.map(() => null),
        original: point.original.map(() => null),
      });
    }
    result.push(point);
  });
  return result;
}
