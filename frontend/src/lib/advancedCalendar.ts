import { advancedDayMs, type AdvancedPoint } from "./advancedCharts";

export type CalendarView = "all" | "year" | "month" | "week";
export type CalendarWindow = {
  view: Exclude<CalendarView, "all">;
  range: [string, string];
};

export function advancedDateKey(time: number) {
  return new Date(time).toISOString().slice(0, 10);
}

export function calendarBounds(points: readonly AdvancedPoint[]) {
  return [
    advancedDateKey(points[0].time!),
    advancedDateKey(points.at(-1)!.time!),
  ] as const;
}

export function calendarYears(
  points: readonly AdvancedPoint[],
): CalendarWindow[] {
  const [start, end] = calendarBounds(points);
  const startYear = Number(start.slice(0, 4));
  const endYear = Number(end.slice(0, 4));
  return Array.from({ length: endYear - startYear + 1 }, (_, index) => {
    const year = startYear + index;
    const isoYear = String(year).padStart(4, "0");
    return {
      view: "year",
      range: [`${isoYear}-01-01`, `${isoYear}-12-31`],
    };
  });
}

export function calendarWindow(
  view: CalendarView,
  date: string,
): CalendarWindow | undefined {
  if (view === "all") return undefined;
  if (view === "year")
    return {
      view,
      range: [`${date.slice(0, 4)}-01-01`, `${date.slice(0, 4)}-12-31`],
    };
  if (view === "month") {
    const start = `${date.slice(0, 7)}-01`;
    const next = new Date(start);
    next.setUTCMonth(next.getUTCMonth() + 1);
    return {
      view,
      range: [start, advancedDateKey(next.getTime() - advancedDayMs)],
    };
  }
  const anchor = new Date(date);
  const monday =
    anchor.getTime() - ((anchor.getUTCDay() + 6) % 7) * advancedDayMs;
  return {
    view,
    range: [
      advancedDateKey(monday),
      advancedDateKey(monday + 6 * advancedDayMs),
    ],
  };
}

export function adjacentCalendarDate(
  window: CalendarWindow,
  direction: -1 | 1,
) {
  const boundary = window.range[direction < 0 ? 0 : 1];
  return advancedDateKey(Date.parse(boundary) + direction * advancedDayMs);
}

export function calendarCoverage(
  points: readonly AdvancedPoint[],
  window?: CalendarWindow,
) {
  const years = window ? [window] : calendarYears(points);
  const first = Date.parse(years[0].range[0]);
  const last = Date.parse(years[years.length - 1].range[1]);
  return {
    observed: points.filter(
      ({ time, missing }) => !missing && time! >= first && time! <= last,
    ).length,
    days: (last - first) / advancedDayMs + 1,
  };
}

export function calendarDateKeys({ range }: CalendarWindow) {
  const first = Date.parse(range[0]);
  const last = Date.parse(range[1]);
  return Array.from(
    { length: (last - first) / advancedDayMs + 1 },
    (_, index) => advancedDateKey(first + index * advancedDayMs),
  );
}
