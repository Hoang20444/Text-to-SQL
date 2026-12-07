import type { IntermediatePlot } from "./intermediateCharts";

export type ScatterPlot = Extract<
  IntermediatePlot,
  { kind: "scatter" | "bubble" }
>;
type Point = ScatterPlot["points"][number];
type Axis = "x" | "y";

function axisProfile(points: ScatterPlot["points"], axis: Axis) {
  const values = points.map((point) => point[axis]);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const canLog = points.length > 0 && min > 0;
  const compressed = values.filter(
    (value) => value <= min + (max - min) * 0.2,
  ).length;
  return {
    canLog,
    suggestLog:
      canLog &&
      points.length >= 8 &&
      max / min >= 20 &&
      compressed >= points.length * 0.75,
  };
}

export function profileScatter(points: ScatterPlot["points"]) {
  const coincidentByPosition = new Map<number, Map<number, number[]>>();
  for (const { x, y, index } of points) {
    let column = coincidentByPosition.get(x);
    if (!column) {
      column = new Map();
      coincidentByPosition.set(x, column);
    }
    const coincident = column.get(y) ?? [];
    coincident.push(index);
    column.set(y, coincident);
  }
  const byIndex = new Map<number, number[]>();
  let overlappingPositions = 0;
  for (const column of coincidentByPosition.values()) {
    for (const rows of column.values()) {
      if (rows.length < 2) continue;
      overlappingPositions += 1;
      for (const index of rows) byIndex.set(index, rows);
    }
  }
  return {
    x: axisProfile(points, "x"),
    y: axisProfile(points, "y"),
    byIndex,
    overlappingPositions,
  };
}

export function fitScatter(points: readonly Point[]) {
  if (points.length < 3) return undefined;
  const xScale = Math.max(...points.map(({ x }) => Math.abs(x)));
  const yScale = Math.max(...points.map(({ y }) => Math.abs(y)));
  if (!xScale || !yScale) return undefined;
  const scaled = points.map(({ x, y }) => [x / xScale, y / yScale]);
  const xMean = scaled.reduce((total, [x]) => total + x, 0) / points.length;
  const yMean = scaled.reduce((total, [, y]) => total + y, 0) / points.length;
  let xx = 0;
  let yy = 0;
  let xy = 0;
  for (const [x, y] of scaled) {
    const dx = x - xMean;
    const dy = y - yMean;
    xx += dx * dx;
    yy += dy * dy;
    xy += dx * dy;
  }
  const spread = Math.sqrt(xx) * Math.sqrt(yy);
  if (!spread) return undefined;
  const slope = xy / xx;
  const fitted = (x: number): [number, number] => [
    x,
    (yMean + slope * (x / xScale - xMean)) * yScale,
  ];
  const bounds = [
    fitted(Math.min(...points.map(({ x }) => x))),
    fitted(Math.max(...points.map(({ x }) => x))),
  ] as const;
  if (!bounds.every((point) => point.every(Number.isFinite))) return undefined;
  return {
    correlation: Math.max(-1, Math.min(1, xy / spread)),
    bounds,
  };
}

/** A rectangular Tukey interior reveals a dense cluster while the full view retains outliers. */
export function scatterFocus(points: readonly Point[]) {
  if (points.length < 8) return undefined;
  const fence = (axis: Axis) => {
    const values = points.map((point) => point[axis]).sort((a, b) => a - b);
    const quantile = (p: number) => {
      const position = (values.length - 1) * p;
      const index = Math.floor(position);
      return (
        values[index] +
        (values[Math.ceil(position)] - values[index]) * (position - index)
      );
    };
    const low = quantile(0.25);
    const high = quantile(0.75);
    const spread = high - low;
    return spread > 0
      ? [low - 1.5 * spread, high + 1.5 * spread]
      : [-Infinity, Infinity];
  };
  const [xMin, xMax] = fence("x");
  const [yMin, yMax] = fence("y");
  const inside = points.filter(
    ({ x, y }) => x >= xMin && x <= xMax && y >= yMin && y <= yMax,
  );
  if (
    inside.length === points.length ||
    inside.length < Math.ceil(points.length * 0.6)
  )
    return undefined;
  return inside;
}
