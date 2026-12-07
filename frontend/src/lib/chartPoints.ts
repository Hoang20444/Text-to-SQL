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

/** Keep the original column aliases and preserve exact decimal strings in tooltips. */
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

export function chartNumberScale(
  points: ChartPoint[],
  { stacked = false, zero = true, headroom = false } = {},
) {
  let min = zero ? 0 : Infinity;
  let max = zero ? 0 : -Infinity;
  for (const point of points) {
    let negative = 0;
    let positive = 0;
    for (const value of point.series) {
      if (value === null || !Number.isFinite(value)) continue;
      if (value < 0) negative += value;
      else positive += value;
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
    if (stacked) {
      min = Math.min(min, negative);
      max = Math.max(max, positive);
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max))
    return { domain: [0, 1], ticks: [0, 1] };
  if (min === max) {
    const margin = Math.abs(min) * 0.05 || 1;
    min = zero ? Math.min(0, min) : min - margin;
    max = max + margin;
  }
  if (headroom) {
    if (max > 0) max += (max - min) * 0.075;
    if (min < 0) min -= (max - min) * 0.075;
  }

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
type Period = "day" | "month" | "year";

export function observedCalendarGrain(
  points: readonly ChartPoint[],
): Period | undefined {
  if (points.length < 3) return;
  const boundaries = points.map((point) => new Date(point.time ?? NaN));
  if (
    !boundaries.every(
      (date) => date.getUTCDate() === 1 && date.getTime() % 86_400_000 === 0,
    )
  )
    return;
  const yearly = boundaries.every((date) => date.getUTCMonth() === 0);
  const keys = boundaries.map(
    (date) =>
      date.getUTCFullYear() * (yearly ? 1 : 12) +
      (yearly ? 0 : date.getUTCMonth()),
  );
  if (keys.some((value, index) => index > 0 && value === keys[index - 1] + 1))
    return yearly ? "year" : "month";
}

export function breakDailyGaps(points: ChartPoint[]) {
  return breakCalendarGaps(points, "day");
}

export function breakCalendarGaps(points: ChartPoint[], period: Period) {
  const result: ChartPoint[] = [];
  points.forEach((point, index) => {
    const previous = points[index - 1];
    if (previous?.time != null && point.time != null) {
      const date = new Date(previous.time);
      const next =
        period === "day"
          ? previous.time + 86_400_000
          : Date.UTC(
              date.getUTCFullYear() + (period === "year" ? 1 : 0),
              date.getUTCMonth() + (period === "month" ? 1 : 0),
              1,
            );
      if (point.time > next)
        result.push({
          index: -index,
          time: next,
          category: "",
          series: point.series.map(() => null),
          original: point.original.map(() => null),
        });
    }
    result.push(point);
  });
  return result;
}

/** Format the observation granularity. January 1 is displayed as a year only in year-grain data. */
export function chartTimeLabel(
  values: readonly number[],
  locale: string,
  daily = false,
): (value: number) => string {
  const days = [...new Set(values)].sort((a, b) => a - b);
  const dates = days.map((value) => new Date(value));
  const midnight = dates.every(
    (date) =>
      date.getUTCHours() === 0 &&
      date.getUTCMinutes() === 0 &&
      date.getUTCSeconds() === 0,
  );
  const oneYear = dates[0]?.getUTCFullYear() === dates.at(-1)?.getUTCFullYear();
  const oneDay =
    midnight || days.length < 2 ? false : days.at(-1)! - days[0] < 86_400_000;
  const yearBuckets =
    !daily &&
    midnight &&
    dates.length > 1 &&
    dates.every((date) => date.getUTCDate() === 1 && date.getUTCMonth() === 0);
  const monthBuckets =
    !daily &&
    midnight &&
    dates.length > 1 &&
    dates.every((date) => date.getUTCDate() === 1);
  const format = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    ...(oneDay
      ? { hour: "2-digit", minute: "2-digit" }
      : yearBuckets
        ? { year: "numeric" }
        : monthBuckets
          ? { month: "short", ...(!oneYear && { year: "2-digit" }) }
          : {
              day: "numeric",
              month: "short",
              ...(!oneYear && { year: "2-digit" }),
            }),
  });
  return (value) => (Number.isFinite(value) ? format.format(value) : "");
}
