import { useId } from "react";
import type { QueryResult } from "../api/schema";
import { useLocale } from "../app/providers";
import {
  advancedDayMs,
  prepareAdvancedChart,
  type AdvancedChartConfig,
  type AdvancedChartFailure,
  type AdvancedPoint,
  type PreparedAdvancedChart,
} from "../lib/advancedCharts";
import { formatValue } from "../lib/format";
import { useChartDatumTooltip } from "./ChartDatumTooltip";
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
        "Cột xếp theo độ lớn. Đường biểu diễn tỷ trọng lũy kế của các nhóm trong kết quả.",
      box: "Hộp từ Q1 đến Q3, vạch giữa là trung vị. Râu chạm điểm xa nhất trong phạm vi 1,5 IQR.",
      funnel: "So sánh quy mô từng bước theo thứ tự đã chọn với bước đầu tiên.",
      bump: "Xếp hạng từ giá trị cao xuống thấp trong từng kỳ. Các giá trị bằng nhau đồng hạng.",
      candlestick: "Thân nến biểu diễn mở–đóng. Râu nến biểu diễn thấp–cao.",
      anomaly:
        "Đánh dấu |z hiệu chỉnh| > 3,5 theo trung vị và MAD. MAD bằng 0 thì không gắn cờ.",
      calendar:
        "Ngày thiếu dữ liệu có nét viền đứt. Màu tô biểu diễn các giá trị đã quan sát.",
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
      "negative-values": "Pareto cần giá trị không âm.",
      "zero-total": "Tổng phải lớn hơn 0 để có thể tính tỷ trọng lũy kế.",
      "invalid-funnel":
        "Bước đầu phải dương và các bước sau phải không âm, không tăng.",
      "sparse-groups":
        "Mỗi nhóm hộp cần ít nhất 4 số đo. Mỗi kỳ xếp hạng cần cùng tập đối tượng.",
      "insufficient-observations":
        "Cần thêm dữ liệu có thứ tự. Đánh dấu bất thường cần ít nhất 7 ngày liên tiếp.",
      "calendar-span": "Chọn khoảng không quá 367 ngày để xem bằng lịch.",
    } satisfies Record<AdvancedChartFailure, string>,
    table: "Xem số liệu của biểu đồ",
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
    rise: "Tăng",
    fall: "Giảm",
    baseline: "Trung vị trong kỳ",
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
        "Bars are sorted by size. The line shows the cumulative share of groups in the result.",
      box: "The box spans Q1 to Q3 and the center line shows the median. Whiskers reach the last points within 1.5 IQR.",
      funnel: "Compare each step in the selected sequence with the first step.",
      bump: "Ranks descend by value within each period. Equal values share a rank.",
      candlestick:
        "The body shows open to close and the wicks show low to high.",
      anomaly:
        "Points are flagged for |modified z| > 3.5 using median and MAD. A zero MAD yields no flags.",
      calendar:
        "Dashed outlines show missing days. Color intensity represents measured values.",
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
      "negative-values": "Pareto values must be nonnegative.",
      "zero-total": "A positive total is needed to calculate cumulative share.",
      "invalid-funnel":
        "Start with a positive value and keep subsequent steps nonnegative and nonincreasing.",
      "sparse-groups":
        "Each box needs at least four observations. Each rank period needs the same entities.",
      "insufficient-observations":
        "More ordered observations are needed. Outlier flags require at least seven consecutive days.",
      "calendar-span":
        "Choose a date range of up to 367 days for the calendar.",
    } satisfies Record<AdvancedChartFailure, string>,
    table: "View chart data",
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
    rise: "Increase",
    fall: "Decrease",
    baseline: "Median for the period",
  },
} as const;

type Copy = (typeof labels)[keyof typeof labels];
const palette = [
  "#2369db",
  "#137d78",
  "#b44a37",
  "#8456c8",
  "#866200",
  "#375d7c",
  "#c14986",
];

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
  const copy = labels[language ?? (locale === "en" ? "en" : "vi")];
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
}: {
  data: Model;
  heading: string;
  summary: string;
  name: string;
  copy: Copy;
  region: string;
}) {
  const number = new Intl.NumberFormat(region, { maximumSignificantDigits: 8 });
  const pct = new Intl.NumberFormat(region, {
    style: "percent",
    maximumFractionDigits: 1,
  });
  const date = new Intl.DateTimeFormat(region, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  const shortDate = new Intl.DateTimeFormat(region, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  const shortTime = new Intl.DateTimeFormat(region, {
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    timeZone: "UTC",
  });
  const pointLabel = (point: AdvancedPoint) => {
    if (point.isTotal) return copy.total;
    if (point.time === undefined) return point.label;
    if (data.kind === "candlestick" || data.kind === "bump")
      return point.label.includes(":") ? point.label : date.format(point.time);
    return date.format(point.time);
  };
  const metric = (point: AdvancedPoint, index = 0) => {
    const column = data.columns[index] ?? data.columns[0];
    return (
      formatValue(point.original[index], column, region) +
      (data.unit ? ` ${data.unit}` : "")
    );
  };
  const measureLabel =
    data.columns[0].label || data.columns[0].name || copy.value;
  const headers: Record<Model["kind"], readonly string[]> = {
    waterfall: [copy.increment, copy.cumulative],
    pareto: [measureLabel, copy.cumulative],
    funnel: [measureLabel, copy.fromFirst],
    box: [
      copy.whiskerLow,
      "Q1",
      copy.median,
      "Q3",
      copy.whiskerHigh,
      copy.outliers,
    ],
    bump: [measureLabel, copy.rank],
    candlestick: [copy.opening, copy.high, copy.low, copy.close],
    anomaly: [measureLabel, copy.anomalies],
    calendar: [measureLabel],
  };
  const legend: Partial<Record<Model["kind"], [string, string][]>> = {
    waterfall: [
      [copy.rise, "var(--chart-up)"],
      [copy.fall, "var(--chart-down)"],
      [copy.total, "var(--chart-accent)"],
    ],
    pareto: [
      [measureLabel, "var(--chart-accent)"],
      [copy.cumulative, "var(--chart-share)"],
    ],
    candlestick: [
      [copy.rise, "var(--chart-up)"],
      [copy.fall, "var(--chart-down)"],
    ],
    anomaly: [
      [measureLabel, "var(--chart-accent)"],
      [copy.baseline, "var(--chart-baseline)"],
      [copy.anomalies, "var(--chart-down)"],
    ],
  };
  const keys =
    data.groups?.map((group, index): [string, string] => [
      group,
      palette[index % palette.length],
    ]) ?? legend[data.kind];
  function values(point: AdvancedPoint): string[] {
    switch (data.kind) {
      case "waterfall":
        return [point.isTotal ? "—" : metric(point), metric(point, 1)];
      case "pareto":
      case "funnel":
        return [metric(point), pct.format(point.values[1])];
      case "box":
        return [
          ...point.values.slice(0, 5).map((value) => number.format(value)),
          point.values
            .slice(5)
            .map((value) => number.format(value))
            .join(", ") || "—",
        ];
      case "bump":
        return [metric(point), number.format(point.values[0])];
      case "candlestick":
        return point.original.map((_, index) => metric(point, index));
      case "anomaly":
        return [metric(point), point.flagged ? copy.anomalies : "—"];
      case "calendar":
        return [point.missing ? copy.unavailable : metric(point)];
    }
  }
  const accessibleLabel = (point: AdvancedPoint) =>
    `${pointLabel(point)}${point.series ? ` · ${point.series}` : ""} · ${values(point).join(" · ")}`;

  const inspected = useChartDatumTooltip((key) => {
    const point = data.points.find((candidate) =>
      data.kind === "calendar"
        ? `day:${candidate.time}` === key
        : candidate.key === key,
    );
    if (!point && data.kind === "calendar" && key.startsWith("day:"))
      return {
        heading: date.format(Number(key.slice(4))),
        fields: [[measureLabel, copy.unavailable]],
      };
    if (!point) return undefined;
    return {
      heading: `${pointLabel(point)}${point.series ? ` · ${point.series}` : ""}`,
      fields: values(point).map((value, index) => [
        headers[data.kind][index],
        value,
      ]),
    };
  });

  return (
    <figure
      className="advanced-chart"
      aria-labelledby={heading}
      aria-describedby={summary}
    >
      <figcaption>
        <strong id={heading}>{name}</strong>
        <span id={summary}>{copy.notes[data.kind]}</span>
      </figcaption>
      <div
        className="advanced-chart-scroll"
        tabIndex={0}
        aria-label={name}
        {...inspected.handlers}
      >
        {data.kind === "funnel" ? (
          <div className="advanced-chart-funnel">
            {data.points.map((point, index) => (
              <div className="advanced-chart-funnel-step" key={point.key}>
                <span>
                  <b>{index + 1}</b> {point.label}
                </span>
                <div
                  className="advanced-chart-funnel-track"
                  role="img"
                  tabIndex={0}
                  data-chart-datum={point.key}
                  aria-label={accessibleLabel(point)}
                >
                  <i style={{ width: `${point.values[1] * 100}%` }} />
                </div>
                <strong>{metric(point)}</strong>
                <small>{pct.format(point.values[1])}</small>
              </div>
            ))}
          </div>
        ) : data.kind === "calendar" ? (
          <Calendar
            data={data}
            region={region}
            copy={copy}
            pointLabel={accessibleLabel}
          />
        ) : (
          <Plot
            data={data}
            number={number}
            pct={pct}
            shortDate={shortDate}
            shortTime={shortTime}
            pointLabel={pointLabel}
            accessibleLabel={accessibleLabel}
            copy={copy}
          />
        )}
      </div>
      {inspected.tooltip}
      {keys && (
        <ul className="advanced-chart-key">
          {keys.map(([label, color], index) => (
            <li key={index}>
              <i style={{ background: color }} />
              {label}
            </li>
          ))}
        </ul>
      )}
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

function Plot({
  data,
  number,
  pct,
  shortDate,
  shortTime,
  pointLabel,
  accessibleLabel,
  copy,
}: {
  data: Model;
  number: Intl.NumberFormat;
  pct: Intl.NumberFormat;
  shortDate: Intl.DateTimeFormat;
  shortTime: Intl.DateTimeFormat;
  pointLabel: (point: AdvancedPoint) => string;
  accessibleLabel: (point: AdvancedPoint) => string;
  copy: Copy;
}) {
  const points = data.points;
  const dense = data.kind === "bump" ? data.periods!.length : points.length;
  const width = Math.max(640, dense * (data.kind === "box" ? 78 : 53) + 104);
  const left = 76,
    right = width - 42,
    top = 20,
    bottom = 236;
  const barWidth = Math.min(39, ((right - left) / points.length) * 0.67);
  const unit = data.unit ? ` (${data.unit})` : "";
  const magnitudes = points.flatMap(({ values }) =>
    data.kind === "pareto" ? [values[0]] : values,
  );
  const zeroAxis = data.kind === "waterfall" || data.kind === "pareto";
  const rawMin = Math.min(...magnitudes),
    rawMax = Math.max(...magnitudes);
  const lower =
    data.kind === "bump" ? 1 : zeroAxis ? Math.min(0, rawMin) : rawMin;
  const higher =
    data.kind === "bump"
      ? data.groups!.length
      : zeroAxis
        ? Math.max(0, rawMax)
        : rawMax;
  const divisor = higher - lower || 1;
  const y = (value: number) =>
    data.kind === "bump"
      ? top + ((value - lower) * (bottom - top)) / divisor
      : bottom - ((value - lower) * (bottom - top)) / divisor;
  const timeScale = data.kind === "anomaly" || data.kind === "candlestick";
  const x = (index: number) => {
    if (data.kind === "bump")
      return (
        left +
        ((right - left) * data.periods!.indexOf(points[index].time!)) /
          (data.periods!.length - 1)
      );
    if (timeScale && points.length > 1)
      return (
        left +
        barWidth / 2 +
        ((right - left - barWidth) * (points[index].time! - points[0].time!)) /
          (points.at(-1)!.time! - points[0].time!)
      );
    return left + ((index + 0.5) * (right - left)) / points.length;
  };
  const tickValues =
    data.kind === "bump"
      ? [
          ...new Set(
            Array.from({ length: Math.min(5, higher) }, (_, index) =>
              Math.round(
                lower +
                  (index * (higher - lower)) /
                    Math.max(1, Math.min(5, higher) - 1),
              ),
            ),
          ),
        ]
      : divisor === 1 && higher === lower
        ? [lower]
        : Array.from(
            { length: 5 },
            (_, index) => lower + ((higher - lower) * index) / 4,
          );
  const abbreviated = (value: string) =>
    Array.from(value).length > 12
      ? Array.from(value).slice(0, 11).join("") + "…"
      : value;
  const caption = (point: AdvancedPoint) =>
    point.time === undefined
      ? abbreviated(pointLabel(point))
      : point.label.includes(":") &&
          (data.kind === "candlestick" || data.kind === "bump")
        ? shortTime.format(point.time)
        : shortDate.format(point.time);
  const tickStep = Math.max(
    1,
    Math.ceil(dense / (timeScale || data.kind === "bump" ? 12 : 10)),
  );
  const tickPoints =
    data.kind === "bump"
      ? data.periods!.map((period) =>
          points.findIndex((point) => point.time === period),
        )
      : points.map((_, index) => index);
  const shareY = (share: number) => bottom - (bottom - top) * share;
  function seriesPath(items: AdvancedPoint[], valueIndex = 0) {
    const indexByKey = new Map(
      points.map((point, index) => [point.key, index]),
    );
    return items
      .map(
        (point, index) =>
          `${index === 0 ? "M" : "L"}${x(indexByKey.get(point.key)!)},${y(point.values[valueIndex])}`,
      )
      .join(" ");
  }
  return (
    <svg
      className="advanced-chart-plot"
      style={{ minWidth: width }}
      viewBox={`0 0 ${width} 297`}
      role="group"
      aria-label={copy.names[data.kind]}
    >
      {tickValues.map((tick) => (
        <g key={tick} className="advanced-chart-tick">
          <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} />
          <text x={left - 8} y={y(tick) + 4} textAnchor="end">
            {number.format(tick)}
          </text>
        </g>
      ))}
      {data.kind !== "bump" && unit && (
        <text className="advanced-chart-unit" x={left} y={12}>
          {unit}
        </text>
      )}
      {data.kind === "pareto" &&
        [0, 0.25, 0.5, 0.75, 1].map((value) => (
          <text
            className="advanced-chart-tick"
            x={right + 7}
            y={shareY(value) + 4}
            key={value}
          >
            {pct.format(value)}
          </text>
        ))}
      {zeroAxis && (
        <line
          className="advanced-chart-baseline"
          x1={left}
          x2={right}
          y1={y(0)}
          y2={y(0)}
        />
      )}
      {data.kind === "anomaly" && (
        <>
          <line
            className="advanced-chart-connector"
            x1={left}
            x2={right}
            y1={y(data.baseline!)}
            y2={y(data.baseline!)}
          />
          <path className="advanced-chart-series" d={seriesPath(points)} />
        </>
      )}
      {data.kind === "bump" &&
        data.groups!.map((group, index) => (
          <path
            key={group}
            className="advanced-chart-series"
            style={{ stroke: palette[index % palette.length] }}
            d={seriesPath(points.filter((point) => point.series === group))}
          />
        ))}
      {points.map((point, index) => {
        const [a, b, c, d, e, ...outliers] = point.values;
        const at = x(index),
          fill = a <= b ? "var(--chart-up)" : "var(--chart-down)";
        let shape;
        switch (data.kind) {
          case "waterfall":
            shape = (
              <>
                <rect
                  x={at - barWidth / 2}
                  y={Math.min(y(a), y(b))}
                  width={barWidth}
                  height={Math.max(1, Math.abs(y(a) - y(b)))}
                  rx={3}
                  fill={point.isTotal ? "var(--chart-accent)" : fill}
                />
                {!point.isTotal && index + 2 < points.length && (
                  <line
                    className="advanced-chart-connector"
                    x1={at + barWidth / 2}
                    x2={x(index + 1) - barWidth / 2}
                    y1={y(b)}
                    y2={y(b)}
                  />
                )}
              </>
            );
            break;
          case "pareto":
            shape = (
              <rect
                x={at - barWidth / 2}
                y={y(a)}
                width={barWidth}
                height={Math.max(1, bottom - y(a))}
                rx={3}
                fill="var(--chart-accent)"
              />
            );
            break;
          case "box":
            shape = (
              <>
                <line
                  className="advanced-chart-whisker"
                  x1={at}
                  x2={at}
                  y1={y(a)}
                  y2={y(e)}
                />
                {[a, e].map((value, index) => (
                  <line
                    className="advanced-chart-whisker"
                    key={index}
                    x1={at - barWidth / 3}
                    x2={at + barWidth / 3}
                    y1={y(value)}
                    y2={y(value)}
                  />
                ))}
                <rect
                  className="advanced-chart-box"
                  x={at - barWidth / 2}
                  y={y(d)}
                  width={barWidth}
                  height={Math.max(1, y(b) - y(d))}
                />
                <line
                  className="advanced-chart-whisker"
                  x1={at - barWidth / 2}
                  x2={at + barWidth / 2}
                  y1={y(c)}
                  y2={y(c)}
                />
                {outliers.map((value, index) => (
                  <circle
                    className="advanced-chart-outlier"
                    key={index}
                    cx={at}
                    cy={y(value)}
                    r={3.8}
                  />
                ))}
              </>
            );
            break;
          case "candlestick": {
            const fill = d >= a ? "var(--chart-up)" : "var(--chart-down)";
            shape = (
              <>
                <line
                  x1={at}
                  x2={at}
                  y1={y(b)}
                  y2={y(c)}
                  stroke={fill}
                  strokeWidth={2}
                />
                <rect
                  x={at - barWidth / 2}
                  y={Math.min(y(a), y(d))}
                  width={barWidth}
                  height={Math.max(1, Math.abs(y(a) - y(d)))}
                  rx={2}
                  fill={fill}
                />
              </>
            );
            break;
          }
          case "bump":
            shape = (
              <circle
                cx={at}
                cy={y(a)}
                r={5.5}
                fill={
                  palette[data.groups!.indexOf(point.series!) % palette.length]
                }
                stroke="white"
                strokeWidth={2}
              />
            );
            break;
          default:
            shape = (
              <circle
                cx={at}
                cy={y(a)}
                r={point.flagged ? 6 : 3.5}
                fill={
                  point.flagged ? "var(--chart-down)" : "var(--chart-accent)"
                }
                stroke="white"
                strokeWidth={1.5}
              />
            );
        }
        return (
          <g
            className="advanced-chart-mark"
            key={point.key}
            data-chart-datum={point.key}
            tabIndex={points.length <= 30 ? 0 : undefined}
            aria-label={accessibleLabel(point)}
          >
            {shape}
          </g>
        );
      })}
      {data.kind === "pareto" && (
        <>
          <polyline
            className="advanced-chart-share"
            points={points
              .map((point, index) => `${x(index)},${shareY(point.values[1])}`)
              .join(" ")}
          />
          {points.map((point, index) => (
            <circle
              key={point.key}
              className="advanced-chart-share-point"
              data-chart-datum={point.key}
              cx={x(index)}
              cy={shareY(point.values[1])}
              r={4}
            />
          ))}
        </>
      )}
      {tickPoints.map((index, position) =>
        position % tickStep === 0 || position === tickPoints.length - 1 ? (
          <text
            className="advanced-chart-tick"
            key={points[index].key}
            x={x(index)}
            y={bottom + 21}
            textAnchor="middle"
          >
            {caption(points[index])}
          </text>
        ) : null,
      )}
    </svg>
  );
}

function Calendar({
  data,
  region,
  copy,
  pointLabel,
}: {
  data: Model;
  region: string;
  copy: Copy;
  pointLabel: (point: AdvancedPoint) => string;
}) {
  const byDay = new Map(data.points.map((point) => [point.time!, point]));
  const days = [...byDay.keys()];
  const values = data.points.flatMap(({ values }) => values);
  const range = Math.max(...values) - Math.min(...values);
  const min = Math.min(...values);
  const columns = new Intl.DateTimeFormat(region, {
    weekday: "short",
    timeZone: "UTC",
  });
  const monthFormat = new Intl.DateTimeFormat(region, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const dateFormat = new Intl.DateTimeFormat(region, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  const months: {
    start: number;
    end: number;
    label: string;
    offset: number;
  }[] = [];
  const from = new Date(days[0]);
  const next = new Date(days.at(-1)!);
  for (
    let month = from.getUTCFullYear() * 12 + from.getUTCMonth();
    month <= next.getUTCFullYear() * 12 + next.getUTCMonth();
    month += 1
  ) {
    const first = startOfUtcMonth(month);
    const end = startOfUtcMonth(month + 1);
    months.push({
      label: monthFormat.format(first),
      start: first,
      end,
      offset: (new Date(first).getUTCDay() + 6) % 7,
    });
  }
  return (
    <div className="advanced-calendar">
      {months.map((month) => (
        <div key={month.start} className="advanced-calendar-month">
          <h4>{month.label}</h4>
          <div className="advanced-calendar-grid">
            {Array.from({ length: 7 }, (_, i) => (
              <small key={i}>{columns.format(Date.UTC(2024, 0, 1 + i))}</small>
            ))}
            {Array.from({ length: month.offset }, (_, i) => (
              <span key={`offset-${i}`} aria-hidden="true" />
            ))}
            {Array.from(
              { length: (month.end - month.start) / advancedDayMs },
              (_, index) => {
                const day = month.start + index * advancedDayMs;
                if (day < days[0] || day > days.at(-1)!)
                  return <span key={day} aria-hidden="true" />;
                const point = byDay.get(day);
                const absent = !point || point.missing === true;
                const intensity = absent
                  ? 0
                  : 0.17 +
                    0.71 * (range ? (point.values[0] - min) / range : 0.5);
                const label = absent
                  ? `${dateFormat.format(day)} · ${copy.unavailable}`
                  : pointLabel(point);
                return (
                  <span
                    key={day}
                    className="advanced-calendar-day"
                    data-empty={absent}
                    data-chart-datum={`day:${day}`}
                    tabIndex={day === days[0] ? 0 : -1}
                    aria-label={label}
                    onKeyDown={(event) => {
                      const offsets: Record<string, number> = {
                        ArrowLeft: -1,
                        ArrowRight: 1,
                        ArrowUp: -7,
                        ArrowDown: 7,
                      };
                      const offset = offsets[event.key];
                      if (!offset) return;
                      const calendar =
                        event.currentTarget.closest(".advanced-calendar");
                      const target = calendar?.querySelector<HTMLElement>(
                        `[data-chart-datum="day:${day + offset * advancedDayMs}"]`,
                      );
                      if (target) {
                        event.preventDefault();
                        event.currentTarget.tabIndex = -1;
                        target.tabIndex = 0;
                        target.focus();
                      }
                    }}
                    style={{
                      backgroundColor: absent
                        ? undefined
                        : `rgba(35,105,219,${intensity})`,
                      color: intensity > 0.65 ? "white" : undefined,
                    }}
                  >
                    {index + 1}
                  </span>
                );
              },
            )}
          </div>
        </div>
      ))}
      <div className="advanced-calendar-legend">
        <span>
          <i className="advanced-calendar-day" data-empty="true" />
          {copy.unavailable}
        </span>
        <span>
          <b>{min.toLocaleString(region)}</b>
          <i className="advanced-calendar-scale" />
          <b>{Math.max(...values).toLocaleString(region)}</b>
        </span>
      </div>
    </div>
  );
}

function startOfUtcMonth(month: number) {
  const date = new Date(0);
  return date.setUTCFullYear(Math.floor(month / 12), month % 12, 1);
}
