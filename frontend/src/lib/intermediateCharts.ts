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
  group?: string;
  label?: string;
  extraBar?: string;
  bins?: number;
};

export type IntermediateChartError =
  | "fields"
  | "empty"
  | "partialDistribution"
  | "precision"
  | "cardinality"
  | "duplicates"
  | "negative"
  | "groups"
  | "units"
  | "time"
  | "bins";

type Cell = QueryResult["rows"][number][string];
type Observation = {
  index: number;
  values: Cell[];
};
type Point = Observation & {
  x: number;
  y: number;
  size?: number;
  group?: number;
  pointLabel?: string;
};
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
      groups: Cell[];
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
          extraBar: number | null;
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
  if (
    config.kind === "histogram" &&
    (result.truncated || result.rows.length < result.returnedRowCount)
  )
    return { error: "partialDistribution" };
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
  if (config.kind === "combo" && config.extraBar) {
    if (!require(config.extraBar, numericColumn)) return { error: "fields" };
    if (!shouldUseSameAxis(columns[1], columns[3])) return { error: "units" };
  }
  const pointPlot = config.kind === "scatter" || config.kind === "bubble";
  let groupIndex: number | undefined;
  let labelIndex: number | undefined;
  if (pointPlot && config.group) {
    groupIndex = columns.length;
    if (!require(config.group)) return { error: "fields" };
  }
  if (pointPlot && config.label) {
    labelIndex = columns.length;
    if (!require(config.label)) return { error: "fields" };
  }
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
    combo: config.extraBar ? [1, 2, 3] : [1, 2],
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
  const complete = raw.filter(({ values }) => {
    if (config.kind === "combo")
      return (
        values[0] !== null && values.slice(1).some((value) => value !== null)
      );
    const requiredValues = pointPlot
      ? values.slice(0, numericIndices.length)
      : values;
    return requiredValues.every((value) => value !== null);
  });
  const skipped = raw.length - complete.length;
  if (!complete.length) return { error: "empty" };

  switch (config.kind) {
    case "scatter":
    case "bubble": {
      const bubble = config.kind === "bubble";
      if (bubble && complete.some(({ values }) => Number(values[2]) < 0))
        return { error: "negative" };
      const eligible = bubble
        ? complete.filter(({ values }) => Number(values[2]) > 0)
        : complete;
      const groups =
        groupIndex === undefined
          ? []
          : [...new Set(eligible.map(({ values }) => values[groupIndex!]))];
      if (groups.length > 8) return { error: "groups" };
      const points = complete.map((point) => ({
        ...point,
        x: Number(point.values[0]),
        y: Number(point.values[1]),
        ...(bubble ? { size: Number(point.values[2]) } : {}),
        group:
          groupIndex === undefined
            ? undefined
            : groups.indexOf(point.values[groupIndex]),
        pointLabel:
          labelIndex === undefined || point.values[labelIndex] === null
            ? undefined
            : String(point.values[labelIndex]),
      }));
      const visiblePoints = bubble
        ? points.filter((point) => point.size! > 0)
        : points;
      return visiblePoints.length
        ? {
            kind: config.kind,
            columns,
            groups,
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
      const categories = raw.filter(
        ({ values }) => values[0] !== null && values[1] !== null,
      );
      const labelsX = [...new Set(categories.map(({ values }) => values[0]))];
      const labelsY = [...new Set(categories.map(({ values }) => values[1]))];
      for (const [index, labels] of [labelsX, labelsY].entries()) {
        if (!isTimeColumn(columns[index])) continue;
        const times = new Map(
          labels.map((label) => [label, parseChartTime(label)]),
        );
        if ([...times.values()].some((time) => time === null))
          return { error: "time" };
        labels.sort((left, right) => times.get(left)! - times.get(right)!);
      }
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
        extraBar: point.values[3] == null ? null : Number(point.values[3]),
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
