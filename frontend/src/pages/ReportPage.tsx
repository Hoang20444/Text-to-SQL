import { Fragment, useId, useMemo, useState } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  ChartNoAxesCombined,
  Code2,
  Database,
  ListChecks,
  Play,
} from "lucide-react";
import type { ErrorBody, Query } from "../api/schema";
import { ApiError } from "../api/client";
import {
  reportApi,
  type MonthlyReport,
  type MonthlyReportSection,
} from "../api/reportApi";
import { semanticApi } from "../api/semanticApi";
import type { SemanticDocument } from "../api/workbenchSchema";
import { useAuth } from "../app/auth";
import { useLocale, useWarehouse } from "../app/providers";
import { PageHeading } from "../components/Shell";
import {
  ApiAccess,
  Badge,
  Button,
  Card,
  ContextGate,
  Empty,
  ErrorState,
  Field,
  Notice,
  Resource,
  SqlBlock,
  Tabs,
} from "../components/ui";
import { Visualization } from "../components/Visualization";
import { engineLabel, formatDuration, formatValue } from "../lib/format";
import {
  isTemporal,
  suggestedMetric,
  suggestedOverviewMetrics,
} from "../lib/reportIntent";
import { KpiTooltip } from "../components/KpiTooltip";
import { useReportCopy } from "../lib/reportCopy";
import {
  analyzeReportQuery,
  compareMonthlyReports,
  formatComparisonValue,
  monthlyComparisonInput,
} from "../lib/reportInsights";
import "./report.css";

const route = "/query/report";
type ReportDraft = {
  question: string;
  datasetId?: string;
  month?: string;
  metric?: string;
  date?: string;
  overview?: string[];
  breakdowns?: string[];
  adjustments?: string[];
};
const reportUrl = (datasetId: string, reportId: string) =>
  `${route}/${encodeURIComponent(datasetId)}/${encodeURIComponent(reportId)}`;

function reportTab(view: "sql" | "summary", comparisonId: string | null) {
  const params = new URLSearchParams();
  if (view === "sql") params.set("view", "sql");
  if (comparisonId) params.set("compare", comparisonId);
  return params.size ? `?${params}` : "";
}

export function ReportPage() {
  const copy = useReportCopy();
  const { datasetId, reportId } = useParams();
  const location = useLocation();
  const context = useWarehouse();
  const suggestedQuestion =
    typeof location.state?.question === "string" ? location.state.question : "";
  const savedDraft = location.state?.draft as ReportDraft | undefined;
  const draft =
    savedDraft?.datasetId === context.datasetId && savedDraft
      ? savedDraft
      : { question: suggestedQuestion };
  return (
    <div className="report-page">
      {!reportId && (
        <PageHeading
          title={copy("title")}
          description={copy("subtitle")}
          actions={
            <Link className="button secondary" to="/query">
              <ArrowLeft size={16} /> {copy("query")}
            </Link>
          }
        />
      )}
      <ApiAccess>
        {reportId && datasetId ? (
          <SavedReport datasetId={datasetId} reportId={reportId} />
        ) : (
          <ContextGate>
            <ReportSetup
              key={context.datasetId}
              datasetId={context.datasetId}
              draft={draft}
            />
          </ContextGate>
        )}
      </ApiAccess>
    </div>
  );
}

function ReportSetup({
  datasetId,
  draft,
}: {
  datasetId: string;
  draft: ReportDraft;
}) {
  const copy = useReportCopy();
  const auth = useAuth();
  const model = useQuery({
    queryKey: ["semantic-model", datasetId],
    queryFn: ({ signal }) => semanticApi.get(datasetId, signal),
    enabled: auth.can("ANALYST"),
  });
  if (!auth.can("ANALYST"))
    return <Notice tone="warning">{copy("role")}</Notice>;
  return (
    <Resource resource={model}>
      {(document) => (
        <ReportForm
          key={`${document.schemaVersion}/${document.semanticVersion}`}
          datasetId={datasetId}
          document={document}
          draft={draft}
        />
      )}
    </Resource>
  );
}

function ReportForm({
  document,
  datasetId,
  draft,
}: {
  document: SemanticDocument;
  datasetId: string;
  draft: ReportDraft;
}) {
  const copy = useReportCopy();
  const context = useWarehouse();
  const navigate = useNavigate();
  const client = useQueryClient();
  const id = useId();
  const [question, setQuestion] = useState(draft.question);
  const [metricChoice, setMetricChoice] = useState(draft.metric);
  const [dateChoice, setDateChoice] = useState(draft.date);
  const [month, setMonth] = useState(draft.month ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const [overviewChoice, setOverviewChoice] = useState(draft.overview);
  const [breakdownChoice, setBreakdownChoice] = useState(draft.breakdowns);
  const [adjustmentChoice, setAdjustmentChoice] = useState(
    draft.adjustments ?? [],
  );
  const metricName = metricChoice ?? suggestedMetric(document, question);
  const metric = document.metrics.find((item) => item.name === metricName);
  const temporal = document.dimensions.filter(
    (item) =>
      isTemporal(item.dataType) &&
      metric?.compatibleDimensions.includes(item.name),
  );
  const defaultDate = temporal.length === 1 ? temporal[0].name : "";
  const date = temporal.some((item) => item.name === dateChoice)
    ? dateChoice!
    : defaultDate;
  const availableBreakdowns = document.dimensions.filter(
    (item) =>
      !isTemporal(item.dataType) &&
      metric?.compatibleDimensions.includes(item.name),
  );
  const defaultBreakdowns =
    availableBreakdowns.length === 1 ? [availableBreakdowns[0].name] : [];
  const compatibleMetrics = document.metrics.filter(
    (item) =>
      item.name !== metricName && item.compatibleDimensions.includes(date),
  );
  const names = new Set(compatibleMetrics.map((item) => item.name));
  const adjustments = adjustmentChoice.filter((name) => names.has(name));
  const overview = (
    overviewChoice ??
    suggestedOverviewMetrics(document.metrics, metricName, date)
  ).filter((name) => names.has(name) && !adjustments.includes(name));
  const breakdowns = (breakdownChoice ?? defaultBreakdowns).filter((name) =>
    availableBreakdowns.some((item) => item.name === name),
  );
  const snapshot = {
    question: question.trim() || copy("current"),
    metric: metricName,
    timeDimension: date,
    overviewMetrics: overview,
    adjustmentMetrics: adjustments,
    breakdowns,
    schemaVersion: document.schemaVersion,
    semanticVersion: document.semanticVersion,
    ...(month ? { referenceDate: `${month}-01` } : {}),
  };
  const run = useMutation({
    mutationFn: () => reportApi.run(datasetId, snapshot),
    onSuccess: (report) => {
      client.setQueryData(
        ["monthly-report", datasetId, report.reportId],
        report,
      );
      navigate(reportUrl(datasetId, report.reportId));
    },
  });
  const ready = Boolean(
    confirmed &&
    metric &&
    date &&
    (!month || /^\d{4}-(0[1-9]|1[0-2])$/.test(month)),
  );

  if (!document.metrics.length) {
    return (
      <Empty
        title={copy("noMetrics")}
        action={
          <Link className="button" to="/semantic">
            {copy("definitions")}
          </Link>
        }
      />
    );
  }

  return (
    <form
      className="report-layout"
      onChange={() => setConfirmed(false)}
      onSubmit={(event) => {
        event.preventDefault();
        if (ready && !run.isPending) run.mutate();
      }}
    >
      <Card title={copy("request")} icon={<ListChecks size={21} />}>
        <fieldset className="report-fields" disabled={run.isPending}>
          <Field label={copy("input")}>
            <input
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder={copy("questionHint")}
              maxLength={1000}
            />
          </Field>
          <div className="report-form-pair">
            <Field label={copy("primary")}>
              <select
                required
                value={metricName}
                onChange={(event) => {
                  setMetricChoice(event.target.value);
                  setDateChoice(undefined);
                  setBreakdownChoice(undefined);
                  setOverviewChoice(undefined);
                  setAdjustmentChoice([]);
                }}
              >
                <option value="">{copy("choose")}</option>
                {document.metrics.map((item) => (
                  <option value={item.name} key={item.name}>
                    {item.description
                      ? `${item.description} · ${item.name}`
                      : item.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label={copy("date")}
              hint={!temporal.length && metric ? copy("noDate") : undefined}
            >
              <select
                required
                value={date}
                onChange={(event) => setDateChoice(event.target.value)}
              >
                <option value="">{copy("choose")}</option>
                {temporal.map((item) => (
                  <option value={item.name} key={item.name}>
                    {item.name} · {item.table.name}.{item.column}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="report-form-pair">
            <Field label={copy("month")} hint={copy("monthHint")}>
              <input
                type="month"
                value={month}
                onChange={(event) => setMonth(event.target.value)}
              />
            </Field>
            <dl className="report-context">
              <div>
                <dt>{copy("source")}</dt>
                <dd>{context.dataset?.name || datasetId}</dd>
              </div>
              <div>
                <dt>{copy("timezone")}</dt>
                <dd>{document.timezone}</dd>
              </div>
            </dl>
          </div>
          <div className="report-definition">
            <h3>{copy("rule")}</h3>
            {metric ? (
              <>
                <p>
                  {metric.description || metric.name}
                  {metric.unit ? ` · ${metric.unit}` : ""}
                </p>
                <code>{metric.expression}</code>
                {document.businessRules.length > 0 && (
                  <ul>
                    {document.businessRules.map((rule) => (
                      <li key={rule}>{rule}</li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <p>{copy("noDefinition")}</p>
            )}
          </div>
          <details className="report-options">
            <summary>{copy("advanced")}</summary>
            <div className="report-option-grid">
              <OptionGroup
                title={copy("overviewMetrics")}
                options={compatibleMetrics.filter(
                  (item) => !adjustments.includes(item.name),
                )}
                selected={overview}
                onChange={setOverviewChoice}
                max={3}
              />
              <OptionGroup
                title={copy("breakdowns")}
                options={availableBreakdowns}
                selected={breakdowns}
                onChange={setBreakdownChoice}
                max={4}
              />
              <OptionGroup
                title={copy("adjustments")}
                options={compatibleMetrics.filter(
                  (item) => !overview.includes(item.name),
                )}
                selected={adjustments}
                onChange={setAdjustmentChoice}
                max={3}
              />
            </div>
          </details>
          {[...overview, ...adjustments].length > 0 && (
            <dl className="report-extra-formulas">
              {compatibleMetrics
                .filter((item) =>
                  [...overview, ...adjustments].includes(item.name),
                )
                .map((item) => (
                  <div key={item.name}>
                    <dt>{item.description || item.name}</dt>
                    <dd>
                      <code>{item.expression}</code>
                    </dd>
                  </div>
                ))}
            </dl>
          )}
          <p className="report-scope-help">{copy("selectedScope")}</p>
          <div className="report-confirm">
            <input
              id={id}
              type="checkbox"
              checked={confirmed}
              onChange={(event) => {
                // The checkbox confirms the current values; other form events clear approval.
                event.stopPropagation();
                setConfirmed(event.target.checked);
              }}
              disabled={!metric || !date}
            />
            <label htmlFor={id}>{copy("confirm")}</label>
          </div>
          <Button
            type="submit"
            variant="primary"
            disabled={!ready || run.isPending}
          >
            <Play size={17} /> {copy(run.isPending ? "running" : "run")}
          </Button>
        </fieldset>
        {run.error && (
          <ErrorState
            error={localizedReportError(run.error, copy)}
            retry={
              run.error instanceof ApiError &&
              run.error.code === "REPORT_VERSION_CHANGED"
                ? () =>
                    void client.invalidateQueries({
                      queryKey: ["semantic-model", datasetId],
                    })
                : undefined
            }
          />
        )}
      </Card>

      <Card
        title={copy("plan")}
        icon={<ChartNoAxesCombined size={21} />}
        className="report-plan"
      >
        {metricName && date && (
          <div className="report-query-budget" aria-live="polite">
            <strong>
              {2 + overview.length + breakdowns.length + adjustments.length}
            </strong>
            <span>{copy("plannedQueries")}</span>
          </div>
        )}
        <ol>
          <li>
            <div>
              <strong>{copy("overview")}</strong>
              <small>{1 + overview.length} SQL</small>
            </div>
            <span>
              {[metricName, ...overview].filter(Boolean).join(" · ") || "—"}
            </span>
          </li>
          {breakdowns.length > 0 && (
            <li>
              <div>
                <strong>{copy("breakdown")}</strong>
                <small>{breakdowns.length} SQL</small>
              </div>
              <span>{breakdowns.join(" · ")}</span>
            </li>
          )}
          <li>
            <div>
              <strong>{copy("trend")}</strong>
              <small>1 SQL</small>
            </div>
            <span>{date || "—"}</span>
          </li>
          {adjustments.length > 0 && (
            <li>
              <div>
                <strong>{copy("adjustment")}</strong>
                <small>{adjustments.length} SQL</small>
              </div>
              <span>{adjustments.join(" · ")}</span>
            </li>
          )}
        </ol>
        <p>{copy("snapshot")}</p>
        {adjustments.length === 0 && <p>{copy("noAdjustments")}</p>}
        <Link className="text-link" to="/semantic">
          {copy("definitions")} <ArrowUpRight size={15} />
        </Link>
      </Card>
    </form>
  );
}

function OptionGroup({
  title,
  options,
  selected,
  onChange,
  max,
}: {
  title: string;
  options: { name: string; description: string }[];
  selected: string[];
  onChange: (next: string[]) => void;
  max: number;
}) {
  const copy = useReportCopy();
  return (
    <fieldset className="report-option-group">
      <legend>{title}</legend>
      {options.length === 0 ? (
        <p>{copy("none")}</p>
      ) : (
        <>
          <small>
            {copy("max")} {max}
          </small>
          {options.map((option) => (
            <label key={option.name} title={option.name}>
              <input
                type="checkbox"
                checked={selected.includes(option.name)}
                disabled={
                  selected.length >= max && !selected.includes(option.name)
                }
                onChange={(event) =>
                  onChange(
                    event.target.checked
                      ? [...selected, option.name]
                      : selected.filter((name) => name !== option.name),
                  )
                }
              />
              <span>
                {option.name}
                {option.description && <small>{option.description}</small>}
              </span>
            </label>
          ))}
        </>
      )}
    </fieldset>
  );
}

function SavedReport({
  datasetId,
  reportId,
}: {
  datasetId: string;
  reportId: string;
}) {
  const copy = useReportCopy();
  const [params] = useSearchParams();
  const technical = params.get("view") === "sql";
  const comparisonId = params.get("compare");
  const path = reportUrl(datasetId, reportId);
  const resource = useQuery({
    queryKey: ["monthly-report", datasetId, reportId],
    queryFn: ({ signal }) => reportApi.get(datasetId, reportId, signal),
  });
  return (
    <Resource resource={resource}>
      {(report) => (
        <>
          <ReportHeader report={report} />
          <Tabs
            items={[
              {
                to: path + reportTab("summary", comparisonId),
                label: copy("summary"),
                icon: <ChartNoAxesCombined size={17} />,
                active: !technical,
              },
              {
                to: path + reportTab("sql", comparisonId),
                label: copy("sql"),
                icon: <Code2 size={17} />,
                active: technical,
              },
            ]}
          />
          {report.status !== "SUCCESS" && (
            <Notice tone="warning">{copy("failures")}</Notice>
          )}
          {technical ? (
            <div className="report-stack">
              <p className="report-evidence-description">{copy("snapshot")}</p>
              <ol className="report-sql-index" aria-label={copy("plan")}>
                {report.sections.map((section) => (
                  <li key={section.id}>
                    <a href={`#report-part-${encodeURIComponent(section.id)}`}>
                      {copy(
                        section.kind === "OVERVIEW"
                          ? "overview"
                          : section.kind === "BREAKDOWN"
                            ? "breakdown"
                            : section.kind === "TREND"
                              ? "trend"
                              : "adjustment",
                      )}
                      {section.dimensionLabel && section.kind === "BREAKDOWN"
                        ? ` · ${section.dimensionLabel}`
                        : ""}
                    </a>
                    <small>
                      {section.queries.length + section.errors.length} SQL
                    </small>
                  </li>
                ))}
              </ol>
              {report.sections.map((section) => (
                <ReportEvidence
                  key={section.id}
                  section={section}
                  metrics={report.metrics}
                />
              ))}
            </div>
          ) : (
            <div className="report-dashboard">
              {[
                ...report.sections.filter(
                  (section) => section.kind === "OVERVIEW",
                ),
                ...report.sections.filter(
                  (section) => section.kind === "TREND",
                ),
                ...report.sections.filter(
                  (section) => section.kind === "BREAKDOWN",
                ),
                ...report.sections.filter(
                  (section) => section.kind === "ADJUSTMENT",
                ),
              ].map((section) => (
                <Fragment key={section.id}>
                  <ReportSection
                    section={section}
                    metrics={report.metrics}
                    period={report.period}
                    datasetId={report.datasetId}
                  />
                  {section.kind === "OVERVIEW" && (
                    <MonthlyInvestigation
                      key={report.reportId}
                      report={report}
                    />
                  )}
                </Fragment>
              ))}
            </div>
          )}
        </>
      )}
    </Resource>
  );
}

function MonthlyInvestigation({ report }: { report: MonthlyReport }) {
  const heading = useId();
  const copy = useReportCopy();
  const context = useWarehouse();
  const auth = useAuth();
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const numberLocale = navigator.language;
  const comparisonId = params.get("compare");
  const canCompare =
    auth.can("ANALYST") && context.datasetId === report.datasetId;
  const input = useMemo(() => monthlyComparisonInput(report), [report]);
  const saved = useQuery({
    queryKey: ["monthly-report", report.datasetId, comparisonId],
    queryFn:
      canCompare && comparisonId
        ? ({ signal }) => reportApi.get(report.datasetId, comparisonId, signal)
        : skipToken,
  });
  const lookup = useMutation({
    mutationFn: (request: NonNullable<typeof input>) =>
      reportApi.run(report.datasetId, request),
    onSuccess: (previous) =>
      client.setQueryData(
        ["monthly-report", previous.datasetId, previous.reportId],
        previous,
      ),
  });
  const previous = saved.data;
  const error = lookup.error || saved.error;
  const loading =
    lookup.isPending || (Boolean(comparisonId) && saved.isPending);
  const comparison = useMemo(
    () => previous && compareMonthlyReports(report, previous, numberLocale),
    [report, previous, numberLocale],
  );

  if (!canCompare) return null;

  const periodLabel = (date: string) =>
    new Intl.DateTimeFormat(numberLocale, {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(date));
  const value = (
    exact: NonNullable<typeof comparison>["delta"],
    column: NonNullable<typeof comparison>["current"]["column"],
  ) => formatComparisonValue(exact, column, numberLocale);

  return (
    <section
      className="report-investigation"
      aria-labelledby={heading}
      aria-busy={loading}
    >
      <div className="report-investigation-heading">
        <div>
          <h2 id={heading}>{copy("investigation")}</h2>
          {!previous && (
            <p>{copy(input ? "runComparisonHelp" : "unavailableComparison")}</p>
          )}
        </div>
        {input && !previous && (
          <Button
            disabled={loading}
            onClick={() => {
              lookup.mutate(input, {
                onSuccess: (baseline) =>
                  setParams((prior) => {
                    const next = new URLSearchParams(prior);
                    next.set("compare", baseline.reportId);
                    return next;
                  }),
              });
            }}
          >
            {copy(loading ? "loadingComparison" : "loadComparison")}
          </Button>
        )}
      </div>
      {error && <ErrorState error={localizedReportError(error, copy)} />}
      {previous && !comparison && (
        <Notice tone="warning">{copy("incompatibleComparison")}</Notice>
      )}
      {previous && comparison && (
        <>
          <dl className="report-investigation-values">
            <div>
              <dt>{periodLabel(previous.period.startInclusive)}</dt>
              <dd>
                {value(comparison.previous.value, comparison.previous.column)}
              </dd>
            </div>
            <div>
              <dt>{periodLabel(report.period.startInclusive)}</dt>
              <dd>
                {value(comparison.current.value, comparison.current.column)}
              </dd>
            </div>
            <div>
              <dt>{copy("periodChange")}</dt>
              <dd>{value(comparison.delta, comparison.current.column)}</dd>
            </div>
          </dl>
          {comparison.delta.integer < 0n && (
            <div className="report-investigation-groups">
              {comparison.breakdowns.length > 0 && (
                <h3>{copy("groupDeclines")}</h3>
              )}
              {comparison.breakdowns.map(({ dimension, label, declines }) => (
                <div key={dimension}>
                  <strong>{label}</strong>
                  {declines.length ? (
                    <ul>
                      {declines.map(({ key, label: name, delta }) => (
                        <li key={key}>
                          <span>{name}</span>
                          <span>{value(delta, comparison.current.column)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>{copy("noGroupDeclines")}</p>
                  )}
                </div>
              ))}
              {comparison.breakdowns.length > 0 && (
                <details>
                  <summary>{copy("method")}</summary>
                  <p>{copy("contributionMethod")}</p>
                </details>
              )}
              {comparison.requestedBreakdowns === 0 && (
                <p>{copy("noBreakdownsComparison")}</p>
              )}
              {comparison.breakdowns.length <
                comparison.requestedBreakdowns && (
                <p>{copy("unavailableBreakdowns")}</p>
              )}
            </div>
          )}
        </>
      )}
      {previous && (
        <div className="report-follow-ups">
          <Link
            className="text-link"
            to={
              reportUrl(report.datasetId, report.reportId) +
              reportTab("sql", previous.reportId)
            }
          >
            {copy("currentSql")} <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
          <Link
            className="text-link"
            to={reportUrl(previous.datasetId, previous.reportId) + "?view=sql"}
          >
            {copy("previousSql")} <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
        </div>
      )}
    </section>
  );
}

function ReportHeader({ report }: { report: MonthlyReport }) {
  const copy = useReportCopy();
  const context = useWarehouse();
  const total = report.sections.reduce(
    (sum, section) => sum + section.queries.length + section.errors.length,
    0,
  );
  const successful = report.sections.reduce(
    (sum, section) =>
      sum +
      section.queries.filter((query) => query.status === "SUCCESS").length,
    0,
  );
  const statusLabel =
    report.status === "SUCCESS"
      ? "passed"
      : report.status === "PARTIAL"
        ? "partial"
        : "failed";
  const metric = report.metrics.find((item) => item.name === report.metric);
  const formatter = new Intl.DateTimeFormat(navigator.language, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  const firstDay = new Date(report.period.startInclusive);
  const month = new Intl.DateTimeFormat(navigator.language, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(firstDay);
  // The visible range includes the last day of the month. The SQL uses the next day as an exclusive bound.
  const lastDay = new Date(Date.parse(report.period.endExclusive) - 86_400_000);
  return (
    <header className="report-header">
      <Link className="report-back text-link" to="/query">
        <ArrowLeft size={16} /> {copy("query")}
      </Link>
      <div className="report-heading">
        <div>
          <h1>
            {copy("reportPeriodTitle")} · {month}
          </h1>
          <ul className="report-meta" aria-label={copy("reportMetadata")}>
            <li>
              <Database size={15} aria-hidden="true" />{" "}
              {metric?.description || report.metric}
            </li>
            <li>
              <CalendarDays size={15} aria-hidden="true" />{" "}
              {formatter.formatRange(firstDay, lastDay)} · {report.timezone}
            </li>
          </ul>
        </div>
        {context.datasetId === report.datasetId ? (
          <Link
            className="button"
            to={route}
            state={{
              question: report.question,
              draft: {
                question: report.question,
                datasetId: report.datasetId,
                month: report.period.startInclusive.slice(0, 7),
                metric: report.metric,
                date: report.timeDimension,
                overview: report.sections
                  .find((section) => section.kind === "OVERVIEW")
                  ?.metricNames.filter((name) => name !== report.metric),
                breakdowns: report.sections.flatMap((section) =>
                  section.kind === "BREAKDOWN" && section.dimension
                    ? [section.dimension]
                    : [],
                ),
                adjustments: report.sections.find(
                  (section) => section.kind === "ADJUSTMENT",
                )?.metricNames,
              } satisfies ReportDraft,
            }}
          >
            {copy("adjust")}
          </Link>
        ) : (
          <p className="report-edit-help">{copy("selectReportDataset")}</p>
        )}
      </div>
      <div className="report-status">
        <Badge status={report.status} label={copy(statusLabel)} />
        <span>
          {successful.toLocaleString(navigator.language)} /{" "}
          {total.toLocaleString(navigator.language)} {copy("completedQueries")}
        </span>
      </div>
    </header>
  );
}

function useSectionTitle(section: MonthlyReportSection) {
  const copy = useReportCopy();
  return copy(
    {
      OVERVIEW: "overview",
      BREAKDOWN: "breakdown",
      TREND: "trend",
      ADJUSTMENT: "adjustment",
    }[section.kind] as "overview" | "breakdown" | "trend" | "adjustment",
  );
}

function ReportSection({
  section,
  metrics,
  period,
  datasetId,
}: {
  section: MonthlyReportSection;
  metrics: MonthlyReport["metrics"];
  period: MonthlyReport["period"];
  datasetId: string;
}) {
  const copy = useReportCopy();
  const title = useSectionTitle(section);
  const isKpi = section.kind === "OVERVIEW" || section.kind === "ADJUSTMENT";
  return (
    <section
      className={`report-panel report-panel-${section.kind.toLowerCase()}`}
      aria-label={title}
    >
      {section.kind !== "OVERVIEW" && (
        <h2>
          {section.kind === "BREAKDOWN"
            ? `${title} · ${section.dimensionLabel || section.dimension}`
            : title}
        </h2>
      )}
      {section.errors.map((error, index) => (
        <ReportError key={`${error.correlationId}-${index}`} error={error} />
      ))}
      {!section.errors.length && section.queries.length === 0 && (
        <Empty title={copy("unavailable")} />
      )}
      {isKpi ? (
        <div className="report-kpis">
          {section.queries.map((query) => (
            <ReportKpis key={query.queryId} query={query} metrics={metrics} />
          ))}
        </div>
      ) : (
        section.queries.map((query) => (
          <ReportPlot
            key={query.queryId}
            query={query}
            section={section}
            period={period}
            datasetId={datasetId}
          />
        ))
      )}
    </section>
  );
}

function ReportKpis({
  query,
  metrics,
}: {
  query: Query;
  metrics: MonthlyReport["metrics"];
}) {
  const copy = useReportCopy();
  if (query.status !== "SUCCESS" || !query.result) {
    return query.error ? (
      <ReportError error={query.error} />
    ) : (
      <Notice tone="error">{copy("unavailable")}</Notice>
    );
  }
  return query.result.columns
    .filter((column) => column.semanticRole === "METRIC")
    .map((column) => {
      const value = query.result!.rows[0]?.[column.name];
      const definition = metrics.find((item) => item.name === column.name);
      return (
        <KpiTooltip
          key={column.name}
          className="report-kpi"
          label={definition?.description || column.label}
          value={
            value == null
              ? copy("noRows")
              : formatValue(value, column, navigator.language)
          }
          unit={column.unit || definition?.unit}
          description={definition?.expression}
        >
          <span>{definition?.description || column.label}</span>
          <strong>
            {value == null
              ? "—"
              : formatValue(value, column, navigator.language)}
          </strong>
          {(column.unit || definition?.unit) && (
            <small>{column.unit || definition?.unit}</small>
          )}
        </KpiTooltip>
      );
    });
}

function ReportPlot({
  section,
  query,
  period,
  datasetId,
}: {
  section: MonthlyReportSection;
  query: Query;
  period: MonthlyReport["period"];
  datasetId: string;
}) {
  const copy = useReportCopy();
  const context = useWarehouse();
  const { locale } = useLocale();
  const title = useSectionTitle(section);
  if (query.status !== "SUCCESS" || !query.result) {
    return query.error ? (
      <ReportError error={query.error} />
    ) : (
      <Notice tone="error">{copy("unavailable")}</Notice>
    );
  }
  if (!query.result.rows.length)
    return <Empty title={copy("noRows")} description="" />;

  const insight = analyzeReportQuery(query, {
    kind: section.kind,
    dimension: section.dimension,
    metricNames: section.metricNames,
    language: locale === "en" ? "en" : "vi",
    numberLocale: navigator.language,
    title,
    month: period.startInclusive.slice(0, 7),
  });

  return (
    <div className="report-plot">
      <Visualization
        spec={insight.chart}
        result={query.result}
        compact
        timeBucket={section.kind === "TREND" ? "day" : undefined}
        calendarRange={section.kind === "TREND" ? period : undefined}
        allowShares={false}
        showRankControl={false}
      />
      {(insight.facts.length > 0 || insight.followUps.length > 0) && (
        <aside className="report-insight">
          {insight.facts.length > 0 && (
            <ul>
              {insight.facts.map((fact) => (
                <li key={fact.id}>
                  {fact.text}
                  {fact.method && (
                    <details>
                      <summary>{copy("method")}</summary>
                      <p>{fact.method}</p>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          )}
          {context.datasetId === datasetId && insight.followUps.length > 0 && (
            <div className="report-follow-ups">
              {insight.followUps.map((action) => (
                <Link
                  key={action.question}
                  className="text-link"
                  to="/query"
                  state={{ question: action.question }}
                >
                  {action.label} <ArrowUpRight size={14} />
                </Link>
              ))}
            </div>
          )}
        </aside>
      )}
    </div>
  );
}

function ReportEvidence({
  section,
  metrics,
}: {
  section: MonthlyReportSection;
  metrics: MonthlyReport["metrics"];
}) {
  const copy = useReportCopy();
  const heading = useSectionTitle(section);
  return (
    <section id={`report-part-${section.id}`} className="report-sql-section">
      <Card
        title={
          section.dimension
            ? `${heading} · ${section.dimensionLabel || section.dimension}`
            : heading
        }
        icon={<Code2 size={20} />}
      >
        {section.errors.map((error, index) => (
          <ReportError key={`${error.correlationId}-${index}`} error={error} />
        ))}
        {section.queries.map((query) => (
          <details className="report-sql" key={query.queryId}>
            <summary>
              <Badge
                status={query.status}
                label={copy(query.status === "SUCCESS" ? "passed" : "failed")}
              />
              <strong>
                {query.selectedMetrics.join(" · ") ||
                  section.metricNames.join(" · ")}
              </strong>
              <span>
                {engineLabel[query.sqlDialect]} ·{" "}
                {formatDuration(query.latencyMs)}
              </span>
            </summary>
            {query.error && <ReportError error={query.error} />}
            <dl className="report-context">
              <div>
                <dt>{copy("sourceTables")}</dt>
                <dd>
                  {query.sourceTables
                    .map((source) => `${source.schema}.${source.name}`)
                    .join(" · ") || "—"}
                </dd>
              </div>
              <div>
                <dt>{copy("schemaVersion")}</dt>
                <dd>{query.schemaVersion}</dd>
              </div>
              <div>
                <dt>{copy("semanticVersion")}</dt>
                <dd>{query.semanticVersion}</dd>
              </div>
            </dl>
            <dl className="report-extra-formulas">
              {metrics
                .filter((metric) => query.selectedMetrics.includes(metric.name))
                .map((metric) => (
                  <div key={metric.name}>
                    <dt>{metric.description || metric.name}</dt>
                    <dd>
                      <code>{metric.expression}</code>
                      {metric.unit && ` · ${metric.unit}`}
                    </dd>
                  </div>
                ))}
            </dl>
            {query.executedSql && query.status === "SUCCESS" ? (
              <SqlBlock sql={query.executedSql} label={copy("execution")} />
            ) : query.candidateSql ? (
              <SqlBlock sql={query.candidateSql} label={copy("candidate")} />
            ) : (
              <p>{copy("noSql")}</p>
            )}
            <Link
              className="text-link"
              to={`/query/${encodeURIComponent(query.queryId)}/overview`}
            >
              {copy("result")} <ArrowUpRight size={14} />
            </Link>
          </details>
        ))}
      </Card>
    </section>
  );
}

function localizedReportError(
  error: unknown,
  copy: ReturnType<typeof useReportCopy>,
) {
  if (!(error instanceof ApiError)) return error;
  const key =
    error.code === "REPORT_VERSION_CHANGED"
      ? "versionChanged"
      : error.code === "REPORT_TIME_TYPE_UNSUPPORTED"
        ? "timeUnsupported"
        : null;
  return key
    ? new ApiError(
        error.code,
        copy(key),
        error.correlationId,
        error.status,
        error.details,
        error.retryable,
      )
    : error;
}

function ReportError({ error }: { error: ErrorBody }) {
  const copy = useReportCopy();
  const metrics = Array.isArray(error.details.metrics)
    ? error.details.metrics.filter(
        (name): name is string => typeof name === "string",
      )
    : [];
  return (
    <div className="report-error">
      {metrics.length > 0 && <strong>{metrics.join(" · ")}</strong>}
      <ErrorState
        error={localizedReportError(
          new ApiError(
            error.code,
            error.message,
            error.correlationId,
            0,
            error.details,
            error.retryable,
          ),
          copy,
        )}
      />
    </div>
  );
}
