import type { QueryResult } from "../api/schema";
import { parseChartTime } from "./chartPoints";

type Rows = QueryResult["rows"];
type Cell = Rows[number][string];

export function plotNumber(value: Cell | undefined): number | null {
  if (typeof value === "string") {
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()))
      return null;
  } else if (typeof value !== "number") {
    return null;
  }
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) <= Number.MAX_SAFE_INTEGER
    ? number
    : null;
}

export function profileChartColumn(
  rows: Rows,
  field: string,
  role: "measure" | "category" | "time",
) {
  const keys = new Set<number | string>();
  let missing = 0;
  let invalid = 0;
  let negative = 0;
  let positive = 0;
  let repeated = 0;
  for (const row of rows) {
    const cell = row[field];
    if (cell == null) {
      missing += 1;
      continue;
    }
    const value =
      role === "measure"
        ? plotNumber(cell)
        : role === "time"
          ? parseChartTime(cell)
          : typeof cell === "object" || String(cell).trim() === ""
            ? null
            : String(cell);
    if (value === null) {
      invalid += 1;
      continue;
    }
    if (role === "measure" && typeof value === "number") {
      if (value > 0) positive += 1;
      if (value < 0) negative += 1;
    }
    if (keys.has(value)) repeated += 1;
    keys.add(value);
  }
  return { missing, invalid, negative, positive, repeated };
}
