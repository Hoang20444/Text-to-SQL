import type { EChartsOption } from "echarts";
import type { Column } from "../api/schema";
import { parseChartTime } from "./chartPoints";
import { chartTooltipHtml, lightChartTooltip } from "./chartTooltip";
import { formatValue } from "./format";
import type { IntermediatePlot } from "./intermediateCharts";

export type HeatmapPlot = Extract<IntermediatePlot, { kind: "heatmap" }>;
export type HeatmapPosition = { x: number; y: number };

const sequential = ["#eff7ff", "#bfdcf4", "#72b2dd", "#287db1", "#104776"];
const diverging = ["#9e3e1e", "#e5a16e", "#f7f9f9", "#75b6c4", "#15576e"];

export const heatmapMissingColor = "#e8edf3";

export function heatmapScale(plot: HeatmapPlot) {
  const values = plot.cells.map(({ value }) => value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) return { min, max, stops: [sequential[3]], midpoint: false };
  if (min < 0 && max > 0) {
    const bound = Math.max(-min, max);
    return { min: -bound, max: bound, stops: diverging, midpoint: true };
  }
  return { min, max, stops: sequential, midpoint: false };
}

function rgb(color: string) {
  return [1, 3, 5].map((offset) =>
    Number.parseInt(color.slice(offset, offset + 2), 16),
  );
}

function cellColor(
  value: number,
  min: number,
  max: number,
  palette: readonly number[][],
) {
  const position =
    min === max ? 0 : ((value - min) / (max - min)) * (palette.length - 1);
  const lower = Math.max(0, Math.min(palette.length - 1, Math.floor(position)));
  const fraction = position - lower;
  const first = palette[lower];
  const second = palette[Math.min(lower + 1, palette.length - 1)];
  return first.map((channel, index) =>
    Math.round(channel + fraction * (second[index] - channel)),
  );
}

function cellInk(color: readonly number[]) {
  const luminance = color.reduce((sum, channel, index) => {
    const ratio = channel / 255;
    const linear =
      ratio <= 0.04045 ? ratio / 12.92 : ((ratio + 0.055) / 1.055) ** 2.4;
    return sum + linear * [0.2126, 0.7152, 0.0722][index];
  }, 0);
  return luminance >= 0.179 ? "#000" : "#fff";
}

export function heatmapAxisLabel(
  value: unknown,
  column: Column,
  region: string,
) {
  if (column.dataType !== "DATE") return formatValue(value, column, region);
  const day = parseChartTime(value);
  return day === null
    ? String(value)
    : new Intl.DateTimeFormat(region, {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      }).format(day);
}

export function heatmapCellKey(x: number, y: number, width: number) {
  return y * width + x;
}

export function heatmapGridSize(
  width: number,
  longestRow: number,
  columns: number,
) {
  const left = Math.min(
    Math.max(68, longestRow * 7 + 20),
    Math.floor(width * 0.32),
  );
  const count = Math.max(
    1,
    Math.min(columns, Math.floor((width - left - 14) / 57)),
  );
  return { left, count, cellWidth: (width - left - 14) / count };
}

type Options = {
  plot: HeatmapPlot;
  region: string;
  selected: HeatmapPosition;
  width: number;
  offset: number;
  count: number;
  left: number;
  cellWidth: number;
  headings: [string, string, string];
  missingText: string;
  nullText: string;
};

export function makeHeatmapOption({
  plot,
  region,
  selected,
  width,
  offset,
  count,
  left,
  cellWidth,
  headings,
  missingText,
  nullText,
}: Options): EChartsOption {
  const [column, row, metric] = plot.columns;
  const scale = heatmapScale(plot);
  const allColumns = plot.labelsX.map((value) =>
    heatmapAxisLabel(value, column, region),
  );
  const rowLabels = plot.labelsY.map((value) =>
    heatmapAxisLabel(value, row, region),
  );
  const columnLabels = allColumns.slice(offset, offset + count);
  const key = (x: number, y: number) =>
    heatmapCellKey(x, y, plot.labelsX.length);
  const palette = scale.stops.map(rgb);
  const measured = new Map(
    plot.cells.map((cell) => [
      key(cell.x, cell.y),
      { cell, color: cellColor(cell.value, scale.min, scale.max, palette) },
    ]),
  );
  const returnedNulls = new Set(plot.nullCells.map(({ x, y }) => key(x, y)));
  const missing = rowLabels.flatMap((_, y) =>
    columnLabels.flatMap((_, index) => {
      const x = index + offset;
      return measured.has(key(x, y))
        ? []
        : [
            {
              value: [index, y, 0],
              heatmapPosition: { x, y },
              itemStyle:
                x === selected.x && y === selected.y
                  ? { borderColor: "#172e58", borderWidth: 2.5 }
                  : undefined,
            },
          ];
    }),
  );
  const shortNumber = new Intl.NumberFormat(region, {
    notation: "compact",
    maximumSignificantDigits: 4,
  });
  let previousTooltip: { coordinate: number; html: string } | undefined;
  return {
    grid: { top: 34, left, right: 14, bottom: 13 },
    xAxis: {
      type: "category",
      position: "top",
      data: columnLabels,
      axisLabel: {
        color: "#28415b",
        fontWeight: 650,
        interval: 0,
        width: Math.max(45, cellWidth - 8),
        overflow: "truncate",
        margin: 10,
      },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    yAxis: {
      type: "category",
      inverse: true,
      data: rowLabels,
      axisLabel: {
        color: "#28415b",
        fontWeight: 600,
        interval: 0,
        width: left - 13,
        overflow: "truncate",
      },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    visualMap: [
      {
        seriesIndex: 0,
        dimension: 2,
        min: 0,
        max: 0,
        show: false,
        inRange: { color: [heatmapMissingColor] },
        outOfRange: { color: [heatmapMissingColor] },
      },
      {
        seriesIndex: 1,
        dimension: 2,
        min: scale.min,
        max: scale.max,
        show: false,
        inRange: { color: scale.stops },
      },
    ],
    tooltip: {
      ...lightChartTooltip,
      trigger: "item",
      formatter: (request) => {
        const hit = Array.isArray(request) ? request[0] : request;
        const position = (
          hit?.data as { heatmapPosition?: HeatmapPosition } | undefined
        )?.heatmapPosition;
        if (!position) return "";
        const { x, y } = position;
        const coordinate = key(x, y);
        if (previousTooltip?.coordinate === coordinate)
          return previousTooltip.html;
        const measurement = measured.get(coordinate);
        const value = measurement
          ? [
              formatValue(measurement.cell.values[2], metric, region),
              metric.unit,
            ]
              .filter(Boolean)
              .join(" ")
          : returnedNulls.has(coordinate)
            ? nullText
            : missingText;
        const html = chartTooltipHtml(`${rowLabels[y]} · ${allColumns[x]}`, [
          {
            label: metric.label || metric.name,
            value,
            color: measurement
              ? "#" +
                measurement.color
                  .map((channel) => channel.toString(16).padStart(2, "0"))
                  .join("")
              : heatmapMissingColor,
          },
          { label: headings[1], value: rowLabels[y] },
          { label: headings[0], value: allColumns[x] },
        ]);
        previousTooltip = { coordinate, html };
        return html;
      },
    },
    series: [
      {
        type: "heatmap",
        data: missing,
        itemStyle: {
          color: heatmapMissingColor,
          borderColor: "#fff",
          borderWidth: 2,
          borderRadius: 3,
        },
        label: { show: true, formatter: "—", color: "#566d82", fontSize: 11 },
        emphasis: { itemStyle: { borderColor: "#172e58", borderWidth: 2.5 } },
      },
      {
        type: "heatmap",
        data: plot.cells
          .filter(({ x }) => x >= offset && x < offset + count)
          .map((cell) => ({
            value: [cell.x - offset, cell.y, cell.value],
            heatmapPosition: { x: cell.x, y: cell.y },
            label: { color: cellInk(measured.get(key(cell.x, cell.y))!.color) },
            itemStyle:
              cell.x === selected.x && cell.y === selected.y
                ? { borderColor: "#172e58", borderWidth: 2.5 }
                : undefined,
          })),
        label: {
          show: true,
          formatter: ({ value }) =>
            shortNumber.format(Number((value as number[])[2])),
          fontSize: width < 520 ? 10 : 11,
          fontWeight: 650,
        },
        itemStyle: { borderColor: "#fff", borderWidth: 2, borderRadius: 3 },
        emphasis: { itemStyle: { borderColor: "#172e58", borderWidth: 2.5 } },
      },
    ],
  };
}
