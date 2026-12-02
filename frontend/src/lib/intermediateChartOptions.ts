import type { EChartsOption } from "echarts";
import type { Column } from "../api/schema";
import type { PlotlyData, PlotlyLayout } from "../components/RuntimeChart";
import { formatValue } from "./format";
import type { IntermediatePlot } from "./intermediateCharts";

export const messages = {
  en: {
    scatter: "Scatter plot",
    histogram: "Histogram",
    heatmap: "Heatmap",
    bubble: "Bubble chart",
    combo: "Column and line chart",
    treemap: "Treemap",
    partialDistribution:
      "A histogram needs the full set of observations. Narrow your query or choose a smaller period.",
    fields: "Choose distinct columns with the required data types.",
    empty: "The chosen columns have no plottable rows.",
    precision:
      "Some values exceed chart precision. Read the exact values in the result table.",
    cardinality:
      "There are too many categories. Filter or group the data in your query.",
    duplicates:
      "Several rows match the same group. Aggregate in your query or choose a different grouping.",
    negative:
      "The size column contains negative values. Choose a nonnegative measure.",
    groups: "Use up to eight categories for color groups.",
    units: "The two bars must use the same declared unit.",
    guides: "Show median guides",
    median: "Median",
    time: "Some time values cannot be placed on a timeline.",
    bins: "Choose an integer from 2 to 40 for the number of bins.",
    detail: "Selected mark",
    previous: "Previous mark",
    next: "Next mark",
    count: "Observations",
    ranges: "Value range",
    skipped: "Rows omitted because they lack plottable values",
    partial: "This chart shows only the currently loaded result rows.",
    missing: "Missing observation",
    size: "Bubble area",
    group: "Parent group",
    col: "Columns",
    line: "Line",
  },
  vi: {
    scatter: "Biểu đồ phân tán",
    histogram: "Biểu đồ phân bố",
    heatmap: "Bản đồ nhiệt",
    bubble: "Biểu đồ bong bóng",
    combo: "Biểu đồ cột kết hợp đường",
    treemap: "Bản đồ cây",
    partialDistribution:
      "Biểu đồ tần suất cần đủ các quan sát. Hãy lọc truy vấn hoặc chọn khoảng thời gian hẹp hơn.",
    fields: "Chọn các cột khác nhau có kiểu dữ liệu phù hợp.",
    empty: "Các cột đã chọn không có dòng nào vẽ được.",
    precision:
      "Một số giá trị vượt quá độ chính xác của biểu đồ. Xem số liệu chính xác trong bảng kết quả.",
    cardinality:
      "Biểu đồ có quá nhiều nhóm. Hãy lọc hoặc gom nhóm dữ liệu trong câu truy vấn.",
    duplicates:
      "Nhiều dòng trùng nhóm hiển thị. Hãy tổng hợp trong câu truy vấn hoặc đổi cách gom nhóm.",
    negative: "Cột kích thước chứa giá trị âm. Hãy chọn một chỉ số không âm.",
    groups: "Chọn tối đa tám nhóm để phân biệt bằng màu.",
    units: "Hai chuỗi cột phải khai báo cùng một đơn vị.",
    guides: "Hiện đường trung vị",
    median: "Trung vị",
    time: "Một số giá trị thời gian không thể đặt trên trục.",
    bins: "Chọn số nguyên từ 2 đến 40 cho số khoảng.",
    detail: "Điểm đang xem",
    previous: "Điểm liền trước",
    next: "Điểm liền sau",
    count: "Số quan sát",
    ranges: "Khoảng giá trị",
    skipped: "Dòng bị bỏ qua vì thiếu giá trị có thể vẽ",
    partial: "Biểu đồ chỉ sử dụng các dòng kết quả hiện đang được tải.",
    missing: "Thiếu quan sát",
    size: "Diện tích bong bóng",
    group: "Nhóm cha",
    col: "Cột",
    line: "Đường",
  },
} as const;

export type Messages = (typeof messages)[keyof typeof messages];
type Entry = { key: number; values: [string, string][] };

export const blue = "#1764d8";
export const teal = "#007f75";
export const violet = "#8644b7";
export const pointColors = [
  blue,
  teal,
  violet,
  "#915000",
  "#a22e5e",
  "#526885",
  "#466713",
  "#a7331c",
];

export function title(column: Column) {
  const label = column.label || column.name;
  return column.unit ? `${label} (${column.unit})` : label;
}

export function formatNumber(value: number, region: string, compact = false) {
  const magnitude = Math.abs(value);
  return new Intl.NumberFormat(region, {
    notation:
      magnitude > 0 && magnitude < 0.0001
        ? "scientific"
        : compact && magnitude >= 1000
          ? "compact"
          : "standard",
    maximumSignificantDigits: compact ? 5 : 16,
  }).format(value);
}

function median(values: number[]) {
  const sorted = values.sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function rangeText(
  bin: { start: number; end: number },
  inclusive: boolean,
  region: string,
) {
  if (bin.start === bin.end) return formatNumber(bin.start, region);
  return `[${formatNumber(bin.start, region)} — ${formatNumber(bin.end, region)}${inclusive ? "]" : ")"}`;
}

export function makeEntries(
  plot: IntermediatePlot,
  region: string,
  words: Messages,
): Entry[] {
  if (plot.kind === "histogram") {
    return plot.bins.map((bin, i) => ({
      key: i,
      values: [
        [words.ranges, rangeText(bin, i === plot.bins.length - 1, region)],
        [words.count, formatNumber(bin.count, region)],
      ],
    }));
  }
  const observations =
    plot.kind === "heatmap"
      ? plot.cells
      : plot.kind === "treemap"
        ? plot.leaves
        : plot.points;
  return observations.map(({ index, values }) => ({
    key: index,
    values: values.map((value, i) => [
      title(plot.columns[i]),
      value === null
        ? words.missing
        : formatValue(value, plot.columns[i], region),
    ]),
  }));
}

function escapeTooltip(value: string) {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ]!,
  );
}

type Datum = { rowKey?: number; rowEntry?: Entry };

function sourceTooltip(
  entries: Entry[],
): NonNullable<EChartsOption["tooltip"]> {
  const lookup = new Map(entries.map((entry) => [entry.key, entry]));
  return {
    trigger: "item",
    renderMode: "html",
    confine: true,
    formatter: (param) => {
      const single = Array.isArray(param) ? param[0] : param;
      const datum = single?.data as Datum | undefined;
      const entry =
        datum?.rowEntry ??
        (datum?.rowKey !== undefined ? lookup.get(datum.rowKey) : undefined);
      return (
        entry?.values
          .map(
            ([name, value]) =>
              `<div>${escapeTooltip(name)} <strong>${escapeTooltip(value)}</strong></div>`,
          )
          .join("") ?? ""
      );
    },
  };
}

const grid = { top: 48, bottom: 64, left: 64, right: 35 };
const splitLine = { lineStyle: { color: "#e4edf7" } };
const axisText = { color: "#435c7d", fontWeight: 500 as const };

function valueAxis(
  name: string,
  region: string,
  position: "left" | "right" = "left",
) {
  return {
    type: "value" as const,
    name,
    position,
    nameTextStyle: axisText,
    axisLabel: {
      ...axisText,
      hideOverlap: true,
      formatter: (value: number) => formatNumber(value, region, true),
    },
    splitLine: position === "left" ? splitLine : { show: false },
  };
}

export function makeIntermediateOption(
  plot: Exclude<IntermediatePlot, { kind: "histogram" }>,
  entries: Entry[],
  words: Messages,
  region: string,
  selected: number,
  guides: boolean,
): EChartsOption {
  const base = {
    animation: false,
    color: pointColors,
    tooltip: sourceTooltip(entries),
  };
  const { columns } = plot;
  if (plot.kind === "scatter" || plot.kind === "bubble") {
    const grouped = plot.groups.length > 0;
    const groups = grouped ? plot.groups : [null];
    const largest = Math.max(...plot.points.map((point) => point.size ?? 0));
    const markLine = guides
      ? {
          silent: true,
          symbol: "none",
          lineStyle: { color: "#6c83a1", type: "dashed" as const },
          label: { show: false },
          data: [
            {
              name: words.median,
              xAxis: median(plot.points.map((point) => point.x)),
            },
            {
              name: words.median,
              yAxis: median(plot.points.map((point) => point.y)),
            },
          ],
        }
      : undefined;
    return {
      ...base,
      grid: { ...grid, left: 65 },
      xAxis: {
        ...valueAxis(title(columns[0]), region),
        nameLocation: "middle",
        nameGap: 34,
        scale: true,
      },
      yAxis: { ...valueAxis(title(columns[1]), region), scale: true },
      series: groups.map((group, i) => ({
        type: "scatter" as const,
        name: grouped
          ? group === null
            ? words.missing
            : String(group)
          : title(columns[1]),
        clip: false,
        itemStyle: {
          opacity: 0.7,
          color: pointColors[i],
          borderColor: "#fff",
          borderWidth: 1,
        },
        symbolSize: (data) =>
          largest
            ? 38 * Math.sqrt(Number((data as number[])[2]) / largest)
            : 10,
        markLine: i === 0 ? markLine : undefined,
        data: plot.points
          .filter((point) => (point.group ?? 0) === i)
          .sort((a, b) => (b.size ?? 0) - (a.size ?? 0))
          .map((point) => ({
            value: largest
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
                ? { borderColor: "#14294e", borderWidth: 2, opacity: 1 }
                : undefined,
          })),
      })),
    };
  }
  if (plot.kind === "heatmap") {
    const [min, max] = plot.cells.reduce(
      ([low, high], cell) => [
        Math.min(low, cell.value),
        Math.max(high, cell.value),
      ],
      [Infinity, -Infinity],
    );
    const signed = min < 0 && max > 0;
    const bound = Math.max(Math.abs(min), Math.abs(max));
    const cells = new Set(plot.cells.map((cell) => `${cell.x}:${cell.y}`));
    const xLabels = plot.labelsX.map((label) =>
      formatValue(label, columns[0], region),
    );
    const yLabels = plot.labelsY.map((label) =>
      formatValue(label, columns[1], region),
    );
    const missing = yLabels.flatMap((yLabel, y) =>
      xLabels.flatMap((xLabel, x) =>
        cells.has(`${x}:${y}`)
          ? []
          : [
              {
                value: [x, y, 0],
                rowEntry: {
                  key: -1,
                  values: [
                    [title(columns[0]), xLabel],
                    [title(columns[1]), yLabel],
                    [title(columns[2]), words.missing],
                  ],
                } satisfies Entry,
              },
            ],
      ),
    );
    return {
      ...base,
      grid: { ...grid, left: 108, top: 36, bottom: 102 },
      xAxis: {
        type: "category",
        data: xLabels,
        name: title(columns[0]),
        nameLocation: "middle",
        nameGap: 38,
        axisLabel: {
          ...axisText,
          hideOverlap: true,
          width: 75,
          overflow: "truncate",
        },
      },
      yAxis: {
        type: "category",
        data: yLabels,
        name: title(columns[1]),
        axisLabel: { ...axisText, width: 93, overflow: "truncate" },
      },
      visualMap: [
        {
          seriesIndex: 0,
          dimension: 2,
          min: 0,
          max: 1,
          show: false,
          inRange: { color: ["#dce3ec"] },
        },
        {
          seriesIndex: 1,
          dimension: 2,
          min: signed ? -bound : min,
          max: signed ? bound : max,
          calculable: false,
          orient: "horizontal",
          left: "center",
          bottom: 9,
          formatter: (value) => formatNumber(Number(value), region, true),
          inRange: {
            color: signed
              ? ["#a34a1d", "#fff8e9", "#175abb"]
              : ["#e8f2ff", "#1764c8", "#103c8b"],
          },
        },
      ],
      series: [
        {
          type: "heatmap",
          data: missing,
          itemStyle: {
            color: "#dce3ec",
            borderColor: "white",
            borderWidth: 2,
            decal: {
              symbol: "rect",
              dashArrayX: [1, 0],
              dashArrayY: [1, 4],
              rotation: Math.PI / 4,
              color: "#b7c7da",
            },
          },
        },
        {
          type: "heatmap",
          data: plot.cells.map((cell) => ({
            value: [cell.x, cell.y, cell.value],
            rowKey: cell.index,
            itemStyle:
              cell.index === selected
                ? { borderColor: "#153259", borderWidth: 3 }
                : undefined,
          })),
          label: {
            show: xLabels.length <= 6 && yLabels.length <= 10,
            formatter: ({ value }) =>
              formatNumber(Number((value as number[])[2]), region, true),
            color: "#10284d",
            textBorderColor: "#fff",
            textBorderWidth: 3,
          },
          itemStyle: { borderColor: "white", borderWidth: 2 },
        },
      ],
    };
  }
  if (plot.kind === "combo") {
    const timed = plot.points.every((point) => point.time !== null);
    const first = plot.points[0].time;
    const last = plot.points.at(-1)!.time;
    const timeFormat = new Intl.DateTimeFormat(region, {
      month: "numeric",
      day: "numeric",
      ...(first !== null &&
      last !== null &&
      new Date(first).getUTCFullYear() !== new Date(last).getUTCFullYear()
        ? { year: "2-digit" }
        : {}),
      ...(columns[0].dataType === "TIMESTAMP" &&
      first !== null &&
      last !== null &&
      last - first < 48 * 60 * 60 * 1000
        ? { hour: "2-digit", minute: "2-digit" }
        : {}),
      timeZone: "UTC",
    });
    const categories = plot.points.map(({ label }) =>
      formatValue(label, columns[0], region),
    );
    const hasSecondBar = Boolean(columns[3]);
    const rows = (key: "bar" | "extraBar" | "line") =>
      plot.points.map((point, index) => ({
        value: [timed ? point.time! : index, point[key]],
        rowKey: point.index,
      }));
    return {
      ...base,
      useUTC: true,
      grid: { ...grid, right: plot.sharedAxis ? 32 : 65 },
      xAxis: timed
        ? {
            type: "time",
            name: title(columns[0]),
            nameLocation: "middle",
            nameGap: 36,
            axisLabel: {
              ...axisText,
              hideOverlap: true,
              formatter: (value: number) => timeFormat.format(value),
            },
          }
        : {
            type: "category",
            data: categories,
            axisLabel: {
              ...axisText,
              hideOverlap: true,
              width: 85,
              overflow: "truncate",
            },
          },
      yAxis: [
        valueAxis(title(columns[1]), region),
        ...(!plot.sharedAxis
          ? [valueAxis(title(columns[2]), region, "right")]
          : []),
      ],
      series: [
        {
          type: "bar",
          name: title(columns[1]),
          data: rows("bar"),
          itemStyle: { color: blue, opacity: 0.83, borderRadius: 2 },
          barMaxWidth: 32,
        },
        ...(hasSecondBar
          ? [
              {
                type: "bar" as const,
                name: title(columns[3]),
                data: rows("extraBar"),
                itemStyle: { color: violet, opacity: 0.83, borderRadius: 2 },
                barMaxWidth: 32,
              },
            ]
          : []),
        {
          type: "line",
          name: title(columns[2]),
          yAxisIndex: plot.sharedAxis ? 0 : 1,
          data: rows("line"),
          showSymbol: true,
          connectNulls: false,
          symbolSize: 7,
          itemStyle: { color: teal },
          lineStyle: { color: teal, width: 2.5 },
        },
      ],
    };
  }
  if (plot.kind === "treemap") {
    const colors = new Map<string, string>();
    const groupColor = (name: string) => {
      if (!colors.has(name))
        colors.set(name, pointColors[colors.size % pointColors.length]);
      return colors.get(name)!;
    };
    const flat = plot.leaves.map((leaf) => ({
      name: leaf.label,
      value: leaf.weight,
      rowKey: leaf.index,
      itemStyle: {
        color: groupColor(leaf.group ?? leaf.label),
        borderColor: leaf.index === selected ? "#111f39" : "#fff",
        borderWidth: leaf.index === selected ? 3 : 1,
      },
    }));
    const groups = [...new Set(plot.leaves.map((leaf) => leaf.group))];
    return {
      ...base,
      series: [
        {
          type: "treemap",
          name: title(columns[1]),
          leafDepth: 2,
          top: 10,
          width: "98%",
          height: "92%",
          roam: false,
          breadcrumb: { show: false },
          upperLabel: {
            show: groups[0] !== undefined,
            color: "#fff",
            fontWeight: 700,
            overflow: "truncate",
          },
          label: {
            color: "white",
            textBorderColor: "#142947",
            textBorderWidth: 1,
            overflow: "truncate",
            formatter: "{b}",
          },
          levels: [
            { itemStyle: { borderColor: "#fff", gapWidth: 3 } },
            { itemStyle: { gapWidth: 2 } },
          ],
          data:
            groups[0] === undefined
              ? flat
              : groups.map((group) => ({
                  name: group!,
                  itemStyle: {
                    color: groupColor(group!),
                    borderColor: "#fff",
                    borderWidth: 2,
                    gapWidth: 1,
                  },
                  children: flat.filter(
                    (_, index) => plot.leaves[index].group === group,
                  ),
                })),
        },
      ],
    };
  }
  return base;
}

export function makeHistogram(
  plot: Extract<IntermediatePlot, { kind: "histogram" }>,
  words: Messages,
  region: string,
): {
  data: PlotlyData[];
  layout: Partial<PlotlyLayout>;
} {
  const count = plot.bins.length;
  const thresholds =
    count === 1 && plot.bins[0].start === plot.bins[0].end
      ? [plot.bins[0].start]
      : [plot.bins[0].start, ...plot.bins.map((bin) => bin.end)];
  const tickStride = Math.max(1, Math.ceil(count / 5));
  const ticks = thresholds
    .map((value, i) => ({ value, i }))
    .filter(({ i }) => i === thresholds.length - 1 || i % tickStride === 0);
  return {
    data: [
      {
        type: "histogram",
        // Each equal-width threshold interval is transported at its center to retain
        // exact membership at floating-point boundaries in Plotly's native binner.
        x: plot.bins.flatMap((bin, i) =>
          Array.from({ length: bin.count }, () => i + 0.5),
        ),
        xbins: { start: 0, end: count, size: 1 },
        histfunc: "count",
        marker: { color: blue, line: { color: "#fff", width: 1 } },
        hovertemplate: plot.bins.map(
          (bin, i) =>
            `${escapeTooltip(rangeText(bin, i === count - 1, region))}<br>${escapeTooltip(words.count)}: %{y}<extra></extra>`,
        ),
      },
    ],
    layout: {
      bargap: 0,
      xaxis: {
        title: { text: escapeTooltip(title(plot.columns[0])) },
        tickmode: "array",
        tickvals: ticks.map(({ i }) => (thresholds.length === 1 ? 0.5 : i)),
        ticktext: ticks.map(({ value }) => formatNumber(value, region, true)),
        fixedrange: true,
      },
      yaxis: {
        title: { text: escapeTooltip(words.count) },
        tickformat: ",d",
        rangemode: "tozero",
        fixedrange: true,
      },
      margin: { l: 58, r: 22, t: 28, b: 66 },
    },
  };
}
