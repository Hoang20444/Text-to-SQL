import { useEffect, useId, useRef, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChartSchema,
  type ChartSpec,
  type ChartType,
  type QueryResult,
} from "../api/schema";
import { downloadText, formatValue } from "../lib/format";
import { useLocale } from "../app/providers";
import { Button, Empty, Notice, Field, CopyButton } from "./ui";
import { ResultTable } from "./ResultTable";
import { chartPoints, type ChartPoint } from "../lib/chartPoints";
import {
  BarChart3,
  Download,
  Maximize2,
  SlidersHorizontal,
} from "lucide-react";
const colors = ["#1673ff", "#00846a", "#c26b00", "#7356d8", "#b83f68"];
export function validateChart(
  spec: unknown,
  result: QueryResult,
): { spec: ChartSpec; reason?: string } {
  const fallback = (reason: string) => ({
    spec: { type: "table" as const, title: "Bảng kết quả", series: [] },
    reason,
  });
  const p = ChartSchema.safeParse(spec);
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
    (chart.series.length !== 1 || result.returnedRowCount !== 1)
  )
    return fallback("Biểu đồ số cần đúng một giá trị.");
  if (
    chart.type !== "number" &&
    (!chart.x || !columns.some((c) => c.name === chart.x))
  )
    return fallback("Thiếu cột trục X hợp lệ.");
  if (
    chart.type === "pie" &&
    (chart.series.length !== 1 ||
      result.rows.some((row) => Number(row[chart.series[0].column]) < 0))
  )
    return fallback("Biểu đồ tròn cần một chuỗi số không âm.");
  if (
    chart.type === "pie" &&
    !result.rows.some((row) => Number(row[chart.series[0].column]) > 0)
  )
    return fallback("Biểu đồ tròn cần ít nhất một giá trị lớn hơn 0.");
  if (chart.type === "pie" && result.rows.length > 40)
    return fallback(
      "Biểu đồ tròn hỗ trợ tối đa 40 nhóm. Hãy dùng biểu đồ cột.",
    );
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
  return validateChart(candidate, result).spec;
}
export function plotRows(result: QueryResult, spec: ChartSpec) {
  const rows = [...result.rows];
  if (!["line", "area"].includes(spec.type) || !spec.x) return rows;
  const values = rows.map((row) => {
    const value = row[spec.x!];
    return typeof value === "string" &&
      /^\d{4}-\d{2}-\d{2}(?:$|T| )/.test(value)
      ? Date.parse(value)
      : NaN;
  });
  // Only canonical dates/instants have a reliable chronology. Preserve source order otherwise.
  if (values.some((value) => !Number.isFinite(value))) return rows;
  return rows
    .map((row, index) => ({ row, instant: values[index] }))
    .sort((a, b) => a.instant - b.instant)
    .map(({ row }) => row);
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

export function Visualization({
  spec: input,
  result,
  compact = false,
}: {
  spec: unknown;
  result: QueryResult;
  compact?: boolean;
}) {
  const { t } = useLocale();
  const numberLocale = navigator.language || "vi-VN";
  const gradientId = useId();
  const original = validateChart(input, result);
  const inferred = suggestChart(result);
  const initial = scalarColumn(result)
    ? inferred
    : input == null
      ? inferred
      : original.spec;
  const [selection, setSelection] = useState<ChartSpec>(() =>
    initial.type !== "table" || inferred.type === "table"
      ? initial
      : compact ||
          !result.columns.some((column) => column.semanticRole === "METRIC")
        ? { ...initial, x: inferred.x, series: inferred.series }
        : inferred,
  );
  const [fullscreenError, setFullscreenError] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const [page, setPage] = useState(0);
  const [narrow, setNarrow] = useState(
    () => window.matchMedia("(max-width: 640px)").matches,
  );
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 640px)");
    const resize = (event: MediaQueryListEvent) => {
      setNarrow(event.matches);
      setPage(0);
    };
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);
  const validated = validateChart(selection, result);
  const spec = validated.spec;
  const numeric = result.columns.filter((column) =>
    numericTypes.includes(column.dataType),
  );
  const axes = result.columns.filter(
    (column) =>
      !selection.series.some((series) => series.column === column.name),
  );
  const selectedUnit =
    result.columns.find((column) => column.name === selection.series[0]?.column)
      ?.unit || "";
  const options: ChartType[] = [
    "number",
    "bar",
    "grouped-bar",
    "line",
    "area",
    "pie",
    "table",
  ];
  const labels: Record<ChartType, string> = {
    table: "Bảng",
    number: "Số",
    bar: "Cột",
    "grouped-bar": "Cột nhóm",
    line: "Đường",
    area: "Diện tích",
    pie: "Tròn",
  };
  const available = options.filter(
    (type) =>
      type === "table" ||
      ((type !== "grouped-bar" || selection.series.length > 1) &&
        validateChart({ ...selection, type }, result).spec.type === type),
  );
  const trend = spec.type === "line" || spec.type === "area";
  const categoryPageSize = narrow ? 8 : compact ? 14 : 24;
  const allPoints = chartPoints(result, spec, plotRows(result, spec));
  const temporal =
    trend &&
    allPoints.length > 0 &&
    allPoints.every((point) => point.time !== null);
  const paginated = spec.type === "bar" || spec.type === "grouped-bar";
  // Keep the same baseline and scale when paging through groups.
  let barMin = 0;
  let barMax = 0;
  if (paginated) {
    for (const point of allPoints) {
      for (const value of point.series) {
        if (value !== null && Number.isFinite(value)) {
          barMin = Math.min(barMin, value);
          barMax = Math.max(barMax, value);
        }
      }
    }
  }
  const lastPage = Math.max(
    0,
    Math.ceil(allPoints.length / categoryPageSize) - 1,
  );
  const currentPage = paginated ? Math.min(page, lastPage) : 0;
  const start = currentPage * categoryPageSize;
  const data = paginated
    ? allPoints.slice(start, start + categoryPageSize)
    : allPoints;
  const toggleSeries = (name: string, checked: boolean) => {
    setPage(0);
    const column = result.columns.find((column) => column.name === name)!;
    const series = checked
      ? [...selection.series, { column: name, label: column.label || name }]
      : selection.series.filter((series) => series.column !== name);
    const type =
      series.length > 1 && ["bar", "pie", "number"].includes(selection.type)
        ? "grouped-bar"
        : series.length === 1 && selection.type === "grouped-bar"
          ? "bar"
          : selection.type;
    setSelection({ ...selection, series, type });
  };
  const dateFormat = new Intl.DateTimeFormat(numberLocale, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  const axisLabel = (value: string | number) => {
    if (temporal && typeof value === "number") return dateFormat.format(value);
    const label = allPoints[Number(value)]?.category ?? String(value);
    return label.length > 18
      ? `${Array.from(label).slice(0, 17).join("")}…`
      : label;
  };
  const yLabel = (value: number) =>
    value.toLocaleString(numberLocale, {
      notation: "compact",
      maximumFractionDigits: 2,
    });
  const tooltipValue = (point: ChartPoint | undefined, index: number) => {
    const column = result.columns.find(
      (item) => item.name === spec.series[index]?.column,
    );
    return formatValue(point?.original[index], column, numberLocale);
  };
  const renderTooltip = (
    active: boolean | undefined,
    point: ChartPoint | undefined,
  ) =>
    active && point ? (
      <div className="chart-tooltip">
        <strong>{point.category}</strong>
        {spec.series.map((series, index) => (
          <div key={series.column}>
            <span>{series.label}</span>
            <strong>{tooltipValue(point, index)}</strong>
          </div>
        ))}
      </div>
    ) : null;
  const exportSvg = () => {
    const chart = ref.current?.querySelector(".chart-area .recharts-surface");
    if (!(chart instanceof SVGSVGElement)) {
      setFullscreenError(t("Chưa có biểu đồ để tải."));
      return;
    }
    const svg = chart.cloneNode(true) as SVGSVGElement;
    svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    downloadText(
      "chart.svg",
      new XMLSerializer().serializeToString(svg),
      "image/svg+xml",
    );
  };
  return (
    <div
      ref={ref}
      className={`visualization ${compact ? "compact" : ""} ${scalarColumn(result) ? "scalar-visualization" : ""}`}
    >
      <div className="chart-layout">
        <section className="chart-main">
          {(!compact || spec.type !== "number") && (
            <div className="chart-header">
              {!compact && (
                <h3>
                  <BarChart3 size={19} />
                  {t(spec.title)}
                </h3>
              )}
              {spec.type !== "number" && (
                <Button
                  title={t("Toàn màn hình")}
                  onClick={() =>
                    void ref.current
                      ?.requestFullscreen?.()
                      .catch(() =>
                        setFullscreenError(
                          t("Trình duyệt không cho phép chế độ toàn màn hình."),
                        ),
                      )
                  }
                >
                  <Maximize2 size={16} />
                  <span>{t("Toàn màn hình")}</span>
                </Button>
              )}
            </div>
          )}
          {available.length > 1 && (
            <div className="chart-switcher" aria-label={t("Loại hiển thị")}>
              {available.map((type) => (
                <Button
                  key={type}
                  variant={spec.type === type ? "primary" : "secondary"}
                  aria-pressed={spec.type === type}
                  onClick={() => {
                    setPage(0);
                    setSelection({ ...selection, type });
                  }}
                >
                  {t(labels[type])}
                </Button>
              ))}
            </div>
          )}
          {(validated.reason || original.reason) && (
            <Notice tone="warning">
              {t(validated.reason ?? original.reason ?? "")}
            </Notice>
          )}
          {fullscreenError && <Notice>{fullscreenError}</Notice>}
          {spec.type === "table" ? (
            <SnapshotTable result={result} />
          ) : spec.type === "number" ? (
            <div className="number-chart">
              <small>{spec.series[0].label}</small>
              <strong>
                {formatValue(
                  result.rows[0]?.[spec.series[0].column],
                  result.columns.find(
                    (column) => column.name === spec.series[0].column,
                  ),
                  numberLocale,
                )}
              </strong>
              <span>
                {result.columns.find(
                  (column) => column.name === spec.series[0].column,
                )?.unit || t("Giá trị trả về từ warehouse")}
              </span>
              <CopyButton
                text={String(result.rows[0]?.[spec.series[0].column] ?? "NULL")}
                label={t("Sao chép giá trị gốc")}
              />
            </div>
          ) : data.length ? (
            <>
              <div
                className="chart-area chart-canvas"
                aria-label={t(spec.title)}
              >
                <ResponsiveContainer width="100%" height="100%">
                  {spec.type === "pie" ? (
                    <PieChart>
                      <Pie
                        data={data}
                        dataKey={(point: ChartPoint) => point.series[0]}
                        nameKey="category"
                        outerRadius="75%"
                        paddingAngle={2}
                        isAnimationActive={false}
                      >
                        {data.map((_, index) => (
                          <Cell
                            key={index}
                            fill={colors[index % colors.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        content={({ active, payload }) =>
                          renderTooltip(active, payload?.[0]?.payload)
                        }
                        cursor={{ fill: "#dbeafe", fillOpacity: 0.35 }}
                      />
                      {data.length <= 12 && (
                        <Legend
                          wrapperStyle={{ paddingTop: 12, fontSize: 12 }}
                        />
                      )}
                    </PieChart>
                  ) : spec.type === "line" ? (
                    <LineChart
                      data={data}
                      margin={{ top: 20, right: 20, left: 10, bottom: 15 }}
                    >
                      <CartesianGrid stroke="#e5edf8" strokeDasharray="3 3" />
                      <XAxis
                        dataKey={temporal ? "time" : "index"}
                        type={temporal ? "number" : "category"}
                        domain={temporal ? ["dataMin", "dataMax"] : undefined}
                        scale={temporal ? "time" : "auto"}
                        tickFormatter={axisLabel}
                        tickMargin={10}
                        stroke="#8191ac"
                        tick={{ fontSize: 11 }}
                        minTickGap={20}
                      />
                      <YAxis
                        stroke="#8191ac"
                        tick={{ fontSize: 11 }}
                        tickFormatter={yLabel}
                      />
                      <Tooltip
                        content={({ active, payload }) =>
                          renderTooltip(active, payload?.[0]?.payload)
                        }
                        cursor={{ fill: "#dbeafe", fillOpacity: 0.35 }}
                      />
                      <Legend wrapperStyle={{ paddingTop: 12, fontSize: 12 }} />
                      {spec.series.map((series, index) => (
                        <Line
                          key={series.column}
                          type="linear"
                          dataKey={(point: ChartPoint) => point.series[index]}
                          name={series.label}
                          stroke={colors[index % colors.length]}
                          strokeWidth={2.5}
                          dot={data.length < 30}
                          connectNulls={false}
                          isAnimationActive={false}
                        />
                      ))}
                    </LineChart>
                  ) : spec.type === "area" ? (
                    <AreaChart
                      data={data}
                      margin={{ top: 20, right: 20, left: 10, bottom: 15 }}
                    >
                      <CartesianGrid stroke="#e5edf8" strokeDasharray="3 3" />
                      <XAxis
                        dataKey={temporal ? "time" : "index"}
                        type={temporal ? "number" : "category"}
                        domain={temporal ? ["dataMin", "dataMax"] : undefined}
                        scale={temporal ? "time" : "auto"}
                        tickFormatter={axisLabel}
                        tickMargin={10}
                        tick={{ fontSize: 11 }}
                        minTickGap={20}
                      />
                      <YAxis tick={{ fontSize: 11 }} tickFormatter={yLabel} />
                      <Tooltip
                        content={({ active, payload }) =>
                          renderTooltip(active, payload?.[0]?.payload)
                        }
                        cursor={{ fill: "#dbeafe", fillOpacity: 0.35 }}
                      />
                      <Legend wrapperStyle={{ paddingTop: 12, fontSize: 12 }} />
                      {spec.series.map((series, index) => (
                        <Area
                          key={series.column}
                          type="linear"
                          dataKey={(point: ChartPoint) => point.series[index]}
                          name={series.label}
                          stroke={colors[index % colors.length]}
                          fill={colors[index % colors.length]}
                          fillOpacity={0.14}
                          isAnimationActive={false}
                        />
                      ))}
                    </AreaChart>
                  ) : (
                    <BarChart
                      accessibilityLayer
                      data={data}
                      barCategoryGap="24%"
                      margin={{ top: 20, right: 20, left: 10, bottom: 15 }}
                    >
                      <CartesianGrid vertical={false} stroke="#e5edf8" />
                      <XAxis
                        dataKey={temporal ? "time" : "index"}
                        type={temporal ? "number" : "category"}
                        domain={temporal ? ["dataMin", "dataMax"] : undefined}
                        scale={temporal ? "time" : "auto"}
                        tickFormatter={axisLabel}
                        tickMargin={10}
                        tick={{ fontSize: 11 }}
                        minTickGap={14}
                        stroke="#8191ac"
                      />
                      <YAxis
                        tick={{ fontSize: 11 }}
                        stroke="#8191ac"
                        tickFormatter={yLabel}
                        domain={[barMin, barMin === barMax ? 1 : barMax]}
                      />
                      <Tooltip
                        content={({ active, payload }) =>
                          renderTooltip(active, payload?.[0]?.payload)
                        }
                        cursor={{ fill: "#dbeafe", fillOpacity: 0.35 }}
                      />
                      <Legend
                        wrapperStyle={{ paddingTop: 12, fontSize: 12 }}
                        content={() => (
                          <ul className="chart-legend">
                            {spec.series.map((series, index) => (
                              <li key={series.column}>
                                <i
                                  style={{
                                    background: colors[index % colors.length],
                                  }}
                                />
                                {series.label}
                              </li>
                            ))}
                          </ul>
                        )}
                      />
                      <defs>
                        {spec.series.map((series, index) => (
                          <linearGradient
                            key={series.column}
                            id={`${gradientId}-${index}`}
                            x1="0%"
                            y1="0%"
                            x2="0%"
                            y2="100%"
                          >
                            <stop
                              offset="0%"
                              stopColor={colors[index % colors.length]}
                            />
                            <stop
                              offset="100%"
                              stopColor={colors[index % colors.length]}
                              stopOpacity="0.62"
                            />
                          </linearGradient>
                        ))}
                      </defs>
                      <ReferenceLine y={0} stroke="#9cb1d0" />
                      {spec.series.map((series, index) => (
                        <Bar
                          key={series.column}
                          dataKey={(point: ChartPoint) => point.series[index]}
                          name={series.label}
                          fill={`url(#${gradientId}-${index})`}
                          radius={[4, 4, 0, 0]}
                          maxBarSize={68}
                          isAnimationActive={false}
                        />
                      ))}
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>
              <div className="chart-footer">
                <p className="chart-caption" role="status">
                  {t("Dòng trên biểu đồ")}{" "}
                  <strong>
                    {start + 1}–{start + data.length}
                  </strong>{" "}
                  / {result.returnedRowCount.toLocaleString(numberLocale)}
                  {result.truncated
                    ? ` · ${t("Kết quả đã được giới hạn")}`
                    : ""}
                </p>
                {paginated && lastPage > 0 && (
                  <div
                    className="inline-actions"
                    role="group"
                    aria-label={t("Phạm vi biểu đồ")}
                  >
                    <Button
                      disabled={currentPage === 0}
                      onClick={() => setPage(currentPage - 1)}
                    >
                      {t("Nhóm trước")}
                    </Button>
                    <Button
                      disabled={currentPage === lastPage}
                      onClick={() => setPage(currentPage + 1)}
                    >
                      {t("Nhóm sau")}
                    </Button>
                  </div>
                )}
              </div>
              {!compact && (
                <div className="chart-preview">
                  <div className="inline-actions">
                    <Button
                      aria-expanded={showPreview}
                      onClick={() => setShowPreview(!showPreview)}
                    >
                      {showPreview
                        ? t("Ẩn bảng xem trước")
                        : t("Xem dữ liệu biểu đồ")}
                    </Button>
                    <Button onClick={exportSvg}>
                      <Download size={16} />
                      {t("Tải biểu đồ SVG")}
                    </Button>
                  </div>
                  {showPreview && <SnapshotTable result={result} />}
                </div>
              )}
            </>
          ) : (
            <Empty />
          )}
        </section>
        {!compact && !scalarColumn(result) && spec.type !== "number" && (
          <aside className="chart-inspector">
            <h3>
              <SlidersHorizontal size={18} />
              {t("Thiết lập biểu đồ")}
            </h3>
            <Field label={t("Cột trục X")}>
              <select
                value={selection.x || ""}
                onChange={(event) => {
                  setPage(0);
                  setSelection({ ...selection, x: event.target.value });
                }}
              >
                <option value="">{t("Chọn trục phân tích")}</option>
                {axes.map((column) => (
                  <option key={column.name} value={column.name}>
                    {column.label || column.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="field series-options">
              <span>{t("Chuỗi dữ liệu")}</span>
              {numeric.map((column, index) => {
                const selected = selection.series.some(
                  (series) => series.column === column.name,
                );
                const compatible = Boolean(
                  column.unit?.trim() &&
                  selectedUnit.trim() &&
                  column.unit.trim() === selectedUnit.trim(),
                );
                return (
                  <label
                    className="series-option"
                    key={column.name}
                    title={
                      !compatible && !selected
                        ? t("Đơn vị khác hoặc chưa được xác định")
                        : ""
                    }
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      disabled={
                        (!selected &&
                          !compatible &&
                          selection.series.length > 0) ||
                        column.name === selection.x
                      }
                      onChange={(event) =>
                        toggleSeries(column.name, event.target.checked)
                      }
                    />
                    <i style={{ background: colors[index % colors.length] }} />
                    <span>
                      {column.label || column.name}
                      <small>
                        {column.dataType}
                        {column.unit ? ` · ${column.unit}` : ""}
                      </small>
                    </span>
                  </label>
                );
              })}
            </div>
            <div className="chart-info">
              <BarChart3 size={19} />
              <p>
                {t("Nhiều chuỗi chỉ hiển thị cùng nhau khi có cùng đơn vị.")}
              </p>
            </div>
            {spec.type !== "table" && (
              <dl className="chart-facts">
                <dt>{t("Loại hiển thị")}</dt>
                <dd>{t(labels[spec.type])}</dd>
                <dt>{t("Đơn vị")}</dt>
                <dd>{selectedUnit || "—"}</dd>
                <dt>{t("Số dòng kết quả")}</dt>
                <dd>{result.returnedRowCount.toLocaleString(numberLocale)}</dd>
              </dl>
            )}
            {spec.reason && <p className="muted">{spec.reason}</p>}
          </aside>
        )}
      </div>
    </div>
  );
}
