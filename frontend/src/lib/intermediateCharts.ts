import type { Column, QueryResult } from "../api/schema";
import { parseChartTime } from "./chartPoints";

export const intermediateChartKinds = [
  "scatter",
  "histogram",
  "heatmap",
  "bubble",
  "combo",
  "treemap",
] as const;
export type IntermediateChartKind = (typeof intermediateChartKinds)[number];

export type IntermediateChartConfig = {
  kind: IntermediateChartKind;
  x: string;
  y?: string;
  size?: string;
  secondary?: string;
  bins?: number;
};

export type IntermediateChartError =
  | "fields"
  | "empty"
  | "precision"
  | "cardinality"
  | "duplicates"
  | "negative"
  | "time"
  | "bins";

type Cell = QueryResult["rows"][number][string];
type Observation = {
  index: number;
  values: Cell[];
};
type Point = Observation & { x: number; y: number; size?: number };
type Bucket = { start: number; end: number; count: number };
type MatrixCell = Observation & { x: number; y: number; value: number };
type WeightedLeaf = Observation & {
  label: string;
  group?: string;
  weight: number;
};

export type IntermediatePlot =
  | {
      kind: "scatter" | "bubble";
      columns: Column[];
      points: Point[];
      skipped: number;
    }
  | { kind: "histogram"; columns: Column[]; bins: Bucket[]; skipped: number }
  | {
      kind: "heatmap";
      columns: Column[];
      labelsX: Cell[];
      labelsY: Cell[];
      cells: MatrixCell[];
      skipped: number;
    }
  | {
      kind: "combo";
      columns: Column[];
      points: Array<
        Observation & {
          label: Cell;
          time: number | null;
          bar: number | null;
          line: number | null;
        }
      >;
      sharedAxis: boolean;
      skipped: number;
    }
  | {
      kind: "treemap";
      columns: Column[];
      leaves: WeightedLeaf[];
      skipped: number;
    };

const numericTypes = new Set<Column["dataType"]>([
  "INTEGER",
  "BIGINT",
  "DECIMAL",
  "FLOAT",
]);
const isTimeColumn = (column: Column) =>
  column.semanticRole === "TIME" ||
  column.dataType === "DATE" ||
  column.dataType === "TIMESTAMP";
const numericColumn = (column: Column) => numericTypes.has(column.dataType);

function valueKey(value: Cell) {
  return JSON.stringify(value);
}

function safelyRepresentable(value: Cell | undefined) {
  const number =
    typeof value === "number" || typeof value === "string"
      ? Number(value)
      : NaN;
  return (
    (typeof value !== "string" ||
      /^[-+]?\d+(\.\d+)?(?:e[-+]?\d+)?$/i.test(value)) &&
    Number.isFinite(number) &&
    Math.abs(number) <= Number.MAX_SAFE_INTEGER &&
    !(
      number === 0 &&
      typeof value === "string" &&
      /[1-9]/.test(value.split(/[eE]/)[0])
    )
  );
}

function shouldUseSameAxis(left: Column, right: Column) {
  const unit = left.unit?.trim();
  return Boolean(unit && unit === right.unit?.trim());
}

export function buildIntermediateChart(
  result: QueryResult,
  config: IntermediateChartConfig,
): IntermediatePlot | { error: IntermediateChartError } {
  const columnsByName = new Map(
    result.columns.map((column) => [column.name, column]),
  );
  const columns: Column[] = [];
  const require = (
    name: string | undefined,
    validate?: (column: Column) => boolean,
  ) => {
    const column = name ? columnsByName.get(name) : undefined;
    if (!column || (validate && !validate(column)) || columns.includes(column))
      return false;
    columns.push(column);
    return true;
  };
  const numericAxes =
    config.kind === "scatter" ||
    config.kind === "bubble" ||
    config.kind === "histogram";
  const knownKind = intermediateChartKinds.includes(config.kind);
  if (!knownKind || !require(config.x, numericAxes ? numericColumn : undefined))
    return { error: "fields" };
  if (
    config.kind !== "histogram" &&
    !require(config.y, config.kind === "heatmap" ? undefined : numericColumn)
  )
    return { error: "fields" };
  if (
    (config.kind === "bubble" || config.kind === "heatmap") &&
    !require(config.size, numericColumn)
  )
    return { error: "fields" };
  if (config.kind === "combo" && !require(config.secondary, numericColumn))
    return { error: "fields" };
  if (
    config.kind === "treemap" &&
    config.secondary &&
    !require(config.secondary)
  )
    return { error: "fields" };

  const raw = result.rows.map((row, index) => ({
    index,
    values: columns.map(({ name }) => row[name] ?? null),
  }));
  const numericIndices = {
    scatter: [0, 1],
    histogram: [0],
    heatmap: [2],
    bubble: [0, 1, 2],
    combo: [1, 2],
    treemap: [1],
  }[config.kind];
  if (
    raw.some(({ values }) =>
      numericIndices.some(
        (index) =>
          values[index] !== null && !safelyRepresentable(values[index]),
      ),
    )
  )
    return { error: "precision" };
  const complete = raw.filter(({ values }) =>
    config.kind === "combo"
      ? values[0] !== null && (values[1] !== null || values[2] !== null)
      : values.every((value) => value !== null),
  );
  const skipped = raw.length - complete.length;
  if (!complete.length) return { error: "empty" };

  switch (config.kind) {
    case "scatter":
    case "bubble": {
      const bubble = config.kind === "bubble";
      if (bubble && complete.some(({ values }) => Number(values[2]) < 0))
        return { error: "negative" };
      const points = complete.map((point) => ({
        ...point,
        x: Number(point.values[0]),
        y: Number(point.values[1]),
        ...(bubble ? { size: Number(point.values[2]) } : {}),
      }));
      const visiblePoints = bubble
        ? points.filter((point) => point.size! > 0)
        : points;
      return visiblePoints.length
        ? {
            kind: config.kind,
            columns,
            points: visiblePoints,
            skipped: raw.length - visiblePoints.length,
          }
        : { error: "empty" };
    }
    case "histogram": {
      const values = complete.map(({ values }) => Number(values[0]));
      const minimum = Math.min(...values);
      const maximum = Math.max(...values);
      const requested =
        config.bins ??
        Math.max(2, Math.min(12, Math.ceil(Math.sqrt(values.length))));
      if (!Number.isInteger(requested) || requested < 2 || requested > 40)
        return { error: "bins" };
      const span = maximum - minimum;
      const count = span === 0 ? 1 : requested;
      const step = span / count;
      const bins = Array.from({ length: count }, (_, index) => ({
        start: index === 0 ? minimum : minimum + index * step,
        end: index === count - 1 ? maximum : minimum + (index + 1) * step,
        count: 0,
      }));
      for (const value of values) {
        const index = bins.findIndex(
          (bin, index) => value < bin.end || index === count - 1,
        );
        bins[index].count++;
      }
      return { kind: "histogram", columns, bins, skipped };
    }
    case "heatmap": {
      const labelsX = [
        ...new Map(
          complete.map(({ values }) => [valueKey(values[0]), values[0]]),
        ).values(),
      ];
      const labelsY = [
        ...new Map(
          complete.map(({ values }) => [valueKey(values[1]), values[1]]),
        ).values(),
      ];
      if (
        labelsX.length > 14 ||
        labelsY.length > 20 ||
        labelsX.length * labelsY.length > 240
      )
        return { error: "cardinality" };
      const cells = complete.map((point) => ({
        ...point,
        x: labelsX.findIndex((value) => value === point.values[0]),
        y: labelsY.findIndex((value) => value === point.values[1]),
        value: Number(point.values[2]),
      }));
      if (
        new Set(cells.map((cell) => `${cell.x}/${cell.y}`)).size !==
        cells.length
      )
        return { error: "duplicates" };
      return { kind: "heatmap", columns, labelsX, labelsY, cells, skipped };
    }
    case "combo": {
      if (complete.length > 60) return { error: "cardinality" };
      const timed = isTimeColumn(columns[0]);
      const points = complete.map((point) => ({
        ...point,
        label: point.values[0],
        time: timed ? parseChartTime(point.values[0]) : null,
        bar: point.values[1] === null ? null : Number(point.values[1]),
        line: point.values[2] === null ? null : Number(point.values[2]),
      }));
      if (timed && points.some((point) => point.time === null))
        return { error: "time" };
      if (
        new Set(
          points.map((point) => (timed ? point.time : valueKey(point.label))),
        ).size !== points.length
      )
        return { error: "duplicates" };
      if (timed) points.sort((a, b) => a.time! - b.time!);
      return {
        kind: "combo",
        columns,
        points,
        sharedAxis: shouldUseSameAxis(columns[1], columns[2]),
        skipped,
      };
    }
    case "treemap": {
      if (complete.some(({ values }) => Number(values[1]) < 0))
        return { error: "negative" };
      const leaves = complete
        .filter(({ values }) => Number(values[1]) > 0)
        .map((point) => ({
          ...point,
          label: String(point.values[0]),
          group: columns.length === 3 ? String(point.values[2]) : undefined,
          weight: Number(point.values[1]),
        }));
      if (leaves.length === 0) return { error: "empty" };
      if (leaves.length > 48) return { error: "cardinality" };
      if (
        new Set(
          leaves.map(({ group, label }) => JSON.stringify([group, label])),
        ).size !== leaves.length
      )
        return { error: "duplicates" };
      return {
        kind: "treemap",
        columns,
        leaves,
        skipped: raw.length - leaves.length,
      };
    }
  }
}
