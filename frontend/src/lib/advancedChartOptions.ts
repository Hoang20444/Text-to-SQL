import type { EChartsOption } from "echarts";
import type { AdvancedChartData, AdvancedPoint } from "./advancedCharts";
import { chartNumberScale } from "./chartPoints";

type ChartWords = {
  rank: string;
  cumulative: string;
  eightyPercent: string;
  baseline: string;
  thresholdBand: string;
  outliers: string;
  volume: string;
  unavailable: string;
};

type Formatters = {
  locale: string;
  language: "vi" | "en";
  number: (value: number) => string;
  point: (point: AdvancedPoint) => string;
  values: (point: AdvancedPoint) => readonly string[];
  headers: readonly string[];
  words: ChartWords;
};

const ink = "#253b5f";
const muted = "#586d89";
const gridColor = "#e7eef8";
const blue = "#2468d7";
const green = "#168476";
const red = "#c25049";
const palette = [
  "#1d66df",
  "#128877",
  "#955cc3",
  "#b65747",
  "#886200",
  "#3e6688",
  "#af5395",
];

function plain(value: string) {
  return value.replaceAll("{", "｛").replaceAll("}", "｝");
}

function html(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function dateKey(value: number) {
  return new Date(value).toISOString().slice(0, 10);
}

function tooltipText(point: AdvancedPoint, format: Formatters) {
  return [
    plain(format.point(point) + (point.series ? ` · ${point.series}` : "")),
    ...format
      .values(point)
      .map((value, index) => plain(`${format.headers[index]}  ${value}`)),
  ].join("\n");
}

function zoom(xAxisIndex: number[], bottom = 12): EChartsOption["dataZoom"] {
  return [
    {
      type: "inside",
      xAxisIndex,
      filterMode: "none",
      zoomOnMouseWheel: "ctrl",
      moveOnMouseWheel: false,
    },
    {
      type: "slider",
      xAxisIndex,
      filterMode: "none",
      height: 18,
      bottom,
      showDetail: false,
    },
  ];
}

const base: EChartsOption = {
  animation: false,
  textStyle: {
    fontFamily: '"Be Vietnam Pro", sans-serif',
    color: ink,
    fontSize: 11,
  },
  grid: { top: 30, right: 32, bottom: 44, left: 75, containLabel: true },
  tooltip: { trigger: "item", renderMode: "richText", confine: true },
};

export function buildAdvancedECharts(
  data: AdvancedChartData,
  format: Formatters,
): { option: EChartsOption; minHeight: number } {
  const points = data.points;
  const category = points.map(format.point);
  const xAxis = {
    type: "category" as const,
    data: category,
    axisLabel: {
      hideOverlap: true,
      color: muted,
      width: 110,
      overflow: "truncate" as const,
    },
    axisLine: { lineStyle: { color: gridColor } },
    axisTick: { show: false },
  };
  const yAxis = {
    type: "value" as const,
    axisLabel: { color: muted, formatter: format.number },
    splitLine: { lineStyle: { color: gridColor } },
    name: data.unit,
  };
  const details = (payload: unknown) => {
    const info = (Array.isArray(payload) ? payload[0] : payload) as
      | {
          data?: { pointIndex?: number; value?: number[] };
          dataIndex?: number;
          seriesType?: string;
        }
      | undefined;
    const pointIndex = info?.data?.pointIndex ?? info?.dataIndex;
    const point = typeof pointIndex === "number" && points[pointIndex];
    if (!point) return "";
    if (data.kind === "box" && info?.seriesType === "scatter") {
      const observation = info.data?.value?.[1];
      if (observation === undefined) return "";
      return `${plain(format.point(point))}
${format.words.outliers}  ${format.number(observation)}${data.unit ? ` ${plain(data.unit)}` : ""}`;
    }
    const summary = tooltipText(point, format);
    if (data.kind !== "anomaly") return summary;
    const median = data.baseline!;
    const lines = [
      summary,
      `${format.words.baseline}  ${format.number(median)}`,
    ];
    if (data.threshold !== undefined) {
      const low = format.number(median - data.threshold);
      const high = format.number(median + data.threshold);
      lines.push(`${format.words.thresholdBand}  ${low}–${high}`);
    }
    return lines.join("\n");
  };
  const tooltip = {
    ...base.tooltip,
    formatter: details,
    trigger: "item" as const,
  };
  const mark = (point: AdvancedPoint, pointIndex: number) => ({
    value: point.values[0],
    pointIndex,
  });
  const result = (option: EChartsOption, minHeight = 350) => {
    const complete = { ...base, ...option };
    if (data.kind === "funnel" || data.kind === "calendar")
      return { option: complete, minHeight };
    const wideGrid = complete.grid!;
    const compactGrid = [wideGrid].flat().map((grid) => ({
      ...grid,
      left: 18,
      right: data.kind === "bump" ? "24%" : 17,
    }));
    return {
      option: {
        ...complete,
        media: [
          { query: { maxWidth: 560 }, option: { grid: compactGrid } },
          { option: { grid: wideGrid } },
        ],
      },
      minHeight,
    };
  };

  if (data.kind === "funnel") {
    const lastShare = points.at(-1)!.values[1];
    const percentage = new Intl.NumberFormat(format.locale, {
      style: "percent",
      maximumFractionDigits: 1,
    });
    return result(
      {
        tooltip,
        media: [
          {
            query: { maxWidth: 440 },
            option: {
              series: [{ left: "4%", width: "45%", label: { width: 125 } }],
            },
          },
          {
            option: {
              series: [{ left: "6%", width: "62%", label: { width: 160 } }],
            },
          },
        ],
        series: [
          {
            type: "funnel",
            sort: "none",
            gap: 3,
            top: 18,
            bottom: 22,
            left: "6%",
            width: "62%",
            min: lastShare,
            max: 1,
            minSize: `${lastShare * 100}%`,
            maxSize: "100%",
            label: {
              show: true,
              position: "right",
              color: ink,
              width: 160,
              overflow: "truncate",
              formatter: (params) =>
                `${percentage.format(points[params.dataIndex].values[1])} · ${plain(points[params.dataIndex].label)}`,
            },
            labelLine: { length: 12, lineStyle: { color: "#a5b5cc" } },
            data: points.map((point, pointIndex) => ({
              name: point.label,
              value: point.values[1],
              pointIndex,
              itemStyle: {
                color: palette[pointIndex % palette.length],
                borderColor: "#fff",
                borderWidth: 1,
              },
            })),
          },
        ],
      },
      Math.max(280, points.length * 45 + 44),
    );
  }

  if (data.kind === "pareto") {
    const canZoom = points.length > 12;
    const percent = new Intl.NumberFormat(format.locale, { style: "percent" });
    return result({
      tooltip,
      xAxis: {
        ...xAxis,
        axisLabel: { ...xAxis.axisLabel, width: 74, rotate: 32, interval: 0 },
      },
      yAxis: [
        { ...yAxis, min: 0 },
        {
          ...yAxis,
          name: format.words.cumulative,
          min: 0,
          max: 100,
          interval: 20,
          splitLine: { show: false },
          axisLabel: {
            formatter: (value: number) => percent.format(value / 100),
          },
        },
      ],
      grid: {
        left: 65,
        right: 45,
        bottom: canZoom ? 79 : 52,
        top: 36,
        containLabel: true,
      },
      dataZoom: canZoom ? zoom([0]) : undefined,
      series: [
        {
          type: "bar",
          data: points.map(mark),
          barMaxWidth: 42,
          itemStyle: { color: blue, borderRadius: [5, 5, 0, 0] },
        },
        {
          type: "line",
          yAxisIndex: 1,
          data: points.map((point, pointIndex) => ({
            pointIndex,
            value: point.values[1] * 100,
          })),
          itemStyle: { color: "#85561c" },
          symbol: "circle",
          symbolSize: 8,
          lineStyle: { width: 3 },
          markLine: {
            symbol: "none",
            silent: true,
            data: [
              {
                yAxis: 80,
                label: {
                  formatter: format.words.eightyPercent,
                  position: "insideStartTop",
                  color: "#6f4e20",
                  backgroundColor: "#fff",
                  borderRadius: 3,
                  padding: [2, 3],
                },
              },
            ],
            lineStyle: { color: "#85561c", type: "dashed" },
          },
        },
      ],
    });
  }

  if (data.kind === "box") {
    return result({
      tooltip,
      xAxis,
      yAxis: { ...yAxis, scale: true },
      series: [
        {
          type: "boxplot",
          boxWidth: [10, 46],
          data: points.map((point, pointIndex) => ({
            pointIndex,
            value: point.values.slice(0, 5),
          })),
          itemStyle: { color: "#dbeaff", borderColor: blue, borderWidth: 2 },
        },
        {
          type: "scatter",
          symbolSize: 7,
          data: points.flatMap((point, pointIndex) =>
            point.values.slice(5).map((value) => ({
              value: [pointIndex, value],
              pointIndex,
            })),
          ),
          itemStyle: { color: "#fff0ef", borderColor: red, borderWidth: 1.8 },
        },
      ],
    });
  }

  if (data.kind === "bump") {
    const periods = data.periods!;
    const dates = periods.map((time) => new Date(time));
    const byYear =
      new Set(dates.map((day) => day.getUTCFullYear())).size === dates.length &&
      new Set(dates.map((day) => `${day.getUTCMonth()}-${day.getUTCDate()}`))
        .size === 1;
    const byMonth =
      new Set(dates.map((day) => day.getUTCFullYear() * 12 + day.getUTCMonth()))
        .size === dates.length &&
      new Set(dates.map((day) => day.getUTCDate())).size === 1;
    const periodLabel = new Intl.DateTimeFormat(format.locale, {
      timeZone: "UTC",
      ...(byYear
        ? { year: "numeric" }
        : byMonth
          ? { month: "short", year: "numeric" }
          : { month: "short", day: "numeric", year: "numeric" }),
    });
    const labels = periods.map((time) => periodLabel.format(time));
    const uniqueLabels =
      new Set(labels).size === periods.length
        ? labels
        : periods.map((time) =>
            new Date(time)
              .toISOString()
              .replace("T", " ")
              .replace(".000Z", "Z"),
          );
    const rankValues = points.map((point) => point.values[0]);
    const lastRank = Math.max(...rankValues);
    return result(
      {
        tooltip,
        xAxis: { ...xAxis, data: uniqueLabels, boundaryGap: false },
        yAxis: {
          ...yAxis,
          inverse: true,
          min: 1,
          max: Math.max(2, lastRank),
          interval: Math.max(1, Math.ceil((lastRank - 1) / 8)),
          name: format.words.rank,
          nameLocation: "start",
          nameGap: 13,
          axisLabel: {
            formatter: (value: number) => `#${format.number(value)}`,
          },
        },
        grid: {
          left: 76,
          right: "26%",
          top: 40,
          bottom: 60,
          containLabel: true,
        },
        legend: { bottom: 0, type: "scroll" },
        series: data.groups!.map((group, index) => ({
          name: group,
          type: "line",
          showSymbol: true,
          symbol: "circle",
          symbolSize: 8,
          clip: false,
          data: points.flatMap((point, pointIndex) =>
            point.series === group ? [mark(point, pointIndex)] : [],
          ),
          lineStyle: { width: 3, color: palette[index % palette.length] },
          itemStyle: {
            color: palette[index % palette.length],
            borderColor: "#fff",
            borderWidth: 1.5,
          },
          endLabel: {
            show: true,
            formatter: plain(group),
            width: 97,
            overflow: "truncate",
            color: palette[index % palette.length],
          },
          labelLayout: { moveOverlap: "shiftY" },
        })),
      },
      Math.max(350, data.groups!.length * 26 + 100),
    );
  }

  if (data.kind === "candlestick") {
    const price = { ...yAxis, scale: true };
    const hasVolume = Boolean(data.volumeColumn);
    const volume = data.volumeColumn;
    const canZoom = points.length > 1;
    const xAxisIndex = hasVolume ? [0, 1] : [0];
    return result(
      {
        tooltip,
        grid: hasVolume
          ? [
              {
                top: 36,
                bottom: canZoom ? 158 : 124,
                left: 64,
                right: 40,
                containLabel: true,
              },
              {
                height: 70,
                bottom: canZoom ? 62 : 36,
                left: 64,
                right: 40,
                containLabel: true,
              },
            ]
          : {
              top: 36,
              bottom: canZoom ? 65 : 38,
              left: 64,
              right: 40,
              containLabel: true,
            },
        dataZoom: canZoom ? zoom(xAxisIndex) : undefined,
        xAxis: hasVolume
          ? [
              { ...xAxis, axisLabel: { show: false } },
              { ...xAxis, gridIndex: 1 },
            ]
          : xAxis,
        yAxis: hasVolume
          ? [
              price,
              {
                ...yAxis,
                gridIndex: 1,
                min: 0,
                splitNumber: 2,
                name: volume?.unit || format.words.volume,
              },
            ]
          : price,
        axisPointer: hasVolume ? { link: [{ xAxisIndex: "all" }] } : undefined,
        series: [
          {
            type: "candlestick",
            data: points.map((point, pointIndex) => {
              const [open, high, low, close] = point.values;
              return { pointIndex, value: [open, close, low, high] };
            }),
            itemStyle: {
              color: green,
              color0: red,
              borderColor: green,
              borderColor0: red,
            },
            barMaxWidth: 22,
          },
          ...(hasVolume
            ? [
                {
                  type: "bar" as const,
                  xAxisIndex: 1,
                  yAxisIndex: 1,
                  barMaxWidth: 22,
                  data: points.map((point, pointIndex) => ({
                    pointIndex,
                    value: point.volume!.value,
                    itemStyle: {
                      color:
                        point.values[3] >= point.values[0]
                          ? "#83c7b8"
                          : "#ecaaa1",
                    },
                  })),
                },
              ]
            : []),
        ],
      },
      hasVolume ? 430 : 350,
    );
  }

  if (data.kind === "anomaly") {
    const baseline = data.baseline!;
    const bounds =
      data.threshold === undefined
        ? undefined
        : [baseline - data.threshold, baseline + data.threshold];
    const range = bounds && [
      ...bounds,
      ...points.map((point) => point.values[0]),
    ];
    const scale =
      range &&
      chartNumberScale(
        range.map((value, index) => ({
          index,
          category: "",
          time: null,
          series: [value],
          original: [value],
        })),
        { zero: false, headroom: true },
      );
    return result({
      tooltip,
      xAxis,
      yAxis: {
        ...yAxis,
        scale: true,
        min: scale?.domain[0],
        max: scale?.domain[1],
        interval: scale && scale.ticks[1] - scale.ticks[0],
      },
      series: [
        {
          type: "line",
          data: points.map(mark),
          symbol: "circle",
          symbolSize: 5,
          itemStyle: { color: blue },
          lineStyle: { width: 2.5 },
          markArea: bounds
            ? {
                silent: true,
                itemStyle: { color: "#e3edfc", opacity: 0.7 },
                data: [
                  [
                    { name: format.words.thresholdBand, yAxis: bounds[0] },
                    { yAxis: bounds[1] },
                  ],
                ],
                label: { show: false },
              }
            : undefined,
          markLine: {
            symbol: "none",
            silent: true,
            lineStyle: { color: "#7792b8", type: "dashed" },
            data: [
              {
                name: format.words.baseline,
                yAxis: baseline,
                label: { formatter: "{b}", position: "insideStartTop" },
              },
              ...(bounds?.map((y) => ({
                yAxis: y,
                lineStyle: { color: "#a6b9d9", type: "dotted" as const },
                label: { show: false },
              })) ?? []),
            ],
          },
        },
        {
          type: "scatter",
          symbolSize: 12,
          data: points.flatMap((point, pointIndex) =>
            point.flagged
              ? [{ value: [pointIndex, point.values[0]], pointIndex }]
              : [],
          ),
          itemStyle: { color: red, borderColor: "#fff", borderWidth: 2 },
        },
      ],
    });
  }

  if (data.kind === "calendar") {
    const first = dateKey(points[0].time!);
    const last = dateKey(points.at(-1)!.time!);
    const firstYear = Number(first.slice(0, 4));
    const lastYear = Number(last.slice(0, 4));
    const years = Array.from(
      { length: lastYear - firstYear + 1 },
      (_, index) => firstYear + index,
    );
    const observed = points
      .filter(({ missing }) => !missing)
      .map(({ values }) => values[0]);
    const min = Math.min(...observed);
    const max = Math.max(...observed);
    const crossingZero = min < 0 && max > 0;
    const extent = Math.max(Math.abs(min), Math.abs(max));
    const scalePosition = {
      dimension: 1,
      orient: "horizontal" as const,
      left: "center",
      bottom: 6,
    };
    return result(
      {
        tooltip,
        calendar: years.map((year, index) => ({
          range: [
            year === firstYear
              ? first
              : `${String(year).padStart(4, "0")}-01-01`,
            year === lastYear ? last : `${String(year).padStart(4, "0")}-12-31`,
          ],
          top: 34 + index * 130,
          left: 57,
          right: 28,
          cellSize: ["auto", 14],
          itemStyle: { color: "#edf1f7", borderColor: "#fff", borderWidth: 2 },
          splitLine: { show: false },
          dayLabel: {
            firstDay: 1,
            nameMap:
              format.language === "vi"
                ? ["CN", "T2", "T3", "T4", "T5", "T6", "T7"]
                : "en",
          },
          monthLabel: {
            nameMap:
              format.language === "vi"
                ? Array.from({ length: 12 }, (_, month) => `T${month + 1}`)
                : "en",
          },
          yearLabel: { color: muted, margin: 24 },
        })),
        visualMap:
          min === max
            ? {
                type: "piecewise",
                ...scalePosition,
                selectedMode: false,
                pieces: [
                  { value: min, label: format.number(min), color: blue },
                ],
              }
            : {
                type: "continuous",
                ...scalePosition,
                min: crossingZero ? -extent : min,
                max: crossingZero ? extent : max,
                calculable: false,
                inRange: {
                  color: crossingZero
                    ? ["#a33535", "#f1f5fb", "#105cc2"]
                    : ["#c7ddfa", "#2b6de1", "#1142a5"],
                },
                text: [
                  format.number(crossingZero ? extent : max),
                  format.number(crossingZero ? -extent : min),
                ],
                formatter: (value) => format.number(Number(value)),
              },
        series: years.map((year, calendarIndex) => ({
          type: "heatmap",
          coordinateSystem: "calendar",
          calendarIndex,
          data: points.flatMap((point, pointIndex) => {
            const key = dateKey(point.time!);
            return Number(key.slice(0, 4)) === year && !point.missing
              ? [
                  {
                    value: [key, point.values[0]],
                    pointIndex,
                  },
                ]
              : [];
          }),
        })),
      },
      years.length * 130 + 38,
    );
  }
  throw new Error("Waterfall uses the Plotly trace builder");
}

export function buildWaterfall(data: AdvancedChartData, format: Formatters) {
  const stepLabels = data.points.map((point) => html(format.point(point)));
  const duplicateLabels = new Set(stepLabels).size !== stepLabels.length;
  const coordinates = duplicateLabels
    ? data.points.map((point) => point.key)
    : stepLabels;
  const tickStep = Math.ceil(data.points.length / 7);
  const shownTicks = coordinates
    .map((_, index) => index)
    .filter(
      (index) => index % tickStep === 0 || index === coordinates.length - 1,
    );
  const signed = new Intl.NumberFormat(format.locale, {
    signDisplay: "exceptZero",
    maximumSignificantDigits: 6,
  });
  return {
    data: [
      {
        type: "waterfall" as const,
        orientation: "v",
        measure: data.points.map((point) => point.waterfallMeasure),
        x: coordinates,
        y: data.points.map((point) =>
          point.isTotal ? 0 : Number(point.original[0]),
        ),
        text: data.points.map((point) =>
          point.waterfallMeasure !== "relative"
            ? format.number(point.values[1])
            : data.points.length <= 12
              ? signed.format(Number(point.original[0]))
              : "",
        ),
        textposition: "outside",
        hovertext: data.points.map((point) =>
          html(tooltipText(point, format)).replaceAll("\n", "<br>"),
        ),
        hoverinfo: "text",
        connector: { line: { color: "#8da3c0", dash: "dot" } },
        increasing: { marker: { color: green } },
        decreasing: { marker: { color: red } },
        totals: { marker: { color: blue } },
        cliponaxis: false,
      },
    ],
    layout: {
      height: 368,
      showlegend: false,
      waterfallgap: 0.31,
      margin: { l: 66, r: 23, t: 27, b: 76 },
      xaxis: {
        type: "category",
        automargin: true,
        tickangle: "auto",
        autotickangles: [0, -38, -63],
        tickmode: "array",
        tickvals: shownTicks.map((index) => coordinates[index]),
        ticktext: shownTicks.map((index) => stepLabels[index]),
      },
      yaxis: {
        automargin: true,
        gridcolor: gridColor,
        zerolinecolor: "#8da3c0",
        title: { text: html(data.unit) },
      },
    },
  };
}
