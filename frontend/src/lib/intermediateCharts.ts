import type { Column, QueryResult } from "../api/schema";
import { parseChartTime } from "./chartPoints";
import { buildHistogram, type Histogram } from "./histogram";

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
  | "partialTreemap"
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
type MatrixCell = Observation & { x: number; y: number; value: number };
type WeightedLeaf = Observation & {
  label: string;
  group?: string;
  weight: number;
};

type ScatterPlot = {
  columns: Column[];
  points: Point[];
  groups: Cell[];
  skipped: number;
} & ({ kind: "scatter" } | { kind: "bubble" });

export type IntermediatePlot =
  | ScatterPlot
  | ({ kind: "histogram"; columns: Column[]; skipped: number } & Histogram)
  | {
      kind: "heatmap";
      columns: Column[];
      labelsX: Cell[];
      labelsY: Cell[];
      cells: MatrixCell[];
      nullCells: MatrixCellPosition[];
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

type MatrixCellPosition = { x: number; y: number };

function heatmapDimension(values: Cell[], column: Column) {
  const temporal = isTimeColumn(column);
  const key = (value: Cell) => (temporal ? parseChartTime(value) : value);
  const unique = new Map<Cell, Cell>();
  for (const value of values) {
    const id = key(value);
    if (id === null) return null;
    if (!unique.has(id)) unique.set(id, value);
  }
  const entries = [...unique.entries()];
  // Preserve the query's explicit order for nonnumeric categories.
  if (temporal || numericColumn(column))
    entries.sort(([left], [right]) => Number(left) - Number(right));
  return {
    labels: entries.map(([, label]) => label),
    index: new Map(entries.map(([id], index) => [id, index])),
    key,
  };
}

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
    (config.kind === "histogram" || config.kind === "treemap") &&
    (result.truncated || result.rows.length < result.returnedRowCount)
  )
    return {
      error:
        config.kind === "treemap" ? "partialTreemap" : "partialDistribution",
    };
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
      const requested = config.bins;
      if (
        requested !== undefined &&
        (!Number.isInteger(requested) || requested < 2 || requested > 40)
      )
        return { error: "bins" };
      const values = complete.map(({ values }) => Number(values[0]));
      return {
        kind: "histogram",
        columns,
        skipped,
        ...buildHistogram(values, requested),
      };
    }
    case "heatmap": {
      const categories = raw.filter(
        ({ values }) => values[0] !== null && values[1] !== null,
      );
      const horizontal = heatmapDimension(
        categories.map(({ values }) => values[0]),
        columns[0],
      );
      const vertical = heatmapDimension(
        categories.map(({ values }) => values[1]),
        columns[1],
      );
      if (!horizontal || !vertical) return { error: "time" };
      const labelsX = horizontal.labels;
      const labelsY = vertical.labels;
      if (
        labelsX.length > 24 ||
        labelsY.length > 24 ||
        labelsX.length * labelsY.length > 400
      )
        return { error: "cardinality" };
      const cells: MatrixCell[] = [];
      const nullCells: MatrixCellPosition[] = [];
      const seen = new Set<number>();
      for (const point of categories) {
        const x = horizontal.index.get(horizontal.key(point.values[0]))!;
        const y = vertical.index.get(vertical.key(point.values[1]))!;
        const coordinate = y * labelsX.length + x;
        if (seen.has(coordinate)) return { error: "duplicates" };
        seen.add(coordinate);
        if (point.values[2] === null) nullCells.push({ x, y });
        else cells.push({ ...point, x, y, value: Number(point.values[2]) });
      }
      return {
        kind: "heatmap",
        columns,
        labelsX,
        labelsY,
        cells,
        nullCells,
        skipped: raw.length - categories.length,
      };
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
      if (
        new Set(
          complete.map(({ values }) =>
            JSON.stringify([values[2] ?? null, values[0]]),
          ),
        ).size !== complete.length
      )
        return { error: "duplicates" };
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
      return {
        kind: "treemap",
        columns,
        leaves,
        skipped: raw.length - leaves.length,
      };
    }
  }
}
