import type { EChartsOption, ScatterSeriesOption } from "echarts";
import { fitScatter, type ScatterPlot } from "./scatterAnalysis";
import {
  formatNumber,
  pointColors,
  sourceTooltip,
  title,
  type Entry,
  type Messages,
} from "./intermediateChartOptions";

export const pointShapes = ["circle", "triangle", "rect", "diamond"] as const;
export const pointShapeMarks = ["●", "▲", "■", "◆"];
export const maxBubbleDiameter = 38;

function median(values: number[]) {
  const sorted = values.sort((left, right) => left - right);
  const center = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[center]
    : sorted[center - 1] / 2 + sorted[center] / 2;
}

function logAxisRange(values: number[]) {
  const lower = Math.log10(Math.min(...values));
  const upper = Math.log10(Math.max(...values));
  const padding = Math.max(0.035, (upper - lower) * 0.055);
  const min = Math.max(Number.MIN_VALUE, 10 ** (lower - padding));
  const max = 10 ** (upper + padding);
  const minPower = Math.floor(lower - padding);
  const maxPower = Math.ceil(upper + padding);
  const powers = maxPower - minPower;
  const stride = Math.max(1, Math.ceil(powers / 8));
  const multiples = powers <= 4 ? [1, 2, 5] : [1];
  const ticks = [];
  for (let power = minPower; power <= maxPower; power += stride) {
    for (const multiple of multiples) {
      const tick = multiple * 10 ** power;
      if (tick >= min && tick <= max) ticks.push(tick);
    }
  }
  return { min, max, ticks };
}

export function scatterGroups(plot: ScatterPlot, missing: string) {
  const groups = plot.groups.length ? plot.groups : [null];
  return groups.map((group, index) => ({
    label: plot.groups.length
      ? group === null
        ? missing
        : String(group)
      : title(plot.columns[1]),
    points: plot.points.filter((point) => (point.group ?? 0) === index),
  }));
}

export function makeScatterOption({
  plot,
  entries,
  words,
  region,
  selected,
  guides,
  logX,
  logY,
  trend,
  focus,
  bubbleDiameter = maxBubbleDiameter,
}: {
  plot: ScatterPlot;
  entries: Entry[];
  words: Messages;
  region: string;
  selected: number;
  guides: boolean;
  logX: boolean;
  logY: boolean;
  trend: boolean;
  focus?: ScatterPlot["points"];
  bubbleDiameter?: number;
}): EChartsOption {
  const groups = scatterGroups(plot, words.missing);
  const bubble = plot.kind === "bubble";
  const largest = Math.max(...plot.points.map((point) => point.size ?? 0));
  const visiblePoints = focus ?? plot.points;
  const visibleIndices = new Set(visiblePoints.map(({ index }) => index));
  const plotSize = visiblePoints.length;
  const opacity = Math.max(0.34, Math.min(0.82, 7 / Math.sqrt(plotSize)));
  const xZoom =
    plotSize >= 8 && new Set(visiblePoints.map(({ x }) => x)).size > 1;
  const yZoom =
    plotSize >= 8 && new Set(visiblePoints.map(({ y }) => y)).size > 1;
  const xMedian = guides
    ? median(plot.points.map((point) => point.x))
    : undefined;
  const yMedian = guides
    ? median(plot.points.map((point) => point.y))
    : undefined;
  const axis = (label: string, log: boolean, key: "x" | "y") => {
    const values = visiblePoints.map((point) => point[key]);
    const range = log ? logAxisRange(values) : undefined;
    const lower = Math.min(...values);
    const upper = Math.max(...values);
    const padding = (upper - lower) * 0.1;
    return {
      type: log ? ("log" as const) : ("value" as const),
      ...(range
        ? { logBase: 10, min: range.min, max: range.max }
        : {
            scale: true,
            ...(focus && padding > 0
              ? { min: lower - padding, max: upper + padding }
              : {}),
          }),
      name: log ? `${label} · log₁₀` : label,
      splitNumber: 5,
      nameTextStyle: {
        fontWeight: 600 as const,
        color: "#314861",
        fontSize: 12,
      },
      axisLabel: {
        showMinLabel: !focus,
        showMaxLabel: !focus,
        hideOverlap: true,
        color: "#53677e",
        customValues: range?.ticks.length ? range.ticks : undefined,
        formatter: (value: number) =>
          formatNumber(value, region, Math.abs(value) >= 10000),
      },
      splitLine: { show: true, lineStyle: { color: "#e2eaf4" } },
      axisLine: { lineStyle: { color: "#8297ad" } },
    };
  };
  const series: ScatterSeriesOption[] = groups.map(
    ({ label, points }, index) => {
      const seriesColor = pointColors[index];
      const fit = trend && !logX && !logY ? fitScatter(points) : undefined;
      const lines: NonNullable<ScatterSeriesOption["markLine"]>["data"] = [];
      if (index === 0 && xMedian !== undefined && yMedian !== undefined)
        lines.push(
          { name: words.median, xAxis: xMedian },
          { name: words.median, yAxis: yMedian },
        );
      if (fit) {
        const [left, right] = fit.bounds;
        lines.push([
          {
            coord: left,
            lineStyle: { color: seriesColor, type: "dashed", width: 2 },
          },
          { coord: right },
        ]);
      }

      return {
        type: "scatter",
        name: label,
        clip: true,
        symbol: bubble ? "circle" : pointShapes[index % pointShapes.length],
        itemStyle: {
          color: seriesColor,
          opacity,
          borderColor: "#fff",
          borderWidth: bubble ? 0.7 : 0.5,
        },
        emphasis: {
          focus: "none",
          itemStyle: { opacity: 1, borderColor: "#132845", borderWidth: 2 },
        },
        symbolSize: (data) =>
          largest
            ? bubbleDiameter *
              Math.sqrt(Number((data as number[])[2]) / largest)
            : plotSize > 200
              ? 6
              : plotSize > 60
                ? 8
                : 10,
        markLine: lines.length
          ? {
              silent: true,
              symbol: "none",
              lineStyle: { color: "#667b93", type: "dashed" },
              label: { show: false },
              data: lines,
            }
          : undefined,
        data: points
          .filter(({ index }) => visibleIndices.has(index))
          .sort((left, right) => (right.size ?? 0) - (left.size ?? 0))
          .map((point) => ({
            value: bubble
              ? [point.x, point.y, point.size!]
              : [point.x, point.y],
            rowKey: point.index,
            name: point.pointLabel,
            label: {
              show: point.index === selected && Boolean(point.pointLabel),
              position: "top",
              overflow: "truncate",
              width: 120,
              formatter: () => point.pointLabel ?? "",
            },
            itemStyle:
              point.index === selected
                ? { borderColor: "#132845", borderWidth: 2, opacity: 1 }
                : undefined,
          })),
      };
    },
  );
  return {
    animation: false,
    color: pointColors,
    tooltip: sourceTooltip(entries),
    grid: {
      top: 37,
      left: 8,
      right: yZoom ? 34 : 22,
      bottom: xZoom ? 77 : 54,
      containLabel: true,
    },
    xAxis: {
      ...axis(title(plot.columns[0]), logX, "x"),
      nameLocation: "middle",
      nameGap: 38,
    },
    yAxis: {
      ...axis(title(plot.columns[1]), logY, "y"),
      nameGap: 14,
      nameTextStyle: {
        align: "left",
        color: "#314861",
        fontSize: 12,
        fontWeight: 600,
      },
    },
    dataZoom: [
      {
        type: "inside",
        xAxisIndex: 0,
        zoomOnMouseWheel: "ctrl",
        moveOnMouseMove: false,
        filterMode: "none",
      },
      {
        type: "inside",
        yAxisIndex: 0,
        zoomOnMouseWheel: "ctrl",
        moveOnMouseMove: false,
        filterMode: "none",
      },
      ...(xZoom
        ? [
            {
              type: "slider" as const,
              xAxisIndex: 0,
              minSpan: 3,
              filterMode: "none" as const,
              showDataShadow: false,
              showDetail: false,
              height: 14,
              bottom: 8,
            },
          ]
        : []),
      ...(yZoom
        ? [
            {
              type: "slider" as const,
              yAxisIndex: 0,
              minSpan: 3,
              filterMode: "none" as const,
              showDataShadow: false,
              showDetail: false,
              width: 13,
              right: 4,
              top: 34,
              bottom: xZoom ? 71 : 46,
            },
          ]
        : []),
    ],
    series,
  };
}
