import { useState } from "react";
import { BarChart3, SlidersHorizontal } from "lucide-react";
import { ChartSchema, type ChartSpec, type QueryResult } from "../api/schema";
import { useLocale } from "../app/providers";
import { Button, Field, Notice } from "./ui";
import { Visualization, validateChart } from "./Visualization";
import {
  chartCatalogue,
  catalogueKinds,
  chartTitle,
  eligibleColumns,
  isCatalogueKind,
  measureSlots,
  pivotCategory,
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
  groups: [
    "Cần 2–6 nhóm và tối đa một dòng cho mỗi cặp hạng mục–nhóm trong snapshot đầy đủ.",
    "Use 2–6 groups and at most one row per category and group in a complete snapshot.",
  ],
  twoMeasures: [
    "Chọn một cột nhóm hoặc ít nhất hai chỉ số.",
    "Select a group column or at least two measures.",
  ],
  unsupported: [
    "Các cột đã chọn chưa phù hợp với biểu đồ này. Thử đổi kiểu biểu đồ hoặc chọn lại cột.",
    "The current fields do not fit this chart. Try another chart or adjust your field selection.",
  ],
  basic: ["Level 1 · Cơ bản", "Level 1 · Basic"],
  intermediate: ["Level 2 · Phân tích", "Level 2 · Intermediate"],
  advanced: ["Level 3 · Chuyên sâu", "Level 3 · Advanced"],
} as const;

const levelNames = ["basic", "intermediate", "advanced"] as const;

function initial(
  kind: CatalogueKind,
  result: QueryResult,
  hint?: ChartSpec,
): FieldMapping {
  const fields: FieldMapping = {};
  for (const [index, slot] of measureSlots.entries()) {
    const column = hint?.series[index]?.column;
    if (column) fields[slot] = column;
  }
  if (hint?.x) {
    if (kind === "histogram") fields.value ??= hint.x;
    else fields.x = hint.x;
  }
  fields.group = hint?.group;
  fields.order = hint?.order;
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
    const match =
      named ||
      (!("optional" in input) && field !== "order" && inferred.length === 1
        ? inferred[0]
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
  const { locale, t } = useLocale();
  const language = locale === "en" ? "en" : "vi";
  const l = language === "en" ? 1 : 0;
  const label = (key: keyof typeof words) => words[key][l];
  const candidate = ChartSchema.safeParse(spec);
  const hint = candidate.success ? candidate.data : undefined;
  const requested = question ? requestedChartKind(question) : undefined;
  const recommended = isCatalogueKind(hint?.type) ? hint.type : undefined;
  const suggested = requested ?? recommended;
  const [expanded, setExpanded] = useState(
    Boolean(
      requested ||
      (recommended &&
        chartCatalogue[recommended].level > 1 &&
        recommended !== "grouped-bar"),
    ),
  );
  const [kind, setKind] = useState<CatalogueKind>(suggested ?? "column");
  const [binsInput, setBinsInput] = useState(hint?.bins?.toString() ?? "");
  const bins = binsInput === "" ? undefined : Number(binsInput);
  const invalidBins =
    kind === "histogram" &&
    bins !== undefined &&
    (!Number.isInteger(bins) || bins < 2 || bins > 40);
  const [mappings, update] = useState<
    Partial<Record<CatalogueKind, FieldMapping>>
  >({});
  const fields =
    mappings[kind] ??
    initial(
      kind,
      result,
      suggested === kind &&
        (kind === recommended || (kind === "column" && hint?.type === "bar"))
        ? hint
        : undefined,
    );
  const isGrouped = kind === "grouped-bar" || kind === "stacked-bar";
  const inputs = chartCatalogue[kind].inputs.filter(
    (input) =>
      !(
        isGrouped &&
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
  const selected = inputs.map(({ field }) => fields[field]).filter(Boolean);
  const missing = inputs.some(
    (input) =>
      (!("optional" in input) || fields[input.field]) &&
      !eligibleColumns(result.columns, input.columns).some(
        (column) => column.name === fields[input.field],
      ),
  );
  const duplicate = new Set(selected).size !== selected.length;
  return (
    <div className="chart-workbench">
      <div className="chart-workbench-nav">
        <Button onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
          {expanded ? <BarChart3 size={17} /> : <SlidersHorizontal size={17} />}
          {label(expanded ? "close" : "open")}
        </Button>
      </div>
      {expanded ? (
        <>
          <fieldset className="chart-workbench-fields">
            <legend>{label("fields")}</legend>
            <Field label={label("format")}>
              <select
                value={kind}
                onChange={(event) =>
                  setKind(event.target.value as CatalogueKind)
                }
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
          {missing || duplicate || invalidBins ? (
            <Notice tone="warning">
              {label(
                invalidBins ? "badBins" : duplicate ? "distinct" : "missing",
              )}
            </Notice>
          ) : (
            <MappedChart
              result={result}
              kind={kind}
              fields={activeFields}
              bins={bins}
              language={language}
              errors={{
                groups: label("groups"),
                twoMeasures: label("twoMeasures"),
                unsupported: label("unsupported"),
              }}
              translate={t}
            />
          )}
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
  bins,
  language,
  errors,
  translate,
}: {
  result: QueryResult;
  kind: CatalogueKind;
  fields: FieldMapping;
  bins?: number;
  language: "vi" | "en";
  errors: { groups: string; twoMeasures: string; unsupported: string };
  translate: (word: string) => string;
}) {
  const title = chartTitle(kind, language);
  const measureIds = measureSlots
    .map((slot) => fields[slot])
    .filter((id): id is string => Boolean(id));
  const key = JSON.stringify([kind, fields]);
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
        }}
        title={title}
      />
    );
  }
  let x = fields.x;
  let series = measureIds.map((column) => ({
    column,
    label: result.columns.find((item) => item.name === column)?.label || column,
  }));
  const grouped = kind === "grouped-bar" || kind === "stacked-bar";
  if (grouped && fields.group && x) {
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
  const validated = validateChart(spec, result);
  if (validated.reason)
    return (
      <Notice tone="warning">
        {language === "en" ? errors.unsupported : translate(validated.reason)}
      </Notice>
    );
  return (
    <Visualization
      key={key}
      spec={spec}
      result={result}
      compact
      showRankControl={kind === "column"}
      columnLayout={kind === "grouped-bar"}
      hideModes
    />
  );
}
