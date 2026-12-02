import { useId, useLayoutEffect, useRef, useState } from "react";
import {
  adjacentCalendarDate,
  calendarBounds,
  calendarCoverage,
  calendarWindow,
  type CalendarView,
} from "../lib/advancedCalendar";
import {
  buildAdvancedECharts,
  buildWaterfall,
} from "../lib/advancedChartOptions";
import type { QueryResult } from "../api/schema";
import { useLocale } from "../app/providers";
import {
  prepareAdvancedChart,
  type AdvancedChartConfig,
  type AdvancedChartFailure,
  type AdvancedPoint,
  type PreparedAdvancedChart,
} from "../lib/advancedCharts";
import { formatValue } from "../lib/format";
import { PlotlyChart, RuntimeChart } from "./RuntimeChart";
import "./advancedChart.css";

type Model = Extract<PreparedAdvancedChart, { ok: true }>["data"];

const labels = {
  vi: {
    names: {
      waterfall: "Cầu nối tăng giảm",
      pareto: "Pareto",
      box: "Hộp phân bố",
      funnel: "Phễu chuyển đổi",
      bump: "Diễn biến thứ hạng",
      candlestick: "Nến OHLC",
      anomaly: "Điểm bất thường",
      calendar: "Bản đồ nhiệt theo lịch",
    },
    notes: {
      waterfall:
        "Mỗi cột thay đổi tổng lũy kế. Thứ tự lấy từ cột thứ tự đã chọn.",
      pareto:
        "Đường biểu diễn tỷ trọng lũy kế. Cột xanh đánh dấu nhóm đạt ngưỡng 80%, bao gồm các nhóm đồng hạng ở ngưỡng.",
      box: "Hộp từ Q1 đến Q3, vạch giữa là trung vị. Râu chạm điểm xa nhất trong phạm vi 1,5 IQR.",
      funnel:
        "Mỗi bước hiện số còn lại và tỷ lệ so với bước đầu. Chi tiết có tỷ lệ và số giảm so với bước trước.",
      bump: "Xếp hạng từ giá trị cao xuống thấp trong từng kỳ. Các giá trị bằng nhau đồng hạng.",
      candlestick: "Thân nến biểu diễn mở–đóng. Râu nến biểu diễn thấp–cao.",
      anomaly:
        "Đánh dấu |z hiệu chỉnh| > 3,5 theo trung vị và MAD. MAD bằng 0 thì không gắn cờ.",
      calendar:
        "Ô xám là ngày thiếu dữ liệu. Độ đậm của ô màu biểu diễn giá trị đã quan sát.",
    },
    errors: {
      "missing-columns":
        "Chọn các cột chỉ số phù hợp và khác nhau để vẽ biểu đồ này.",
      "missing-order":
        "Chọn cột số hoặc thời gian có thứ tự duy nhất cho từng bước.",
      "no-rows": "Không có giá trị để vẽ trong kết quả này.",
      "partial-rows":
        "Biểu đồ này cần tất cả các dòng kết quả. Hãy thu hẹp hoặc tổng hợp truy vấn.",
      "invalid-category": "Cột phân nhóm phải có nhãn cho mọi dòng.",
      "invalid-number":
        "Đo lường chứa giá trị rỗng hoặc nằm ngoài giới hạn vẽ chính xác.",
      "duplicate-position":
        "Có nhiều hơn một dòng tại cùng một vị trí. Hãy tổng hợp theo đúng mức cần vẽ.",
      "invalid-time": "Chọn cột thời gian hợp lệ để xác định vị trí từng điểm.",
      "invalid-ohlc":
        "Giá cao và giá thấp phải bao quanh cả giá mở và giá đóng.",
      "invalid-rank":
        "Hạng phải khớp RANK hoặc DENSE_RANK của chỉ số trong từng kỳ.",
      "invalid-volume":
        "Cột khối lượng phải khác các cột giá và có giá trị số không âm ở mọi kỳ.",
      "invalid-box":
        "Các số liệu phải theo thứ tự râu dưới, Q1, trung vị, Q3, râu trên. Râu phải nằm trong giới hạn 1,5 IQR.",
      "invalid-waterfall":
        "Cột kiểu bước chỉ có thể chứa relative, absolute hoặc total.",
      "negative-values": "Pareto cần giá trị không âm.",
      "zero-total": "Tổng phải lớn hơn 0 để có thể tính tỷ trọng lũy kế.",
      "invalid-funnel":
        "Số lượng bước đầu phải là số nguyên dương. Các bước sau phải là số nguyên không âm và không tăng.",
      "sparse-groups":
        "Mỗi nhóm hộp cần ít nhất 4 số đo. Mỗi kỳ xếp hạng cần cùng tập đối tượng.",
      "insufficient-observations":
        "Cần thêm dữ liệu có thứ tự. Đánh dấu bất thường cần ít nhất 7 ngày liên tiếp.",
      "calendar-span": "Chọn khoảng nằm trong tối đa 10 năm lịch.",
    } satisfies Record<AdvancedChartFailure, string>,
    table: "Xem số liệu của biểu đồ",
    chartPeriod: "Khoảng lịch hiển thị",
    allYears: "Các năm trong kết quả",
    annual: "Năm",
    monthly: "Tháng",
    weekly: "Tuần",
    pickerDate: "Ngày trong kỳ",
    previousPeriod: "Kỳ trước",
    nextPeriod: "Kỳ sau",
    coveredDays: "Ngày có số liệu",
    colorScope: "Dùng thang màu của toàn bộ kết quả",
    scrollYears: "Cuộn ngang để xem các tháng trong năm.",
    leadingGroups: "Nhóm đóng góp chính",
    leadingShare: "Tỷ trọng các nhóm này",
    largestLoss: "Bước giảm nhiều nhất",
    closingShare: "Còn lại ở bước cuối",
    flaggedDays: "Ngày cần xem lại",
    modifiedZ: "Điểm z hiệu chỉnh",
    reviewStatus: "Trạng thái",
    observation: "Quan sát",
    showSamples: "Hiện từng quan sát",
    checkpoint: "Mốc / tổng",
    unchanged: "Giữ nguyên",
    legend: "Chú giải",
    label: "Nhóm / thời điểm",
    value: "Giá trị",
    total: "Tổng cộng",
    rank: "Hạng",
    cumulative: "Lũy kế",
    opening: "Mở",
    high: "Cao",
    low: "Thấp",
    close: "Đóng",
    median: "Trung vị",
    fromFirst: "So với bước đầu",
    anomalies: "Cần xem lại",
    unavailable: "Thiếu dữ liệu",
    outliers: "Điểm ngoài râu",
    whiskerLow: "Râu dưới",
    whiskerHigh: "Râu trên",
    increment: "Thay đổi",
    waterfallInput: "Giá trị đầu vào",
    rise: "Tăng",
    fall: "Giảm",
    baseline: "Trung vị trong kỳ",
    thresholdBand: "Vùng trong ngưỡng phát hiện",
    eightyPercent: "Mốc 80%",
    volume: "Khối lượng",
    observations: "Số quan sát",
    summaryBox: "Râu và tứ phân vị lấy từ các cột đã chọn.",
    stepType: "Kiểu bước",
    absolute: "Mốc tuyệt đối",
    conversion: "So với bước trước",
    dropout: "Giảm từ bước trước",
    observedRow: "Dòng nguồn",
  },
  en: {
    names: {
      waterfall: "Waterfall",
      pareto: "Pareto",
      box: "Box plot",
      funnel: "Conversion funnel",
      bump: "Rank over time",
      candlestick: "OHLC candlestick",
      anomaly: "Unusual observations",
      calendar: "Calendar heatmap",
    },
    notes: {
      waterfall:
        "Each bar changes the running total in the order of the selected sequence column.",
      pareto:
        "The line shows cumulative share. Blue bars cover the 80% threshold, including groups tied at the cutoff.",
      box: "The box spans Q1 to Q3 and the center line shows the median. Whiskers reach the last points within 1.5 IQR.",
      funnel:
        "Each stage shows its count and share of the first step. Details show conversion and loss from the previous step.",
      bump: "Ranks descend by value within each period. Equal values share a rank.",
      candlestick:
        "The body shows open to close and the wicks show low to high.",
      anomaly:
        "Points are flagged for |modified z| > 3.5 using median and MAD. A zero MAD yields no flags.",
      calendar:
        "Gray cells have missing data. Color intensity represents measured values.",
    },
    errors: {
      "missing-columns":
        "Choose compatible, distinct measure columns for this chart.",
      "missing-order":
        "Choose a number or time column with a unique order for each step.",
      "no-rows": "This result has no values to chart.",
      "partial-rows":
        "This chart needs every result row. Narrow or aggregate the query.",
      "invalid-category": "The grouping column needs a label for every row.",
      "invalid-number":
        "A measure is missing or outside the precision supported for plotting.",
      "duplicate-position":
        "More than one row uses the same position. Aggregate at the chart's grain.",
      "invalid-time": "Choose a valid time column to position each point.",
      "invalid-ohlc":
        "The high and low must enclose both open and close values.",
      "invalid-rank":
        "Ranks must match RANK or DENSE_RANK for the selected measure within each period.",
      "invalid-volume":
        "Volume must use a separate numeric column with nonnegative values in every period.",
      "invalid-box":
        "Order the summary as lower whisker, Q1, median, Q3, and upper whisker. Keep whiskers inside the 1.5 IQR fences.",
      "invalid-waterfall":
        "The step type column must contain relative, absolute, or total.",
      "negative-values": "Pareto values must be nonnegative.",
      "zero-total": "A positive total is needed to calculate cumulative share.",
      "invalid-funnel":
        "Start with a positive integer count. Keep subsequent counts nonnegative, whole, and nonincreasing.",
      "sparse-groups":
        "Each box needs at least four observations. Each rank period needs the same entities.",
      "insufficient-observations":
        "More ordered observations are needed. Outlier flags require at least seven consecutive days.",
      "calendar-span": "Choose a range covering up to 10 calendar years.",
    } satisfies Record<AdvancedChartFailure, string>,
    table: "View chart data",
    chartPeriod: "Calendar period",
    allYears: "All years in the result",
    annual: "Year",
    monthly: "Month",
    weekly: "Week",
    pickerDate: "Date in period",
    previousPeriod: "Previous period",
    nextPeriod: "Next period",
    coveredDays: "Days with observations",
    colorScope: "Uses the full result’s color scale",
    scrollYears: "Scroll horizontally to see the remaining months.",
    leadingGroups: "Leading groups",
    leadingShare: "Share of these groups",
    largestLoss: "Biggest stage drop",
    closingShare: "Reached the final stage",
    flaggedDays: "Days to review",
    modifiedZ: "Modified z-score",
    reviewStatus: "Status",
    observation: "Observation",
    showSamples: "Show individual observations",
    checkpoint: "Checkpoint / total",
    unchanged: "Unchanged",
    legend: "Legend",
    label: "Group / time",
    value: "Value",
    total: "Total",
    rank: "Rank",
    cumulative: "Cumulative",
    opening: "Open",
    high: "High",
    low: "Low",
    close: "Close",
    median: "Median",
    fromFirst: "Of first step",
    anomalies: "Review",
    unavailable: "Missing data",
    outliers: "Outside whiskers",
    whiskerLow: "Lower whisker",
    whiskerHigh: "Upper whisker",
    increment: "Change",
    waterfallInput: "Input value",
    rise: "Increase",
    fall: "Decrease",
    baseline: "Median for the period",
    thresholdBand: "Within detection threshold",
    eightyPercent: "80% guide",
    volume: "Volume",
    observations: "Observations",
    summaryBox: "Whiskers and quartiles come from the selected columns.",
    stepType: "Step type",
    absolute: "Absolute level",
    conversion: "Of previous step",
    dropout: "Lost since previous step",
    observedRow: "Source row",
  },
} as const;

type Copy = (typeof labels)[keyof typeof labels];
export function AdvancedChart({
  result,
  config,
  title,
  language,
  numberLocale,
}: {
  result: QueryResult;
  config: AdvancedChartConfig;
  title?: string;
  language?: "en" | "vi";
  numberLocale?: string;
}) {
  const locale = useLocale().locale;
  const viewLanguage = language ?? (locale === "en" ? "en" : "vi");
  const copy = labels[viewLanguage];
  const region = numberLocale ?? navigator.language;
  const name = title || copy.names[config.kind];
  const prepared = prepareAdvancedChart(result, config);
  const heading = useId();
  const summary = useId();
  if (!prepared.ok)
    return (
      <p className="advanced-chart-empty" role="status">
        {copy.errors[prepared.reason]}
      </p>
    );

  return (
    <AdvancedChartContent
      data={prepared.data}
      heading={heading}
      summary={summary}
      name={name}
      copy={copy}
      region={region}
      language={viewLanguage}
    />
  );
}

function AdvancedChartContent({
  data,
  heading,
  summary,
  name,
  copy,
  region,
  language,
}: {
  data: Model;
  heading: string;
  summary: string;
  name: string;
  copy: Copy;
  region: string;
  language: "en" | "vi";
}) {
  const surface = useRef<HTMLDivElement>(null);
  const [surfaceWidth, setSurfaceWidth] = useState(0);
  const narrow = surfaceWidth > 0 && surfaceWidth < 480;
  const scrollHint = useId();
  const [selectedCalendarView, setCalendarView] = useState<CalendarView>();
  const [calendarDate, setCalendarDate] = useState<string>();
  const [showBoxSamples, setShowBoxSamples] = useState(false);
  useLayoutEffect(() => {
    const element = surface.current;
    if (!element || !["calendar", "box", "pareto"].includes(data.kind)) return;
    setSurfaceWidth(element.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) =>
      setSurfaceWidth(entry.contentRect.width),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [data.kind]);
  const bounds =
    data.kind === "calendar" ? calendarBounds(data.points) : undefined;
  const calendarView = selectedCalendarView ?? (narrow ? "month" : "all");
  const activeDate =
    bounds &&
    calendarDate &&
    calendarDate >= bounds[0] &&
    calendarDate <= bounds[1]
      ? calendarDate
      : bounds?.[1];
  const chosenWindow = activeDate
    ? calendarWindow(calendarView, activeDate)
    : undefined;
  const annual = Boolean(
    bounds && (!chosenWindow || chosenWindow.view === "year"),
  );
  const scrollAnnual = annual && surfaceWidth > 0 && surfaceWidth < 740;
  const coverage = bounds
    ? calendarCoverage(data.points, chosenWindow)
    : undefined;
  const previousDate = chosenWindow && adjacentCalendarDate(chosenWindow, -1);
  const nextDate = chosenWindow && adjacentCalendarDate(chosenWindow, 1);
  const number = new Intl.NumberFormat(region, { maximumSignificantDigits: 8 });
  const pct = new Intl.NumberFormat(region, {
    style: "percent",
    maximumFractionDigits: 1,
  });
  const date = new Intl.DateTimeFormat(region, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  const pointLabel = (point: AdvancedPoint) => {
    if (point.isTotal && !point.label) return copy.total;
    if (point.time === undefined) return point.label;
    if (data.kind === "bump" && /^\d{4}$/.test(point.label))
      return new Intl.NumberFormat(region, { useGrouping: false }).format(
        Number(point.label),
      );
    if (data.kind === "candlestick" || data.kind === "bump")
      return point.label.includes(":") ? point.label : date.format(point.time);
    return date.format(point.time);
  };
  const withUnit = (value: string) =>
    data.unit ? `${value} ${data.unit}` : value;
  const metric = (point: AdvancedPoint, index = 0) => {
    const column = data.columns[index] ?? data.columns[0];
    return withUnit(formatValue(point.original[index], column, region));
  };
  const measureLabel =
    data.columns[0].label || data.columns[0].name || copy.value;
  const headers: Record<Model["kind"], readonly string[]> = {
    waterfall: [copy.stepType, copy.waterfallInput, copy.cumulative],
    pareto: [measureLabel, copy.cumulative],
    funnel: [
      measureLabel,
      copy.fromFirst,
      copy.conversion,
      copy.dropout,
      copy.observedRow,
    ],
    box: [
      copy.whiskerLow,
      "Q1",
      copy.median,
      "Q3",
      copy.whiskerHigh,
      ...(data.boxPrecomputed ? [] : [copy.outliers, copy.observations]),
    ],
    bump: [measureLabel, copy.rank],
    candlestick: [
      copy.opening,
      copy.high,
      copy.low,
      copy.close,
      ...(data.volumeColumn ? [data.volumeColumn.label || copy.volume] : []),
    ],
    anomaly: [measureLabel, copy.modifiedZ, copy.reviewStatus],
    calendar: [measureLabel],
  };
  function values(point: AdvancedPoint): string[] {
    switch (data.kind) {
      case "waterfall":
        return [
          point.isTotal
            ? copy.total
            : point.waterfallMeasure === "absolute"
              ? copy.absolute
              : copy.increment,
          point.isTotal ? "—" : metric(point),
          metric(point, 1),
        ];
      case "pareto":
        return [metric(point), pct.format(point.values[1])];
      case "funnel":
        return [
          metric(point),
          pct.format(point.values[1]),
          point.conversion === undefined ? "—" : pct.format(point.conversion),
          point.dropout
            ? formatValue(
                point.dropout.count,
                { ...data.columns[0], dataType: "DECIMAL" },
                region,
              ) +
              (point.dropout.rate === undefined
                ? ""
                : ` (${pct.format(point.dropout.rate)})`)
            : "—",
          point.rows.map((row) => number.format(row + 1)).join(", "),
        ];
      case "box": {
        if (data.boxPrecomputed)
          return point.original.map((_, index) => metric(point, index));
        const outliers = point.values
          .slice(5)
          .map((value) => number.format(value));
        return [
          ...point.values
            .slice(0, 5)
            .map((value) => withUnit(number.format(value))),
          outliers.length ? withUnit(outliers.join(", ")) : "—",
          number.format(point.rows.length),
        ];
      }
      case "bump":
        return [metric(point), number.format(point.values[0])];
      case "candlestick":
        return [
          ...point.original.map((_, index) => metric(point, index)),
          ...(point.volume && data.volumeColumn
            ? [
                formatValue(point.volume.original, data.volumeColumn, region) +
                  (data.volumeColumn.unit ? ` ${data.volumeColumn.unit}` : ""),
              ]
            : []),
        ];
      case "anomaly":
        return [
          metric(point),
          point.modifiedZ === undefined ? "—" : number.format(point.modifiedZ),
          point.flagged ? copy.anomalies : "—",
        ];
      case "calendar":
        return [point.missing ? copy.unavailable : metric(point)];
    }
  }
  const formatters = {
    locale: region,
    language,
    number: (value: number) => number.format(value),
    point: pointLabel,
    sample: (value: string | number) =>
      withUnit(formatValue(value, data.columns[0], region)),
    values,
    headers: headers[data.kind],
    words: copy,
  };
  const isWaterfall = data.kind === "waterfall";
  const chart = isWaterfall
    ? buildWaterfall(data, formatters)
    : buildAdvancedECharts(data, formatters, {
        calendarWindow: chosenWindow,
        showBoxSamples,
        compact: narrow,
      });
  const metrics: { label: string; value: string; detail?: string }[] = [];
  if (data.kind === "pareto" && data.paretoLeadingCount) {
    metrics.push(
      {
        label: copy.leadingGroups,
        value: `${number.format(data.paretoLeadingCount)} / ${number.format(data.points.length)}`,
      },
      {
        label: copy.leadingShare,
        value: pct.format(data.points[data.paretoLeadingCount - 1].values[1]),
      },
    );
  }
  if (data.kind === "funnel") {
    const largest = data.points.reduce((largest, point) =>
      Number(point.dropout?.count ?? 0) > Number(largest.dropout?.count ?? 0)
        ? point
        : largest,
    );
    metrics.push({
      label: copy.closingShare,
      value: pct.format(data.points.at(-1)!.values[1]),
    });
    if (largest.dropout)
      metrics.push({
        label: copy.largestLoss,
        value: number.format(Number(largest.dropout.count)),
        detail: largest.label,
      });
  }
  if (data.kind === "anomaly")
    metrics.push({
      label: copy.flaggedDays,
      value: `${number.format(data.points.filter(({ flagged }) => flagged).length)} / ${number.format(data.points.length)}`,
    });
  const guides =
    data.kind === "waterfall"
      ? [
          [copy.rise, "#168476"],
          [copy.fall, "#c25049"],
          [copy.checkpoint, "#2468d7"],
        ]
      : data.kind === "candlestick"
        ? [
            [copy.rise, "#168476"],
            [copy.fall, "#c25049"],
            [copy.unchanged, "#617690"],
          ]
        : data.kind === "box" && !data.boxPrecomputed
          ? [
              [copy.outliers, "#c25049"],
              ...(showBoxSamples ? [[copy.observation, "#214a83"]] : []),
            ]
          : [];
  return (
    <figure
      className="advanced-chart"
      aria-labelledby={heading}
      aria-describedby={summary}
    >
      <figcaption>
        <strong id={heading}>{name}</strong>
        <span id={summary}>
          {data.boxPrecomputed ? copy.summaryBox : copy.notes[data.kind]}
        </span>
      </figcaption>
      {metrics.length > 0 && (
        <dl className="advanced-chart-metrics">
          {metrics.map(({ label, value, detail }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                {value}
                {detail && <small>{detail}</small>}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {bounds && coverage && (
        <div className="advanced-calendar-controls">
          <label>
            {copy.chartPeriod}
            <select
              value={calendarView}
              onChange={(event) =>
                setCalendarView(event.target.value as CalendarView)
              }
            >
              <option value="all">{copy.allYears}</option>
              <option value="year">{copy.annual}</option>
              <option value="month">{copy.monthly}</option>
              <option value="week">{copy.weekly}</option>
            </select>
          </label>
          {chosenWindow && (
            <div className="advanced-calendar-navigation">
              <button
                type="button"
                className="button"
                aria-label={copy.previousPeriod}
                disabled={!previousDate || previousDate < bounds[0]}
                onClick={() => setCalendarDate(previousDate)}
              >
                ‹
              </button>
              <label>
                {copy.pickerDate}
                <input
                  type="date"
                  min={bounds[0]}
                  max={bounds[1]}
                  value={activeDate}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value >= bounds[0] && value <= bounds[1])
                      setCalendarDate(value);
                  }}
                />
              </label>
              <button
                type="button"
                className="button"
                aria-label={copy.nextPeriod}
                disabled={!nextDate || nextDate > bounds[1]}
                onClick={() => setCalendarDate(nextDate)}
              >
                ›
              </button>
            </div>
          )}
          <div aria-live="polite">
            <strong>
              {number.format(coverage.observed)} /{" "}
              {number.format(coverage.days)}
            </strong>
            <span>
              {copy.coveredDays} · {copy.colorScope}
              {data.unit && ` (${data.unit})`}
            </span>
          </div>
        </div>
      )}
      {data.kind === "box" && !data.boxPrecomputed && (
        <label className="advanced-chart-switch">
          <input
            type="checkbox"
            checked={showBoxSamples}
            onChange={(event) => setShowBoxSamples(event.target.checked)}
          />
          {copy.showSamples}
        </label>
      )}
      {guides.length > 0 && (
        <ul className="advanced-chart-guide" aria-label={copy.legend}>
          {guides.map(([caption, color]) => (
            <li key={caption}>
              <span
                className="advanced-chart-guide-swatch"
                style={{ backgroundColor: color }}
                aria-hidden="true"
              />
              {caption}
            </li>
          ))}
        </ul>
      )}
      {scrollAnnual && (
        <p className="advanced-chart-empty" id={scrollHint}>
          {copy.scrollYears}
        </p>
      )}
      <div
        className={
          annual
            ? "advanced-chart-surface advanced-chart-surface--calendar-year"
            : chosenWindow
              ? "advanced-chart-surface advanced-chart-surface--calendar-detail"
              : "advanced-chart-surface"
        }
        ref={surface}
        role={scrollAnnual ? "region" : undefined}
        tabIndex={scrollAnnual ? 0 : undefined}
        aria-label={scrollAnnual ? name : undefined}
        aria-describedby={scrollAnnual ? scrollHint : undefined}
      >
        {"option" in chart ? (
          <RuntimeChart
            label={name}
            option={chart.option}
            height={chart.minHeight}
          />
        ) : (
          <PlotlyChart label={name} data={chart.data} layout={chart.layout} />
        )}
      </div>
      <details className="advanced-chart-details">
        <summary>{copy.table}</summary>
        <div className="table-scroll" tabIndex={0} aria-label={copy.table}>
          <table>
            <thead>
              <tr>
                <th scope="col">{copy.label}</th>
                {headers[data.kind].map((header) => (
                  <th key={header} scope="col">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.points.map((point) => (
                <tr key={point.key}>
                  <th scope="row">
                    {pointLabel(point)}
                    {point.series && ` · ${point.series}`}
                  </th>
                  {values(point).map((value, index) => (
                    <td key={index}>{value}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
