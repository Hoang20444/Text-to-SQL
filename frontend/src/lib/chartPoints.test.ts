import { expect, it } from "vitest";
import { breakDailyGaps, chartPoints, parseChartTime } from "./chartPoints";
import { formatValue } from "./format";
import type { Column, QueryResult } from "../api/schema";

it("keeps literal column aliases, time intervals and original decimal values", () => {
  const metric: Column = {
    name: "gross.total",
    label: "Gross total",
    dataType: "DECIMAL",
    semanticRole: "METRIC",
  };
  const result: QueryResult = {
    columns: [metric],
    rows: [
      { day: "2026-11-01", "gross.total": "9876.12000" },
      { day: "2026-11-11", "gross.total": null },
    ],
    page: 1,
    pageSize: 20,
    returnedRowCount: 2,
    truncated: false,
  };
  const [first, second] = chartPoints(result, {
    type: "line",
    title: "Gross total",
    x: "day",
    series: [{ column: metric.name, label: metric.label }],
  });
  expect(first.original).toEqual(["9876.12000"]);
  expect(first.series).toEqual([9876.12]);
  expect(second.series).toEqual([null]);
  expect(second.time! - first.time!).toBe(10 * 86_400_000);
  expect(formatValue(first.original[0], metric, "en-US")).toBe("9,876.12000");
  expect(formatValue("-0.12000", metric, "vi-VN")).toBe("-0,12000");
});

it("marks an unobserved day as a visual break while preserving the points on either side", () => {
  const monday = {
    index: 0,
    category: "2025-01-06",
    time: parseChartTime("2025-01-06"),
    series: [3.15],
    original: ["3.15"],
  };
  const friday = {
    index: 1,
    category: "2025-01-10",
    time: parseChartTime("2025-01-10"),
    series: [22],
    original: ["22"],
  };
  const [first, gap, last] = breakDailyGaps([monday, friday]);
  expect(first).toBe(monday);
  expect(gap).toMatchObject({
    time: parseChartTime("2025-01-07"),
    series: [null],
    original: [null],
  });
  expect(last).toBe(friday);
});
