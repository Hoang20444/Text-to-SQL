import type { ChartSpec, Column, QueryResult } from "../api/schema";
import { parseChartTime } from "./chartPoints";

export type ChartField =
  | "x"
  | "group"
  | "value"
  | "second"
  | "third"
  | "fourth"
  | "order"
  | "label"
  | "volume"
  | "rank"
  | "lower"
  | "quartileOne"
  | "quartileThree"
  | "upper"
  | "movement";
export const multiSeriesLimit = 24;
export const multiUnitLimit = 3;
export const multiAxisKinds = ["line", "column", "grouped-bar"] as const;
export type MultiAxisKind = (typeof multiAxisKinds)[number];
export function supportsMultiAxis(kind: string): kind is MultiAxisKind {
  return multiAxisKinds.includes(kind as MultiAxisKind);
}

export type FieldMapping = Partial<Record<ChartField, string>>;
type Word = readonly [string, string];
export type ColumnKind = "number" | "time" | "period" | "dimension";
type Input = {
  field: ChartField;
  label: Word;
  columns: ColumnKind;
  optional?: true;
};
type ChartDefinition = {
  title: Word;
  level: 1 | 2 | 3;
  inputs: readonly Input[];
};

const measure: Input = {
  field: "value",
  label: ["Giá trị", "Value"],
  columns: "number",
};
const category: Input = {
  field: "x",
  label: ["Hạng mục", "Category"],
  columns: "dimension",
};
const time: Input = {
  field: "x",
  label: ["Mốc thời gian", "Time field"],
  columns: "time",
};
const group: Input = {
  field: "group",
  label: ["Nhóm", "Group"],
  columns: "dimension",
};
const dateOrLabel: Input = {
  ...category,
  label: ["Hạng mục hoặc kỳ", "Category or period"],
};
const amount = (field: ChartField, vi: string, en: string): Input => ({
  field,
  label: [vi, en],
  columns: "number",
});
const optional = (input: Input): Input => ({ ...input, optional: true });
const order = amount("order", "Thứ tự", "Stage order");
const coordinate = amount("x", "Trục X", "X axis");
const pointGroup = optional({
  ...group,
  label: ["Màu theo nhóm", "Color by group"],
});
const pointLabel = optional({
  field: "label",
  label: ["Nhãn điểm", "Point label"],
  columns: "dimension",
});
const extraMeasure = amount("second", "Chỉ số thứ hai", "Second measure");
const additionalMeasures = [
  optional(extraMeasure),
  optional(amount("third", "Chỉ số thứ ba", "Third measure")),
  optional(amount("fourth", "Chỉ số thứ tư", "Fourth measure")),
];

export const chartCatalogue = {
  column: {
    title: ["Cột", "Column chart"],
    level: 1,
    inputs: [category, measure],
  },
  line: {
    title: ["Đường", "Line chart"],
    level: 1,
    inputs: [time, optional(group), measure],
  },
  pie: {
    title: ["Hình tròn", "Pie chart"],
    level: 1,
    inputs: [category, measure],
  },
  donut: {
    title: ["Vành khuyên", "Donut chart"],
    level: 1,
    inputs: [category, measure],
  },
  area: {
    title: ["Diện tích", "Area chart"],
    level: 1,
    inputs: [time, optional(group), measure, ...additionalMeasures],
  },
  number: {
    title: ["Thẻ KPI", "KPI cards"],
    level: 1,
    inputs: [measure, ...additionalMeasures],
  },
  "grouped-bar": {
    title: ["Cột theo nhóm", "Grouped chart"],
    level: 2,
    inputs: [dateOrLabel, optional(group), measure],
  },
  "stacked-bar": {
    title: ["Cột chồng", "Stacked columns"],
    level: 2,
    inputs: [dateOrLabel, optional(group), measure, ...additionalMeasures],
  },
  scatter: {
    title: ["Phân tán", "Scatter plot"],
    level: 2,
    inputs: [
      coordinate,
      amount("value", "Trục Y", "Y axis"),
      pointGroup,
      pointLabel,
    ],
  },
  histogram: {
    title: ["Phân phối tần suất", "Histogram"],
    level: 2,
    inputs: [measure],
  },
  heatmap: {
    title: ["Ma trận nhiệt", "Heatmap"],
    level: 2,
    inputs: [
      { ...category, label: ["Cột", "Column"] },
      { ...group, label: ["Hàng", "Row"] },
      measure,
    ],
  },
  bubble: {
    title: ["Bong bóng", "Bubble chart"],
    level: 2,
    inputs: [
      coordinate,
      amount("value", "Trục Y", "Y axis"),
      amount("second", "Kích thước", "Size"),
      pointGroup,
      pointLabel,
    ],
  },
  combo: {
    title: ["Cột kết hợp đường", "Combo chart"],
    level: 2,
    inputs: [
      dateOrLabel,
      amount("value", "Giá trị cột", "Bar measure"),
      amount("second", "Giá trị đường", "Line measure"),
      optional(
        amount(
          "third",
          "Cột bổ sung cùng đơn vị",
          "Additional bar in the same unit",
        ),
      ),
    ],
  },
  treemap: {
    title: ["Bản đồ cây", "Treemap"],
    level: 2,
    inputs: [
      category,
      optional({ ...group, label: ["Nhóm cha", "Parent category"] }),
      measure,
    ],
  },
  waterfall: {
    title: ["Thác nước", "Waterfall"],
    level: 3,
    inputs: [
      category,
      amount("value", "Mức tăng hoặc giảm", "Signed change"),
      order,
      optional({
        ...category,
        field: "movement",
        label: ["Loại bước", "Step kind"],
      }),
    ],
  },
  pareto: {
    title: ["Pareto", "Pareto"],
    level: 3,
    inputs: [category, measure],
  },
  box: {
    title: ["Hộp phân phối", "Box plot"],
    level: 3,
    inputs: [
      { ...category, label: ["Nhóm chính", "Primary group"] },
      optional({
        ...group,
        label: ["Nhóm con trong mỗi nhóm", "Category within each group"],
      }),
      measure,
    ],
  },
  funnel: {
    title: ["Phễu chuyển đổi", "Funnel"],
    level: 3,
    inputs: [
      category,
      amount("value", "Số lượng còn lại", "Count remaining"),
      order,
    ],
  },
  bump: {
    title: ["Diễn biến thứ hạng", "Bump chart"],
    level: 3,
    inputs: [
      {
        ...time,
        label: ["Ngày hoặc năm 4 chữ số", "Date or four-digit year"],
        columns: "period",
      },
      group,
      measure,
      { ...amount("rank", "Hạng đã tính", "Precomputed rank"), optional: true },
    ],
  },
  candlestick: {
    title: ["Nến OHLC", "OHLC candlesticks"],
    level: 3,
    inputs: [
      time,
      amount("value", "Mở cửa", "Open"),
      amount("second", "Cao nhất", "High"),
      amount("third", "Thấp nhất", "Low"),
      amount("fourth", "Đóng cửa", "Close"),
      optional(amount("volume", "Khối lượng", "Volume")),
    ],
  },
  anomaly: {
    title: ["Điểm bất thường", "Anomaly chart"],
    level: 3,
    inputs: [time, measure],
  },
  calendar: {
    title: ["Lịch nhiệt", "Calendar heatmap"],
    level: 3,
    inputs: [time, measure],
  },
} as const satisfies Record<string, ChartDefinition>;

export type CatalogueKind = keyof typeof chartCatalogue;
export const catalogueKinds = Object.keys(chartCatalogue) as CatalogueKind[];
export function isCatalogueKind(type: unknown): type is CatalogueKind {
  return typeof type === "string" && Object.hasOwn(chartCatalogue, type);
}
export const measureSlots = ["value", "second", "third", "fourth"] as const;
export function eligibleColumns(columns: Column[], kind: ColumnKind) {
  if (kind === "period")
    return columns.filter(
      (column) =>
        column.semanticRole === "TIME" ||
        [
          "DATE",
          "TIMESTAMP",
          "INTEGER",
          "BIGINT",
          "DECIMAL",
          "STRING",
        ].includes(column.dataType),
    );
  if (kind === "time")
    return columns.filter(
      (column) =>
        column.semanticRole === "TIME" ||
        ["DATE", "TIMESTAMP"].includes(column.dataType),
    );
  if (kind === "number")
    return columns.filter((column) =>
      ["INTEGER", "BIGINT", "DECIMAL", "FLOAT"].includes(column.dataType),
    );
  return columns;
}

export function chartTitle(kind: CatalogueKind, language: "vi" | "en") {
  return chartCatalogue[kind].title[language === "en" ? 1 : 0];
}

function resolveAlias(columns: Column[], name: string): string | undefined {
  const normalized = name.normalize("NFC");
  const exact = columns.find((column) => column.name === name);
  if (exact) return exact.name;
  const folded = columns.filter(
    (column) =>
      column.name.normalize("NFC").toLowerCase() === normalized.toLowerCase(),
  );
  return folded.length === 1 ? folded[0].name : undefined;
}

/** Bind explicit roles first, then recover missing roles from the result schema. */
export function initialChartFields(
  kind: CatalogueKind,
  result: QueryResult,
  hint?: ChartSpec,
  question?: string,
): FieldMapping {
  const definition = chartCatalogue[kind];
  const fields: FieldMapping = question
    ? requestedChartFields(question, kind, result.columns)
    : {};
  const used = new Set(Object.values(fields).filter(Boolean));
  const inputs = new Map(
    definition.inputs.map((input) => [
      input.field,
      { ...input, options: eligibleColumns(result.columns, input.columns) },
    ]),
  );
  const bind = (field: ChartField, name?: string) => {
    const input = inputs.get(field);
    if (Object.hasOwn(fields, field) || !name || !input) return;
    const match = resolveAlias(result.columns, name);
    if (
      !match ||
      used.has(match) ||
      !input.options.some((column) => column.name === match)
    )
      return;
    fields[field] = match;
    used.add(match);
  };
  for (const [index, slot] of measureSlots.entries()) {
    bind(slot, hint?.series[index]?.column);
  }
  bind(kind === "histogram" ? "value" : "x", hint?.x);
  bind("group", hint?.group);
  bind("order", hint?.order);

  if (
    ["stacked-bar", "grouped-bar", "bump", "line", "area"].includes(kind) &&
    !(hint && hint.series.length > 1) &&
    !(fields.x && fields.group && fields.value)
  ) {
    const inferred = inferLongChartFields(result);
    if (
      inferred.group &&
      (kind !== "bump" ||
        inputs.get("x")?.options.some((c) => c.name === inferred.x)) &&
      (["x", "group", "value"] as const).every(
        (field) =>
          !Object.hasOwn(fields, field) || fields[field] === inferred[field],
      )
    ) {
      bind("x", inferred.x);
      bind("group", inferred.group);
      bind("value", inferred.value);
    }
  }

  // Reserve structurally named columns before counting remaining numeric options.
  // A funnel order can be numeric without being the count plotted on the axis.
  const orderColumns = inputs
    .get("order")
    ?.options.filter(
      (column) =>
        !used.has(column.name) &&
        /^(?:(?:stage|step)_?(?:order|index|position|number)|order|index|position)$/i.test(
          column.name,
        ),
    );
  if (orderColumns?.length === 1) bind("order", orderColumns[0].name);
  if (kind === "candlestick") {
    for (const field of measureSlots) {
      bind(field, inputs.get(field)?.label[1]);
    }
  }

  for (const [field, input] of inputs) {
    if (
      Object.hasOwn(fields, field) ||
      "optional" in input ||
      field === "order"
    )
      continue;
    const options = input.options.filter((column) => !used.has(column.name));
    const inferred =
      input.columns === "dimension"
        ? options.filter((column) => column.semanticRole !== "METRIC")
        : input.columns === "period"
          ? options.filter(
              (column) =>
                column.semanticRole === "TIME" ||
                ["DATE", "TIMESTAMP"].includes(column.dataType),
            )
          : options;
    const preferred =
      input.columns === "number"
        ? inferred.filter((column) => column.semanticRole === "METRIC")
        : input.columns === "dimension"
          ? inferred.filter((column) => column.semanticRole === "DIMENSION")
          : inferred;
    const match =
      preferred.length === 1
        ? preferred[0]
        : inferred.length === 1
          ? inferred[0]
          : undefined;
    bind(field, match?.name);
  }
  return fields;
}

/** Resolve long trend data only when the result offers one valid role at each step. */
export function inferLongChartFields(result: QueryResult): FieldMapping {
  if (!result.rows.length || !previewableResult(result)) return {};
  const periods = result.columns.filter((column) => {
    if (
      ["DATE", "TIMESTAMP"].includes(column.dataType) ||
      column.semanticRole === "TIME"
    )
      return result.rows.every(
        (row) => parseChartTime(row[column.name]) !== null,
      );
    return (
      /^(?:period|year|calendar_year)$/i.test(column.name) &&
      result.rows.every((row) =>
        /^(?:1|2)[0-9]{3}(?:\.0+)?$/.test(String(row[column.name])),
      )
    );
  });
  if (periods.length !== 1) return {};
  const x = periods[0].name;
  const groups = result.columns.filter(
    (column) =>
      column.name !== x &&
      (column.semanticRole === "DIMENSION" || column.dataType === "STRING") &&
      result.rows.every(
        (row) => row[column.name] != null && String(row[column.name]).trim(),
      ),
  );
  const measures = eligibleColumns(result.columns, "number").filter(
    (column) =>
      column.name !== x &&
      column.name !== groups[0]?.name &&
      column.semanticRole !== "DIMENSION" &&
      column.semanticRole !== "TIME",
  );
  if (groups.length !== 1 || measures.length !== 1) return {};
  const group = groups[0].name;
  const value = measures[0].name;
  if (!pivotCategory(result, x, group, value)) return {};
  return { x, group, value };
}

export function previewableResult(result: QueryResult) {
  return !result.truncated && result.rows.length === result.returnedRowCount;
}

export function pivotCategory(
  result: QueryResult,
  x: string,
  group: string,
  value: string,
  limit = multiSeriesLimit,
): { result: QueryResult; series: { column: string; label: string }[] } | null {
  const source = result.columns.find((column) => column.name === value);
  const dimension = result.columns.find((column) => column.name === x);
  if (!source || !dimension || !previewableResult(result)) return null;
  const levels = new Map<string, { column: string; label: string }>();
  const entities = new Map<string | number, QueryResult["rows"][number]>();
  const timed =
    dimension.semanticRole === "TIME" ||
    dimension.dataType === "DATE" ||
    dimension.dataType === "TIMESTAMP";
  for (const row of result.rows) {
    const rawCategory = row[x];
    const rawGroup = row[group];
    if (rawCategory == null || rawGroup == null || !String(rawGroup).trim())
      return null;
    const category = timed ? parseChartTime(rawCategory) : String(rawCategory);
    if (category === null || category === "") return null;
    const label = String(rawGroup);
    if (!levels.has(label)) {
      if (levels.size >= limit) return null;
      levels.set(label, { column: `__chart_value_${levels.size}`, label });
    }
    const measure = levels.get(label)!;
    const entry = entities.get(category) ?? { __chart_category: rawCategory };
    if (Object.hasOwn(entry, measure.column)) return null;
    entry[measure.column] = row[value];
    entities.set(category, entry);
  }
  if (levels.size < 2) return null;
  const series = [...levels.values()];
  const rows = [...entities.values()];
  for (const row of rows) for (const { column } of series) row[column] ??= null;
  return {
    result: {
      ...result,
      rows,
      returnedRowCount: rows.length,
      columns: [
        { ...dimension, name: "__chart_category" },
        ...series.map(({ column, label }) => ({
          ...source,
          name: column,
          label,
        })),
      ],
    },
    series,
  };
}

const chartPhrases: Record<CatalogueKind, string[]> = {
  column: ["cot dung", "bieu do cot", "column chart", "vertical bar"],
  line: ["bieu do duong", "line chart", "line graph"],
  pie: ["hinh tron", "bieu do tron", "pie chart"],
  donut: ["vanh khuyen", "donut", "doughnut"],
  area: ["bieu do dien tich", "area chart"],
  number: ["the kpi", "kpi"],
  "grouped-bar": [
    "cot nhom",
    "cot theo nhom",
    "bieu do cot theo nhom",
    "bieu do cot nhom",
    "grouped bar",
    "grouped columns",
  ],
  "stacked-bar": [
    "bieu do cot chong",
    "cot chong",
    "stacked bar",
    "stacked columns",
  ],
  scatter: ["bieu do phan tan", "scatter", "scatterplot"],
  histogram: ["histogram", "phan phoi tan suat", "phan bo tan suat"],
  heatmap: ["ma tran nhiet", "ban do nhiet", "heatmap"],
  bubble: ["bieu do bong bong", "bubble chart", "ve bubble"],
  combo: ["cot ket hop duong", "combo chart", "bieu do combo", "goi y combo"],
  treemap: ["ban do cay", "treemap"],
  waterfall: ["thac nuoc", "waterfall", "cau noi tang giam"],
  pareto: ["pareto"],
  box: ["box plot", "boxplot", "hop phan phoi", "hop phan bo"],
  funnel: ["bieu do pheu", "pheu mua lai", "pheu chuyen doi", "funnel"],
  bump: ["bump chart", "bump", "bieu do thay doi thu hang"],
  candlestick: ["nen ohlc", "candlestick", "ohlc"],
  anomaly: ["bieu do bat thuong", "anomaly chart", "hien thi anomaly"],
  calendar: ["lich nhiet", "calendar heatmap"],
};

function normalizeChartPhrase(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("đ", "d")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function currentQuestion(question: string) {
  return question.split(/(?:^|\r?\n)Follow-up question:\s*/i).at(-1) ?? "";
}

function withoutQuotedText(question: string, keepIdentifiers = false) {
  return question.replace(
    /(^|[^\p{L}\p{N}_])('(?:[^']|'')*'|"(?:[^"]|"")*"|\x60(?:[^\x60]|\x60\x60)*\x60|‘[^’]*’|“[^”]*”)/gu,
    (_, prefix: string, quoted: string) => {
      const identifier = quoted.slice(1, -1);
      return keepIdentifiers &&
        /^[\x60"]/.test(quoted) &&
        /^[\p{L}_][\p{L}\p{N}_]*$/u.test(identifier)
        ? prefix + identifier
        : prefix + " ";
    },
  );
}

type RolePattern = readonly [field: ChartField, before: string, after?: string];

const pointRoles: readonly RolePattern[] = [
  ["x", "", String.raw`\s+(?:tr[uụ]c x|on the x[- ]axis)`],
  ["x", String.raw`(?:tr[uụ]c x|x[- ]axis)(?:\s+(?:l[àa]|is)\s+|\s*:\s*)`],
  ["value", "", String.raw`\s+(?:tr[uụ]c y|on the y[- ]axis)`],
  ["value", String.raw`(?:tr[uụ]c y|y[- ]axis)(?:\s+(?:l[àa]|is)\s+|\s*:\s*)`],
  [
    "second",
    String.raw`(?:[đd][ộo] l[ớo]n theo|k[ií]ch th[ưu][ớo]c theo|size by)\s+`,
  ],
  ["label", String.raw`(?:nh[ãa]n|label by)\s+`],
];

const comboRoles: readonly RolePattern[] = [
  ["value", String.raw`(?:c[ộo]t(?!\s+k[ếe]t\s+h[ợo]p\b)|bars? for)\s+`],
  ["second", String.raw`(?:[đd][ưu][ờo]ng|line for)\s+`],
];

const additionalRoles: readonly RolePattern[] = [
  [
    "group",
    String.raw`(?:ph[âa]n nh[óo]m theo|m[àa]u theo|nh[óo]m chu[ỗo]i theo|colou?r by|(?:group )?series by)\s+`,
  ],
  ["group", "", String.raw`\s+(?:l[àa] nh[óo]m|as (?:the )?(?:series|group))`],
  [
    "order",
    String.raw`(?:c[ộo]t th[ứu] t[ựu]|(?:stage |step )?order column)[\s:]+`,
  ],
  [
    "volume",
    String.raw`(?:kh[ốo]i l[ưu][ợo]ng theo|c[ộo]t kh[ốo]i l[ưu][ợo]ng|volume (?:column|by))[\s:]+`,
  ],
  [
    "rank",
    String.raw`(?:h[ạa]ng [đd][ãa] t[ií]nh|c[ộo]t h[ạa]ng|precomputed rank(?: column)?)[\s:]+`,
  ],
];

/** Empty bindings mean an explicit request could not be resolved uniquely. */
export function requestedChartFields(
  question: string,
  kind: CatalogueKind,
  columns: Column[],
): FieldMapping {
  const source = withoutQuotedText(
    currentQuestion(question).normalize("NFC"),
    true,
  );
  const alias = String.raw`([\p{L}_][\p{L}\p{N}_]*)`;
  const roles = [
    ...additionalRoles,
    ...(kind === "combo" ? comboRoles : []),
    ...(["bubble", "scatter"].includes(kind) ? pointRoles : []),
  ];
  const aliasesByField = new Map<ChartField, Set<string>>();
  for (const [field, before, after = ""] of roles) {
    if (!chartCatalogue[kind].inputs.some((item) => item.field === field))
      continue;
    const rule = new RegExp(
      String.raw`(?<![\p{L}\p{N}_])` +
        before +
        alias +
        after +
        String.raw`(?![\p{L}\p{N}_])`,
      "giu",
    );
    for (const match of source.matchAll(rule)) {
      const aliases = aliasesByField.get(field) ?? new Set<string>();
      aliases.add(match[1]);
      aliasesByField.set(field, aliases);
    }
  }
  const mapping: FieldMapping = {};
  for (const input of chartCatalogue[kind].inputs) {
    const aliases = aliasesByField.get(input.field);
    if (!aliases) continue;
    const eligible = new Set(
      eligibleColumns(columns, input.columns).map(({ name }) => name),
    );
    const matches = new Set(
      [...aliases].map((alias) => resolveAlias(columns, alias)),
    );
    const match = matches.values().next().value;
    mapping[input.field] =
      matches.size === 1 && match && eligible.has(match) ? match : "";
  }
  return mapping;
}

/** An explicit display request controls presentation. It does not affect SQL or validation. */
export function requestedChartKind(
  question: string,
): CatalogueKind | undefined {
  const source = ` ${normalizeChartPhrase(withoutQuotedText(currentQuestion(question)))} `;
  const matches = catalogueKinds.flatMap((kind) =>
    chartPhrases[kind]
      .filter((phrase) => source.includes(` ${phrase} `))
      .map((phrase) => ({ kind, phrase })),
  );
  // A more specific phrase wins only when it contains the other match, e.g. calendar heatmap.
  const specific = matches.filter(
    ({ phrase }) =>
      !matches.some(
        (other) =>
          other.phrase !== phrase &&
          ` ${other.phrase} `.includes(` ${phrase} `),
      ),
  );
  const kinds = [...new Set(specific.map(({ kind }) => kind))];
  return kinds.length === 1 ? kinds[0] : undefined;
}
