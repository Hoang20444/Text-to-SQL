import type { EChartsOption } from "echarts";
import type { Column } from "../api/schema";
import type { PlotlyData, PlotlyLayout } from "../components/RuntimeChart";
import { formatValue } from "./format";
import { chartTimeLabel, parseChartTime } from "./chartPoints";
import type { IntermediatePlot } from "./intermediateCharts";
import { chartTooltipHtml, lightChartTooltip } from "./chartTooltip";

export const messages = {
  en: {
    scatter: "Scatter plot",
    histogram: "Histogram",
    histogramShare: "Share of observations",
    histogramScope: "Observed range",
    histogramBins: "Equal-width bins",
    histogramSelected: "Chosen in the chart settings.",
    histogramConstant: "All observed values are equal.",
    histogramIqr: "Automatic width based on the interquartile range.",
    histogramRoot: "Automatic width based on the sample size.",
    heatmap: "Heatmap",
    bubble: "Bubble chart",
    combo: "Column and line chart",
    treemap: "Treemap",
    treemapNavigate:
      "Select a group to zoom in. Use the path below the chart to go back.",
    treemapOfTotal: "Share of result",
    treemapOfParent: "Share of group",
    leftAxis: "Left axis",
    rightAxis: "Right axis",
    partialDistribution:
      "A histogram needs the full set of observations. Narrow your query or choose a smaller period.",
    partialTreemap:
      "A treemap needs all contributions to compute shares. Narrow your query to a complete result.",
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
    histogramShare: "Tỷ lệ quan sát",
    histogramScope: "Khoảng giá trị quan sát",
    histogramBins: "Khoảng chia đều",
    histogramSelected: "Số khoảng do bạn chọn trong thiết lập.",
    histogramConstant: "Các quan sát có cùng giá trị.",
    histogramIqr: "Chia khoảng tự động dựa trên khoảng tứ phân vị.",
    histogramRoot: "Chia khoảng tự động dựa trên số quan sát.",
    heatmap: "Bản đồ nhiệt",
    bubble: "Biểu đồ bong bóng",
    combo: "Biểu đồ cột kết hợp đường",
    treemap: "Bản đồ cây",
    treemapNavigate:
      "Chọn một nhóm để phóng to. Dùng đường dẫn bên dưới để quay lại.",
    treemapOfTotal: "Tỷ trọng trong kết quả",
    treemapOfParent: "Tỷ trọng trong nhóm",
    leftAxis: "Trục trái",
    rightAxis: "Trục phải",
    partialDistribution:
      "Biểu đồ tần suất cần đủ các quan sát. Hãy lọc truy vấn hoặc chọn khoảng thời gian hẹp hơn.",
    partialTreemap:
      "Bản đồ cây cần đủ các khoản đóng góp để tính tỷ trọng. Hãy thu hẹp truy vấn để lấy đủ kết quả.",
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
export type Entry = {
  key: number;
  values: [string, string][];
  tooltip?: {
    heading: string;
    headingIndex?: number;
    columns: readonly Column[];
  };
};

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

function rangeText(
  bin: { start: number; end: number },
  inclusive: boolean,
  region: string,
) {
  if (bin.start === bin.end) return formatNumber(bin.start, region);
  return `[${formatNumber(bin.start, region)} — ${formatNumber(bin.end, region)}${inclusive ? "]" : ")"}`;
}

export function makeEntries(
  plot: Exclude<IntermediatePlot, { kind: "heatmap" }>,
  region: string,
  words: Messages,
): Entry[] {
  if (plot.kind === "histogram") {
    return plot.bins.map((bin, i) => ({
      key: i,
      values: [
        [words.ranges, rangeText(bin, i === plot.bins.length - 1, region)],
        [words.count, formatNumber(bin.count, region)],
        [
          words.histogramShare,
          new Intl.NumberFormat(region, {
            style: "percent",
            maximumFractionDigits: 1,
          }).format(bin.count / plot.sampleSize),
        ],
      ],
    }));
  }
  const timestampAxis =
    plot.kind === "combo" && plot.columns[0].dataType === "TIMESTAMP"
      ? new Intl.DateTimeFormat(region, {
          year: "numeric",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          second: "2-digit",
          timeZone: "UTC",
          timeZoneName: "short",
        })
      : undefined;
  const observations = plot.kind === "treemap" ? plot.leaves : plot.points;
  return observations.map((point) => {
    const values: Entry["values"] = point.values.map((value, index) => {
      const column = plot.columns[index];
      if (value === null) return [title(column), words.missing];
      if (index === 0 && timestampAxis && typeof value === "string") {
        // The time axis uses UTC for explicit offsets. Keep source wall time
        // for unzoned SQL timestamps.
        const instant = /(?:Z|[+-]\d{2}:?\d{2})$/.test(value)
          ? parseChartTime(value)
          : null;
        return [
          title(column),
          instant === null ? value : timestampAxis.format(instant),
        ];
      }
      return [title(column), formatValue(value, column, region)];
    });
    const categoryHeading = plot.kind === "combo" || plot.kind === "treemap";
    const heading = categoryHeading
      ? values[0][1]
      : "pointLabel" in point
        ? (point.pointLabel ?? words[plot.kind])
        : words[plot.kind];
    return {
      key: point.index,
      values,
      tooltip: {
        heading,
        headingIndex: categoryHeading ? 0 : undefined,
        columns: plot.columns,
      },
    };
  });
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

export function sourceTooltip(
  entries: Entry[],
  trigger: "item" | "axis" = "item",
  colors?: readonly (string | undefined)[],
): NonNullable<EChartsOption["tooltip"]> {
  const lookup = new Map(entries.map((entry) => [entry.key, entry]));
  let previous: { entry: Entry; marker?: string; html: string } | undefined;
  return {
    ...lightChartTooltip,
    trigger,
    formatter: (param) => {
      const hits = Array.isArray(param) ? param : [param];
      const single = hits.find((hit) => {
        const datum = hit.data as Datum | undefined;
        return datum?.rowEntry || datum?.rowKey !== undefined;
      });
      const datum = single?.data as Datum | undefined;
      const entry =
        datum?.rowEntry ??
        (datum?.rowKey !== undefined ? lookup.get(datum.rowKey) : undefined);
      if (!entry) return "";
      const marker =
        typeof single?.color === "string" ? single.color : undefined;
      if (previous?.entry === entry && previous.marker === marker)
        return previous.html;
      const rows = entry.values.flatMap(([label, value], index) => {
        if (index === entry.tooltip?.headingIndex) return [];
        const column = entry.tooltip?.columns[index];
        const unit = column?.unit?.trim();
        return [
          {
            label: column?.label || column?.name || label,
            value:
              unit &&
              value !== messages.en.missing &&
              value !== messages.vi.missing
                ? `${value} ${unit}`
                : value,
            color: colors?.[index] ?? (index === 1 ? marker : undefined),
          },
        ];
      });
      const html = chartTooltipHtml(
        entry.tooltip?.heading || single?.name || "",
        rows,
      );
      previous = { entry, marker, html };
      return html;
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
  plot: Exclude<
    IntermediatePlot,
    { kind: "histogram" | "heatmap" | "scatter" | "bubble" }
  >,
  entries: Entry[],
  words: Messages,
  region: string,
  selected: number,
): EChartsOption {
  const base = {
    animation: false,
    color: pointColors,
    tooltip: sourceTooltip(entries),
  };
  const { columns } = plot;
  if (plot.kind === "combo") {
    const timed = plot.points.every((point) => point.time !== null);
    const times = plot.points.flatMap((point) =>
      point.time !== null ? [point.time] : [],
    );
    const timeFormat = chartTimeLabel(times, region);
    const monthBoundaries =
      timed &&
      times.every((instant) => {
        const date = new Date(instant);
        return date.getUTCDate() === 1 && instant % 86400000 === 0;
      });
    const stride = Math.max(1, Math.ceil(times.length / 6));
    const anchors = monthBoundaries
      ? times.filter(
          (_, index) => index % stride === 0 || index === times.length - 1,
        )
      : undefined;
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
      tooltip: sourceTooltip(entries, "axis", [undefined, blue, teal, violet]),
      grid: {
        ...grid,
        bottom: plot.points.length > 20 ? 83 : grid.bottom,
        right: plot.sharedAxis ? 32 : 65,
      },
      dataZoom:
        plot.points.length > 20
          ? [
              {
                type: "inside",
                xAxisIndex: 0,
                filterMode: "none",
                zoomOnMouseWheel: "ctrl",
              },
              {
                type: "slider",
                xAxisIndex: 0,
                filterMode: "none",
                height: 15,
                bottom: 7,
              },
            ]
          : undefined,
      xAxis: timed
        ? {
            type: "time",
            name: title(columns[0]),
            nameLocation: "middle",
            nameGap: 36,
            axisLabel: {
              ...axisText,
              hideOverlap: true,
              formatter: timeFormat,
              customValues: anchors,
            },
            axisTick: { customValues: anchors },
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
        valueAxis(columns[1].unit || title(columns[1]), region),
        ...(!plot.sharedAxis
          ? [
              {
                ...valueAxis(
                  columns[2].unit || title(columns[2]),
                  region,
                  "right",
                ),
                nameTextStyle: { ...axisText, color: teal },
                axisLabel: { ...valueAxis("", region).axisLabel, color: teal },
                axisLine: {
                  show: true,
                  lineStyle: { color: teal, opacity: 0.4 },
                },
              },
            ]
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
          showSymbol: plot.points.length <= 16,
          connectNulls: false,
          symbolSize: 5,
          emphasis: { focus: "none" },
          itemStyle: { color: teal, borderColor: "#fff", borderWidth: 1 },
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
    const totals = new Map<string, number>();
    const total = plot.leaves.reduce((sum, leaf) => {
      if (leaf.group !== undefined)
        totals.set(leaf.group, (totals.get(leaf.group) ?? 0) + leaf.weight);
      return sum + leaf.weight;
    }, 0);
    const share = new Intl.NumberFormat(region, {
      style: "percent",
      maximumFractionDigits: 1,
    });
    const rows = new Map(entries.map((entry) => [entry.key, entry]));
    const flat = plot.leaves.map((leaf) => ({
      name: leaf.label,
      value: leaf.weight,
      rowKey: leaf.index,
      rowEntry: {
        key: leaf.index,
        tooltip: rows.get(leaf.index)?.tooltip,
        values: [
          ...(rows.get(leaf.index)?.values ?? []),
          [words.treemapOfTotal, share.format(leaf.weight / total)],
          ...(leaf.group === undefined
            ? []
            : [
                [
                  words.treemapOfParent,
                  share.format(leaf.weight / totals.get(leaf.group)!),
                ],
              ]),
        ],
      },
      itemStyle: {
        color: groupColor(leaf.group ?? leaf.label),
        borderColor: leaf.index === selected ? "#111f39" : "#fff",
        borderWidth: leaf.index === selected ? 3 : 1,
      },
    }));
    const byGroup = new Map<string | undefined, typeof flat>();
    plot.leaves.forEach(({ group }, index) => {
      const children = byGroup.get(group) ?? [];
      children.push(flat[index]);
      byGroup.set(group, children);
    });
    const grouped = !byGroup.has(undefined);
    return {
      ...base,
      series: [
        {
          type: "treemap",
          name: title(columns[1]),
          leafDepth: 2,
          top: 10,
          width: "98%",
          height: grouped ? "84%" : "92%",
          roam: false,
          nodeClick: "zoomToNode",
          breadcrumb: {
            show: grouped,
            bottom: 8,
            itemStyle: { color: "#314f74" },
          },
          upperLabel: {
            show: grouped,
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
          data: !grouped
            ? flat
            : [...byGroup].map(([group, children]) => ({
                name: group!,
                rowEntry: {
                  key: -1,
                  tooltip: {
                    heading: group!,
                    headingIndex: 0,
                    columns: [columns[2], columns[1]],
                  },
                  values: [
                    [title(columns[2]), group!],
                    [
                      title(columns[1]),
                      formatNumber(totals.get(group!)!, region),
                    ],
                    [
                      words.treemapOfTotal,
                      share.format(totals.get(group!)! / total),
                    ],
                  ],
                },
                itemStyle: {
                  color: groupColor(group!),
                  borderColor: "#fff",
                  borderWidth: 2,
                  gapWidth: 1,
                },
                children,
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
  const percent = new Intl.NumberFormat(region, {
    style: "percent",
    maximumFractionDigits: 1,
  });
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
            `<b>${escapeTooltip([rangeText(bin, i === count - 1, region), plot.columns[0].unit].filter(Boolean).join(" "))}</b><br>${escapeTooltip(words.count)}: <b>${formatNumber(bin.count, region)}</b><br>${escapeTooltip(words.histogramShare)}: <b>${percent.format(bin.count / plot.sampleSize)}</b><extra></extra>`,
        ),
      },
    ],
    layout: {
      bargap: 0,
      hovermode: "closest",
      hoverlabel: {
        bgcolor: "#fff",
        bordercolor: "#cbd9e8",
        font: { color: "#18324a", size: 12 },
        align: "left",
      },
      xaxis: {
        title: { text: escapeTooltip(title(plot.columns[0])) },
        tickmode: "array",
        tickvals: ticks.map(({ i }) => (thresholds.length === 1 ? 0.5 : i)),
        ticktext: ticks.map(({ value }) => formatNumber(value, region, true)),
        fixedrange: false,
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
