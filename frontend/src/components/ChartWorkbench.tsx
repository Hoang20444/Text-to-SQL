import { useMemo, useState } from "react";
import { BarChart3, ChevronDown, SlidersHorizontal } from "lucide-react";
import { ChartSchema, type ChartSpec, type QueryResult } from "../api/schema";
import { useLocale } from "../app/providers";
import { Button, Field, Notice } from "./ui";
import {
  SnapshotTable,
  Visualization,
  useChartCopy,
  validateChart,
} from "./Visualization";
import {
  chartCatalogue,
  catalogueKinds,
  chartTitle,
  eligibleColumns,
  inferLongChartFields,
  isCatalogueKind,
  measureSlots,
  multiSeriesLimit,
  supportsMultiAxis,
  pivotCategory,
  requestedChartFields,
  requestedChartKind,
  type CatalogueKind,
  type FieldMapping,
} from "../lib/chartCatalogue";
import { IntermediateChart } from "./IntermediateChart";
import { AdvancedChart } from "./AdvancedChart";
import "./chart-workbench.css";

const words = {
  open: ["Chọn kiểu biểu đồ", "Choose chart type"],
  close: ["Về biểu đồ mặc định", "Back to the default chart"],
  format: ["Loại biểu đồ", "Chart type"],
  fields: ["Cột dữ liệu", "Data fields"],
  setup: ["Thiết lập cột", "Data mapping"],
  boxInput: ["Dữ liệu cho hộp phân phối", "Box plot input"],
  raw: ["Từng quan sát", "Raw observations"],
  summary: ["Thống kê đã tính", "Precomputed summary"],
  bins: ["Số khoảng", "Bin count"],
  auto: ["Tự động", "Automatic"],
  badBins: ["Chọn từ 2 đến 40 khoảng.", "Select from 2 to 40 bins."],
  choose: ["Chọn cột", "Select a column"],
  optional: ["Tùy chọn", "Optional"],
  missing: [
    "Chọn đủ cột phù hợp để vẽ biểu đồ.",
    "Select the required columns to draw the chart.",
  ],
  distinct: [
    "Chọn một cột khác nhau cho mỗi vai trò.",
    "Select a different column for each role.",
  ],
  series: ["Chuỗi dữ liệu", "Data series"],
  unit: ["Đơn vị", "Unit"],
  allSeries: ["Chọn tất cả chỉ số", "Select all measures"],
  clearSeries: ["Bỏ chọn tất cả", "Clear series"],
  selectSeries: ["Chọn từ 1 đến 24 chuỗi.", "Select from 1 to 24 series."],
  unitHelp: [
    "Mỗi đơn vị có một trục, tối đa ba. Dùng đơn vị thật của dữ liệu.",
    "Each unit uses its own axis, with up to three units. Enter the actual data units.",
  ],
  untyped: [
    "Các chuỗi chưa có đơn vị khai báo. Chỉ đọc chung một trục nếu chúng cùng thang đo.",
    "These series have no declared units. Read them on one axis when they share a scale.",
  ],
  groups: [
    "Cần 2–24 nhóm và tối đa một dòng cho mỗi cặp hạng mục–nhóm trong snapshot đầy đủ.",
    "Use 2–24 groups and at most one row per category and group in a complete snapshot.",
  ],
  twoMeasures: [
    "Chọn một cột nhóm hoặc ít nhất hai chỉ số.",
    "Select a group column or at least two measures.",
  ],
  cohort: [
    "Các bước đếm cùng một tập đối tượng theo đúng thứ tự",
    "Steps count the same cohort in sequence",
  ],
  cohortHelp: [
    "Đối chiếu định nghĩa các bước trong SQL trước khi xác nhận. Hệ thống chỉ kiểm được số lượng và thứ tự từ kết quả.",
    "Check each stage definition in SQL before confirming. The result can establish counts and order only.",
  ],
  inspect: ["Xem dữ liệu truy vấn", "View query data"],
  rows: ["dòng nguồn", "source rows"],
  limited: ["Kết quả có giới hạn dòng", "Result has a row limit"],
  by: ["theo", "by"],
  basic: ["Level 1 · Cơ bản", "Level 1 · Basic"],
  intermediate: ["Level 2 · Phân tích", "Level 2 · Intermediate"],
  advanced: ["Level 3 · Chuyên sâu", "Level 3 · Advanced"],
} as const;

const levelNames = ["basic", "intermediate", "advanced"] as const;
const boxFields = [
  { field: "lower", label: ["Râu dưới", "Lower whisker"], columns: "number" },
  {
    field: "quartileOne",
    label: ["Tứ phân vị thứ nhất (Q1)", "First quartile (Q1)"],
    columns: "number",
  },
  { field: "value", label: ["Trung vị", "Median (Q2)"], columns: "number" },
  {
    field: "quartileThree",
    label: ["Tứ phân vị thứ ba (Q3)", "Third quartile (Q3)"],
    columns: "number",
  },
  { field: "upper", label: ["Râu trên", "Upper whisker"], columns: "number" },
] as const;

function initial(
  kind: CatalogueKind,
  result: QueryResult,
  hint?: ChartSpec,
  question?: string,
): FieldMapping {
  const fields: FieldMapping =
    !hint && ["stacked-bar", "grouped-bar", "bump"].includes(kind)
      ? inferLongChartFields(result)
      : {};
  for (const [index, slot] of measureSlots.entries()) {
    const column = hint?.series[index]?.column;
    if (column) fields[slot] = column;
  }
  if (hint?.x) {
    if (kind === "histogram") fields.value ??= hint.x;
    else fields.x = hint.x;
  }
  if (hint?.group) fields.group = hint.group;
  if (hint?.order) fields.order = hint.order;
  if (question)
    Object.assign(fields, requestedChartFields(question, kind, result.columns));
  const definition = chartCatalogue[kind];
  const used = new Set<string>();
  for (const { field, columns, ...input } of definition.inputs) {
    const options = eligibleColumns(result.columns, columns);
    const chosen = fields[field];
    if (
      chosen &&
      options.some((column) => column.name === chosen) &&
      !used.has(chosen)
    ) {
      used.add(chosen);
      continue;
    }
    delete fields[field];
    const remaining = options.filter((column) => !used.has(column.name));
    const inferred =
      columns === "dimension"
        ? remaining.filter((column) => column.semanticRole !== "METRIC")
        : columns === "period"
          ? remaining.filter(
              (column) =>
                column.semanticRole === "TIME" ||
                ["DATE", "TIMESTAMP"].includes(column.dataType),
            )
          : remaining;
    const named =
      field === "order"
        ? remaining.find((column) =>
            /^(stage_?)?(order|index|position|step_number)$/i.test(column.name),
          )
        : kind === "candlestick" && field !== "x"
          ? remaining.find(
              (column) =>
                column.name.toLowerCase() === input.label[1].toLowerCase(),
            )
          : undefined;
    const preferred =
      columns === "number"
        ? inferred.filter((column) => column.semanticRole === "METRIC")
        : columns === "dimension"
          ? inferred.filter((column) => column.semanticRole === "DIMENSION")
          : inferred;
    const match =
      named ||
      (!("optional" in input) && field !== "order"
        ? preferred.length === 1
          ? preferred[0]
          : inferred.length === 1
            ? inferred[0]
            : undefined
        : undefined);
    if (match) {
      fields[field] = match.name;
      used.add(match.name);
    }
  }
  return fields;
}

export function ChartWorkbench({
  result,
  spec,
  question,
}: {
  result: QueryResult;
  spec: unknown;
  question?: string;
}) {
  const { locale } = useLocale();
  const translate = useChartCopy();
  const language = locale === "en" ? "en" : "vi";
  const l = language === "en" ? 1 : 0;
  const label = (key: keyof typeof words) => words[key][l];
  const candidate = useMemo(() => ChartSchema.safeParse(spec), [spec]);
  const hint = candidate.success ? candidate.data : undefined;
  const requested = question ? requestedChartKind(question) : undefined;
  const recommended = isCatalogueKind(hint?.type) ? hint.type : undefined;
  const suggested = requested ?? recommended;
  const [expanded, setExpanded] = useState(
    Boolean(
      requested ||
      (recommended &&
        (chartCatalogue[recommended].level > 1 ||
          (supportsMultiAxis(recommended) &&
            (hint?.group || (hint?.series.length ?? 0) > 1)))),
    ),
  );
  const [kind, setKind] = useState<CatalogueKind>(suggested ?? "column");
  const [editFields, setEditFields] = useState(false);
  const [summaryBox, setSummaryBox] = useState(false);
  const [openData, setOpenData] = useState(false);
  const [verifiedCohort, setVerifiedCohort] = useState<string>();
  const [binsInput, setBinsInput] = useState(hint?.bins?.toString() ?? "");
  const bins = binsInput === "" ? undefined : Number(binsInput);
  const invalidBins =
    kind === "histogram" &&
    bins !== undefined &&
    (!Number.isInteger(bins) || bins < 2 || bins > 40);
  const [seriesSelections, setSeriesSelections] = useState<
    Partial<Record<CatalogueKind, string[]>>
  >({});
  const [seriesUnits, setSeriesUnits] = useState<Record<string, string>>({});
  const [mappings, update] = useState<
    Partial<Record<CatalogueKind, FieldMapping>>
  >({});
  const initialFields = useMemo(
    () =>
      initial(
        kind,
        result,
        suggested === kind &&
          (kind === recommended || (kind === "column" && hint?.type === "bar"))
          ? hint
          : undefined,
        requested === kind ? question : undefined,
      ),
    [kind, result, suggested, recommended, hint, requested, question],
  );
  const fields = mappings[kind] ?? initialFields;
  const supportsPivot =
    kind === "line" ||
    kind === "grouped-bar" ||
    kind === "stacked-bar" ||
    kind === "area";
  const wide = supportsMultiAxis(kind) && !fields.group;
  const seriesOptions = wide
    ? eligibleColumns(result.columns, "number").filter(
        (column) => column.name !== fields.x,
      )
    : [];
  const hintedSeries =
    kind === recommended
      ? (hint?.series
          .map(({ column }) => column)
          .filter((name) =>
            seriesOptions.some((column) => column.name === name),
          ) ?? [])
      : [];
  const knownMetrics = seriesOptions.filter(
    (column) => column.semanticRole === "METRIC",
  );
  const inferredSeries =
    knownMetrics.length > 0 && knownMetrics.length <= multiSeriesLimit
      ? knownMetrics.map((column) => column.name)
      : fields.value
        ? [fields.value]
        : [];
  const explicitSeries = (
    seriesSelections[kind] ??
    (hintedSeries.length ? hintedSeries : inferredSeries)
  ).filter((name) => seriesOptions.some((column) => column.name === name));
  const sourceInputs =
    kind === "box" && summaryBox
      ? [...chartCatalogue.box.inputs.slice(0, 2), ...boxFields]
      : chartCatalogue[kind].inputs;
  const inputs = sourceInputs.filter(
    (input) =>
      !(wide && input.field === "value") &&
      !(
        supportsPivot &&
        fields.group &&
        ["second", "third", "fourth"].includes(input.field)
      ),
  );
  const activeFields = Object.fromEntries(
    inputs.map((input) => [input.field, fields[input.field]]),
  ) as FieldMapping;
  const changes = (field: keyof FieldMapping, value: string) =>
    update((previous) => ({
      ...previous,
      [kind]: { ...fields, [field]: value },
    }));
  const bulkSeries = (knownMetrics.length ? knownMetrics : seriesOptions).map(
    (column) => column.name,
  );
  const selected = inputs.map(({ field }) => fields[field]).filter(Boolean);
  const missing = inputs.some(
    (input) =>
      (!("optional" in input) || fields[input.field]) &&
      !eligibleColumns(result.columns, input.columns).some(
        (column) => column.name === fields[input.field],
      ),
  );
  const duplicate = new Set(selected).size !== selected.length;
  const seriesMissing =
    wide &&
    (explicitSeries.length === 0 || explicitSeries.length > multiSeriesLimit);
  const missingUnits =
    wide &&
    explicitSeries.some((name) =>
      Boolean(
        seriesUnits[name]?.trim() ||
        seriesOptions.find((column) => column.name === name)?.unit,
      ),
    ) &&
    explicitSeries.some(
      (name) =>
        !seriesUnits[name]?.trim() &&
        !seriesOptions.find((column) => column.name === name)?.unit,
    );
  const requiresMapping =
    missing || duplicate || invalidBins || seriesMissing || missingUnits;
  const chartName = chartTitle(kind, language);
  const fieldLabel = (field?: string) => {
    const column = result.columns.find((candidate) => candidate.name === field);
    return column?.label || column?.name;
  };
  const dimensionLabel = fieldLabel(fields.x);
  const measureLabel = fieldLabel(
    wide && explicitSeries.length === 1 ? explicitSeries[0] : fields.value,
  );
  const multiMeasureHeading =
    wide && explicitSeries.length > 1
      ? `${new Intl.NumberFormat(navigator.language).format(explicitSeries.length)} ${label("series").toLowerCase()}`
      : "";
  const analysisHeading =
    !requiresMapping && kind === "candlestick" && dimensionLabel
      ? `${chartName} ${label("by")} ${dimensionLabel}`
      : !requiresMapping &&
          (multiMeasureHeading || measureLabel) &&
          dimensionLabel
        ? `${multiMeasureHeading || measureLabel} ${label("by")} ${dimensionLabel}`
        : !requiresMapping && kind === "histogram" && measureLabel
          ? measureLabel
          : chartName;
  const cohortKey = JSON.stringify([fields.x, fields.value, fields.order]);
  const needsCohort = kind === "funnel" && verifiedCohort !== cohortKey;
  return (
    <div className="chart-workbench">
      <header className="chart-workbench-nav">
        {expanded && (
          <div className="chart-workbench-heading">
            <div>
              <p className="chart-workbench-kicker">
                {analysisHeading === chartName
                  ? label(levelNames[chartCatalogue[kind].level - 1])
                  : chartName}
              </p>
              <h2>{analysisHeading}</h2>
            </div>
            <div className="chart-workbench-controls">
              <Field label={label("format")}>
                <select
                  value={kind}
                  onChange={(event) => {
                    setKind(event.target.value as CatalogueKind);
                    setEditFields(false);
                  }}
                >
                  {levelNames.map((name, index) => (
                    <optgroup key={name} label={label(name)}>
                      {catalogueKinds
                        .filter(
                          (item) => chartCatalogue[item].level === index + 1,
                        )
                        .map((item) => (
                          <option key={item} value={item}>
                            {chartTitle(item, language)}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              </Field>
              <Button
                aria-expanded={requiresMapping || editFields}
                onClick={() => setEditFields(!editFields)}
                disabled={requiresMapping}
              >
                <SlidersHorizontal size={16} aria-hidden="true" />
                {label("setup")}
                <ChevronDown size={14} aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
        <Button
          className="chart-view-reset"
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
        >
          {expanded ? <BarChart3 size={17} /> : <SlidersHorizontal size={17} />}
          {label(expanded ? "close" : "open")}
        </Button>
      </header>
      {expanded ? (
        <>
          <fieldset
            className="chart-workbench-fields"
            hidden={!requiresMapping && !editFields}
          >
            <legend>{label("fields")}</legend>
            {kind === "box" && (
              <Field label={label("boxInput")}>
                <select
                  value={summaryBox ? "summary" : "raw"}
                  onChange={(event) =>
                    setSummaryBox(event.target.value === "summary")
                  }
                >
                  <option value="raw">{label("raw")}</option>
                  <option value="summary">{label("summary")}</option>
                </select>
              </Field>
            )}
            {inputs.map((input) => (
              <Field key={input.field} label={input.label[l]}>
                <select
                  value={fields[input.field] ?? ""}
                  onChange={(event) => changes(input.field, event.target.value)}
                >
                  <option value="">
                    {"optional" in input ? label("optional") : label("choose")}
                  </option>
                  {eligibleColumns(result.columns, input.columns).map(
                    (column) => (
                      <option key={column.name} value={column.name}>
                        {column.label || column.name}
                      </option>
                    ),
                  )}
                </select>
              </Field>
            ))}
            {wide && (
              <fieldset className="chart-series-picker">
                <legend>{label("series")}</legend>
                <div className="chart-series-heading">
                  <p>{label("unitHelp")}</p>
                  <div>
                    <Button
                      disabled={
                        bulkSeries.length === 0 ||
                        bulkSeries.length > multiSeriesLimit ||
                        (explicitSeries.length === bulkSeries.length &&
                          bulkSeries.every((name) =>
                            explicitSeries.includes(name),
                          ))
                      }
                      onClick={() =>
                        setSeriesSelections((previous) => ({
                          ...previous,
                          [kind]: bulkSeries,
                        }))
                      }
                    >
                      {label("allSeries")}
                    </Button>
                    <Button
                      disabled={!explicitSeries.length}
                      onClick={() =>
                        setSeriesSelections((previous) => ({
                          ...previous,
                          [kind]: [],
                        }))
                      }
                    >
                      {label("clearSeries")}
                    </Button>
                  </div>
                </div>
                <div className="chart-series-options">
                  {seriesOptions.map((column) => {
                    const isSelected = explicitSeries.includes(column.name);
                    const name = column.label || column.name;
                    return (
                      <div key={column.name} className="chart-series-option">
                        <label>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={
                              !isSelected &&
                              explicitSeries.length >= multiSeriesLimit
                            }
                            onChange={(event) =>
                              setSeriesSelections((previous) => ({
                                ...previous,
                                [kind]: event.target.checked
                                  ? [...explicitSeries, column.name]
                                  : explicitSeries.filter(
                                      (value) => value !== column.name,
                                    ),
                              }))
                            }
                          />
                          {name}
                        </label>
                        {column.unit ? (
                          <span>{column.unit}</span>
                        ) : (
                          isSelected &&
                          explicitSeries.length > 1 && (
                            <input
                              type="text"
                              aria-label={`${label("unit")} · ${name}`}
                              maxLength={24}
                              value={seriesUnits[column.name] ?? ""}
                              placeholder={label("unit")}
                              onChange={(event) =>
                                setSeriesUnits((previous) => ({
                                  ...previous,
                                  [column.name]: event.target.value,
                                }))
                              }
                            />
                          )
                        )}
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            )}
            {kind === "histogram" && (
              <Field label={label("bins")}>
                <input
                  type="number"
                  min={2}
                  max={40}
                  step={1}
                  value={binsInput}
                  placeholder={label("auto")}
                  aria-invalid={invalidBins}
                  onChange={(event) => setBinsInput(event.target.value)}
                />
              </Field>
            )}
          </fieldset>
          {kind === "funnel" && !requiresMapping && (
            <div className="chart-cohort">
              <label>
                <input
                  type="checkbox"
                  checked={!needsCohort}
                  onChange={(event) =>
                    setVerifiedCohort(
                      event.target.checked ? cohortKey : undefined,
                    )
                  }
                />
                {label("cohort")}
              </label>
              <p>{label("cohortHelp")}</p>
            </div>
          )}
          {wide &&
            explicitSeries.length > 1 &&
            !missingUnits &&
            !explicitSeries.some((name) =>
              Boolean(
                seriesUnits[name]?.trim() ||
                seriesOptions.find((column) => column.name === name)?.unit,
              ),
            ) && <p className="chart-unit-note">{label("untyped")}</p>}
          {requiresMapping ? (
            <Notice tone="warning">
              {missingUnits
                ? translate(
                    "Khai báo đơn vị cho mọi chuỗi trước khi ghép với các chuỗi đã có đơn vị.",
                  )
                : label(
                    invalidBins
                      ? "badBins"
                      : duplicate
                        ? "distinct"
                        : seriesMissing
                          ? "selectSeries"
                          : "missing",
                  )}
            </Notice>
          ) : (
            !needsCohort && (
              <section
                className={`chart-workbench-plot${kind === "number" ? " chart-workbench-plot--kpi" : ""}`}
                aria-label={chartName}
              >
                {kind !== "number" && (
                  <div className="chart-plot-context">
                    <span>
                      {new Intl.NumberFormat(navigator.language).format(
                        result.rows.length,
                      )}{" "}
                      {label("rows")}
                    </span>
                    {(result.truncated ||
                      result.rows.length < result.returnedRowCount) && (
                      <span className="chart-plot-limit">
                        {label("limited")}
                      </span>
                    )}
                  </div>
                )}
                <MappedChart
                  result={result}
                  kind={kind}
                  fields={activeFields}
                  wideMeasures={wide ? explicitSeries : undefined}
                  units={wide ? seriesUnits : undefined}
                  bins={bins}
                  language={language}
                  errors={{
                    groups: label("groups"),
                    twoMeasures: label("twoMeasures"),
                  }}
                  translate={translate}
                />
              </section>
            )
          )}
          <details
            className="chart-workbench-data"
            onToggle={(event) => setOpenData(event.currentTarget.open)}
          >
            <summary>{label("inspect")}</summary>
            {openData && <SnapshotTable result={result} />}
          </details>
        </>
      ) : (
        <Visualization
          spec={
            hint &&
            [
              "bar",
              "table",
              "grouped-bar",
              "stacked-bar",
              "column",
              "number",
              "line",
              "area",
              "pie",
              "donut",
            ].includes(hint.type)
              ? hint
              : null
          }
          result={result}
        />
      )}
    </div>
  );
}

function MappedChart({
  result,
  kind,
  fields,
  wideMeasures,
  units,
  bins,
  language,
  errors,
  translate,
}: {
  result: QueryResult;
  kind: CatalogueKind;
  fields: FieldMapping;
  wideMeasures?: string[];
  units?: Record<string, string>;
  bins?: number;
  language: "vi" | "en";
  errors: { groups: string; twoMeasures: string };
  translate: (word: string) => string;
}) {
  const title = chartTitle(kind, language);
  const measureIds =
    wideMeasures ??
    measureSlots
      .map((slot) => fields[slot])
      .filter((id): id is string => Boolean(id));
  const key = JSON.stringify([kind, fields, measureIds]);
  const value = fields.value!;
  if (
    kind === "scatter" ||
    kind === "bubble" ||
    kind === "histogram" ||
    kind === "heatmap" ||
    kind === "combo" ||
    kind === "treemap"
  ) {
    return (
      <IntermediateChart
        key={key}
        result={result}
        config={{
          kind,
          x: kind === "histogram" ? value : fields.x!,
          y: kind === "heatmap" ? fields.group : value,
          size: kind === "heatmap" ? value : fields.second,
          secondary: kind === "treemap" ? fields.group : fields.second,
          group:
            kind === "scatter" || kind === "bubble" ? fields.group : undefined,
          label:
            kind === "scatter" || kind === "bubble" ? fields.label : undefined,
          extraBar: kind === "combo" ? fields.third : undefined,
          bins: kind === "histogram" ? bins : undefined,
        }}
      />
    );
  }
  if (
    kind === "waterfall" ||
    kind === "pareto" ||
    kind === "box" ||
    kind === "funnel" ||
    kind === "bump" ||
    kind === "candlestick" ||
    kind === "anomaly" ||
    kind === "calendar"
  ) {
    return (
      <AdvancedChart
        key={key}
        result={result}
        config={{
          kind,
          dimension: fields.x!,
          measures: measureIds,
          series: fields.group,
          order: fields.order,
          volume: fields.volume,
          rank: fields.rank,
          waterfallMeasure: fields.movement,
          boxSummary:
            fields.lower &&
            fields.quartileOne &&
            fields.value &&
            fields.quartileThree &&
            fields.upper
              ? [
                  fields.lower,
                  fields.quartileOne,
                  fields.value,
                  fields.quartileThree,
                  fields.upper,
                ]
              : undefined,
        }}
        title={title}
      />
    );
  }
  if (units) {
    result = {
      ...result,
      columns: result.columns.map((column) => {
        const unit = units[column.name]?.trim();
        return unit && !column.unit ? { ...column, unit } : column;
      }),
    };
  }
  let x = fields.x;
  const names = measureIds.map(
    (id) => result.columns.find((column) => column.name === id)?.label || id,
  );
  let series = measureIds.map((column, index) => {
    const name = names[index];
    return {
      column,
      label:
        names.indexOf(name) === names.lastIndexOf(name)
          ? name
          : `${name} (${column})`,
    };
  });
  const grouped = kind === "grouped-bar" || kind === "stacked-bar";
  const sameMeasure = Boolean(
    (grouped || kind === "area" || kind === "line") && fields.group && x,
  );
  if (sameMeasure && x && fields.group) {
    if (series.length !== 1)
      return <Notice tone="warning">{errors.groups}</Notice>;
    const pivot = pivotCategory(result, x, fields.group, value);
    if (!pivot) return <Notice tone="warning">{errors.groups}</Notice>;
    result = pivot.result;
    series = pivot.series;
    x = "__chart_category";
  }
  if (grouped && series.length < 2)
    return <Notice tone="warning">{errors.twoMeasures}</Notice>;
  const spec = { type: kind, title, x, series };
  const validated = validateChart(spec, result, sameMeasure);
  if (validated.reason)
    return <Notice tone="warning">{translate(validated.reason)}</Notice>;
  return (
    <Visualization
      key={key}
      spec={spec}
      result={result}
      compact
      showRankControl={kind === "column"}
      columnLayout={kind === "grouped-bar"}
      sameMeasure={sameMeasure}
      hideModes
    />
  );
}
