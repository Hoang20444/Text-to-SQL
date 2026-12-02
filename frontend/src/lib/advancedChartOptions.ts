import type { EChartsOption } from "echarts";
import {
  advancedDateKey,
  calendarDateKeys,
  calendarYears,
  type CalendarWindow,
} from "./advancedCalendar";
import type { AdvancedChartData, AdvancedPoint } from "./advancedCharts";
import { chartNumberScale } from "./chartPoints";
import {
  chartTooltipHtml,
  lightChartTooltip,
  type TooltipRow,
} from "./chartTooltip";

type ChartWords = {
  rank: string;
  cumulative: string;
  eightyPercent: string;
  baseline: string;
  thresholdBand: string;
  outliers: string;
  volume: string;
  unavailable: string;
  modifiedZ: string;
  observation: string;
  observedRow: string;
};

type Formatters = {
  locale: string;
  language: "vi" | "en";
  number: (value: number) => string;
  point: (point: AdvancedPoint) => string;
  sample: (value: string | number) => string;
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

function tooltipRows(
  point: AdvancedPoint,
  format: Formatters,
  colors: readonly (string | undefined)[] = [],
): TooltipRow[] {
  return format.values(point).map((value, index) => ({
    label: format.headers[index],
    value,
    color: colors[index],
  }));
}

function pointHeading(point: AdvancedPoint, format: Formatters) {
  const name = format.point(point);
  return point.series ? `${name} · ${point.series}` : name;
}

function zoom(
  xAxisIndex: number[],
  bottom = 12,
  endValue?: number,
): EChartsOption["dataZoom"] {
  return [
    {
      type: "inside",
      xAxisIndex,
      ...(endValue !== undefined ? { startValue: 0, endValue } : {}),
      filterMode: "none",
      zoomOnMouseWheel: "ctrl",
      moveOnMouseWheel: false,
    },
    {
      type: "slider",
      xAxisIndex,
      ...(endValue !== undefined ? { startValue: 0, endValue } : {}),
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
  tooltip: { ...lightChartTooltip, trigger: "item" },
};

export function buildAdvancedECharts(
  data: AdvancedChartData,
  format: Formatters,
  settings: {
    calendarWindow?: CalendarWindow;
    showBoxSamples?: boolean;
    compact?: boolean;
  } = {},
): { option: EChartsOption; minHeight: number } {
  const points = data.points;
  const rankPeers = new Map<number, Map<number, AdvancedPoint[]>>();
  if (data.kind === "bump") {
    for (const point of points) {
      const ranks =
        rankPeers.get(point.time!) ?? new Map<number, AdvancedPoint[]>();
      const peers = ranks.get(point.values[0]) ?? [];
      peers.push(point);
      ranks.set(point.values[0], peers);
      rankPeers.set(point.time!, ranks);
    }
  }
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
  const groupColors = new Map(
    data.groups?.map((group, index) => [
      group,
      palette[index % palette.length],
    ]),
  );
  const boxGroupColors = new Map<string | undefined, string>();
  if (data.kind === "box") {
    for (const { series } of points) {
      if (!boxGroupColors.has(series))
        boxGroupColors.set(
          series,
          series === undefined
            ? blue
            : palette[boxGroupColors.size % palette.length],
        );
    }
  }
  const details = (payload: unknown) => {
    const info = (Array.isArray(payload) ? payload[0] : payload) as
      | {
          data?: {
            pointIndex?: number;
            value?: number[];
            sample?: NonNullable<AdvancedPoint["samples"]>[number];
          };
          dataIndex?: number;
          seriesType?: string;
          color?: unknown;
        }
      | undefined;
    const pointIndex = info?.data?.pointIndex ?? info?.dataIndex;
    if (typeof pointIndex !== "number") return "";
    const point = points[pointIndex];
    if (!point) return "";
    const heading = pointHeading(point, format);
    if (data.kind === "box" && info?.seriesType === "scatter") {
      const sample = info.data?.sample;
      if (!sample) return "";
      return chartTooltipHtml(heading, [
        {
          label: sample.outside
            ? format.words.outliers
            : format.words.observation,
          value: format.sample(sample.original),
          color: sample.outside ? red : "#214a83",
        },
        {
          label: format.words.observedRow,
          value: format.number(sample.row + 1),
        },
      ]);
    }
    const tied =
      point.time === undefined
        ? []
        : (rankPeers.get(point.time)?.get(point.values[0]) ?? []);
    if (tied.length > 1) {
      return chartTooltipHtml(
        format.point(point),
        tied.flatMap((candidate) => {
          const values = format.values(candidate);
          return [
            {
              label: candidate.series ?? format.headers[0],
              value: values[0],
              color: candidate.series
                ? groupColors.get(candidate.series)
                : undefined,
            },
            { label: format.words.rank, value: values[1] },
          ];
        }),
      );
    }
    const candleColor =
      point.values[3] > point.values[0]
        ? green
        : point.values[3] < point.values[0]
          ? red
          : "#617690";
    const colors = {
      waterfall: [],
      pareto: [
        pointIndex < data.paretoLeadingCount! ? blue : "#a4b5cf",
        "#85561c",
      ],
      funnel: [palette[pointIndex % palette.length]],
      box: [boxGroupColors.get(point.series)],
      bump: [point.series ? groupColors.get(point.series) : undefined],
      candlestick: [candleColor, undefined, undefined, candleColor, "#7890aa"],
      anomaly: [point.flagged ? red : blue],
      calendar: [typeof info?.color === "string" ? info.color : blue],
    }[data.kind];
    const rows = tooltipRows(point, format, colors);
    if (data.kind === "anomaly") {
      const median = data.baseline!;
      const unit = data.unit ? ` ${data.unit}` : "";
      rows.push({
        label: format.words.baseline,
        value: `${format.number(median)}${unit}`,
        color: "#7792b8",
      });
      if (data.threshold !== undefined) {
        const low = format.number(median - data.threshold);
        const high = format.number(median + data.threshold);
        rows.push({
          label: format.words.thresholdBand,
          value: `${low}–${high}${unit}`,
          color: "#a6b9d9",
        });
      }
    }
    return chartTooltipHtml(heading, rows);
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
              lineHeight: 17,
              backgroundColor: "#fff",
              padding: [2, 5],
              borderRadius: 4,
              rich: {
                count: { fontWeight: 700, color: ink },
                share: { color: muted },
              },
              formatter: ({ dataIndex }) => {
                const point = points[dataIndex];
                return `${plain(point.label)}\n{count|${format.number(point.values[0])}}  {share|${percentage.format(point.values[1])}}`;
              },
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
        axisLabel: {
          ...xAxis.axisLabel,
          width: settings.compact ? 60 : canZoom ? 82 : 112,
          rotate: settings.compact || canZoom ? 30 : 0,
        },
      },
      yAxis: [
        { ...yAxis, min: 0 },
        {
          ...yAxis,
          name: format.words.cumulative,
          min: 0,
          max: 100,
          interval: 20,
          position: "right",
          splitLine: { show: false },
          axisLabel: {
            formatter: (value: number) => percent.format(value / 100),
          },
        },
      ],
      grid: {
        left: 65,
        right: 45,
        bottom: canZoom ? 72 : settings.compact ? 49 : 31,
        top: 40,
        containLabel: true,
      },
      dataZoom: canZoom ? zoom([0]) : undefined,
      series: [
        {
          type: "bar",
          data: points.map((point, index) => ({
            ...mark(point, index),
            itemStyle: {
              color: index < data.paretoLeadingCount! ? blue : "#a4b5cf",
            },
          })),
          barMaxWidth: 42,
          itemStyle: { borderRadius: [5, 5, 0, 0] },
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
          symbolSize: 6,
          lineStyle: { width: 3 },
          markPoint: {
            symbol: "diamond",
            symbolSize: 13,
            itemStyle: {
              color: "#85561c",
              borderColor: "#fff",
              borderWidth: 2,
            },
            label: { show: false },
            tooltip: { show: false },
            data: [
              {
                name: format.words.eightyPercent,
                coord: [
                  data.paretoCrossingIndex!,
                  points[data.paretoCrossingIndex!].values[1] * 100,
                ],
              },
            ],
          },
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
    const nested = points.some((point) => point.series !== undefined);
    const visiblePoints = settings.compact ? 4 : 8;
    const spaced = points.length > visiblePoints;
    const samples = (outside: boolean) =>
      points.flatMap((point, pointIndex) =>
        (point.samples ?? [])
          .filter((sample) => sample.outside === outside)
          .map((sample, index) => ({
            value: [pointIndex, sample.value],
            pointIndex,
            sample,
            symbolOffset: outside ? [0, 0] : [((index % 7) - 3) * 5.5, 0],
          })),
      );
    return result(
      {
        tooltip,
        grid: {
          left: 70,
          top: 35,
          bottom: spaced ? 77 : 42,
          right: 24,
          containLabel: true,
        },
        dataZoom: spaced ? zoom([0], 12, visiblePoints - 1) : undefined,
        xAxis: {
          ...xAxis,
          data: nested
            ? points.map(
                (point) =>
                  `${plain(point.label)}\n${plain(point.series ?? "")}`,
              )
            : category,
          axisLabel: {
            ...xAxis.axisLabel,
            width: nested ? 110 : 124,
            interval: "auto",
            lineHeight: 16,
            margin: 12,
          },
        },
        yAxis: { ...yAxis, scale: true },
        series: [
          {
            type: "boxplot",
            boxWidth: [12, 48],
            data: points.map((point, pointIndex) => {
              const color = boxGroupColors.get(point.series) ?? blue;
              return {
                pointIndex,
                value: point.values.slice(0, 5),
                itemStyle: { color: `${color}26`, borderColor: color },
              };
            }),
            itemStyle: { borderWidth: 2 },
          },
          {
            type: "scatter",
            symbolSize: 7,
            z: 4,
            data: samples(true),
            itemStyle: { color: "#fff0ef", borderColor: red, borderWidth: 1.8 },
          },
          ...(settings.showBoxSamples
            ? [
                {
                  type: "scatter" as const,
                  symbolSize: 5,
                  z: 3,
                  data: samples(false),
                  itemStyle: { color: "#214a83", opacity: 0.45 },
                },
              ]
            : []),
        ],
      },
      nested ? 390 : 350,
    );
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
    const seriesByGroup = new Map<string, ReturnType<typeof mark>[]>();
    points.forEach((point, index) => {
      const series = seriesByGroup.get(point.series!) ?? [];
      series.push(mark(point, index));
      seriesByGroup.set(point.series!, series);
    });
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
          data: seriesByGroup.get(group),
          emphasis: { focus: "none" },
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
        tooltip: {
          ...tooltip,
          trigger: "axis",
          axisPointer: { type: "line", snap: true },
        },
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
              borderColorDoji: "#617690",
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
                        point.values[3] > point.values[0]
                          ? "#83c7b8"
                          : point.values[3] < point.values[0]
                            ? "#ecaaa1"
                            : "#a8b9cd",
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
          emphasis: { focus: "none" },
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
    const calendarWindow = settings.calendarWindow;
    const windows = calendarWindow ? [calendarWindow] : calendarYears(points);
    const detailed = Boolean(calendarWindow && calendarWindow.view !== "year");
    const rowHeight =
      calendarWindow?.view === "week" ? 111 : detailed ? 237 : 177;
    const observed = points
      .filter(({ missing }) => !missing)
      .map(({ values }) => values[0]);
    const min = Math.min(...observed);
    const max = Math.max(...observed);
    const crossingZero = min < 0 && max > 0;
    const extent = Math.max(Math.abs(min), Math.abs(max));
    const scalePosition = {
      seriesIndex: windows.map((_, index) => index),
      dimension: 1,
      orient: "horizontal" as const,
      left: "center",
      bottom: 6,
    };
    return result(
      {
        tooltip,
        calendar: windows.map(({ range, view }, index) => ({
          range,
          orient: view === "year" ? "horizontal" : "vertical",
          top: (view === "year" ? 54 : 34) + index * rowHeight,
          left: view === "year" ? 39 : "10%",
          right: view === "year" ? 28 : "10%",
          cellSize: ["auto", view === "week" ? 40 : view === "month" ? 28 : 15],
          itemStyle: { color: "#edf1f7", borderColor: "#fff", borderWidth: 2 },
          splitLine: { show: false },
          dayLabel: {
            firstDay: 1,
            position: "start",
            nameMap:
              format.language === "vi"
                ? ["CN", "T2", "T3", "T4", "T5", "T6", "T7"]
                : "en",
          },
          monthLabel: {
            show: view === "year",
            nameMap:
              format.language === "vi"
                ? Array.from({ length: 12 }, (_, month) => `T${month + 1}`)
                : "en",
          },
          yearLabel: {
            show: view === "year",
            position: "top",
            color: ink,
            margin: 33,
            fontSize: 14,
            fontWeight: 700,
          },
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
        series: [
          ...windows.map(({ range: [first, last] }, calendarIndex) => ({
            type: "heatmap" as const,
            coordinateSystem: "calendar" as const,
            calendarIndex,
            data: points.flatMap((point, pointIndex) => {
              const key = advancedDateKey(point.time!);
              return key >= first && key <= last && !point.missing
                ? [{ value: [key, point.values[0]], pointIndex }]
                : [];
            }),
          })),
          ...(detailed && calendarWindow
            ? [
                {
                  type: "scatter" as const,
                  coordinateSystem: "calendar" as const,
                  symbolSize: 1,
                  silent: true,
                  tooltip: { show: false },
                  itemStyle: { color: "transparent" },
                  label: {
                    show: true,
                    position: "inside" as const,
                    color: ink,
                    fontWeight: 600,
                    fontSize: 11,
                    textBorderColor: "#fff",
                    textBorderWidth: 2.5,
                    formatter: ({ name }: { name: string }) => name,
                  },
                  data: calendarDateKeys(calendarWindow).map((date) => ({
                    name: format.number(Number(date.slice(8))),
                    value: [date],
                  })),
                },
              ]
            : []),
        ],
      },
      windows.length * rowHeight + (detailed ? 45 : 58),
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
        hovertext: data.points.map((point) => {
          const color =
            point.waterfallMeasure !== "relative"
              ? blue
              : Number(point.original[0]) >= 0
                ? green
                : red;
          return [
            `<span style="color:${color}">●</span> <b>${html(pointHeading(point, format))}</b>`,
            ...tooltipRows(point, format).map(
              ({ label, value }) => `${html(label)}  <b>${html(value)}</b>`,
            ),
          ].join("<br>");
        }),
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
      hoverlabel: {
        bgcolor: "#ffffff",
        bordercolor: "#c8d7e8",
        font: { color: ink, family: "Be Vietnam Pro, sans-serif", size: 12 },
        align: "left",
      },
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
        zerolinecolor: "#748aa7",
        zerolinewidth: 1.2,
        title: { text: html(data.unit) },
      },
    },
  };
}
