import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Label,
  LabelList,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  BasicChartSchema,
  type BasicChartSpec as ChartSpec,
  type BasicChartType as ChartType,
  type QueryResult,
} from "../api/schema";
import { downloadText, formatValue } from "../lib/format";
import { useLocale } from "../app/providers";
import { Button, Empty, Notice, Field, CopyButton } from "./ui";
import { ResultTable } from "./ResultTable";
import {
  breakDailyGaps,
  chartNumberScale,
  chartPoints,
  parseChartTime,
  rankChartPoints,
  type ChartPoint,
} from "../lib/chartPoints";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Download,
  Maximize2,
  SlidersHorizontal,
  Table2,
} from "lucide-react";
import "./visualization.css";

const colors = [
  "#1457db",
  "#007f75",
  "#8644b7",
  "#aa5600",
  "#ae315e",
  "#526885",
];
export function validateChart(
  spec: unknown,
  result: QueryResult,
): { spec: ChartSpec; reason?: string } {
  const fallback = (reason: string) => ({
    spec: { type: "table" as const, title: "Bảng kết quả", series: [] },
    reason,
  });
  const p = BasicChartSchema.safeParse(spec);
  if (!p.success)
    return fallback(
      "Biểu đồ không đúng định dạng hoặc nằm ngoài danh sách hỗ trợ.",
    );
  const chart = p.data;
  if (chart.type === "table") return { spec: chart };
  if (!result.rows.length) return fallback("Không có dữ liệu để vẽ biểu đồ.");
  const columns = result.columns;
  const metrics = chart.series.map((s) =>
    columns.find((c) => c.name === s.column),
  );
  if (
    !chart.series.length ||
    metrics.some(
      (c) =>
        !c || !["INTEGER", "BIGINT", "DECIMAL", "FLOAT"].includes(c.dataType),
    )
  )
    return fallback("Biểu đồ tham chiếu cột không tồn tại hoặc không phải số.");
  if (
    chart.type === "number" &&
    (chart.series.length > 6 ||
      result.rows.length !== 1 ||
      result.returnedRowCount !== 1 ||
      result.truncated)
  )
    return fallback("Biểu đồ số cần đúng một giá trị.");
  if (
    chart.type !== "number" &&
    (!chart.x || !columns.some((c) => c.name === chart.x))
  )
    return fallback("Thiếu cột trục X hợp lệ.");
  if (
    ["pie", "donut"].includes(chart.type) &&
    (chart.series.length !== 1 ||
      result.rows.some((row) => Number(row[chart.series[0].column]) < 0))
  )
    return fallback("Biểu đồ tròn cần một chuỗi số không âm.");
  if (
    ["pie", "donut"].includes(chart.type) &&
    !result.rows.some((row) => Number(row[chart.series[0].column]) > 0)
  )
    return fallback("Biểu đồ tròn cần ít nhất một giá trị lớn hơn 0.");
  if (
    ["pie", "donut"].includes(chart.type) &&
    (result.rows.length > colors.length ||
      result.truncated ||
      result.rows.length < result.returnedRowCount ||
      result.rows.some(
        (row) => row[chart.series[0].column] == null || row[chart.x!] == null,
      ) ||
      new Set(result.rows.map((row) => row[chart.x!])).size !==
        result.rows.length)
  )
    return fallback("Biểu đồ tỷ trọng cần tối đa sáu nhóm và dữ liệu đầy đủ.");
  if (
    new Set(chart.series.map((series) => series.column)).size !==
      chart.series.length ||
    (chart.type !== "number" &&
      chart.series.some((series) => series.column === chart.x))
  )
    return fallback(
      "Chọn các chuỗi khác nhau và tách cột trục X khỏi chuỗi số.",
    );
  if (
    chart.type !== "number" &&
    !result.rows.some((row) =>
      chart.series.some((series) => row[series.column] != null),
    )
  )
    return fallback("Các chuỗi đã chọn chỉ chứa giá trị trống.");
  if (
    ["line", "area"].includes(chart.type) &&
    !columns.some(
      (c) =>
        c.name === chart.x &&
        (c.semanticRole === "TIME" ||
          ["DATE", "TIMESTAMP"].includes(c.dataType)),
    )
  )
    return fallback("Biểu đồ xu hướng cần cột thời gian.");
  if (
    ["line", "area"].includes(chart.type) &&
    result.rows.some((row) => parseChartTime(row[chart.x!]) === null)
  )
    return fallback(
      "Một số mốc thời gian không hợp lệ. Hãy kiểm tra bảng dữ liệu.",
    );
  if (
    chart.type !== "number" &&
    metrics.length > 1 &&
    (metrics.some((column) => !column?.unit?.trim()) ||
      new Set(metrics.map((column) => column?.unit?.trim())).size > 1)
  )
    return fallback(
      "Chỉ ghép chuỗi khi đã xác định cùng đơn vị cho mọi chỉ số.",
    );
  if (
    chart.type !== "number" &&
    result.rows.some((row) =>
      chart.series.some((s) => {
        const v = row[s.column];
        return (
          v !== null &&
          (!Number.isFinite(Number(v)) ||
            Math.abs(Number(v)) > Number.MAX_SAFE_INTEGER)
        );
      }),
    )
  )
    return fallback(
      "Giá trị quá lớn để vẽ chính xác; xem bảng để giữ nguyên độ chính xác.",
    );
  return { spec: chart };
}
export const numericTypes = ["INTEGER", "BIGINT", "DECIMAL", "FLOAT"];
export function scalarColumn(result: QueryResult) {
  return result.returnedRowCount === 1 &&
    result.rows.length === 1 &&
    result.columns.length === 1 &&
    numericTypes.includes(result.columns[0].dataType)
    ? result.columns[0]
    : undefined;
}
export function suggestChart(result: QueryResult): ChartSpec {
  const scalar = scalarColumn(result);
  if (scalar)
    return {
      type: "number",
      title: scalar.label || scalar.name,
      series: [{ column: scalar.name, label: scalar.label || scalar.name }],
    };
  const measures = result.columns.filter(
    (column) =>
      numericTypes.includes(column.dataType) &&
      column.semanticRole !== "DIMENSION" &&
      column.semanticRole !== "TIME",
  );
  const axis =
    result.columns.find(
      (column) =>
        column.semanticRole === "TIME" ||
        ["DATE", "TIMESTAMP"].includes(column.dataType),
    ) ||
    result.columns.find(
      (column) =>
        !numericTypes.includes(column.dataType) ||
        column.semanticRole === "DIMENSION",
    );
  if (!axis || !measures.length || !result.rows.length)
    return { type: "table", title: "Kết quả truy vấn", series: [] };
  const compatible = measures[0].unit?.trim()
    ? measures
        .filter((column) => column.unit?.trim() === measures[0].unit?.trim())
        .slice(0, 4)
    : measures.slice(0, 1);
  const time =
    axis.semanticRole === "TIME" ||
    ["DATE", "TIMESTAMP"].includes(axis.dataType);
  const candidate = {
    type: time ? "line" : compatible.length > 1 ? "grouped-bar" : "bar",
    title: "Kết quả phân tích",
    x: axis.name,
    series: compatible.map((column) => ({
      column: column.name,
      label: column.label || column.name,
    })),
  };
  const verified = validateChart(candidate, result);
  return time && verified.reason
    ? validateChart(
        { ...candidate, type: compatible.length > 1 ? "grouped-bar" : "bar" },
        result,
      ).spec
    : verified.spec;
}
export function plotRows(result: QueryResult, spec: ChartSpec) {
  const rows = [...result.rows];
  if (!["line", "area"].includes(spec.type) || !spec.x) return rows;
  const axis = spec.x;
  return rows.sort(
    (left, right) =>
      (parseChartTime(left[axis]) ?? 0) - (parseChartTime(right[axis]) ?? 0),
  );
}

function SnapshotTable({ result }: { result: QueryResult }) {
  const [requestedPage, setPage] = useState(1);
  const pageSize = 20;
  const available = result.rows.length;
  const totalPages = Math.max(1, Math.ceil(available / pageSize));
  const page = Math.min(requestedPage, totalPages);
  const start = (page - 1) * pageSize;
  const end = Math.min(start + pageSize, available);
  const localPage = {
    ...result,
    page,
    pageSize,
    rows: result.rows.slice(start, end),
  };
  return (
    <>
      {available < result.returnedRowCount && (
        <Notice tone="warning">
          Bảng này có {available.toLocaleString("vi-VN")} dòng đã tải trong{" "}
          {result.returnedRowCount.toLocaleString("vi-VN")} dòng snapshot. Phân
          trang chỉ áp dụng cho các dòng đã tải; mở tab Dữ liệu hoặc xuất CSV để
          xem snapshot còn lại.
        </Notice>
      )}
      <ResultTable initial={localPage} readonly />
      {available > pageSize && (
        <nav className="pagination" aria-label="Phân trang bảng biểu đồ">
          <span role="status" aria-live="polite" aria-atomic="true">
            Hiển thị{" "}
            <strong>
              {start + 1}–{end}
            </strong>{" "}
            / {available.toLocaleString("vi-VN")} dòng đã tải
          </span>
          <div>
            <span>20 dòng/trang</span>
            <Button
              aria-label="Trang đầu"
              disabled={page === 1}
              onClick={() => setPage(1)}
            >
              Đầu
            </Button>
            <Button
              aria-label="Trang trước"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              Trước
            </Button>
            <span className="page-current">
              {page} / {totalPages}
            </span>
            <Button
              aria-label="Trang sau"
              disabled={page === totalPages}
              onClick={() => setPage(page + 1)}
            >
              Sau
            </Button>
            <Button
              aria-label="Trang cuối"
              disabled={page === totalPages}
              onClick={() => setPage(totalPages)}
            >
              Cuối
            </Button>
          </div>
        </nav>
      )}
    </>
  );
}

const chartCopy = {
  "Hình tròn": "Pie",
  "Vành khuyên": "Donut",
  "Cột đứng": "Columns",
  "Cột chồng": "Stacked columns",
  "Biểu đồ kết quả": "Result chart",
  "Thanh ngang": "Horizontal bars",
  "Thanh nhóm": "Grouped bars",
  "Tỷ trọng": "Share of total",
  "Giá trị": "Value",
  "Bảng dữ liệu": "Data table",
  "Xếp hạng": "Ranked by value",
  "Thứ tự truy vấn": "Query order",
  "Chỉ số chính": "Primary measure",
  "Chỉ số cùng đơn vị": "Measures with the same unit",
  "Cột phân tích": "Group or time field",
  "Biểu đồ tỷ trọng cần tối đa sáu nhóm và dữ liệu đầy đủ.":
    "Share charts need complete data with no more than six groups.",
  "Một số mốc thời gian không hợp lệ. Hãy kiểm tra bảng dữ liệu.":
    "Some timestamps are invalid. Check the data table.",
  "Biểu đồ đang dùng phần kết quả đã tải.":
    "The chart shows the loaded portion of the result.",
  "Chọn một chỉ số": "Select a measure",
  "Hiển thị": "Showing",
  "dòng đã tải": "loaded rows",
  "Phân trang bảng biểu đồ": "Chart table pagination",
  "Thoát toàn màn hình": "Exit fullscreen",
} as const;

function useChartCopy() {
  const { locale, t } = useLocale();
  return (label: string) =>
    locale === "en" && Object.hasOwn(chartCopy, label)
      ? chartCopy[label as keyof typeof chartCopy]
      : t(label);
}

const chartLabels: Record<ChartType, string> = {
  table: "Bảng dữ liệu",
  number: "Giá trị",
  bar: "Thanh ngang",
  "grouped-bar": "Thanh nhóm",
  line: "Đường",
  area: "Diện tích",
  pie: "Hình tròn",
  donut: "Vành khuyên",
  column: "Cột đứng",
  "stacked-bar": "Cột chồng",
};
const cartesianTypes: ChartType[] = [
  "bar",
  "grouped-bar",
  "line",
  "area",
  "pie",
];

function categoryLabel(label: string, width: number) {
  const characters = Array.from(label);
  const available = Math.max(8, Math.floor(width / 7));
  return characters.length <= available
    ? label
    : characters.slice(0, available - 1).join("") + "…";
}

function ChartPlot({
  data,
  allPoints,
  spec,
  result,
  width,
  numberLocale,
  compact,
  timeBucket,
  calendarRange,
  columnLayout,
}: {
  data: ChartPoint[];
  allPoints: ChartPoint[];
  spec: ChartSpec;
  result: QueryResult;
  width: number;
  numberLocale: string;
  compact: boolean;
  timeBucket?: "day";
  calendarRange?: { startInclusive: string; endExclusive: string };
  columnLayout: boolean;
}) {
  const copy = useChartCopy();
  const trend = spec.type === "line" || spec.type === "area";
  const shares = spec.type === "pie" || spec.type === "donut";
  const labelWidth = Math.min(204, Math.max(87, Math.floor(width * 0.31)));
  const axisLabels = new Map(
    allPoints.map((point) => [point.index, point.category]),
  );
  const formatNumber = new Intl.NumberFormat(numberLocale, {
    notation: "compact",
    maximumFractionDigits: 4,
  });
  const formatShare = new Intl.NumberFormat(numberLocale, {
    style: "percent",
    maximumFractionDigits: 1,
  });
  const formatDay = new Intl.DateTimeFormat(numberLocale, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const formatInstant = new Intl.DateTimeFormat(numberLocale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
  const usesClock =
    data.length > 0 &&
    data.every((point) => /^\d{4}-\d{2}-\d{2}[T ]/.test(point.category));
  const oneDay =
    usesClock && data[data.length - 1].time! - data[0].time! < 86_400_000;
  const formatClock = new Intl.DateTimeFormat(numberLocale, {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });
  const columns = spec.series.map((series) =>
    result.columns.find((column) => column.name === series.column),
  );
  const renderTooltip = (point?: ChartPoint) =>
    point ? (
      <div className="chart-tooltip bi-chart-tooltip" role="status">
        <strong>
          {trend && point.time !== null
            ? usesClock
              ? formatInstant.format(point.time)
              : formatDay.format(point.time)
            : point.category}
        </strong>
        {spec.series.map((series, index) => (
          <div key={series.column}>
            <span className="bi-chart-tooltip-label">
              <i
                style={{
                  background: shares ? colors[point.index] : colors[index],
                }}
              />
              {series.label}
            </span>
            <strong>
              {formatValue(point.original[index], columns[index], numberLocale)}
              {columns[index]?.unit && ` ${columns[index]?.unit}`}
            </strong>
          </div>
        ))}
      </div>
    ) : null;
  const scale = chartNumberScale(allPoints);
  const total = shares
    ? data.reduce((sum, point) => sum + (point.series[0] ?? 0), 0)
    : 0;
  const measureValue = (index: number) => (point: ChartPoint) =>
    point.series[index];

  let plot: ReactNode;
  if (shares) {
    plot = (
      <PieChart accessibilityLayer>
        <Pie
          data={data}
          dataKey={measureValue(0)}
          nameKey="category"
          innerRadius={spec.type === "donut" ? "62%" : 0}
          outerRadius="87%"
          paddingAngle={2}
          stroke="#fff"
          strokeWidth={2}
          isAnimationActive={false}
        >
          {data.map((point) => (
            <Cell key={point.index} fill={colors[point.index]} />
          ))}
          {spec.type === "donut" && (
            <Label
              position="center"
              value={formatNumber.format(total)}
              fill="#132f61"
              fontSize={22}
              fontWeight={700}
            />
          )}
        </Pie>
        <Tooltip
          content={({ active, payload }) =>
            active ? renderTooltip(payload?.[0]?.payload) : null
          }
        />
      </PieChart>
    );
  } else if (trend) {
    const TrendChart = spec.type === "line" ? LineChart : AreaChart;
    const oneDayMs = 86_400_000;
    const calendarStart =
      calendarRange && Date.parse(calendarRange.startInclusive);
    const calendarEnd =
      calendarRange && Date.parse(calendarRange.endExclusive) - oneDayMs;
    const hasCalendarRange =
      calendarStart !== undefined &&
      calendarEnd !== undefined &&
      Number.isFinite(calendarStart) &&
      Number.isFinite(calendarEnd) &&
      calendarStart < calendarEnd &&
      calendarEnd - calendarStart <= 30 * oneDayMs;
    const tickStep = (width < 450 ? 9 : 6) * oneDayMs;
    const calendarTicks = hasCalendarRange
      ? Array.from(
          { length: Math.floor((calendarEnd - calendarStart) / tickStep) + 1 },
          (_, index) => calendarStart + index * tickStep,
        )
      : undefined;
    const singleInstant =
      data.length === 1
        ? [data[0].time! - 43_200_000, data[0].time! + 43_200_000]
        : undefined;
    plot = (
      <TrendChart
        accessibilityLayer
        data={timeBucket === "day" ? breakDailyGaps(data) : data}
        margin={{ left: 4, right: 20, top: 18, bottom: 8 }}
      >
        <CartesianGrid vertical={false} stroke="#e4ecf8" />
        <XAxis
          type="number"
          dataKey="time"
          scale="time"
          domain={
            hasCalendarRange
              ? [calendarStart, calendarEnd]
              : (singleInstant ?? ["dataMin", "dataMax"])
          }
          ticks={calendarTicks ?? (singleInstant ? [data[0].time!] : undefined)}
          tickCount={width < 450 ? 4 : 7}
          tickFormatter={(value: number) =>
            (oneDay ? formatClock : formatDay).format(value)
          }
          tick={{ fill: "#526787", fontSize: 11 }}
          tickLine={false}
          axisLine={{ stroke: "#cbdaf0" }}
          tickMargin={12}
        />
        <YAxis
          width={57}
          domain={scale.domain}
          ticks={scale.ticks}
          tickFormatter={formatNumber.format}
          tick={{ fill: "#526787", fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <ReferenceLine y={0} stroke="#a7bbd9" />
        <Tooltip
          cursor={{ stroke: "#91aee2", strokeDasharray: "4 4" }}
          content={({ active, payload }) =>
            active ? renderTooltip(payload?.[0]?.payload) : null
          }
        />
        {spec.series.map((series, index) => {
          const values = {
            name: series.label,
            dataKey: measureValue(index),
            stroke: colors[index],
            strokeWidth: 2.75,
            dot:
              timeBucket === "day" || singleInstant
                ? {
                    r: 4,
                    fill: colors[index],
                    stroke: "#fff",
                    strokeWidth: 1.25,
                  }
                : false,
            activeDot: { r: 5, stroke: "#fff", strokeWidth: 2 },
            connectNulls: false,
            isAnimationActive: false,
          };
          return spec.type === "line" ? (
            <Line key={series.column} {...values} />
          ) : (
            <Area
              key={series.column}
              {...values}
              fill={colors[index]}
              fillOpacity={0.12}
            />
          );
        })}
      </TrendChart>
    );
  } else if (
    spec.type === "column" ||
    spec.type === "stacked-bar" ||
    columnLayout
  ) {
    const stacked = spec.type === "stacked-bar";
    plot = (
      <BarChart
        accessibilityLayer
        data={data}
        stackOffset="sign"
        margin={{ top: 12, right: 12, left: 0, bottom: 6 }}
      >
        <CartesianGrid vertical={false} stroke="#dce7f6" />
        <XAxis
          dataKey="category"
          minTickGap={18}
          tick={{ fill: "#526787", fontSize: 11 }}
          tickLine={false}
        />
        <YAxis
          tickFormatter={formatNumber.format}
          tick={{ fill: "#526787", fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <ReferenceLine y={0} stroke="#9bb0ce" />
        <Tooltip
          cursor={{ fill: "#eaf1ff" }}
          content={({ active, payload }) =>
            active ? renderTooltip(payload?.[0]?.payload) : null
          }
        />
        {spec.series.map((series, index) => (
          <Bar
            key={series.column}
            dataKey={measureValue(index)}
            name={series.label}
            stackId={stacked ? "part" : undefined}
            fill={colors[index]}
            radius={stacked ? 0 : [3, 3, 0, 0]}
            maxBarSize={stacked ? 52 : 32}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    );
  } else {
    const valueLabels = spec.series.length === 1 && scale.domain[0] >= 0;
    plot = (
      <BarChart
        accessibilityLayer
        layout="vertical"
        data={data}
        margin={{ left: 2, right: valueLabels ? 48 : 14, top: 8, bottom: 4 }}
        barCategoryGap={spec.series.length > 1 ? "24%" : "37%"}
        barGap={3}
      >
        <CartesianGrid horizontal={false} stroke="#e4ecf8" />
        <XAxis
          type="number"
          domain={scale.domain}
          ticks={scale.ticks}
          tickFormatter={formatNumber.format}
          tick={{ fill: "#526787", fontSize: 11 }}
          tickLine={false}
          axisLine={{ stroke: "#cbdaf0" }}
        />
        <YAxis
          width={labelWidth}
          type="category"
          dataKey="index"
          tickMargin={10}
          interval={0}
          axisLine={false}
          tickLine={false}
          tick={({ x, y, payload }) => {
            const name = axisLabels.get(payload.value) ?? String(payload.value);
            return (
              <text
                x={x}
                y={y}
                dy=".34em"
                textAnchor="end"
                fill="#344d75"
                fontSize={11}
              >
                <title>{name}</title>
                {categoryLabel(name, labelWidth - 14)}
              </text>
            );
          }}
        />
        <ReferenceLine x={0} stroke="#9bb0ce" />
        <Tooltip
          cursor={{ fill: "#eaf1ff" }}
          content={({ active, payload }) =>
            active ? renderTooltip(payload?.[0]?.payload) : null
          }
        />
        {spec.series.map((series, index) => (
          <Bar
            key={series.column}
            name={series.label}
            dataKey={measureValue(index)}
            fill={colors[index]}
            radius={3}
            maxBarSize={spec.series.length > 1 ? 18 : 28}
            isAnimationActive={false}
          >
            {valueLabels && (
              <LabelList
                dataKey={measureValue(index)}
                position="right"
                offset={7}
                fill="#203858"
                fontSize={11}
                fontWeight={600}
                formatter={(value: unknown) =>
                  typeof value === "number" ? formatNumber.format(value) : ""
                }
              />
            )}
          </Bar>
        ))}
      </BarChart>
    );
  }

  const height = shares
    ? 244
    : trend
      ? compact
        ? 260
        : 330
      : Math.max(124, data.length * (spec.series.length > 1 ? 56 : 35) + 47);
  return (
    <div className={shares ? "bi-chart-share-layout" : undefined}>
      <div
        className="chart-area chart-canvas bi-chart-canvas"
        style={{ height }}
      >
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          {plot}
        </ResponsiveContainer>
      </div>
      {shares && (
        <dl className="bi-chart-shares" aria-label={copy(chartLabels.pie)}>
          {data.map((point) => (
            <div key={point.index}>
              <dt>
                <i style={{ background: colors[point.index] }} />
                {point.category}
              </dt>
              <dd>
                <strong>
                  {formatShare.format((point.series[0] ?? 0) / total)}
                </strong>
                <span>
                  {formatValue(point.original[0], columns[0], numberLocale)}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

export function Visualization({
  spec: input,
  result,
  compact = false,
  timeBucket,
  calendarRange,
  allowShares = true,
  showRankControl = true,
  columnLayout = false,
  hideModes = false,
}: {
  spec: unknown;
  result: QueryResult;
  compact?: boolean;
  timeBucket?: "day";
  calendarRange?: { startInclusive: string; endExclusive: string };
  allowShares?: boolean;
  showRankControl?: boolean;
  columnLayout?: boolean;
  hideModes?: boolean;
}) {
  const copy = useChartCopy();
  const numberLocale = navigator.language || "vi-VN";
  const inspectorId = useId();
  const previewId = useId();
  const inferred = suggestChart(result);
  const original =
    input == null ? { spec: inferred } : validateChart(input, result);
  const [selection, setSelection] = useState<ChartSpec>(() => {
    if (scalarColumn(result)) return inferred;
    if (original.spec.type !== "table" || inferred.type === "table")
      return original.spec;
    return result.columns.some((column) => column.semanticRole === "METRIC")
      ? inferred
      : { ...original.spec, x: inferred.x, series: inferred.series };
  });
  const [width, setWidth] = useState(720);
  const [page, setPage] = useState(0);
  const [ranked, setRanked] = useState(true);
  const [showPreview, setShowPreview] = useState(false);
  const [showInspector, setShowInspector] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [notice, setNotice] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || !("ResizeObserver" in window)) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0)
        setWidth(Math.round(entry.contentRect.width));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    function onFullscreenChange() {
      setFullscreen(document.fullscreenElement === ref.current);
    }
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () =>
      document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  const validated = validateChart(selection, result);
  const spec = validated.spec;
  const isBar = ["bar", "grouped-bar", "column", "stacked-bar"].includes(
    spec.type,
  );
  const isPlot = spec.type !== "table" && spec.type !== "number";
  const isTime = spec.type === "line" || spec.type === "area";
  const isScalar = spec.type === "number" || Boolean(scalarColumn(result));
  const x = result.columns.find((column) => column.name === selection.x);
  const selectedMeasure = result.columns.find(
    (column) => column.name === selection.series[0]?.column,
  );
  const selectedUnit = selectedMeasure?.unit?.trim() ?? "";
  const measures = result.columns.filter(
    (column) =>
      numericTypes.includes(column.dataType) && column.name !== selection.x,
  );
  const axes = result.columns.filter(
    (column) => column.name !== selectedMeasure?.name,
  );
  const matchingMeasures = measures.filter(
    (column) =>
      selectedUnit &&
      column.unit?.trim() === selectedUnit &&
      column.name !== selectedMeasure?.name,
  );
  const available = cartesianTypes.filter(
    (type) =>
      (type !== "pie" || allowShares) &&
      (type !== "grouped-bar" || selection.series.length > 1) &&
      (type !== "bar" || selection.series.length <= 1) &&
      validateChart({ ...selection, type }, result).spec.type === type,
  );
  const points = chartPoints(result, spec, plotRows(result, spec));
  const useRanking =
    isBar &&
    ranked &&
    spec.type !== "stacked-bar" &&
    x?.semanticRole !== "TIME" &&
    !["DATE", "TIMESTAMP"].includes(x?.dataType ?? "");
  const allPoints = useRanking ? rankChartPoints(points) : points;
  const pageSize = width < 420 ? 6 : compact ? 8 : 12;
  const lastPage = Math.max(0, Math.ceil(points.length / pageSize) - 1);
  const visiblePage = isBar ? Math.min(page, lastPage) : 0;
  const start = visiblePage * pageSize;
  const data = isBar ? allPoints.slice(start, start + pageSize) : allPoints;
  const chooseType = (type: ChartType) => {
    setPage(0);
    setSelection({ ...selection, type });
  };
  const chooseFields = (field: string, names: string[]) => {
    const series = names.map((name) => {
      const column = result.columns.find((item) => item.name === name)!;
      return { column: name, label: column.label || column.name };
    });
    const chosen = { ...selection, x: field, series };
    const candidates: ChartType[] = [
      "line",
      series.length > 1 ? "grouped-bar" : "bar",
    ];
    const type =
      !validated.reason &&
      selection.type !== "table" &&
      validateChart(chosen, result).spec.type === selection.type &&
      !(selection.type === "bar" && series.length > 1) &&
      !(selection.type === "grouped-bar" && series.length === 1)
        ? selection.type
        : (candidates.find(
            (kind) =>
              validateChart({ ...chosen, type: kind }, result).spec.type ===
              kind,
          ) ?? "table");
    setPage(0);
    setSelection({ ...chosen, type });
  };
  const exportSvg = () => {
    const chart = ref.current?.querySelector(".chart-area .recharts-surface");
    if (!(chart instanceof SVGSVGElement)) {
      setNotice("Chưa có biểu đồ để tải.");
      return;
    }
    const svg = chart.cloneNode(true) as SVGSVGElement;
    svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    svg.setAttribute("font-family", "sans-serif");
    const label = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "title",
    );
    label.textContent = spec.title;
    svg.prepend(label);
    downloadText(
      "chart.svg",
      new XMLSerializer().serializeToString(svg),
      "image/svg+xml",
    );
  };
  const toggleFullscreen = async () => {
    try {
      if (fullscreen) await document.exitFullscreen();
      else if (ref.current?.requestFullscreen)
        await ref.current.requestFullscreen();
      else setNotice("Trình duyệt không cho phép chế độ toàn màn hình.");
    } catch {
      setNotice("Trình duyệt không cho phép chế độ toàn màn hình.");
    }
  };

  return (
    <div
      ref={ref}
      className={`visualization bi-chart ${compact ? "compact" : ""}`}
    >
      {!compact && (
        <header className="bi-chart-header">
          <div className="bi-chart-heading">
            <span className="bi-chart-icon">
              <BarChart3 size={20} aria-hidden="true" />
            </span>
            <div>
              <h3>
                {copy(
                  original.spec.type === "table" && spec.type !== "table"
                    ? spec.title
                    : original.spec.title || "Biểu đồ kết quả",
                )}
              </h3>
              {x && spec.type !== "table" && (
                <p>
                  {selectedMeasure?.label || selectedMeasure?.name} ·{" "}
                  {x.label || x.name}
                </p>
              )}
            </div>
          </div>
          {selectedUnit && spec.type !== "table" && (
            <span className="bi-chart-unit">{selectedUnit}</span>
          )}
        </header>
      )}
      {!hideModes &&
        !isScalar &&
        (available.length > 0 ||
          (!compact && axes.length > 0 && measures.length > 0)) && (
          <div className="bi-chart-toolbar">
            <div
              className="bi-chart-switcher"
              role="group"
              aria-label={copy("Loại hiển thị")}
            >
              {available.map((type) => (
                <Button
                  key={type}
                  aria-pressed={spec.type === type}
                  onClick={() => chooseType(type)}
                >
                  {copy(chartLabels[type])}
                </Button>
              ))}
              <Button
                aria-pressed={spec.type === "table"}
                onClick={() => chooseType("table")}
              >
                {copy(chartLabels.table)}
              </Button>
            </div>
            {!compact && axes.length > 0 && measures.length > 0 && (
              <Button
                className="bi-chart-settings-button"
                aria-expanded={showInspector}
                aria-controls={inspectorId}
                onClick={() => setShowInspector(!showInspector)}
              >
                <SlidersHorizontal size={16} aria-hidden="true" />{" "}
                {copy("Thiết lập biểu đồ")}
              </Button>
            )}
          </div>
        )}
      {!compact && (
        <div
          className="bi-chart-settings"
          id={inspectorId}
          hidden={!showInspector}
        >
          <Field label={copy("Cột phân tích")}>
            <select
              value={selection.x ?? ""}
              onChange={(event) =>
                chooseFields(
                  event.target.value,
                  selection.series
                    .filter((series) => series.column !== event.target.value)
                    .map((series) => series.column),
                )
              }
            >
              <option value="">{copy("Chọn trục phân tích")}</option>
              {axes.map((column) => (
                <option key={column.name} value={column.name}>
                  {column.label || column.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={copy("Chỉ số chính")}>
            <select
              value={selectedMeasure?.name ?? ""}
              onChange={(event) =>
                chooseFields(
                  selection.x ?? "",
                  event.target.value ? [event.target.value] : [],
                )
              }
            >
              <option value="">{copy("Chọn một chỉ số")}</option>
              {measures.map((column) => (
                <option key={column.name} value={column.name}>
                  {column.label || column.name}
                  {column.unit ? ` (${column.unit})` : ""}
                </option>
              ))}
            </select>
          </Field>
          {matchingMeasures.length > 0 && (
            <fieldset className="bi-chart-series">
              <legend>{copy("Chỉ số cùng đơn vị")}</legend>
              {matchingMeasures.map((column) => {
                const selected = selection.series.some(
                  (series) => series.column === column.name,
                );
                return (
                  <label key={column.name} className="series-option">
                    <input
                      type="checkbox"
                      checked={selected}
                      disabled={!selected && selection.series.length >= 4}
                      onChange={(event) => {
                        const remaining = selection.series
                          .filter((series) => series.column !== column.name)
                          .map((series) => series.column);
                        chooseFields(
                          selection.x ?? "",
                          event.target.checked
                            ? [...remaining, column.name]
                            : remaining,
                        );
                      }}
                    />
                    <span>{column.label || column.name}</span>
                  </label>
                );
              })}
            </fieldset>
          )}
        </div>
      )}
      {notice && <Notice tone="warning">{copy(notice)}</Notice>}
      {spec.type === "table" && (validated.reason || original.reason) && (
        <Notice tone="warning">
          {copy(validated.reason ?? original.reason ?? "")}
        </Notice>
      )}
      {spec.type === "table" ? (
        <SnapshotTable result={result} />
      ) : spec.type === "number" ? (
        <div className="bi-kpi-grid">
          {spec.series.map((series) => {
            const column = result.columns.find(
              (item) => item.name === series.column,
            );
            const value = result.rows[0]?.[series.column];
            return (
              <div className="number-chart bi-chart-kpi" key={series.column}>
                <div>
                  <small>{series.label}</small>
                  <strong>{formatValue(value, column, numberLocale)}</strong>
                  {column?.unit && (
                    <span className="bi-chart-unit">{column.unit}</span>
                  )}
                </div>
                <CopyButton
                  text={String(value ?? "NULL")}
                  label={copy("Sao chép giá trị gốc")}
                />
              </div>
            );
          })}
        </div>
      ) : data.length > 0 ? (
        <figure
          className={`bi-chart-figure ${isTime ? "bi-chart-figure--trend" : ""}`}
          aria-label={copy(spec.title)}
        >
          <div className="bi-chart-meta">
            {spec.type !== "pie" && (
              <ul className="bi-chart-series-legend">
                {spec.series.map((series, index) => (
                  <li key={series.column}>
                    <i style={{ background: colors[index] }} />
                    {series.label}
                    {compact && spec.series.length === 1 && selectedUnit && (
                      <span className="bi-chart-series-unit">
                        {selectedUnit}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {compact && spec.series.length > 1 && selectedUnit && (
              <span className="bi-chart-unit">{selectedUnit}</span>
            )}
            {showRankControl &&
              isBar &&
              points.length > 1 &&
              x?.semanticRole !== "TIME" &&
              !["DATE", "TIMESTAMP"].includes(x?.dataType ?? "") && (
                <Button
                  className="bi-chart-order"
                  aria-pressed={ranked}
                  onClick={() => {
                    setRanked(!ranked);
                    setPage(0);
                  }}
                >
                  {copy(ranked ? "Xếp hạng" : "Thứ tự truy vấn")}
                </Button>
              )}
          </div>
          <ChartPlot
            data={data}
            allPoints={allPoints}
            spec={spec}
            result={result}
            width={width}
            compact={compact}
            timeBucket={timeBucket}
            calendarRange={calendarRange}
            columnLayout={columnLayout}
            numberLocale={numberLocale}
          />
          <figcaption className="bi-chart-footer">
            <p role="status">
              {copy("Dòng trên biểu đồ")}{" "}
              <strong>
                {start + 1}–{start + data.length}
              </strong>{" "}
              / {result.returnedRowCount.toLocaleString(numberLocale)}
              {(result.truncated ||
                points.length < result.returnedRowCount) && (
                <> · {copy("Biểu đồ đang dùng phần kết quả đã tải.")}</>
              )}
            </p>
            {isBar && lastPage > 0 && (
              <div
                className="bi-chart-pages"
                role="group"
                aria-label={copy("Phạm vi biểu đồ")}
              >
                <Button
                  title={copy("Nhóm trước")}
                  aria-label={copy("Nhóm trước")}
                  disabled={visiblePage === 0}
                  onClick={() => setPage(visiblePage - 1)}
                >
                  <ArrowLeft size={16} />
                </Button>
                <span>
                  {visiblePage + 1} / {lastPage + 1}
                </span>
                <Button
                  title={copy("Nhóm sau")}
                  aria-label={copy("Nhóm sau")}
                  disabled={visiblePage === lastPage}
                  onClick={() => setPage(visiblePage + 1)}
                >
                  <ArrowRight size={16} />
                </Button>
              </div>
            )}
          </figcaption>
        </figure>
      ) : (
        <Empty />
      )}
      {!compact && isPlot && (
        <div className="bi-chart-actions">
          <Button
            aria-expanded={showPreview}
            aria-controls={previewId}
            onClick={() => setShowPreview(!showPreview)}
          >
            <Table2 size={16} aria-hidden="true" />{" "}
            {copy(showPreview ? "Ẩn bảng xem trước" : "Xem dữ liệu biểu đồ")}
          </Button>
          <div className="bi-chart-action-group">
            <Button onClick={exportSvg}>
              <Download size={16} aria-hidden="true" />
              {copy("Tải biểu đồ SVG")}
            </Button>
            <Button onClick={() => void toggleFullscreen()}>
              <Maximize2 size={16} aria-hidden="true" />
              {copy(fullscreen ? "Thoát toàn màn hình" : "Toàn màn hình")}
            </Button>
          </div>
        </div>
      )}
      {!compact && (
        <div id={previewId} hidden={!showPreview || !isPlot}>
          {showPreview && isPlot && <SnapshotTable result={result} />}
        </div>
      )}
    </div>
  );
}
