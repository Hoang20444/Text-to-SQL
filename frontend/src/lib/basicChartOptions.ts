import type { EChartsOption, SeriesOption } from "echarts";
import type { BasicChartSpec, Column } from "../api/schema";
import { formatValue } from "./format";
import {
  breakCalendarGaps,
  chartNumberScale,
  chartTimeLabel,
  observedCalendarGrain,
  type ChartPoint,
} from "./chartPoints";

export const chartColors = [
  "#2469ce",
  "#007e74",
  "#bc6610",
  "#7755bd",
  "#b44268",
  "#397291",
];
const telemetryColors = [
  ...chartColors,
  "#2961aa",
  "#446524",
  "#904825",
  "#8f3d8d",
  "#a34237",
  "#147581",
  "#39459a",
  "#657313",
  "#b0552b",
  "#6c437d",
  "#ad2e79",
  "#3d627a",
  "#2850bd",
  "#306c55",
  "#966223",
  "#6f54a3",
  "#a2375d",
  "#356c66",
];
const strokePatterns = ["solid", "dashed", "dotted"] as const;
const symbols = ["circle", "triangle", "diamond", "rect"] as const;

type Options = {
  points: ChartPoint[];
  allPoints: ChartPoint[];
  spec: BasicChartSpec;
  columns: Column[];
  region: string;
  width: number;
  compact: boolean;
  verticalGroup: boolean;
  stackedArea: boolean;
  visibleUnit?: string;
  seriesList?: boolean;
  daily: boolean;
  period?: { startInclusive: string; endExclusive: string };
  copy: (key: string) => string;
};

const ink = "#394e69";
const gridLine = "#e0e8f0";

function lineSegments(points: ChartPoint[], series: number) {
  return points.map((point) => [point.time, point.series[series]]);
}

function text(value: unknown) {
  return String(value ?? "")
    .replace(/[\r\n]/g, " ")
    .replaceAll("{", "｛")
    .replaceAll("}", "｝");
}

function html(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

type TooltipPoint = { dataIndex?: number; seriesIndex?: number };

export function buildBasicChartOptions({
  points: pagePoints,
  allPoints: sourcePoints,
  spec: fullSpec,
  columns,
  region,
  width,
  compact,
  verticalGroup,
  stackedArea,
  visibleUnit,
  seriesList,
  daily,
  period,
  copy,
}: Options): EChartsOption {
  const dimensions = columns.find((column) => column.name === fullSpec.x);
  const columnIndex = new Map(columns.map((column) => [column.name, column]));
  const indexes = fullSpec.series.flatMap(({ column }, index) =>
    visibleUnit === undefined ||
    columnIndex.get(column)?.unit?.trim() === visibleUnit
      ? [index]
      : [],
  );
  const spec =
    visibleUnit === undefined
      ? fullSpec
      : { ...fullSpec, series: indexes.map((index) => fullSpec.series[index]) };
  const stack = fullSpec.type === "stacked-bar" || stackedArea;
  const projectPoints = (rows: ChartPoint[]) =>
    rows.map((point) => {
      const series =
        visibleUnit === undefined
          ? point.series
          : indexes.map((index) => point.series[index]);
      return {
        ...point,
        series:
          stack && series.includes(null) ? series.map(() => null) : series,
        original:
          visibleUnit === undefined
            ? point.original
            : indexes.map((index) => point.original[index]),
      };
    });
  const points = projectPoints(pagePoints);
  const allPoints =
    pagePoints === sourcePoints ? points : projectPoints(sourcePoints);
  const measures = spec.series.map(({ column }) =>
    columns.find((entry) => entry.name === column),
  );
  const unit = measures[0]?.unit?.trim() || "";
  const byUnit = new Map<string, number[]>();
  measures.forEach((measure, index) => {
    const key = measure?.unit?.trim() || "";
    if (!byUnit.has(key)) byUnit.set(key, []);
    byUnit.get(key)!.push(index);
  });
  const axisGroups = [...byUnit];
  const axisIndex = measures.map((measure) =>
    axisGroups.findIndex(([key]) => key === (measure?.unit?.trim() || "")),
  );
  const multiAxis = axisGroups.length > 1;
  const time = spec.type === "line" || spec.type === "area";
  const shares = spec.type === "pie" || spec.type === "donut";
  const vertical =
    spec.type === "column" ||
    spec.type === "stacked-bar" ||
    verticalGroup ||
    (spec.type === "grouped-bar" && multiAxis);
  const small = width < 500;
  const labels = spec.series.map(({ label }) => label);
  const frequencies = new Map<string, number>();
  labels.forEach((label) =>
    frequencies.set(label, (frequencies.get(label) ?? 0) + 1),
  );
  const names = spec.series.map(({ label, column }) =>
    frequencies.get(label) === 1 ? label : `${label} (${column})`,
  );
  const hasLegend = !shares && names.length > 1;
  const denseTooltip = names.length > 6 || multiAxis;
  const palette =
    fullSpec.series.length <= chartColors.length
      ? chartColors
      : telemetryColors;
  const colors = indexes.map((index) => palette[index % palette.length]);
  const tickNumber = new Intl.NumberFormat(region, {
    notation: "compact",
    maximumFractionDigits: 2,
  });
  const percent = new Intl.NumberFormat(region, {
    style: "percent",
    maximumFractionDigits: 1,
  });
  const timeTicks = chartTimeLabel(
    allPoints.flatMap((point) => (point.time == null ? [] : [point.time])),
    region,
    daily,
  );
  const timeDetails = new Intl.DateTimeFormat(region, {
    timeZone: "UTC",
    dateStyle: "medium",
    timeStyle: "medium",
  });
  const dated =
    dimensions?.semanticRole === "TIME" ||
    ["DATE", "TIMESTAMP"].includes(dimensions?.dataType ?? "");
  const formatLabel = (point: ChartPoint) =>
    dated && point.time !== null ? timeTicks(point.time) : point.category;
  const grain = time
    ? daily
      ? "day"
      : observedCalendarGrain(points)
    : undefined;
  const source = grain ? breakCalendarGaps(points, grain) : points;
  const total = shares
    ? points.reduce((value, point) => value + (point.series[0] ?? 0), 0)
    : 0;
  const detail = (params: unknown) => {
    const active = (
      Array.isArray(params) ? params : [params]
    ) as TooltipPoint[];
    const point = source[active[0]?.dataIndex ?? -1];
    if (!point || point.index < 0) return "";
    const selection = new Set(active.map(({ seriesIndex }) => seriesIndex));
    const indexes = names
      .map((_, index) => index)
      .filter(
        (index) =>
          shares ||
          selection.has(index) ||
          (selection.size === 1 && selection.has(undefined)),
      );
    const values = indexes.map((index) => {
      const value = point.original[index];
      return {
        index,
        label: names[index],
        formatted:
          value == null
            ? copy("Dữ liệu thiếu")
            : [
                formatValue(value, measures[index], region),
                measures[index]?.unit,
              ]
                .filter(Boolean)
                .join(" "),
      };
    });
    const incompleteStack =
      stack && point.original.some((value) => value == null);
    const label =
      dimensions?.dataType === "TIMESTAMP" && point.time !== null
        ? timeDetails.format(point.time)
        : formatLabel(point);
    if (denseTooltip) {
      const twoColumns = width >= 760 && values.length > 9;
      const maxWidth = Math.max(
        175,
        Math.min(twoColumns ? 520 : 315, width - 42),
      );
      const height = compact ? 156 : 184;
      const rows = values
        .map(
          ({ index, label, formatted }) =>
            `<div role="listitem" style="display:grid;grid-template-columns:8px minmax(0,1fr) auto;gap:8px;align-items:start;padding:3px 0"><span aria-hidden="true" style="background:${colors[index % colors.length]};width:7px;height:7px;border-radius:50%;margin-top:5px"></span><span style="white-space:normal;overflow-wrap:anywhere">${html(label)}</span><strong style="color:#213755;text-align:end">${html(formatted)}</strong></div>`,
        )
        .join("");
      return `<div style="max-width:${maxWidth}px;font-variant-numeric:tabular-nums"><div style="font-weight:700;padding-bottom:5px">${html(label)}</div>${incompleteStack ? `<div>${html(copy("Thiếu thành phần cộng gộp."))}</div>` : ""}<div role="list" style="${twoColumns ? `display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 19px;width:${maxWidth}px;` : ""}overflow-y:auto;max-height:${height}px;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-gutter:stable" tabindex="0">${rows}</div></div>`;
    }

    return [
      text(label),
      ...(incompleteStack ? [copy("Thiếu thành phần cộng gộp.")] : []),
      ...values.map(
        ({ label, formatted }) => `${text(label)}: ${text(formatted)}`,
      ),
      ...(shares && total > 0
        ? [percent.format((point.series[0] ?? 0) / total)]
        : []),
    ].join("\n");
  };
  const legendLabels = new Map(
    names.map((name, index) => [
      name,
      multiAxis && measures[index]?.unit
        ? `${name} · ${measures[index].unit}`
        : name,
    ]),
  );
  const base = {
    color: colors,
    aria: { enabled: true },
    legend: {
      show: hasLegend && !seriesList,
      type: "scroll",
      bottom: 3,
      left: 6,
      right: 6,
      itemWidth: 15,
      itemHeight: 9,
      itemGap: small ? 9 : 15,
      pageIconSize: 11,
      pageIconColor: "#245c9a",
      pageIconInactiveColor: "#a7bad1",
      textStyle: {
        color: ink,
        fontSize: 11,
        width: small ? 105 : 180,
        overflow: "truncate",
      },
      selectedMode: "multiple",
      formatter: (name: string) => legendLabels.get(name) ?? name,
    },
    tooltip: {
      trigger: shares ? "item" : "axis",
      ...(denseTooltip
        ? {
            renderMode: "html" as const,
            enterable: true,
            hideDelay: 200,
            padding: 10,
          }
        : {}),
      axisPointer: {
        type: vertical ? "shadow" : "line",
        snap: time,
        lineStyle: { type: "dashed" as const, width: 1, color: "#687e99" },
      },
      formatter: detail,
    },
  } satisfies EChartsOption;

  if (shares) {
    const donut = spec.type === "donut";
    return {
      ...base,
      title: donut
        ? {
            text: tickNumber.format(total),
            subtext: [copy("Tổng trong kết quả"), unit]
              .filter(Boolean)
              .join(" · "),
            left: "center",
            top: "center",
            textStyle: {
              fontWeight: 700,
              color: "#1c304d",
              fontSize: small ? 21 : 26,
            },
            subtextStyle: { fontSize: 10, color: ink },
          }
        : undefined,
      series: [
        {
          type: "pie",
          radius: donut ? ["52%", "78%"] : "82%",
          minShowLabelAngle: 14,
          itemStyle: {
            borderColor: "#fff",
            borderWidth: donut ? 3 : 1,
            borderRadius: donut ? 5 : 0,
          },
          label: {
            show: !donut && !small,
            position: "inside",
            color: "#fff",
            fontSize: 12,
            fontWeight: 680,
            formatter: "{d}%",
          },
          emphasis: { scaleSize: 4, focus: "none" },
          avoidLabelOverlap: true,
          data: points.map((point, index) => ({
            name: point.category,
            value: point.series[0] ?? undefined,
            itemStyle: { color: chartColors[index % chartColors.length] },
          })),
        },
      ],
    };
  }

  const rightAxisStep = small ? 44 : 61;
  const valueAxes = axisGroups.map(([axisUnit, positions], index) => {
    const axisPoints =
      axisGroups.length === 1
        ? allPoints
        : allPoints.map((point) => ({
            ...point,
            series: positions.map((position) => point.series[position]),
          }));
    const { domain, ticks } = chartNumberScale(axisPoints, {
      stacked: stack,
      zero: spec.type !== "line" || daily,
      headroom: vertical && !stack,
    });
    const axisColor = multiAxis ? colors[positions[0] % colors.length] : ink;
    const yName =
      names.length > 1
        ? axisUnit
        : [names[0], axisUnit].filter(Boolean).join(" · ");
    return {
      type: "value",
      min: domain[1] > domain[0] ? domain[0] : undefined,
      max: domain[1] > domain[0] ? domain[1] : undefined,
      interval: ticks[1] > ticks[0] ? ticks[1] - ticks[0] : undefined,
      name: yName,
      nameLocation: "end",
      position: index === 0 ? "left" : "right",
      offset: Math.max(0, index - 1) * rightAxisStep,
      nameGap: 14,
      nameTextStyle: { color: axisColor, fontSize: 11, align: "center" },
      axisLabel: {
        color: axisColor,
        fontSize: 11,
        formatter: (value: number) => tickNumber.format(value),
      },
      splitNumber: 4,
      splitLine: { show: index === 0, lineStyle: { color: gridLine } },
      axisLine: { show: multiAxis, lineStyle: { color: axisColor } },
      axisTick: { show: multiAxis },
    } as const;
  });
  const categoryAxis = {
    type: "category",
    data: points.map(formatLabel),
    name: dimensions?.label || dimensions?.name,
    nameLocation: "middle",
    nameGap: 35,
    axisTick: { alignWithLabel: true, show: false },
    axisLine: { lineStyle: { color: "#b8c7d8" } },
    axisLabel: {
      color: ink,
      fontSize: 11,
      hideOverlap: true,
      overflow: "truncate",
      width: small ? 83 : 145,
    },
  } as const;
  const visible = points.length * names.length <= (small ? 7 : 25) && !stack;
  let series: SeriesOption[];
  if (time) {
    series = spec.series.map((_, i) => ({
      type: "line",
      name: names[i],
      yAxisIndex: axisIndex[i],
      data: lineSegments(source, i),
      stack: stackedArea ? "area-observations" : undefined,
      stackStrategy: stackedArea ? "samesign" : undefined,
      connectNulls: false,
      showSymbol:
        ((daily || points.length <= 18) && names.length <= 4) ||
        source.some(
          (point, index) =>
            point.series[i] != null &&
            source[index - 1]?.series[i] == null &&
            source[index + 1]?.series[i] == null,
        ),
      symbol:
        names.length <= chartColors.length
          ? "circle"
          : symbols[i % symbols.length],
      symbolSize: names.length > 4 ? 4 : daily ? 6 : 5,
      lineStyle: {
        type: strokePatterns[
          fullSpec.series.length > 8 && names.length > 8
            ? Math.floor(indexes[i] / chartColors.length) %
              strokePatterns.length
            : 0
        ],
        width: spec.type === "area" ? 1.7 : names.length > 5 ? 1.9 : 2.4,
      },
      emphasis: { focus: "none" },
      areaStyle:
        spec.type !== "area"
          ? undefined
          : { opacity: stackedArea ? 0.66 : 0.26 },
    }));
  } else {
    series = spec.series.map((_, i) => ({
      type: "bar",
      name: names[i],
      yAxisIndex: vertical ? axisIndex[i] : undefined,
      data: points.map((point) => point.series[i]),
      stack: stack ? "bar-observations" : undefined,
      stackStrategy: stack ? "samesign" : undefined,
      barMaxWidth: vertical ? (names.length > 1 && !stack ? 37 : 91) : 22,
      barCategoryGap: names.length > 1 ? "23%" : "27%",
      label: {
        show: visible,
        position: vertical ? "top" : "right",
        fontSize: 11,
        color: ink,
        formatter: (point) =>
          typeof point.value === "number" ? tickNumber.format(point.value) : "",
      },
      itemStyle: {
        borderRadius: stack ? 0 : 3,
        borderWidth: stack ? 0.8 : 0,
        borderColor: "#fff",
      },
      emphasis: { focus: "none" },
    }));
  }
  const calendarAnchors =
    grain === "month" || grain === "year"
      ? source.flatMap((point) => (point.time === null ? [] : [point.time]))
      : undefined;
  const tickStride = Math.max(
    1,
    Math.ceil((calendarAnchors?.length ?? 0) / (small ? 5 : 9)),
  );
  const tickAnchors = calendarAnchors?.filter(
    (_, index) =>
      index % tickStride === 0 || index === calendarAnchors.length - 1,
  );
  const hasSlider = time && points.length > 30 && !compact;
  const legendSpace = hasLegend && !seriesList ? 25 : 0;
  const baselineBottom = time ? (hasSlider ? 64 : 31) : vertical ? 57 : 42;
  return {
    ...base,
    grid: {
      top: 32,
      right:
        vertical || time
          ? 17 + Math.max(0, axisGroups.length - 1) * rightAxisStep
          : 55,
      left:
        vertical || time
          ? small
            ? 47
            : 65
          : small
            ? 94
            : Math.min(width / 4, 175),
      bottom: baselineBottom + legendSpace,
    },
    xAxis: time
      ? {
          type: "time",
          min: period ? Date.parse(period.startInclusive) : "dataMin",
          max: period
            ? Date.parse(period.endExclusive) - 86_400_000
            : "dataMax",
          axisLabel: {
            formatter: timeTicks,
            color: ink,
            hideOverlap: true,
            customValues: tickAnchors,
          },
          axisTick: { customValues: tickAnchors },
          splitNumber: small ? 4 : 7,
          axisLine: { lineStyle: { color: "#b8c7d8" } },
        }
      : vertical
        ? categoryAxis
        : {
            ...valueAxes[0],
            position: "bottom",
            nameLocation: "middle",
            nameGap: 29,
          },
    yAxis:
      vertical || time
        ? valueAxes
        : { ...categoryAxis, name: undefined, inverse: true },
    dataZoom:
      time && points.length > 30
        ? [
            {
              type: "inside",
              xAxisIndex: 0,
              zoomOnMouseWheel: "ctrl",
              filterMode: "none",
            },
            ...(!compact
              ? [
                  {
                    type: "slider" as const,
                    height: 16,
                    bottom: 11 + legendSpace,
                    filterMode: "none" as const,
                  },
                ]
              : []),
          ]
        : undefined,
    series,
  };
}
