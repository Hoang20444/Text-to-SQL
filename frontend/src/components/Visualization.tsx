import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { RuntimeChart } from "./RuntimeChart";
import { KpiTooltip } from "./KpiTooltip";
import {
  buildBasicChartOptions,
  chartColors as colors,
} from "../lib/basicChartOptions";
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
import { profileChartColumn } from "../lib/chartProfile";
import {
  multiSeriesLimit,
  multiUnitLimit,
  supportsMultiAxis,
} from "../lib/chartCatalogue";
import {
  chartPoints,
  parseChartTime,
  breakCalendarGaps,
  observedCalendarGrain,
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

export function validateChart(
  spec: unknown,
  result: QueryResult,
  sameMeasure = false,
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
  const proportions = chart.type === "pie" || chart.type === "donut";
  const timeSeries = chart.type === "line" || chart.type === "area";
  const values = chart.series.map(({ column }) =>
    profileChartColumn(result.rows, column, "measure"),
  );
  if (chart.type !== "number" && values.some((profile) => profile.invalid))
    return fallback(
      "Có giá trị số không hợp lệ hoặc vượt độ chính xác của biểu đồ.",
    );
  if (proportions && (values.length !== 1 || values[0].negative))
    return fallback("Biểu đồ tròn cần một chuỗi số không âm.");
  if (proportions && !values[0].positive)
    return fallback("Biểu đồ tròn cần ít nhất một giá trị lớn hơn 0.");
  if (
    proportions &&
    (result.rows.length > colors.length ||
      result.truncated ||
      result.rows.length < result.returnedRowCount ||
      values[0].missing)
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
  if (chart.type !== "number") {
    const axis = profileChartColumn(
      result.rows,
      chart.x!,
      timeSeries ? "time" : "category",
    );
    if (axis.missing || axis.invalid)
      return fallback(
        timeSeries
          ? "Một số mốc thời gian không hợp lệ. Hãy kiểm tra bảng dữ liệu."
          : "Cột phân tích chứa hạng mục trống hoặc không hợp lệ.",
      );
    if (axis.repeated)
      return fallback(
        "Có nhiều dòng cho cùng mốc hoặc hạng mục. Hãy nhóm trong SQL hoặc chọn cột phân biệt từng dòng.",
      );
  }
  if (chart.type !== "number" && metrics.length > 1 && !sameMeasure) {
    const units = new Set(metrics.map((column) => column?.unit?.trim() ?? ""));
    const multipleAxes = supportsMultiAxis(chart.type);
    if (units.size > 1 && units.has(""))
      return fallback(
        "Khai báo đơn vị cho mọi chuỗi trước khi ghép với các chuỗi đã có đơn vị.",
      );
    if (
      (!multipleAxes && (units.size > 1 || units.has(""))) ||
      units.size > multiUnitLimit
    )
      return fallback(
        multipleAxes
          ? "Biểu đồ hỗ trợ tối đa ba đơn vị, mỗi đơn vị có một trục."
          : "Chỉ ghép chuỗi khi đã xác định cùng đơn vị cho mọi chỉ số.",
      );
  }
  if (chart.type !== "number" && chart.series.length > multiSeriesLimit)
    return fallback("Chọn tối đa 24 chuỗi cho một biểu đồ.");
  return { spec: chart };
}
export const numericTypes = ["INTEGER", "BIGINT", "DECIMAL", "FLOAT"];
export function scalarColumn(result: QueryResult) {
  return result.returnedRowCount === 1 &&
    result.rows.length === 1 &&
    !result.truncated &&
    result.columns.length === 1 &&
    !["DIMENSION", "TIME"].includes(result.columns[0].semanticRole) &&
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
  const declaredMeasures = measures.filter(
    (column) => column.semanticRole === "METRIC",
  );
  if (
    result.rows.length === 1 &&
    result.returnedRowCount === 1 &&
    !result.truncated &&
    declaredMeasures.length >= 2 &&
    declaredMeasures.length <= 6
  )
    return {
      type: "number",
      title: "Chỉ số tổng hợp",
      series: declaredMeasures.map(({ name, label }) => ({
        column: name,
        label: label || name,
      })),
    };
  const validMeasures = measures.filter((column) => {
    const profile = profileChartColumn(result.rows, column.name, "measure");
    return !profile.invalid && profile.missing < result.rows.length;
  });
  const axes = result.columns.filter(
    (column) =>
      column.semanticRole === "TIME" ||
      ["DATE", "TIMESTAMP"].includes(column.dataType) ||
      column.semanticRole === "DIMENSION" ||
      (!numericTypes.includes(column.dataType) &&
        column.semanticRole !== "METRIC"),
  );
  const isTime = (column: (typeof axes)[number]) =>
    column.semanticRole === "TIME" ||
    ["DATE", "TIMESTAMP"].includes(column.dataType);
  const priority = (column: (typeof axes)[number]) =>
    isTime(column) ? 0 : column.semanticRole === "DIMENSION" ? 1 : 2;
  axes.sort((left, right) => priority(left) - priority(right));
  if (validMeasures.length) {
    const metric =
      validMeasures.find((column) => column.semanticRole === "METRIC") ??
      validMeasures[0];
    const unit = metric.unit?.trim();
    const compatible = unit
      ? [
          metric,
          ...validMeasures.filter(
            (column) =>
              column !== metric &&
              column.semanticRole === metric.semanticRole &&
              column.unit?.trim() === unit,
          ),
        ].slice(0, 4)
      : [metric];
    const series = compatible.map((column) => ({
      column: column.name,
      label: column.label || column.name,
    }));
    for (const axis of axes) {
      const time = isTime(axis);
      const profile = profileChartColumn(
        result.rows,
        axis.name,
        time ? "time" : "category",
      );
      if (profile.invalid || profile.missing || profile.repeated) continue;
      const type =
        time && result.rows.length > 1
          ? "line"
          : compatible.length > 1
            ? "grouped-bar"
            : "bar";
      const verified = validateChart(
        { type, title: "Kết quả phân tích", x: axis.name, series },
        result,
      );
      if (!verified.reason) return verified.spec;
    }
  }
  return { type: "table", title: "Kết quả truy vấn", series: [] };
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

export function SnapshotTable({ result }: { result: QueryResult }) {
  const copy = useChartCopy();
  const { locale } = useLocale();
  const number = new Intl.NumberFormat(navigator.language);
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
          {locale === "en"
            ? `${number.format(available)} of ${number.format(result.returnedRowCount)} snapshot rows loaded. Use the Data tab or CSV export for the remaining rows.`
            : `Đã tải ${number.format(available)} trong ${number.format(result.returnedRowCount)} dòng snapshot. Xem các dòng còn lại ở tab Dữ liệu hoặc xuất CSV.`}
        </Notice>
      )}
      <ResultTable initial={localPage} readonly />
      {available > pageSize && (
        <nav
          className="pagination"
          aria-label={copy("Phân trang bảng biểu đồ")}
        >
          <span role="status" aria-live="polite" aria-atomic="true">
            {copy("Hiển thị")}{" "}
            <strong>
              {number.format(start + 1)}–{number.format(end)}
            </strong>{" "}
            / {number.format(available)} {copy("dòng đã tải")}
          </span>
          <div>
            <span>{copy("20 dòng/trang")}</span>
            <Button
              aria-label={copy("Trang đầu")}
              disabled={page === 1}
              onClick={() => setPage(1)}
            >
              {copy("Đầu")}
            </Button>
            <Button
              aria-label={copy("Trang trước")}
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              {copy("Trước")}
            </Button>
            <span className="page-current">
              {page} / {totalPages}
            </span>
            <Button
              aria-label={copy("Trang sau")}
              disabled={page === totalPages}
              onClick={() => setPage(page + 1)}
            >
              {copy("Sau")}
            </Button>
            <Button
              aria-label={copy("Trang cuối")}
              disabled={page === totalPages}
              onClick={() => setPage(totalPages)}
            >
              {copy("Cuối")}
            </Button>
          </div>
        </nav>
      )}
    </>
  );
}

const chartCopy = {
  "Chỉ số tổng hợp": "Summary measures",
  "Hình tròn": "Pie",
  "Vành khuyên": "Donut",
  "Cột đứng": "Columns",
  "Cột chồng": "Stacked columns",
  "Chồng theo tổng": "Stack by total",
  Tổng: "Total",
  "Dữ liệu thiếu": "Missing data",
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
  "Có giá trị số không hợp lệ hoặc vượt độ chính xác của biểu đồ.":
    "Some values are invalid or exceed chart precision.",
  "Cột phân tích chứa hạng mục trống hoặc không hợp lệ.":
    "The group field contains missing or invalid categories.",
  "Có nhiều dòng cho cùng mốc hoặc hạng mục. Hãy nhóm trong SQL hoặc chọn cột phân biệt từng dòng.":
    "Multiple rows share a period or category. Group the data in SQL or select a field that distinguishes each row.",
  "Một số mốc thời gian không hợp lệ. Hãy kiểm tra bảng dữ liệu.":
    "Some timestamps are invalid. Check the data table.",
  "Biểu đồ đang dùng phần kết quả đã tải.":
    "The chart shows the loaded portion of the result.",
  "Chọn một chỉ số": "Select a measure",
  "Hiển thị": "Showing",
  "dòng đã tải": "loaded rows",
  "Phân trang bảng biểu đồ": "Chart table pagination",
  "20 dòng/trang": "20 rows per page",
  "Trang đầu": "First page",
  "Trang trước": "Previous page",
  "Trang sau": "Next page",
  "Trang cuối": "Last page",
  Đầu: "First",
  Trước: "Previous",
  Sau: "Next",
  Cuối: "Last",
  "Thoát toàn màn hình": "Exit fullscreen",
  "Khai báo đơn vị cho mọi chuỗi trước khi ghép với các chuỗi đã có đơn vị.":
    "Enter a unit for every series before combining them with known units.",
  "Biểu đồ hỗ trợ tối đa ba đơn vị, mỗi đơn vị có một trục.":
    "The chart supports up to three units, each on a separate axis.",
  "Chọn tối đa 24 chuỗi cho một biểu đồ.": "Select up to 24 series per chart.",
  "Đơn vị trên biểu đồ": "Chart units",
  "Tất cả đơn vị": "All units",
  "Đường ngắt tại mốc thiếu dữ liệu.": "Gaps mark periods with missing values.",
  "Thiếu thành phần cộng gộp.": "Stack has missing components.",
  "Mốc thiếu thành phần được để trống để tránh hiện tổng thiếu.":
    "Periods with missing components are left blank to avoid showing incomplete totals.",
  "Không có mốc nào đủ thành phần để xếp chồng.":
    "No period has all components needed to build a stack.",
  "Mỗi trục dùng đơn vị và thang đo riêng.":
    "Each axis uses its own unit and scale.",
  "Tổng trong kết quả": "Total in result",
  "Chưa có số liệu": "No value",
  "Tỷ trọng trong kết quả": "Share of result",
  "Tải ảnh chỉ số": "Download KPI image",
  "Đang tạo ảnh chỉ số…": "Preparing KPI image…",
  "Không xuất được ảnh chỉ số. Hãy thử lại.":
    "The KPI image could not be exported. Try again.",
} as const;

export function useChartCopy() {
  const { locale, t } = useLocale();
  return useCallback(
    (label: string) =>
      locale === "en" && Object.hasOwn(chartCopy, label)
        ? chartCopy[label as keyof typeof chartCopy]
        : t(label),
    [locale, t],
  );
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
  stackArea,
  showExport,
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
  stackArea: boolean;
  showExport: boolean;
}) {
  const copy = useChartCopy();
  const [unitChoice, setUnitChoice] = useState<string>();
  const measureUnits = spec.series.map(({ column }) =>
    result.columns.find((field) => field.name === column)?.unit?.trim(),
  );
  const chartUnits = [
    ...new Set(measureUnits.filter((unit): unit is string => Boolean(unit))),
  ];
  const filterByUnit = supportsMultiAxis(spec.type) && chartUnits.length > 1;
  const chosenUnit = filterByUnit
    ? unitChoice === ""
      ? undefined
      : unitChoice && chartUnits.includes(unitChoice)
        ? unitChoice
        : width < 500
          ? chartUnits[0]
          : undefined
    : undefined;
  const timed = spec.type === "line" || spec.type === "area";
  const stacking = spec.type === "stacked-bar" || stackArea;
  const incompleteStack =
    stacking && allPoints.some((point) => point.series.includes(null));
  const grain = timeBucket ?? observedCalendarGrain(allPoints);
  const gap =
    timed &&
    (allPoints.some((point) =>
      point.series.some(
        (value, index) =>
          value === null && (!chosenUnit || measureUnits[index] === chosenUnit),
      ),
    ) ||
      (grain !== undefined &&
        breakCalendarGaps(allPoints, grain).length > allPoints.length));
  const shares = spec.type === "pie" || spec.type === "donut";
  const cartesian =
    ["column", "stacked-bar", "line", "area"].includes(spec.type) ||
    columnLayout;
  const height = shares
    ? width < 500
      ? 245
      : 295
    : cartesian
      ? width < 500
        ? filterByUnit
          ? 306
          : 265
        : compact
          ? 319
          : 360
      : Math.max(150, data.length * (spec.series.length > 1 ? 55 : 35) + 58);
  const seriesList = width < 500 && !shares && spec.series.length > 1;
  const option = useMemo(
    () =>
      buildBasicChartOptions({
        points: data,
        allPoints,
        spec,
        columns: result.columns,
        region: numberLocale,
        width,
        compact,
        verticalGroup: columnLayout,
        stackedArea: stackArea,
        visibleUnit: chosenUnit,
        seriesList,
        daily: timeBucket === "day",
        period: calendarRange,
        copy,
      }),
    [
      data,
      allPoints,
      spec,
      result.columns,
      numberLocale,
      width,
      compact,
      columnLayout,
      stackArea,
      chosenUnit,
      seriesList,
      timeBucket,
      calendarRange,
      copy,
    ],
  );
  const measure = result.columns.find(
    (column) => column.name === spec.series[0]?.column,
  );
  const total = shares
    ? data.reduce((sum, point) => sum + (point.series[0] ?? 0), 0)
    : 0;
  const ratio = new Intl.NumberFormat(numberLocale, {
    style: "percent",
    maximumFractionDigits: 1,
  });
  if (
    incompleteStack &&
    allPoints.every((point) => point.series.includes(null))
  )
    return (
      <Notice tone="warning">
        {copy("Không có mốc nào đủ thành phần để xếp chồng.")}
      </Notice>
    );
  return (
    <div
      className={shares ? "bi-chart-share-layout" : "bi-chart-native-layout"}
    >
      {filterByUnit && (
        <div className="bi-chart-unit-filter">
          <Field label={copy("Đơn vị trên biểu đồ")}>
            <select
              value={chosenUnit ?? ""}
              onChange={(event) => setUnitChoice(event.target.value)}
            >
              <option value="">{copy("Tất cả đơn vị")}</option>
              {chartUnits.map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </select>
          </Field>
        </div>
      )}
      {filterByUnit && !chosenUnit && (
        <p className="bi-chart-gap-note">
          {copy("Mỗi trục dùng đơn vị và thang đo riêng.")}
        </p>
      )}
      <RuntimeChart
        option={option}
        label={spec.title}
        height={height}
        showExport={showExport}
        seriesList={seriesList}
      />
      {incompleteStack ? (
        <p className="bi-chart-gap-note">
          {copy("Mốc thiếu thành phần được để trống để tránh hiện tổng thiếu.")}
        </p>
      ) : (
        gap && (
          <p className="bi-chart-gap-note">
            {copy("Đường ngắt tại mốc thiếu dữ liệu.")}
          </p>
        )
      )}
      {shares && (
        <dl
          className="bi-chart-shares"
          aria-label={copy("Tỷ trọng trong kết quả")}
        >
          {data.map((point, index) => (
            <div key={point.index}>
              <dt>
                <i style={{ background: colors[index] }} />
                {point.category}
              </dt>
              <dd>
                <strong>{ratio.format((point.series[0] ?? 0) / total)}</strong>
                <span>
                  {[
                    formatValue(point.original[0], measure, numberLocale),
                    measure?.unit,
                  ]
                    .filter(Boolean)
                    .join(" ")}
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
  sameMeasure = false,
  headerAction,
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
  sameMeasure?: boolean;
  headerAction?: ReactNode;
}) {
  const copy = useChartCopy();
  const numberLocale = navigator.language || "vi-VN";
  const inspectorId = useId();
  const previewId = useId();
  const inferred = useMemo(() => suggestChart(result), [result]);
  const original = useMemo(
    () =>
      input == null
        ? { spec: inferred }
        : validateChart(input, result, sameMeasure),
    [input, inferred, result, sameMeasure],
  );
  const [selection, setSelection] = useState<ChartSpec>(() => {
    if (hideModes) return original.spec;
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
  const [stackArea, setStackArea] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [showInspector, setShowInspector] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [notice, setNotice] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const kpiGrid = useRef<HTMLDivElement>(null);
  const [exportingKpis, setExportingKpis] = useState(false);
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

  const validated = useMemo(
    () => validateChart(selection, result, sameMeasure),
    [selection, result, sameMeasure],
  );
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
      validateChart({ ...selection, type }, result, sameMeasure).spec.type ===
        type,
  );
  const points = useMemo(
    () => chartPoints(result, spec, plotRows(result, spec)),
    [result, spec],
  );
  const useRanking =
    isBar &&
    ranked &&
    spec.type !== "stacked-bar" &&
    spec.type !== "grouped-bar" &&
    x?.semanticRole !== "TIME" &&
    !["DATE", "TIMESTAMP"].includes(x?.dataType ?? "");
  const shareChart = spec.type === "pie" || spec.type === "donut";
  const allPoints = useMemo(
    () => (useRanking || shareChart ? rankChartPoints(points) : points),
    [useRanking, shareChart, points],
  );
  const pageSize = width < 420 ? 6 : compact ? 8 : 12;
  const lastPage = Math.max(0, Math.ceil(points.length / pageSize) - 1);
  const visiblePage = isBar ? Math.min(page, lastPage) : 0;
  const start = visiblePage * pageSize;
  const data = useMemo(
    () => (isBar ? allPoints.slice(start, start + pageSize) : allPoints),
    [allPoints, isBar, start, pageSize],
  );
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
    const chart = ref.current?.querySelector(
      "[data-renderer=echarts] .runtime-chart-surface svg",
    );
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
  const exportKpis = async () => {
    const grid = kpiGrid.current;
    if (!grid || exportingKpis) return;
    setNotice("");
    setExportingKpis(true);
    try {
      const { toPng } = await import("html-to-image");
      await document.fonts.ready;
      const image = await toPng(grid, {
        backgroundColor: "#ffffff",
        pixelRatio: 2,
        preferredFontFormat: "woff2",
        filter: (item) =>
          !(
            item instanceof HTMLElement &&
            (item.tagName === "BUTTON" ||
              item.getAttribute("role") === "tooltip")
          ),
      });
      const download = document.createElement("a");
      download.href = image;
      download.download = "kpis.png";
      download.click();
    } catch {
      setNotice("Không xuất được ảnh chỉ số. Hãy thử lại.");
    } finally {
      setExportingKpis(false);
    }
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
          <div className="bi-chart-header-actions">
            {selectedUnit && spec.type !== "table" && (
              <span className="bi-chart-unit">{selectedUnit}</span>
            )}
            {headerAction}
          </div>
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
        <>
          <div className="bi-kpi-grid" ref={kpiGrid}>
            {spec.series.map((series) => {
              const column = result.columns.find(
                (item) => item.name === series.column,
              );
              const value = result.rows[0]?.[series.column];
              const display =
                value == null
                  ? copy("Chưa có số liệu")
                  : formatValue(value, column, numberLocale);
              return (
                <KpiTooltip
                  key={series.column}
                  className="number-chart bi-chart-kpi"
                  label={series.label}
                  value={display}
                  unit={value == null ? undefined : column?.unit}
                >
                  <small className="bi-kpi-label">{series.label}</small>
                  <div className="bi-kpi-reading">
                    <strong
                      className={
                        value == null ? "bi-chart-kpi-empty" : undefined
                      }
                    >
                      {display}
                    </strong>
                    {value != null && column?.unit && (
                      <span className="bi-kpi-unit">{column.unit}</span>
                    )}
                    <CopyButton
                      text={String(value ?? "NULL")}
                      label={copy("Sao chép giá trị gốc")}
                      iconOnly
                    />
                  </div>
                </KpiTooltip>
              );
            })}
          </div>
          {(!compact || hideModes) && (
            <div className="runtime-chart-actions">
              <Button onClick={exportKpis} disabled={exportingKpis}>
                <Download size={15} aria-hidden="true" />
                {copy(
                  exportingKpis ? "Đang tạo ảnh chỉ số…" : "Tải ảnh chỉ số",
                )}
              </Button>
            </div>
          )}
        </>
      ) : data.length > 0 ? (
        <figure
          className={`bi-chart-figure ${isTime ? "bi-chart-figure--trend" : ""}`}
          aria-label={copy(spec.title)}
        >
          <div className="bi-chart-meta">
            {spec.series.length === 1 &&
              spec.type !== "pie" &&
              spec.type !== "donut" && (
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
            {spec.type === "area" && spec.series.length > 1 && (
              <Button
                className="bi-chart-order"
                aria-pressed={stackArea}
                onClick={() => setStackArea(!stackArea)}
              >
                {copy("Chồng theo tổng")}
              </Button>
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
            {compact && spec.series.length > 6 && (
              <Button className="bi-chart-expand" onClick={toggleFullscreen}>
                <Maximize2 size={16} aria-hidden="true" />
                {copy(fullscreen ? "Thoát toàn màn hình" : "Toàn màn hình")}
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
            stackArea={spec.type === "area" && stackArea}
            showExport={hideModes}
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
