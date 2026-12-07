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
  rank?: string;
  order?: string;
  volume?: string;
  boxSummary?: readonly [string, string, string, string, string];
  waterfallMeasure?: string;
};

export type WaterfallMeasure = "relative" | "absolute" | "total";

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
  | "invalid-volume"
  | "invalid-box"
  | "invalid-rank"
  | "invalid-waterfall"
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
  modifiedZ?: number;
  isTotal?: boolean;
  missing?: boolean;
  volume?: { value: number; original: string | number };
  samples?: ReadonlyArray<{
    value: number;
    original: string | number;
    row: number;
    outside: boolean;
  }>;
  waterfallMeasure?: WaterfallMeasure;
  conversion?: number;
  dropout?: { count: string; rate?: number };
};

export type AdvancedChartData = {
  kind: AdvancedChartKind;
  points: AdvancedPoint[];
  columns: Column[];
  unit: string;
  periods?: number[];
  groups?: string[];
  baseline?: number;
  threshold?: number;
  paretoLeadingCount?: number;
  paretoCrossingIndex?: number;
  volumeColumn?: Column;
  boxPrecomputed?: boolean;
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
  series?: string;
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
  const source = String(cell).trim();
  if (source.length > 512) return undefined;
  const parts = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:e([+-]?\d+))?$/i.exec(
    source,
  );
  if (!parts) return undefined;
  const [, sign, whole = "0", trailing, leading, exponent = "0"] = parts;
  const fraction = trailing ?? leading ?? "";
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
  if (cell == null || typeof cell === "object") return undefined;
  const value = String(cell);
  return value.trim() ? value : undefined;
}

function temporal(column: Column) {
  return (
    column.semanticRole === "TIME" ||
    ["DATE", "TIMESTAMP"].includes(column.dataType)
  );
}

export function canUseBumpPeriod(column: Column) {
  return (
    temporal(column) ||
    ["INTEGER", "BIGINT", "DECIMAL", "STRING"].includes(column.dataType)
  );
}

function periodCoordinate(value: Row[string] | undefined) {
  const year = /^(\d{4})(?:\.0+)?$/.exec(String(value))?.[1];
  if (year) return parseChartTime(`${year}-01-01`);
  return parseChartTime(value);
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

function isIntegral({ integer, scale }: Decimal) {
  return integer % 10n ** BigInt(scale) === 0n;
}

function sumExactly(left: Decimal, right: Decimal): Decimal {
  const scale = Math.max(left.scale, right.scale);
  return { integer: align(left, scale) + align(right, scale), scale };
}

function validBoxSummary(values: Decimal[]) {
  const scale = Math.max(...values.map((value) => value.scale));
  const [lower, q1, median, q3, upper] = values.map((value) =>
    align(value, scale),
  );
  // Multiply Tukey's fences by two to keep decimal comparisons exact.
  return (
    lower <= q1 &&
    q1 <= median &&
    median <= q3 &&
    q3 <= upper &&
    2n * lower >= 5n * q1 - 3n * q3 &&
    2n * upper <= 5n * q3 - 3n * q1
  );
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
  const summary = config.kind === "box" ? config.boxSummary : undefined;
  const boxGroup = config.kind === "box" ? config.series : undefined;
  const fields = summary ?? config.measures;
  const columns = fields.map((name) => columnsByName.get(name));
  const expected = summary ? 5 : config.kind === "candlestick" ? 4 : 1;
  if (
    !dimension ||
    columns.length !== expected ||
    duplicate([...fields]) ||
    fields.includes(config.dimension) ||
    (boxGroup &&
      (!columnsByName.has(boxGroup) ||
        boxGroup === config.dimension ||
        fields.includes(boxGroup))) ||
    columns.some((column) => !column || !numeric.has(column.dataType))
  )
    return fail("missing-columns");
  if (
    timeKinds.has(config.kind) &&
    !(config.kind === "bump"
      ? canUseBumpPeriod(dimension)
      : temporal(dimension))
  )
    return fail("invalid-time");
  const measures = columns as Column[];
  const units = measures.map((column) => column.unit?.trim() || "");
  if ((config.kind === "candlestick" || summary) && new Set(units).size > 1)
    return fail("missing-columns");
  const volumeColumn =
    config.volume && config.kind === "candlestick"
      ? columnsByName.get(config.volume)
      : undefined;
  if (
    config.volume &&
    config.kind === "candlestick" &&
    (!volumeColumn ||
      !numeric.has(volumeColumn.dataType) ||
      config.volume === config.dimension ||
      config.measures.includes(config.volume))
  )
    return fail("invalid-volume");

  const all: Source[] = [];
  for (const [index, row] of result.rows.entries()) {
    const label = category(row[config.dimension]);
    const series = boxGroup ? category(row[boxGroup]) : undefined;
    if (label === undefined || (boxGroup && series === undefined))
      return fail("invalid-category");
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
      .map(
        (column) =>
          measureValue(row[column.name]) ??
          (config.kind === "waterfall" &&
          config.waterfallMeasure &&
          row[config.waterfallMeasure] === "total" &&
          row[column.name] === null
            ? { value: 0, exact: zero, original: 0 }
            : undefined),
      )
      .filter((item) => item !== undefined);
    if (found.length !== measures.length) return fail("invalid-number");
    all.push({
      row,
      index,
      label,
      series,
      values: found.map(({ value }) => value),
      original: found.map(({ original }) => original),
      exact: found.map(({ exact }) => exact),
    });
  }

  const base = { kind: config.kind, columns: measures, unit: units[0] };
  const boxRows = boxGroup
    ? (() => {
        const primaryOrder = new Map(
          [...new Set(all.map(({ label }) => label))].map((label, index) => [
            label,
            index,
          ]),
        );
        const secondaryOrder = new Map(
          [...new Set(all.map(({ series }) => series))].map((label, index) => [
            label,
            index,
          ]),
        );
        return [...all].sort(
          (a, b) =>
            primaryOrder.get(a.label)! - primaryOrder.get(b.label)! ||
            secondaryOrder.get(a.series)! - secondaryOrder.get(b.series)!,
        );
      })()
    : all;
  if (summary) {
    if (
      duplicate(all.map(({ label, series }) => JSON.stringify([label, series])))
    )
      return fail("duplicate-position");
    if (all.some(({ exact }) => !validBoxSummary(exact)))
      return fail("invalid-box");
    return success({
      ...base,
      boxPrecomputed: true,
      points: boxRows.map((item) => ({ ...point(item), series: item.series })),
    });
  }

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
            !isIntegral(item.exact[0]) ||
            (index > 0 && compareSource(item, sorted[index - 1]) > 0),
        )
      )
        return fail("invalid-funnel");
      return success({
        ...base,
        points: sorted.map((item, index) => {
          const previous = sorted[index - 1];
          if (!previous) return point(item, [item.values[0], 1]);
          const delta = sumExactly(previous.exact[0], {
            ...item.exact[0],
            integer: -item.exact[0].integer,
          });
          const conversion = previous.values[0]
            ? item.values[0] / previous.values[0]
            : undefined;
          return {
            ...point(item, [item.values[0], item.values[0] / initial]),
            conversion,
            dropout: {
              count: decimalLabel(delta),
              rate: previous.values[0]
                ? Number(decimalLabel(delta)) / previous.values[0]
                : undefined,
            },
          };
        }),
      });
    }
    if (
      config.waterfallMeasure &&
      (!columnsByName.has(config.waterfallMeasure) ||
        [config.dimension, config.order, ...config.measures].includes(
          config.waterfallMeasure,
        ) ||
        sorted.some(
          ({ row }) =>
            !["relative", "absolute", "total"].includes(
              String(row[config.waterfallMeasure!]),
            ),
        ))
    )
      return fail("invalid-waterfall");
    let total = zero;
    const points: AdvancedPoint[] = [];
    for (const item of sorted) {
      const measure = config.waterfallMeasure
        ? (item.row[config.waterfallMeasure] as WaterfallMeasure)
        : "relative";
      const start = measure === "relative" ? Number(decimalLabel(total)) : 0;
      if (measure === "absolute") total = item.exact[0];
      if (measure === "relative") total = sumExactly(total, item.exact[0]);
      if (
        measure === "total" &&
        item.exact[0].integer !== 0n &&
        compareDecimal(total, item.exact[0]) !== 0
      )
        return fail("invalid-waterfall");
      const end = decimalLabel(total);
      points.push({
        ...point(item, [start, Number(end)]),
        original: [measure === "total" ? end : item.original[0], end],
        waterfallMeasure: measure,
        isTotal: measure === "total",
      });
    }
    if (points.some(({ original }) => !measureValue(original[1])))
      return fail("invalid-number");
    const totalLabel = decimalLabel(total);
    if (!config.waterfallMeasure)
      points.push({
        key: "total",
        label: "",
        values: [0, Number(totalLabel)],
        original: [totalLabel, totalLabel],
        rows: sorted.map((item) => item.index),
        isTotal: true,
        waterfallMeasure: "total",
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
    const sorted = [...all].sort((a, b) => compareSource(b, a));
    let paretoCrossingIndex = -1;
    const points = sorted.map((item, index) => {
      cumulative = sumExactly(cumulative, item.exact[0]);
      if (
        paretoCrossingIndex === -1 &&
        compareDecimal(
          { ...cumulative, integer: cumulative.integer * 5n },
          { ...total, integer: total.integer * 4n },
        ) >= 0
      ) {
        paretoCrossingIndex = index;
      }
      return point(item, [
        item.values[0],
        Number(decimalLabel(cumulative)) / denominator,
      ]);
    });
    let paretoLeadingCount = paretoCrossingIndex + 1;
    while (
      paretoLeadingCount < sorted.length &&
      compareSource(sorted[paretoCrossingIndex], sorted[paretoLeadingCount]) ===
        0
    ) {
      paretoLeadingCount++;
    }
    return success({
      ...base,
      points,
      paretoLeadingCount,
      paretoCrossingIndex,
    });
  }

  if (config.kind === "box") {
    const groups = new Map<string, Source[]>();
    for (const item of boxRows) {
      const key = JSON.stringify([item.label, item.series]);
      const values = groups.get(key);
      if (values) values.push(item);
      else groups.set(key, [item]);
    }
    if ([...groups.values()].some((items) => items.length < 4))
      return fail("sparse-groups");
    return success({
      ...base,
      points: [...groups.values()].map((items, index) => {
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
          label: items[0].label,
          series: items[0].series,
          original: [],
          rows: items.map((item) => item.index),
          samples: items.map((item) => ({
            value: item.values[0],
            original: item.original[0],
            row: item.index,
            outside: item.values[0] < lower || item.values[0] > upper,
          })),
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
      : config.kind === "bump"
        ? periodCoordinate(item.row[config.dimension])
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
    const supplied = config.rank && columnsByName.get(config.rank);
    if (
      config.rank &&
      (!supplied ||
        !numeric.has(supplied.dataType) ||
        [dimension.name, grouping.name, ...config.measures].includes(
          supplied.name,
        ))
    )
      return fail("invalid-rank");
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
    const points: AdvancedPoint[] = [];
    let competitionValid = true;
    let denseValid = true;
    for (const time of periods) {
      const ranking = [...entities.get(time)!].sort((a, b) =>
        compareSource(b[1], a[1]),
      );
      let competition = 1;
      let dense = 1;
      for (const [index, [series, item]] of ranking.entries()) {
        if (index && compareSource(item, ranking[index - 1][1]) !== 0) {
          competition = index + 1;
          dense += 1;
        }
        const inputRank = supplied && measureValue(item.row[supplied.name]);
        if (supplied && (!inputRank || !isIntegral(inputRank.exact)))
          return fail("invalid-rank");
        const rank = inputRank ? inputRank.value : competition;
        competitionValid &&= rank === competition;
        denseValid &&= rank === dense;
        if (!competitionValid && !denseValid) return fail("invalid-rank");
        points.push({ ...point(item, [rank]), time, series });
      }
    }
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
    if (!volumeColumn) return success({ ...base, points });
    const volumes = ordered.map(({ item }) =>
      measureValue(item.row[volumeColumn.name]),
    );
    if (
      volumes.some(
        (volume) => volume === undefined || volume.exact.integer < 0n,
      )
    )
      return fail("invalid-volume");
    return success({
      ...base,
      volumeColumn,
      points: points.map((item, index) => {
        const { value, original } = volumes[index]!;
        return { ...item, volume: { value, original } };
      }),
    });
  }
  if (config.kind === "calendar") {
    if (
      new Date(points.at(-1)!.time).getUTCFullYear() -
        new Date(points[0].time).getUTCFullYear() >=
      10
    )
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
  const threshold = mad > 0 ? (3.5 * mad) / 0.6745 : undefined;
  return success({
    ...base,
    baseline,
    threshold,
    points: points.map((item) => {
      const modifiedZ =
        mad > 0 ? (0.6745 * (item.values[0] - baseline)) / mad : undefined;
      return {
        ...item,
        modifiedZ,
        flagged: modifiedZ !== undefined && Math.abs(modifiedZ) > 3.5,
      };
    }),
  });
}

/** Compare original warehouse decimals before conversion collapses adjacent values. */
function compareSource(left: Source, right: Source) {
  return compareDecimal(left.exact[0], right.exact[0]);
}
