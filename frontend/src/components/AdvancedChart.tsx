import { useId } from "react";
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
        "Cột xếp theo độ lớn. Đường biểu diễn tỷ trọng lũy kế của các nhóm trong kết quả.",
      box: "Hộp từ Q1 đến Q3, vạch giữa là trung vị. Râu chạm điểm xa nhất trong phạm vi 1,5 IQR.",
      funnel: "So sánh quy mô từng bước theo thứ tự đã chọn với bước đầu tiên.",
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
        "Bars are sorted by size. The line shows the cumulative share of groups in the result.",
      box: "The box spans Q1 to Q3 and the center line shows the median. Whiskers reach the last points within 1.5 IQR.",
      funnel: "Compare each step in the selected sequence with the first step.",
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
    waterfall: [copy.stepType, copy.increment, copy.cumulative],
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
    anomaly: [measureLabel, copy.anomalies],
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
      case "box":
        if (data.boxPrecomputed)
          return point.original.map((_, index) => metric(point, index));
        return [
          ...point.values.slice(0, 5).map((value) => number.format(value)),
          point.values
            .slice(5)
            .map((value) => number.format(value))
            .join(", ") || "—",
          number.format(point.rows.length),
        ];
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
        return [metric(point), point.flagged ? copy.anomalies : "—"];
      case "calendar":
        return [point.missing ? copy.unavailable : metric(point)];
    }
  }
  const formatters = {
    locale: region,
    language,
    number: (value: number) => number.format(value),
    point: pointLabel,
    values,
    headers: headers[data.kind],
    words: copy,
  };
  const isWaterfall = data.kind === "waterfall";
  const chart = isWaterfall
    ? buildWaterfall(data, formatters)
    : buildAdvancedECharts(data, formatters);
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
      <div className="advanced-chart-surface">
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
