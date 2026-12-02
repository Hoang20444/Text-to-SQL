import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Column, QueryResult } from "../api/schema";
import { useLocale } from "../app/providers";
import { formatValue } from "../lib/format";
import {
  buildIntermediateChart,
  type IntermediateChartConfig,
  type IntermediatePlot,
} from "../lib/intermediateCharts";
import { useChartDatumTooltip } from "./ChartDatumTooltip";
import "./intermediate-chart.css";

const messages = {
  en: {
    scatter: "Scatter plot",
    histogram: "Histogram",
    heatmap: "Heatmap",
    bubble: "Bubble chart",
    combo: "Column and line chart",
    treemap: "Treemap",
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
    fields: "Chọn các cột khác nhau có kiểu dữ liệu phù hợp.",
    empty: "Các cột đã chọn không có dòng nào vẽ được.",
    precision:
      "Một số giá trị vượt quá độ chính xác của biểu đồ. Xem số liệu chính xác trong bảng kết quả.",
    cardinality:
      "Biểu đồ có quá nhiều nhóm. Hãy lọc hoặc gom nhóm dữ liệu trong câu truy vấn.",
    duplicates:
      "Nhiều dòng trùng nhóm hiển thị. Hãy tổng hợp trong câu truy vấn hoặc đổi cách gom nhóm.",
    negative: "Cột kích thước chứa giá trị âm. Hãy chọn một chỉ số không âm.",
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
type Messages = (typeof messages)[keyof typeof messages];
type Rect = { x: number; y: number; width: number; height: number };
type Entry = { key: number; values: [string, string][] };
type PlotProps = {
  plot: IntermediatePlot;
  area: Rect;
  entries: Entry[];
  selected: number;
  select: (key: number) => void;
  labels: Messages;
  region: string;
};

const blue = "#1764d8";
const teal = "#007f75";
const palette = [blue, teal, "#8644b7", "#915000", "#a22e5e", "#526885"];
function caption(column: Column) {
  const label = column.label || column.name;
  return column.unit ? `${label} (${column.unit})` : label;
}
function short(value: string, max: number) {
  const chars = Array.from(value);
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : value;
}
function numberLabel(value: number, region: string, axis = false) {
  const abs = Math.abs(value);
  const options: Intl.NumberFormatOptions =
    abs && abs < 0.0001
      ? { notation: "scientific", maximumSignificantDigits: axis ? 4 : 15 }
      : axis && abs >= 1000
        ? { notation: "compact", maximumSignificantDigits: 4 }
        : { maximumSignificantDigits: axis ? 6 : 16 };
  return new Intl.NumberFormat(region, options).format(value);
}
function numericRange(values: number[], zero = false, integer = false) {
  let min = Math.min(...values, ...(zero ? [0] : []));
  let max = Math.max(...values, ...(zero ? [0] : []));
  if (min === max) {
    const pad = Math.abs(min) * 0.1 || 1;
    max += pad;
    if (!zero) min -= pad;
  }
  if (integer) max = Math.ceil(max / 4) * 4;
  return {
    scale: (value: number) => (value - min) / (max - min),
    ticks: Array.from({ length: 5 }, (_, i) => min + ((max - min) * i) / 4),
  };
}

function Label({
  value,
  fullValue = value,
  max,
  x,
  y,
  anchor = "middle",
}: {
  value: string;
  fullValue?: string;
  max: number;
  x: number;
  y: number;
  anchor?: "start" | "middle" | "end";
}) {
  return (
    <text x={x} y={y} textAnchor={anchor}>
      <title>{fullValue}</title>
      {short(value, max)}
    </text>
  );
}
function Mark({
  entry,
  selected,
  select,
  children,
}: {
  entry: Entry;
  selected: number;
  select: (key: number) => void;
  children: ReactNode;
}) {
  return (
    <g
      className="intermediate-mark"
      data-chart-datum={entry.key}
      data-selected={selected === entry.key}
      onClick={() => select(entry.key)}
    >
      {children}
    </g>
  );
}

function YAxis({
  area,
  ticks,
  region,
  label,
  right = false,
  color,
}: {
  area: Rect;
  ticks: number[];
  region: string;
  label: string;
  right?: boolean;
  color?: string;
}) {
  const edge = right ? area.x + area.width : area.x;
  return (
    <g className="intermediate-axis" style={{ color }}>
      <Label
        value={label}
        max={Math.floor(area.width / 15)}
        x={edge}
        y={area.y - 12}
        anchor={right ? "end" : "start"}
      />
      {ticks.map((tick, index) => {
        const y = area.y + area.height * (1 - index / (ticks.length - 1));
        return (
          <g key={index}>
            {!right && (
              <line x1={area.x} x2={area.x + area.width} y1={y} y2={y} />
            )}
            <text
              x={edge + (right ? 7 : -7)}
              y={y + 4}
              textAnchor={right ? "start" : "end"}
            >
              {numberLabel(tick, region, true)}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function XAxis({
  area,
  labels,
  name,
}: {
  area: Rect;
  labels: Array<{ value: string; fullValue?: string; fraction: number }>;
  name: string;
}) {
  const y = area.y + area.height;
  const maxChars = area.width < 300 ? 9 : 13;
  const separation = maxChars * 6 + 4;
  let previous = Number.NEGATIVE_INFINITY;
  const ticks = labels.filter(({ fraction }, i) => {
    const last = labels[labels.length - 1].fraction;
    const show =
      i === 0 ||
      i === labels.length - 1 ||
      ((fraction - previous) * area.width >= separation &&
        (last - fraction) * area.width >= separation);
    if (show) previous = fraction;
    return show;
  });
  return (
    <g className="intermediate-axis">
      {ticks.map(({ value, fullValue, fraction }, i) => (
        <Label
          key={i}
          value={value}
          fullValue={fullValue}
          max={maxChars}
          x={area.x + area.width * fraction}
          y={y + 15}
          anchor={
            fraction < 0.08 ? "start" : fraction > 0.92 ? "end" : "middle"
          }
        />
      ))}
      <Label
        value={name}
        max={Math.floor(area.width / 7)}
        x={area.x + area.width / 2}
        y={y + 37}
      />
    </g>
  );
}

function Cartesian({
  plot,
  area,
  selected,
  select,
  region,
  labels,
  entries,
}: PlotProps) {
  if (
    plot.kind !== "scatter" &&
    plot.kind !== "bubble" &&
    plot.kind !== "histogram"
  )
    return null;
  const histogram = plot.kind === "histogram";
  const x = numericRange(
    histogram
      ? [plot.bins[0].start, plot.bins.at(-1)!.end]
      : plot.points.map((p) => p.x),
  );
  const y = numericRange(
    histogram ? plot.bins.map((bin) => bin.count) : plot.points.map((p) => p.y),
    histogram,
    histogram,
  );
  const px = (value: number) => area.x + area.width * x.scale(value);
  const py = (value: number) => area.y + area.height * (1 - y.scale(value));
  const maxSize = histogram
    ? 0
    : Math.max(...plot.points.map((p) => p.size ?? 0), 0);
  const xLabels = x.ticks.map((value) => ({
    value: numberLabel(value, region, true),
    fraction: x.scale(value),
  }));
  return (
    <>
      <YAxis
        area={area}
        ticks={y.ticks}
        region={region}
        label={histogram ? labels.count : caption(plot.columns[1])}
      />
      <XAxis area={area} labels={xLabels} name={caption(plot.columns[0])} />
      {histogram
        ? plot.bins.map((bin, index) => {
            const span =
              bin.end === bin.start
                ? area.width * 0.42
                : px(bin.end) - px(bin.start);
            const left =
              bin.end === bin.start
                ? px(bin.start) - span / 2
                : px(bin.start) + 1;
            return (
              <Mark
                key={index}
                entry={entries[index]}
                selected={selected}
                select={select}
              >
                {bin.count === 0 && (
                  <rect
                    x={left}
                    y={area.y}
                    width={Math.max(0, span - 2)}
                    height={area.height}
                    fill="transparent"
                  />
                )}
                <rect
                  className="intermediate-data-mark"
                  x={left}
                  y={py(bin.count)}
                  width={Math.max(0, span - 2)}
                  height={py(0) - py(bin.count)}
                  rx={2}
                  fill={blue}
                />
              </Mark>
            );
          })
        : plot.points.map((point, index) => (
            <Mark
              key={point.index}
              entry={entries[index]}
              selected={selected}
              select={select}
            >
              <circle
                className="intermediate-data-mark intermediate-point"
                cx={px(point.x)}
                cy={py(point.y)}
                r={maxSize ? 19 * Math.sqrt((point.size ?? 0) / maxSize) : 4.5}
                fill={blue}
              />
            </Mark>
          ))}
    </>
  );
}

function Heatmap({
  plot,
  area,
  selected,
  select,
  region,
  labels,
  entries,
}: PlotProps) {
  if (plot.kind !== "heatmap") return null;
  const width = area.width / plot.labelsX.length;
  const height = area.height / plot.labelsY.length;
  const cells = new Map(
    plot.cells.map((cell, i) => [
      `${cell.x}/${cell.y}`,
      { cell, entry: entries[i] },
    ]),
  );
  const numbers = plot.cells.map((cell) => cell.value);
  const min = Math.min(...numbers);
  const max = Math.max(...numbers);
  function color(value: number) {
    const diverging = min < 0 && max > 0;
    const strength = diverging
      ? Math.abs(value) / (value < 0 ? -min : max)
      : min === max
        ? 0.7
        : (value - min) / (max - min);
    return `hsl(${diverging && value < 0 ? 22 : 214} 83% ${93 - strength * 57}%)`;
  }
  return (
    <>
      <g className="intermediate-axis">
        <Label
          value={caption(plot.columns[1])}
          max={22}
          x={area.x}
          y={area.y - 12}
          anchor="start"
        />
        {plot.labelsY.map((value, i) => (
          <Label
            key={i}
            value={formatValue(value, plot.columns[1], region)}
            max={13}
            x={area.x - 6}
            y={area.y + (i + 0.5) * height + 4}
            anchor="end"
          />
        ))}
      </g>
      <XAxis
        area={area}
        name={caption(plot.columns[0])}
        labels={plot.labelsX.map((value, i) => ({
          value: formatValue(value, plot.columns[0], region),
          fraction: (i + 0.5) / plot.labelsX.length,
        }))}
      />
      {plot.labelsY.flatMap((_, y) =>
        plot.labelsX.map((__, x) => {
          const key = `${x}/${y}`;
          const match = cells.get(key);
          const bounds = {
            x: area.x + x * width + 1,
            y: area.y + y * height + 1,
            width: width - 2,
            height: height - 2,
          };
          if (!match)
            return (
              <rect
                key={key}
                {...bounds}
                rx={3}
                fill="#e5ebf4"
                data-chart-datum={`heat:${x}:${y}`}
              />
            );
          return (
            <Mark
              key={key}
              entry={match.entry}
              selected={selected}
              select={select}
            >
              <rect
                className="intermediate-data-mark"
                {...bounds}
                rx={3}
                fill={color(match.cell.value)}
              />
            </Mark>
          );
        }),
      )}
      <g className="intermediate-axis">
        <Label
          value={caption(plot.columns[2])}
          max={Math.floor(area.width / 7)}
          x={area.x}
          y={area.y + area.height + 61}
          anchor="start"
        />
        {Array.from({ length: 18 }, (_, i) => (
          <rect
            key={i}
            x={area.x + i * 8}
            y={area.y + area.height + 67}
            width={8}
            height={9}
            fill={color(min + ((max - min) * i) / 17)}
          />
        ))}
        <text x={area.x} y={area.y + area.height + 90}>
          {numberLabel(min, region, true)}
        </text>
        {min !== max && (
          <text x={area.x + 144} y={area.y + area.height + 90} textAnchor="end">
            {numberLabel(max, region, true)}
          </text>
        )}
      </g>
    </>
  );
}

function Combo({ plot, area, selected, select, region, entries }: PlotProps) {
  if (plot.kind !== "combo") return null;
  const first = plot.points[0].time;
  const last = plot.points.at(-1)!.time;
  const timed = first !== null && last !== null && first !== last;
  const px = plot.points.map(({ time }, i) => {
    const fraction = timed
      ? 0.06 + (0.88 * (time! - first!)) / (last! - first!)
      : (i + 0.5) / plot.points.length;
    return area.x + area.width * fraction;
  });
  const barValues = plot.points.flatMap(({ bar }) =>
    bar === null ? [] : [bar],
  );
  const lineValues = plot.points.flatMap(({ line }) =>
    line === null ? [] : [line],
  );
  const bars = numericRange(
    plot.sharedAxis ? [...barValues, ...lineValues] : barValues,
    true,
  );
  const line = plot.sharedAxis ? bars : numericRange(lineValues, true);
  const py = (scale: number) => area.y + area.height * (1 - scale);
  const spacing = Math.min(
    ...px.slice(1).map((x, i) => x - px[i]),
    area.width / plot.points.length,
  );
  const barWidth = Math.max(1, Math.min(38, spacing * 0.62, area.width * 0.12));
  // An SQL DATE can represent a day, week or month. Only explicit nulls imply a gap
  // here. The monthly report has a separate daily path with known bucket granularity.
  const segments: number[][] = [[]];
  for (const [index, point] of plot.points.entries()) {
    if (point.line === null) {
      if (segments.at(-1)?.length) segments.push([]);
    } else {
      segments.at(-1)!.push(index);
    }
  }
  const leftIsLine = !barValues.length && !plot.sharedAxis;
  const yearFormat =
    first !== null &&
    last !== null &&
    new Date(first).getUTCFullYear() !== new Date(last).getUTCFullYear();
  const dateFormat = new Intl.DateTimeFormat(region, {
    year: yearFormat ? "2-digit" : undefined,
    month: "numeric",
    day: "numeric",
    timeZone: "UTC",
  });
  return (
    <>
      <YAxis
        area={area}
        ticks={leftIsLine ? line.ticks : bars.ticks}
        region={region}
        label={caption(plot.columns[leftIsLine ? 2 : 1])}
        color={leftIsLine ? teal : blue}
      />
      {!plot.sharedAxis && barValues.length > 0 && lineValues.length > 0 && (
        <YAxis
          area={area}
          ticks={line.ticks}
          region={region}
          label={caption(plot.columns[2])}
          color={teal}
          right
        />
      )}
      <XAxis
        area={area}
        name={caption(plot.columns[0])}
        labels={plot.points.map(({ label, time }, i) => {
          const fullValue = formatValue(label, plot.columns[0], region);
          return {
            fullValue,
            value:
              time !== null && plot.columns[0].dataType === "DATE"
                ? dateFormat.format(time)
                : fullValue,
            fraction: (px[i] - area.x) / area.width,
          };
        })}
      />
      {plot.points.map(
        (point, i) =>
          point.bar !== null && (
            <Mark
              key={point.index}
              entry={entries[i]}
              selected={selected}
              select={select}
            >
              <rect
                className="intermediate-data-mark"
                x={px[i] - barWidth / 2}
                y={Math.min(py(bars.scale(0)), py(bars.scale(point.bar)))}
                width={barWidth}
                height={Math.abs(py(bars.scale(0)) - py(bars.scale(point.bar)))}
                rx={2}
                fill={blue}
                opacity={0.7}
              />
            </Mark>
          ),
      )}
      {segments.map(
        (segment, i) =>
          segment.length > 1 && (
            <polyline
              key={i}
              points={segment
                .map((j) => `${px[j]},${py(line.scale(plot.points[j].line!))}`)
                .join(" ")}
              fill="none"
              stroke={teal}
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents="none"
            />
          ),
      )}
      {plot.points.map(
        (point, i) =>
          point.line !== null && (
            <Mark
              key={point.index}
              entry={entries[i]}
              selected={selected}
              select={select}
            >
              <circle
                className="intermediate-data-mark"
                cx={px[i]}
                cy={py(line.scale(point.line))}
                r={4}
                fill={teal}
              />
            </Mark>
          ),
      )}
    </>
  );
}

function layout<T>(
  items: T[],
  area: Rect,
  weightOf: (item: T) => number,
): Array<{ item: T; bounds: Rect }> {
  if (items.length <= 1) return items.map((item) => ({ item, bounds: area }));
  const total = items.reduce((sum, item) => sum + weightOf(item), 0);
  let split = 1;
  let weight = weightOf(items[0]);
  while (
    split < items.length - 1 &&
    weight + weightOf(items[split]) / 2 < total / 2
  ) {
    weight += weightOf(items[split]);
    split++;
  }
  const ratio = weight / total;
  const first = { ...area };
  const second = { ...area };
  if (area.width >= area.height) {
    first.width *= ratio;
    second.x += first.width;
    second.width -= first.width;
  } else {
    first.height *= ratio;
    second.y += first.height;
    second.height -= first.height;
  }
  return [
    ...layout(items.slice(0, split), first, weightOf),
    ...layout(items.slice(split), second, weightOf),
  ];
}

function Treemap({ plot, area, selected, select, region, entries }: PlotProps) {
  if (plot.kind !== "treemap") return null;
  const map = new Map<string | undefined, typeof plot.leaves>();
  for (const leaf of plot.leaves) {
    const group = map.get(leaf.group);
    if (group) group.push(leaf);
    else map.set(leaf.group, [leaf]);
  }
  const groups = [...map].map(([name, leaves]) => ({
    name,
    leaves,
    weight: leaves.reduce((sum, leaf) => sum + leaf.weight, 0),
  }));
  const entryByIndex = new Map(entries.map((entry) => [entry.key, entry]));
  return layout(
    groups.sort((a, b) => b.weight - a.weight),
    area,
    (group) => group.weight,
  ).map(({ item, bounds }, i) => {
    const showGroup = item.name && bounds.width > 62 && bounds.height > 42;
    return (
      <g key={item.name ?? "flat"}>
        {layout(
          [...item.leaves].sort((a, b) => b.weight - a.weight),
          bounds,
          (leaf) => leaf.weight,
        ).map(({ item: leaf, bounds: tile }, j) => (
          <Mark
            key={leaf.index}
            entry={entryByIndex.get(leaf.index)!}
            selected={selected}
            select={select}
          >
            <rect
              className="intermediate-data-mark"
              {...tile}
              width={Math.max(0, tile.width - 1)}
              height={Math.max(0, tile.height - 1)}
              rx={3}
              fill={palette[(item.name ? i : j) % palette.length]}
            />
            {tile.width > 56 && tile.height > (showGroup ? 45 : 23) && (
              <g className="intermediate-treemap-label">
                <Label
                  value={leaf.label}
                  max={Math.floor((tile.width - 16) / 7)}
                  x={tile.x + 8}
                  y={tile.y + (showGroup ? 31 : 16)}
                  anchor="start"
                />
                {tile.height > (showGroup ? 61 : 42) && (
                  <Label
                    value={numberLabel(leaf.weight, region, true)}
                    max={Math.floor((tile.width - 16) / 7)}
                    x={tile.x + 8}
                    y={tile.y + (showGroup ? 48 : 33)}
                    anchor="start"
                  />
                )}
              </g>
            )}
          </Mark>
        ))}
        {showGroup && (
          <g className="intermediate-treemap-label intermediate-treemap-group">
            <Label
              value={item.name!}
              max={Math.floor((bounds.width - 16) / 7)}
              x={bounds.x + 8}
              y={bounds.y + 14}
              anchor="start"
            />
          </g>
        )}
      </g>
    );
  });
}

function makeEntries(
  plot: IntermediatePlot,
  region: string,
  labels: Messages,
): Entry[] {
  if (plot.kind === "histogram") {
    return plot.bins.map(({ start, end, count }, i) => ({
      key: i,
      values: [
        [
          labels.ranges,
          start === end
            ? numberLabel(start, region)
            : `[${numberLabel(start, region)} — ${numberLabel(end, region)}${i === plot.bins.length - 1 ? "]" : ")"}`,
        ],
        [labels.count, numberLabel(count, region)],
      ],
    }));
  }
  const marks =
    plot.kind === "heatmap"
      ? plot.cells
      : plot.kind === "treemap"
        ? plot.leaves
        : plot.points;
  return marks.map(({ index, values }) => ({
    key: index,
    values: values.map((value, i) => [
      caption(plot.columns[i]),
      value === null
        ? labels.missing
        : formatValue(value, plot.columns[i], region),
    ]),
  }));
}

export function IntermediateChart({
  result,
  config,
}: {
  result: QueryResult;
  config: IntermediateChartConfig;
}) {
  const { locale } = useLocale();
  const labels = locale === "en" ? messages.en : messages.vi;
  const region =
    globalThis.navigator?.language || (locale === "en" ? "en-US" : "vi-VN");
  const id = useId();
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(650);
  const [selection, setSelection] = useState(0);
  const plot = useMemo(
    () => buildIntermediateChart(result, config),
    [result, config],
  );
  const key = JSON.stringify(config);
  const invalid = "error" in plot;
  const entries = useMemo(
    () => ("error" in plot ? [] : makeEntries(plot, region, labels)),
    [plot, region, labels],
  );
  const inspected = useChartDatumTooltip((key) => {
    if ("error" in plot) return undefined;
    if (plot.kind === "heatmap" && key.startsWith("heat:")) {
      const [, x, y] = key.split(":");
      return {
        fields: [
          [
            caption(plot.columns[0]),
            formatValue(plot.labelsX[Number(x)], plot.columns[0], region),
          ],
          [
            caption(plot.columns[1]),
            formatValue(plot.labelsY[Number(y)], plot.columns[1], region),
          ],
          [caption(plot.columns[2]), labels.missing],
        ],
      };
    }
    const entry = entries.find((item) => String(item.key) === key);
    return entry ? { fields: entry.values } : undefined;
  });
  const minWidth =
    !invalid && plot.kind === "heatmap"
      ? Math.max(300, 121 + 30 * plot.labelsX.length)
      : 300;
  useEffect(() => setSelection(0), [result, key]);
  useEffect(() => {
    if (!container.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(minWidth, Math.floor(entry.contentRect.width))),
    );
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [minWidth, invalid]);
  if (invalid)
    return (
      <p className="intermediate-chart-message" role="status">
        {labels[plot.error]}
      </p>
    );

  const active = Math.min(selection, entries.length - 1);
  const entry = entries[active];
  const height =
    plot.kind === "heatmap"
      ? Math.max(320, 105 + plot.labelsY.length * 26)
      : 300;
  const treemap = plot.kind === "treemap";
  const area = {
    x: plot.kind === "heatmap" ? 99 : treemap ? 6 : 62,
    y: treemap
      ? 8
      : plot.kind === "bubble" || plot.kind === "scatter"
        ? 42
        : 28,
    width: 0,
    height: 0,
  };
  area.width =
    width -
    area.x -
    (plot.kind === "combo" && !plot.sharedAxis ? 63 : treemap ? 6 : 22);
  area.height =
    height - area.y - (plot.kind === "heatmap" ? 99 : treemap ? 8 : 47);
  const select = (mark: number) => {
    const index = entries.findIndex(({ key }) => key === mark);
    if (index !== -1) setSelection(index);
  };
  const props = {
    plot,
    area,
    selected: entry.key,
    select,
    labels,
    region,
    entries,
  };
  return (
    <figure className="intermediate-chart" aria-labelledby={id}>
      <figcaption id={id}>
        <strong>{labels[plot.kind]}</strong>
      </figcaption>
      {plot.kind === "combo" && (
        <ul className="intermediate-chart-legend">
          <li>
            <span />
            {labels.col} · {caption(plot.columns[1])}
          </li>
          <li>
            <span />
            {labels.line} · {caption(plot.columns[2])}
          </li>
        </ul>
      )}
      {plot.kind === "bubble" && (
        <p className="intermediate-chart-note">
          {labels.size} · {caption(plot.columns[2])}
        </p>
      )}
      {treemap && plot.columns.length === 3 && (
        <p className="intermediate-chart-note">
          {labels.group} · {caption(plot.columns[2])}
        </p>
      )}
      <div
        className="intermediate-chart-scroll"
        ref={container}
        tabIndex={0}
        aria-label={labels[plot.kind]}
        {...inspected.handlers}
      >
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          aria-hidden="true"
        >
          <Cartesian {...props} />
          <Heatmap {...props} />
          <Combo {...props} />
          <Treemap {...props} />
        </svg>
      </div>
      {inspected.tooltip}
      <div className="intermediate-chart-details">
        <div className="intermediate-chart-navigation">
          <strong>{labels.detail}</strong>
          {entries.length > 1 && (
            <span>
              <button
                type="button"
                aria-label={labels.previous}
                disabled={active === 0}
                onClick={() => setSelection(active - 1)}
              >
                ‹
              </button>
              <span>
                {numberLabel(active + 1, region)} /{" "}
                {numberLabel(entries.length, region)}
              </span>
              <button
                type="button"
                aria-label={labels.next}
                disabled={active === entries.length - 1}
                onClick={() => setSelection(active + 1)}
              >
                ›
              </button>
            </span>
          )}
        </div>
        <dl aria-live="polite">
          {entry.values.map(([label, value], i) => (
            <div key={i}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {plot.skipped > 0 && (
        <p className="intermediate-chart-note">
          {labels.skipped} · {numberLabel(plot.skipped, region)}
        </p>
      )}
      {(result.truncated || result.returnedRowCount > result.rows.length) && (
        <p className="intermediate-chart-note">{labels.partial}</p>
      )}
    </figure>
  );
}
