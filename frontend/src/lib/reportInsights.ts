import type { ChartSpec, Column, Query, QueryResult } from "../api/schema";
import type {
  MonthlyReport,
  MonthlyReportInput,
  MonthlyReportSection,
} from "../api/reportApi";
import { formatValue } from "./format";

export type ReportSectionKind =
  "OVERVIEW" | "BREAKDOWN" | "TREND" | "ADJUSTMENT";

type ReportInsightOptions = {
  kind: ReportSectionKind;
  dimension?: string | null;
  metricNames?: readonly string[];
  language: "vi" | "en";
  numberLocale?: string;
  title?: string;
  month?: string;
};

export type ReportInsightFact = {
  id: string;
  text: string;
  queryId: string;
  rowIndexes: number[];
  columns: string[];
  method?: string;
};

type ReportFollowUp = { label: string; question: string };

type ReportInsight = {
  chart: ChartSpec;
  facts: ReportInsightFact[];
  followUps: ReportFollowUp[];
};

type Cell = QueryResult["rows"][number][string];
type Decimal = { integer: bigint; scale: number };
type Observation = { index: number; value: number | string; exact: Decimal };
type DayObservation = Observation & { day: number };

const words = {
  vi: {
    overview: "Tổng quan",
    breakdown: "So sánh theo nhóm",
    trend: "Diễn biến theo ngày",
    adjustment: "Điều chỉnh",
    failed: "Truy vấn chưa trả về kết quả để diễn giải.",
    empty: "Không có bản ghi phù hợp trong khoảng thời gian đã chọn.",
    missing: "Các chỉ số trong phần này chưa có giá trị số.",
    partial: "Nhận xét chỉ dựa trên các dòng hiện có trong ảnh chụp kết quả.",
    sparse: "Một số ngày thiếu dữ liệu. Các ngày này không được tính là 0.",
    missingGroup: "Nhóm chưa xác định",
    singleDay:
      "Chỉ có một ngày có giá trị. Cần thêm dữ liệu để nhận xét diễn biến.",
    previous: "So với tháng trước",
    compare: (metric: string, month: string) =>
      `So sánh ${metric} trong ${month} với tháng liền trước.`,
    groups: "Xem mức chênh lệch giữa các nhóm",
    compareGroups: (metric: string, axis: string, month: string) =>
      `So sánh ${metric} theo ${axis} trong ${month}.`,
    days: "Đào sâu các ngày có biến động",
    compareDays: (metric: string, month: string) =>
      `So sánh ${metric} của những ngày có giá trị cao và thấp trong ${month}.`,
    max: (metric: string, label: string, value: string, scope: string) =>
      `${label} có ${metric} cao nhất ${scope}, ở mức ${value}.`,
    tie: (count: string, metric: string, value: string, scope: string) =>
      `${count} nhóm cùng có ${metric} cao nhất ${scope}, ở mức ${value}.`,
    scopeAll: "trong các nhóm có số liệu",
    scopeVisible: "trong các nhóm đang hiển thị",
    ends: (
      metric: string,
      from: string,
      v1: string,
      to: string,
      v2: string,
      rising: number,
    ) =>
      `${metric} ${rising > 0 ? "tăng" : rising < 0 ? "giảm" : "giữ nguyên"} giữa hai ngày quan sát ${from} (${v1}) và ${to} (${v2}).`,
    flag: (day: string, metric: string, value: string, direction: number) =>
      `${day} có ${metric} ${direction > 0 ? "cao" : "thấp"} khác thường so với các ngày có số liệu, ở mức ${value}.`,
    method:
      "Dấu hiệu cần xem lại khi z-score hiệu chỉnh theo trung vị và MAD vượt 3,5. Cần ít nhất 7 ngày liên tiếp có số liệu và MAD lớn hơn 0.",
  },
  en: {
    overview: "Overview",
    breakdown: "Comparison by group",
    trend: "Daily trend",
    adjustment: "Adjustments",
    failed: "The query has no result to interpret yet.",
    empty: "No records match the selected period.",
    missing: "No numeric values are available for these measures.",
    partial:
      "These observations describe the rows available in the result snapshot.",
    sparse: "Some days have missing data. Those days are left unmeasured.",
    missingGroup: "Unspecified group",
    singleDay:
      "Only one day has a recorded value. More data is needed to describe a trend.",
    previous: "Compare with the previous month",
    compare: (metric: string, month: string) =>
      `Compare ${metric} in ${month} with the previous month.`,
    groups: "Explore differences between groups",
    compareGroups: (metric: string, axis: string, month: string) =>
      `Compare ${metric} by ${axis} in ${month}.`,
    days: "Explore days with unusual values",
    compareDays: (metric: string, month: string) =>
      `Compare days with high and low ${metric} in ${month}.`,
    max: (metric: string, label: string, value: string, scope: string) =>
      `${label} had the highest ${metric} ${scope} at ${value}.`,
    tie: (count: string, metric: string, value: string, scope: string) =>
      `${count} groups tied for the highest ${metric} ${scope} at ${value}.`,
    scopeAll: "among groups with recorded values",
    scopeVisible: "among the groups shown",
    ends: (
      metric: string,
      from: string,
      v1: string,
      to: string,
      v2: string,
      rising: number,
    ) =>
      `${metric} ${rising > 0 ? "rose" : rising < 0 ? "fell" : "held steady"} between the observations on ${from} (${v1}) and ${to} (${v2}).`,
    flag: (day: string, metric: string, value: string, direction: number) =>
      `On ${day}, ${metric} was unusually ${direction > 0 ? "high" : "low"} at ${value} compared with the days measured.`,
    method:
      "Review a point when its median and MAD modified z-score exceeds 3.5. At least 7 consecutive observed days and a positive MAD are required.",
  },
};

function isMeasure(column: Column) {
  return (
    !["DIMENSION", "TIME"].includes(column.semanticRole) &&
    ["DECIMAL", "BIGINT", "FLOAT", "INTEGER"].includes(column.dataType)
  );
}

function isTime(column: Column) {
  return (
    column.semanticRole === "TIME" ||
    ["DATE", "TIMESTAMP"].includes(column.dataType)
  );
}

function decimal(value: string | number): Decimal | undefined {
  const text = String(value);
  const parts = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(text);
  if (!parts || text.length > 512) return undefined;
  const [, sign, whole, fraction = "", exponent = "0"] = parts;
  const scale = fraction.length - Number(exponent);
  if (!Number.isSafeInteger(scale) || Math.abs(scale) > 512) return undefined;
  const integer = BigInt(sign + whole + fraction);
  return scale < 0
    ? { integer: integer * 10n ** BigInt(-scale), scale: 0 }
    : { integer, scale };
}

function observe(result: QueryResult, column: Column): Observation[] {
  return result.rows.flatMap((row, index) => {
    const value = row[column.name];
    if (typeof value !== "string" && typeof value !== "number") return [];
    const exact = decimal(value);
    return exact ? [{ index, value, exact }] : [];
  });
}

function align(value: Decimal, scale: number) {
  return value.integer * 10n ** BigInt(scale - value.scale);
}

function compare(a: bigint, b: bigint) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareValue(a: Observation, b: Observation) {
  const scale = Math.max(a.exact.scale, b.exact.scale);
  return compare(align(a.exact, scale), align(b.exact, scale));
}

const dayLength = 86_400_000;

function dayStamp(value: Cell | undefined) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(?:$|T| )/.test(value))
    return undefined;
  const date = value.slice(0, 10);
  const day = Date.parse(date);
  if (
    !Number.isFinite(day) ||
    new Date(day).toISOString().slice(0, 10) !== date
  )
    return undefined;
  return day;
}

function summarizeDays(
  result: QueryResult,
  values: Observation[],
  axis: Column,
): DayObservation[] {
  return values
    .flatMap((value) => {
      const day = dayStamp(result.rows[value.index][axis.name]);
      return day === undefined ? [] : [{ ...value, day }];
    })
    .sort((a, b) => a.day - b.day);
}

function middlePairSum(values: bigint[]) {
  const sorted = [...values].sort(compare);
  return (
    sorted[Math.floor((sorted.length - 1) / 2)] +
    sorted[Math.floor(sorted.length / 2)]
  );
}

function absolute(value: bigint) {
  return value < 0n ? -value : value;
}

/** Modified z-score references NIST EDA §1.3.5.17. Compare exactly at the display threshold. */
function unusualDay(days: DayObservation[]) {
  const scale = Math.max(...days.map((day) => day.exact.scale));
  const values = days.map((day) => align(day.exact, scale));
  const median2 = middlePairSum(values);
  const deviations2 = values.map((value) => absolute(value * 2n - median2));
  const mad4 = middlePairSum(deviations2);
  if (mad4 === 0n) return undefined;
  let strongest = 0;
  for (let index = 1; index < days.length; index += 1) {
    if (deviations2[index] > deviations2[strongest]) strongest = index;
  }
  if (deviations2[strongest] * 2n * 6745n <= mad4 * 35000n) return undefined;
  return {
    day: days[strongest],
    direction: compare(values[strongest] * 2n, median2),
    indexes: days.map((day) => day.index),
  };
}

export function analyzeReportQuery(
  query: Pick<Query, "queryId" | "status" | "result">,
  options: ReportInsightOptions,
): ReportInsight {
  const copy = words[options.language];
  const month =
    options.month ??
    (options.language === "vi" ? "tháng báo cáo" : "the report month");
  const numberLocale =
    options.numberLocale || (options.language === "vi" ? "vi-VN" : "en-US");
  const titles = {
    OVERVIEW: copy.overview,
    BREAKDOWN: copy.breakdown,
    TREND: copy.trend,
    ADJUSTMENT: copy.adjustment,
  };
  const title = options.title || titles[options.kind];
  const out: ReportInsight = {
    chart: { type: "table", title, series: [] },
    facts: [],
    followUps: [],
  };
  function addFact(
    id: string,
    text: string,
    rowIndexes: number[] = [],
    columns: string[] = [],
    method?: string,
  ) {
    out.facts.push({
      id,
      text,
      queryId: query.queryId,
      rowIndexes,
      columns,
      ...(method ? { method } : {}),
    });
  }

  const result = query.result;
  if (query.status !== "SUCCESS" || !result) {
    addFact("failed", copy.failed);
    return out;
  }
  if (!result.rows.length) {
    addFact("empty", copy.empty);
    return out;
  }

  const requested = options.metricNames?.length
    ? options.metricNames.map((name) =>
        result.columns.find((column) => column.name === name),
      )
    : result.columns;
  const measures = requested.filter(
    (column): column is Column => column !== undefined && isMeasure(column),
  );
  const populated = measures
    .map((column) => ({ column, values: observe(result, column) }))
    .filter(({ values }) => values.length > 0);
  const primary = populated[0];
  if (!primary) {
    addFact("missing", copy.missing);
    return out;
  }

  const partial =
    result.truncated || result.rows.length !== result.returnedRowCount;
  if (partial) addFact("partial", copy.partial);
  const { column, values } = primary;
  const label = (item: Column) => item.label || item.name;
  const measure = label(column);
  const format = (observation: Observation, source: Column) => {
    const unit = source.unit?.trim();
    return (
      formatValue(observation.value, source, numberLocale) +
      (unit && unit !== "count" ? ` ${unit}` : "")
    );
  };
  const series = (source: Column) => ({
    column: source.name,
    label: label(source),
  });
  if (options.kind === "OVERVIEW" || options.kind === "ADJUSTMENT") {
    if (result.rows.length === 1 && result.returnedRowCount === 1) {
      for (const item of populated) {
        addFact(
          `value-${item.column.name}`,
          `${label(item.column)} · ${format(item.values[0], item.column)}`,
          [0],
          [item.column.name],
        );
      }
      if (result.columns.length === 1)
        out.chart = { type: "number", title, series: [series(column)] };
      if (options.kind === "OVERVIEW")
        out.followUps.push({
          label: copy.previous,
          question: copy.compare(measure, month),
        });
    }
    return out;
  }

  const selectedAxis = result.columns.find(
    (item) => item.name === options.dimension,
  );
  const axis =
    options.kind === "TREND"
      ? selectedAxis && isTime(selectedAxis)
        ? selectedAxis
        : result.columns.find(isTime)
      : selectedAxis ||
        result.columns.find(
          (item) =>
            item.semanticRole === "DIMENSION" || item.dataType === "STRING",
        );
  if (!axis || axis.name === column.name) return out;
  const comparable = column.unit?.trim()
    ? populated
        .filter((item) => item.column.unit?.trim() === column.unit?.trim())
        .slice(0, 4)
    : [primary];
  const canPlot = comparable.every((item) =>
    item.values.every(({ value }) => {
      const number = Number(value);
      return (
        Number.isFinite(number) && Math.abs(number) <= Number.MAX_SAFE_INTEGER
      );
    }),
  );
  if (options.kind === "BREAKDOWN") {
    if (canPlot)
      out.chart = {
        type: comparable.length === 1 ? "bar" : "grouped-bar",
        title,
        x: axis.name,
        series: comparable.map((item) => series(item.column)),
      };
    if (values.length >= 2) {
      const largest = values.reduce((best, item) =>
        compareValue(best, item) < 0 ? item : best,
      );
      const tied = values.filter((item) => compareValue(largest, item) === 0);
      const category = result.rows[largest.index][axis.name];
      const group =
        category == null || category === ""
          ? copy.missingGroup
          : formatValue(category, axis, numberLocale);
      const scope = partial ? copy.scopeVisible : copy.scopeAll;
      const formatted = format(largest, column);
      addFact(
        "leading-group",
        tied.length === 1
          ? copy.max(measure, group, formatted, scope)
          : copy.tie(
              new Intl.NumberFormat(numberLocale).format(tied.length),
              measure,
              formatted,
              scope,
            ),
        tied.map((item) => item.index),
        [axis.name, column.name],
      );
    }
    out.followUps.push({
      label: copy.groups,
      question: copy.compareGroups(measure, label(axis), month),
    });
    return out;
  }

  const days = summarizeDays(result, values, axis);
  const measuredDays = new Set(days.map((day) => day.day));
  const dateRows = result.rows.map((row) => dayStamp(row[axis.name]));
  const hasUniqueDays =
    dateRows.every((day) => day !== undefined) &&
    new Set(dateRows).size === dateRows.length;
  if (canPlot && hasUniqueDays && measuredDays.size > 1)
    out.chart = {
      type: "line",
      title,
      x: axis.name,
      series: comparable.map((item) => series(item.column)),
    };
  if (!hasUniqueDays || measuredDays.size === 0) return out;
  if (measuredDays.size === 1) {
    addFact(
      "single-day",
      copy.singleDay,
      [days[0].index],
      [axis.name, column.name],
    );
    return out;
  }

  const dayFormat = new Intl.DateTimeFormat(numberLocale, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  const first = days[0];
  const last = days[days.length - 1];
  const sparse =
    days.length !== result.rows.length ||
    days.length !== 1 + (last.day - first.day) / dayLength;
  if (sparse)
    addFact(
      "sparse",
      copy.sparse,
      days.map((day) => day.index),
      [axis.name, column.name],
    );
  addFact(
    "endpoints",
    copy.ends(
      measure,
      dayFormat.format(first.day),
      format(first, column),
      dayFormat.format(last.day),
      format(last, column),
      compareValue(last, first),
    ),
    [first.index, last.index],
    [axis.name, column.name],
  );
  if (!partial && !sparse && days.length >= 7) {
    const flag = unusualDay(days);
    if (flag)
      addFact(
        "unusual-day",
        copy.flag(
          dayFormat.format(flag.day.day),
          measure,
          format(flag.day, column),
          flag.direction,
        ),
        flag.indexes,
        [axis.name, column.name],
        copy.method,
      );
  }
  out.followUps.push({
    label: copy.days,
    question: copy.compareDays(measure, month),
  });
  return out;
}

type ResolvedValue = { column: Column; value: Decimal };
type GroupChange = { key: string; label: string; delta: Decimal };
export type MonthlyComparison = {
  previous: ResolvedValue;
  current: ResolvedValue;
  delta: Decimal;
  breakdowns: {
    dimension: string;
    label: string;
    declines: GroupChange[];
  }[];
  requestedBreakdowns: number;
};

function previousMonth(start: string) {
  if (!/^\d{4}-(?:0[1-9]|1[0-2])-01$/.test(start)) return undefined;
  const date = new Date(start);
  date.setUTCMonth(date.getUTCMonth() - 1);
  const month = date.toISOString().slice(0, 10);
  return month.startsWith("0000") || !/^\d{4}/.test(month) ? undefined : month;
}

function hasClosedPeriod(report: MonthlyReport) {
  // A month begun before the warehouse's calendar boundary is not comparable to a full month.
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: report.timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(report.createdAt));
  } catch (error) {
    if (error instanceof RangeError) return false;
    throw error;
  }
  const part = (key: string) => parts.find(({ type }) => type === key)?.value;
  return (
    `${part("year")?.padStart(4, "0")}-${part("month")}-${part("day")}` >=
    report.period.endExclusive
  );
}

function fullMetricResult(
  report: MonthlyReport,
  section: MonthlyReportSection | undefined,
) {
  if (!section || section.errors.length) return undefined;
  const matches = section.queries.filter(
    (query) =>
      query.selectedMetrics.length === 1 &&
      query.selectedMetrics[0] === report.metric,
  );
  if (matches.length !== 1) return undefined;
  const query = matches[0];
  const result = query.result;
  if (
    query.status !== "SUCCESS" ||
    query.datasetId !== report.datasetId ||
    query.schemaVersion !== report.schemaVersion ||
    query.semanticVersion !== report.semanticVersion ||
    !result ||
    result.truncated ||
    result.page !== 1 ||
    result.rows.length !== result.returnedRowCount
  )
    return undefined;
  const column = result.columns.find(
    (item) => item.name === report.metric && isMeasure(item),
  );
  if (!column) return undefined;
  const values = observe(result, column);
  return values.length === result.rows.length
    ? { result, column, values }
    : undefined;
}

function total(report: MonthlyReport): ResolvedValue | undefined {
  const metric = fullMetricResult(
    report,
    report.sections.find(({ kind }) => kind === "OVERVIEW"),
  );
  if (!metric || metric.values.length !== 1) return undefined;
  return { column: metric.column, value: metric.values[0].exact };
}

function subtract(a: Decimal, b: Decimal): Decimal {
  const scale = Math.max(a.scale, b.scale);
  return { scale, integer: align(a, scale) - align(b, scale) };
}

function sum(values: readonly Observation[]): Decimal {
  return values.reduce(
    (running, { exact }) => {
      const scale = Math.max(running.scale, exact.scale);
      return { integer: align(running, scale) + align(exact, scale), scale };
    },
    { integer: 0n, scale: 0 },
  );
}

function reconciledGroups(
  report: MonthlyReport,
  section: MonthlyReportSection,
  expected: ResolvedValue,
) {
  const groups = fullMetricResult(report, section);
  if (
    !groups ||
    groups.column.unit !== expected.column.unit ||
    !groups.values.length ||
    subtract(sum(groups.values), expected.value).integer !== 0n
  )
    return undefined;
  const axis = groups.result.columns.find(
    (column) =>
      column.name === section.dimension && column.semanticRole === "DIMENSION",
  );
  if (!axis) return undefined;
  const entries = new Map<Cell, Decimal>();
  for (const { index, exact } of groups.values) {
    const label = groups.result.rows[index][axis.name];
    // Missing labels or duplicate keys do not establish a stable partition.
    if (label === null || label === undefined || entries.has(label))
      return undefined;
    entries.set(label, exact);
  }
  return { axis, entries };
}

// Without an additivity field only a simple SUM of a physical column is attested.
const identifier =
  '(?:"(?:[^"]|"")+"|`(?:[^`]|\`\`)+`|\\[(?:[^\\]]|\\]\\])+\\]|[\\p{L}_][\\p{L}\\p{N}_$]*)';
const directSumExpression = new RegExp(
  `^\\s*SUM\\s*\\(\\s*${identifier}(?:\\s*\\.\\s*${identifier}){0,2}\\s*\\)\\s*$`,
  "iu",
);

export function monthlyComparisonInput(
  report: MonthlyReport,
): MonthlyReportInput | undefined {
  const referenceDate = previousMonth(report.period.startInclusive);
  const value = total(report);
  if (!referenceDate || !value || !hasClosedPeriod(report)) return undefined;
  const definition = report.metrics.find(({ name }) => name === report.metric);
  const breakdowns =
    definition && directSumExpression.test(definition.expression)
      ? report.sections.flatMap((section) =>
          section.kind === "BREAKDOWN" &&
          section.dimension &&
          reconciledGroups(report, section, value)
            ? [section.dimension]
            : [],
        )
      : [];
  return {
    question: report.question,
    metric: report.metric,
    timeDimension: report.timeDimension,
    overviewMetrics: [],
    breakdowns,
    adjustmentMetrics: [],
    schemaVersion: report.schemaVersion,
    semanticVersion: report.semanticVersion,
    referenceDate,
  };
}

export function compareMonthlyReports(
  currentReport: MonthlyReport,
  previousReport: MonthlyReport,
  numberLocale: string,
): MonthlyComparison | undefined {
  const input = monthlyComparisonInput(currentReport);
  if (
    !input ||
    previousReport.datasetId !== currentReport.datasetId ||
    previousReport.metric !== input.metric ||
    previousReport.timeDimension !== input.timeDimension ||
    previousReport.timezone !== currentReport.timezone ||
    previousReport.schemaVersion !== input.schemaVersion ||
    previousReport.semanticVersion !== input.semanticVersion ||
    previousReport.period.startInclusive !== input.referenceDate ||
    previousReport.period.endExclusive !==
      currentReport.period.startInclusive ||
    !hasClosedPeriod(previousReport)
  )
    return undefined;

  const previousDefinition = previousReport.metrics.find(
    ({ name }) => name === input.metric,
  );
  const currentDefinition = currentReport.metrics.find(
    ({ name }) => name === input.metric,
  );
  const current = total(currentReport);
  const previous = total(previousReport);
  if (
    !current ||
    !previous ||
    !currentDefinition ||
    !previousDefinition ||
    currentDefinition.expression !== previousDefinition.expression ||
    currentDefinition.unit !== previousDefinition.unit ||
    current.column.unit !== previous.column.unit
  )
    return undefined;

  const delta = subtract(current.value, previous.value);
  const sections = currentReport.sections.filter(
    ({ kind }) => kind === "BREAKDOWN",
  );
  const breakdowns =
    delta.integer < 0n
      ? sections.flatMap((section) => {
          if (
            !section.dimension ||
            !input.breakdowns.includes(section.dimension)
          )
            return [];
          const earlier = previousReport.sections.find(
            (candidate) =>
              candidate.kind === "BREAKDOWN" &&
              candidate.dimension === section.dimension,
          );
          const before =
            earlier && reconciledGroups(previousReport, earlier, previous);
          const after = reconciledGroups(currentReport, section, current);
          if (!before || !after || before.axis.dataType !== after.axis.dataType)
            return [];
          const declines = [...before.entries].flatMap(([key, value]) => {
            // Compare only exact matching keys. The database's collation may change a group's label.
            const later = after.entries.get(key);
            if (!later) return [];
            const delta = subtract(later, value);
            return delta.integer < 0n
              ? [
                  {
                    key: JSON.stringify(key),
                    label: formatValue(key, after.axis, numberLocale),
                    delta,
                  },
                ]
              : [];
          });
          declines.sort((a, b) =>
            compare(subtract(a.delta, b.delta).integer, 0n),
          );
          return [
            {
              dimension: section.dimension,
              label: section.dimensionLabel || section.dimension,
              declines: declines.slice(0, 3),
            },
          ];
        })
      : [];
  return {
    current,
    previous,
    delta,
    breakdowns,
    requestedBreakdowns: sections.length,
  };
}

export function formatComparisonValue(
  value: Decimal,
  column: Column,
  numberLocale: string,
) {
  const negative = value.integer < 0n;
  const digits = absolute(value.integer)
    .toString()
    .padStart(value.scale + 1, "0");
  const fixed = value.scale
    ? `${digits.slice(0, -value.scale)}.${digits.slice(-value.scale)}`
    : digits;
  const text = formatValue(
    (negative ? "-" : "") + fixed,
    { ...column, dataType: "DECIMAL" },
    numberLocale,
  );
  return column.unit?.trim() && column.unit !== "count"
    ? `${text} ${column.unit}`
    : text;
}
