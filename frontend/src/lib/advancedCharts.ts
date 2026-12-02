import type { Column, QueryResult } from "../api/schema";
import { parseChartTime } from "./chartPoints";

export type AdvancedChartKind =
  | "waterfall"
  | "pareto"
  | "box"
  | "funnel"
  | "bump"
  | "candlestick"
  | "anomaly"
  | "calendar";

export type AdvancedChartConfig = {
  kind: AdvancedChartKind;
  dimension: string;
  measures: readonly string[];
  series?: string;
  order?: string;
};

export type AdvancedChartFailure =
  | "missing-columns"
  | "missing-order"
  | "no-rows"
  | "partial-rows"
  | "invalid-category"
  | "invalid-number"
  | "duplicate-position"
  | "invalid-time"
  | "invalid-ohlc"
  | "negative-values"
  | "zero-total"
  | "invalid-funnel"
  | "sparse-groups"
  | "insufficient-observations"
  | "calendar-span";

export type AdvancedPoint = {
  key: string;
  label: string;
  values: number[];
  original: (string | number)[];
  rows: number[];
  time?: number;
  series?: string;
  flagged?: boolean;
  isTotal?: boolean;
  missing?: boolean;
};

type AdvancedChartData = {
  kind: AdvancedChartKind;
  points: AdvancedPoint[];
  columns: Column[];
  unit: string;
  periods?: number[];
  groups?: string[];
  baseline?: number;
};

export type PreparedAdvancedChart =
  | { ok: true; data: AdvancedChartData }
  | { ok: false; reason: AdvancedChartFailure };

type Row = QueryResult["rows"][number];
type Decimal = { integer: bigint; scale: number };
type Source = {
  row: Row;
  index: number;
  label: string;
  values: number[];
  original: (string | number)[];
  exact: Decimal[];
  missing?: boolean;
};

export const advancedDayMs = 86_400_000;

const numeric = new Set(["INTEGER", "BIGINT", "DECIMAL", "FLOAT"]);
const timeKinds = new Set<AdvancedChartKind>([
  "bump",
  "candlestick",
  "anomaly",
  "calendar",
]);

const fail = (reason: AdvancedChartFailure): PreparedAdvancedChart => ({
  ok: false,
  reason,
});
const success = (data: AdvancedChartData): PreparedAdvancedChart => ({
  ok: true,
  data,
});

function measureValue(cell: Row[string] | undefined) {
  if (typeof cell !== "number" && typeof cell !== "string") return undefined;
  const value = Number(cell);
  if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER)
    return undefined;
  const source = String(cell);
  if (source.length > 512) return undefined;
  const parts = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(source);
  if (!parts) return undefined;
  const [, sign, whole, fraction = "", exponent = "0"] = parts;
  const scale = fraction.length - Number(exponent);
  if (!Number.isSafeInteger(scale) || Math.abs(scale) > 512) return undefined;
  const integer = BigInt(sign + whole + fraction);
  const exact =
    scale < 0
      ? { integer: integer * 10n ** BigInt(-scale), scale: 0 }
      : { integer, scale };
  if (!value && integer) return undefined;
  const magnitude = exact.integer < 0n ? -exact.integer : exact.integer;
  if (magnitude > BigInt(Number.MAX_SAFE_INTEGER) * 10n ** BigInt(exact.scale))
    return undefined;
  return { value, exact, original: cell };
}

function category(cell: Row[string] | undefined) {
  if (cell === null || cell === undefined) return undefined;
  const value = String(cell);
  return value.trim() ? value : undefined;
}

function temporal(column: Column) {
  return (
    column.semanticRole === "TIME" ||
    ["DATE", "TIMESTAMP"].includes(column.dataType)
  );
}

function duplicate<T>(items: T[]) {
  return new Set(items).size !== items.length;
}

function point(item: Source, values: number[] = item.values): AdvancedPoint {
  return {
    key: String(item.index),
    label: item.label,
    values,
    original: item.original,
    rows: [item.index],
    missing: item.missing,
  };
}

function quantile(sorted: number[], p: number) {
  const position = (sorted.length - 1) * p;
  const low = Math.floor(position),
    high = Math.ceil(position);
  return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
}

function dayCoordinate(value: Row[string] | undefined) {
  // Calendar and anomaly buckets are calendar labels in the warehouse's own convention.
  return typeof value === "string" && parseChartTime(value) !== null
    ? parseChartTime(value.slice(0, 10))
    : null;
}

const zero: Decimal = { integer: 0n, scale: 0 };

function align(value: Decimal, scale: number) {
  return value.integer * 10n ** BigInt(scale - value.scale);
}

function compareDecimal(left: Decimal, right: Decimal) {
  const scale = Math.max(left.scale, right.scale);
  const a = align(left, scale),
    b = align(right, scale);
  return a < b ? -1 : a > b ? 1 : 0;
}

function sumExactly(left: Decimal, right: Decimal): Decimal {
  const scale = Math.max(left.scale, right.scale);
  return { integer: align(left, scale) + align(right, scale), scale };
}

function decimalLabel({ integer, scale }: Decimal) {
  const digits = (integer < 0n ? -integer : integer)
    .toString()
    .padStart(scale + 1, "0");
  const value = scale
    ? digits.slice(0, -scale) + "." + digits.slice(-scale)
    : digits;
  return (integer < 0n ? "-" : "") + value;
}

export function prepareAdvancedChart(
  result: QueryResult,
  config: AdvancedChartConfig,
): PreparedAdvancedChart {
  if (!result.rows.length) return fail("no-rows");
  if (
    result.truncated ||
    result.page !== 1 ||
    result.rows.length !== result.returnedRowCount
  )
    return fail("partial-rows");

  const columnsByName = new Map(
    result.columns.map((column) => [column.name, column]),
  );
  const dimension = columnsByName.get(config.dimension);
  const columns = config.measures.map((name) => columnsByName.get(name));
  const expected = config.kind === "candlestick" ? 4 : 1;
  if (
    !dimension ||
    columns.length !== expected ||
    duplicate([...config.measures]) ||
    config.measures.includes(config.dimension) ||
    columns.some((column) => !column || !numeric.has(column.dataType))
  )
    return fail("missing-columns");
  if (timeKinds.has(config.kind) && !temporal(dimension))
    return fail("invalid-time");
  const measures = columns as Column[];
  const units = measures.map((column) => column.unit?.trim() || "");
  if (config.kind === "candlestick" && new Set(units).size > 1)
    return fail("missing-columns");

  const all: Source[] = [];
  for (const [index, row] of result.rows.entries()) {
    const label = category(row[config.dimension]);
    if (label === undefined) return fail("invalid-category");
    if (config.kind === "calendar" && row[measures[0].name] === null) {
      all.push({
        row,
        index,
        label,
        values: [],
        original: [],
        exact: [],
        missing: true,
      });
      continue;
    }
    const found = measures
      .map((column) => measureValue(row[column.name]))
      .filter((item) => item !== undefined);
    if (found.length !== measures.length) return fail("invalid-number");
    all.push({
      row,
      index,
      label,
      values: found.map(({ value }) => value),
      original: found.map(({ original }) => original),
      exact: found.map(({ exact }) => exact),
    });
  }

  const base = { kind: config.kind, columns: measures, unit: units[0] };

  if (config.kind === "waterfall" || config.kind === "funnel") {
    const order = config.order && columnsByName.get(config.order);
    if (
      !order ||
      config.measures.includes(order.name) ||
      (!numeric.has(order.dataType) && !temporal(order))
    )
      return fail("missing-order");
    const ranked = all
      .flatMap((item) => {
        const value = item.row[order.name];
        const stamp = temporal(order) ? parseChartTime(value) : null;
        const position = temporal(order)
          ? stamp === null
            ? undefined
            : { integer: BigInt(stamp), scale: 0 }
          : measureValue(value)?.exact;
        return position ? [{ item, position }] : [];
      })
      .sort((a, b) => compareDecimal(a.position, b.position));
    if (
      ranked.length !== all.length ||
      ranked.some(
        ({ position }, index) =>
          index > 0 && !compareDecimal(position, ranked[index - 1].position),
      )
    )
      return fail("missing-order");
    const sorted = ranked.map(({ item }) => item);
    if (duplicate(sorted.map(({ label }) => label)))
      return fail("duplicate-position");
    if (sorted.length < 2) return fail("insufficient-observations");
    if (config.kind === "funnel") {
      const initial = sorted[0].values[0];
      if (
        initial <= 0 ||
        sorted.some(
          (item, index) =>
            item.exact[0].integer < 0n ||
            (index > 0 && compareSource(item, sorted[index - 1]) > 0),
        )
      )
        return fail("invalid-funnel");
      return success({
        ...base,
        points: sorted.map((item) =>
          point(item, [item.values[0], item.values[0] / initial]),
        ),
      });
    }
    let total = zero;
    const points: AdvancedPoint[] = sorted.map((item) => {
      const start = Number(decimalLabel(total));
      total = sumExactly(total, item.exact[0]);
      const end = decimalLabel(total);
      return {
        ...point(item, [start, Number(end)]),
        original: [item.original[0], end],
      };
    });
    if (points.some(({ original }) => !measureValue(original[1])))
      return fail("invalid-number");
    const totalLabel = decimalLabel(total);
    points.push({
      key: "total",
      label: "",
      values: [0, Number(totalLabel)],
      original: [totalLabel, totalLabel],
      rows: sorted.map((item) => item.index),
      isTotal: true,
    });
    return success({ ...base, points });
  }

  if (config.kind === "pareto") {
    if (duplicate(all.map(({ label }) => label)))
      return fail("duplicate-position");
    if (all.some(({ exact: [value] }) => value.integer < 0n))
      return fail("negative-values");
    const total = all.reduce(
      (sum, { exact }) => sumExactly(sum, exact[0]),
      zero,
    );
    const denominator = Number(decimalLabel(total));
    if (total.integer <= 0n) return fail("zero-total");
    if (!Number.isFinite(denominator)) return fail("invalid-number");
    let cumulative = zero;
    return success({
      ...base,
      points: [...all]
        .sort((a, b) => compareSource(b, a))
        .map((item) => {
          cumulative = sumExactly(cumulative, item.exact[0]);
          return point(item, [
            item.values[0],
            Number(decimalLabel(cumulative)) / denominator,
          ]);
        }),
    });
  }

  if (config.kind === "box") {
    const groups = new Map<string, Source[]>();
    for (const item of all) {
      const values = groups.get(item.label);
      if (values) values.push(item);
      else groups.set(item.label, [item]);
    }
    if ([...groups.values()].some((items) => items.length < 4))
      return fail("sparse-groups");
    return success({
      ...base,
      points: [...groups].map(([label, items], index) => {
        const sorted = items
          .map((item) => item.values[0])
          .sort((a, b) => a - b);
        const q1 = quantile(sorted, 0.25),
          median = quantile(sorted, 0.5),
          q3 = quantile(sorted, 0.75);
        const iqr = q3 - q1;
        const lower = sorted.find((value) => value >= q1 - 1.5 * iqr)!;
        const upper = [...sorted]
          .reverse()
          .find((value) => value <= q3 + 1.5 * iqr)!;
        return {
          key: String(index),
          label,
          original: [],
          rows: items.map((item) => item.index),
          values: [
            lower,
            q1,
            median,
            q3,
            upper,
            ...sorted.filter((value) => value < lower || value > upper),
          ],
        };
      }),
    });
  }

  const daily = config.kind === "anomaly" || config.kind === "calendar";
  const dated = all.map((item) => ({
    item,
    time: daily
      ? dayCoordinate(item.row[config.dimension])
      : parseChartTime(item.row[config.dimension]),
  }));
  if (dated.some((item) => item.time === null)) return fail("invalid-time");
  const ordered = dated
    .map(({ item, time }) => ({ item, time: time! }))
    .sort((a, b) => a.time - b.time);

  if (config.kind === "bump") {
    const grouping = config.series && columnsByName.get(config.series);
    if (
      !grouping ||
      grouping.name === dimension.name ||
      config.measures.includes(grouping.name)
    )
      return fail("missing-columns");
    const periods = [...new Set(ordered.map(({ time }) => time))];
    const entities = new Map<number, Map<string, Source>>();
    const groups = new Set<string>();
    for (const { item, time } of ordered) {
      const name = category(item.row[grouping.name]);
      if (!name) return fail("invalid-category");
      groups.add(name);
      const period = entities.get(time) ?? new Map<string, Source>();
      if (period.has(name)) return fail("duplicate-position");
      period.set(name, item);
      entities.set(time, period);
    }
    if (
      periods.length < 2 ||
      groups.size < 2 ||
      [...entities.values()].some((value) => value.size !== groups.size)
    )
      return fail("sparse-groups");
    const points = periods.flatMap((time) => {
      const ranking = [...entities.get(time)!].sort((a, b) =>
        compareSource(b[1], a[1]),
      );
      let rank = 1;
      return ranking.map(([series, item], index) => {
        if (index && compareSource(item, ranking[index - 1][1]) !== 0)
          rank = index + 1;
        return { ...point(item, [rank]), time, series };
      });
    });
    return success({ ...base, points, periods, groups: [...groups] });
  }

  if (duplicate(ordered.map(({ time }) => time)))
    return fail("duplicate-position");
  const points = ordered.map(({ item, time }) => ({ ...point(item), time }));
  if (config.kind === "candlestick") {
    if (
      all.some(({ exact: [open, high, low, close] }) =>
        [open, close].some(
          (value) =>
            compareDecimal(low, value) > 0 || compareDecimal(high, value) < 0,
        ),
      )
    )
      return fail("invalid-ohlc");
    return success({ ...base, points });
  }
  if (config.kind === "calendar") {
    if ((points.at(-1)!.time - points[0].time) / advancedDayMs > 366)
      return fail("calendar-span");
    if (points.every((item) => item.missing)) return fail("no-rows");
    return success({ ...base, points });
  }
  if (
    points.length < 7 ||
    points.some(
      (item, index) =>
        index > 0 && item.time - points[index - 1].time !== advancedDayMs,
    )
  )
    return fail("insufficient-observations");
  const values = points.map((point) => point.values[0]);
  const baseline = quantile(
    [...values].sort((a, b) => a - b),
    0.5,
  );
  const mad = quantile(
    values.map((value) => Math.abs(value - baseline)).sort((a, b) => a - b),
    0.5,
  );
  return success({
    ...base,
    baseline,
    points: points.map((item) => ({
      ...item,
      flagged:
        mad > 0 && (0.6745 * Math.abs(item.values[0] - baseline)) / mad > 3.5,
    })),
  });
}

/** Compare original warehouse decimals before conversion collapses adjacent values. */
function compareSource(left: Source, right: Source) {
  return compareDecimal(left.exact[0], right.exact[0]);
}
