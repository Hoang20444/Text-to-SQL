import type { SemanticDocument } from "../api/workbenchSchema";

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll("đ", "d")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function mentions(normalized: string, candidate: string) {
  const term = normalize(candidate);
  return Boolean(term && ` ${normalized} `.includes(` ${term} `));
}

export function isMonthlyReportQuestion(question: string) {
  const text = normalize(question);
  return (
    /\b(?:bao cao|tong quan|report|overview|dashboard)\b/.test(text) &&
    /\b(?:thang nay|thang hien tai|this month|current month)\b/.test(text)
  );
}

export function isTemporal(dataType: string) {
  return dataType === "DATE" || dataType === "TIMESTAMP";
}

export function suggestedMetric(document: SemanticDocument, question: string) {
  const text = normalize(question).replace(/\bdanh thu\b/g, "doanh thu");
  const matches = document.metrics.filter((metric) =>
    [metric.name, ...metric.synonyms].some((term) => mentions(text, term)),
  );
  return matches.length === 1 ? matches[0].name : "";
}

export function suggestedOverviewMetrics(
  metrics: SemanticDocument["metrics"],
  primary: string,
  date: string,
) {
  const terms = new Set([
    "aov",
    "average order value",
    "average invoice value",
    "invoice count",
    "order count",
    "so hoa don",
    "so don hang",
    "so don thanh cong",
    "gia tri don hang trung binh",
  ]);
  return metrics
    .filter(
      (metric) =>
        metric.name !== primary &&
        metric.compatibleDimensions.includes(date) &&
        [metric.name, ...metric.synonyms].some((term) =>
          terms.has(normalize(term)),
        ),
    )
    .slice(0, 3)
    .map((metric) => metric.name);
}
