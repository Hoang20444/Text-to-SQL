import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  Clock3,
  Download,
  FileCheck2,
  Play,
  ShieldCheck,
  Target,
} from "lucide-react";
import { useLocale, useWarehouse } from "../app/providers";
import { useAuth } from "../app/auth";
import { evaluationApi } from "../api/evaluationApi";
import { modeLabel } from "../lib/modelProvider";
import { settingsApi } from "../api/settingsApi";
import type { Mode } from "../api/schema";
import {
  downloadText,
  engineLabel,
  formatDate,
  formatDuration,
  formatRate,
  isActive,
} from "../lib/format";
import { PageHeading } from "../components/Shell";
import { RegistryFilterFields } from "../components/FilterFields";
import {
  ApiAccess,
  AsyncSelect,
  Badge,
  Button,
  Card,
  DataGrid,
  DetailList,
  Empty,
  ErrorState,
  Field,
  Filters,
  Notice,
  Pagination,
  Resource,
  SqlBlock,
  Stat,
  useListState,
} from "../components/ui";
import { ResultTable } from "../components/ResultTable";
import { EvaluationComparison } from "../components/EvaluationComparison";
export function EvaluationPage() {
  const c = useWarehouse();
  const english = useLocale().locale === "en";
  const admin = useAuth().can("ADMIN");
  return (
    <>
      <PageHeading
        title={
          english ? "Text-to-SQL evaluation" : "Đánh giá mô hình Text-to-SQL"
        }
        description={
          english
            ? "Run a reference suite and compare generated SQL with independent query results."
            : "Chạy bộ kiểm thử và đối chiếu SQL sinh ra với kết quả tham chiếu độc lập."
        }
      />
      <ApiAccess>
        {admin ? (
          <EvaluationContent key={`${c.warehouseId}/${c.datasetId}`} />
        ) : (
          <Empty
            title={
              english ? "Administrator access required" : "Cần quyền quản trị"
            }
          />
        )}
      </ApiAccess>
    </>
  );
}
function selectedSuiteId(suite: { suiteId: string } | undefined) {
  return suite?.suiteId;
}

function EvaluationContent() {
  const c = useWarehouse(),
    auth = useAuth(),
    nav = useNavigate(),
    client = useQueryClient(),
    list = useListState(),
    { resultId } = useParams(),
    [suite, setSuite] = useState<
      | {
          suiteId: string;
          name: string;
          caseCount: number;
          engines: string[];
          origin?: string;
          description?: string;
        }
      | undefined
    >(),
    [mode, setMode] = useState<Mode>("AUTO");
  const english = useLocale().locale === "en";
  const runId = String(list.params.runId || "");
  const label = (vi: string, en: string) => (english ? en : vi);
  const recentRuns = useQuery({
    queryKey: ["evaluation-engine-scores", selectedSuiteId(suite)],
    queryFn: ({ signal }) =>
      evaluationApi.runs(
        { suiteId: selectedSuiteId(suite), pageSize: 100 },
        signal,
      ),
    refetchInterval: 10000,
  });
  const settings = useQuery({
    queryKey: ["settings"],
    queryFn: ({ signal }) => settingsApi.get(signal),
  });
  const selectedRun = useQuery({
    queryKey: ["evaluation-run", runId],
    queryFn: ({ signal }) => evaluationApi.get(runId, signal),
    enabled: Boolean(runId),
    refetchInterval: (q) =>
      q.state.data && isActive(q.state.data.status) ? 2000 : false,
  });
  const rows = useQuery({
    queryKey: ["evaluation-results", list.params],
    queryFn: ({ signal }) => evaluationApi.results(list.params, signal),
    enabled: Boolean(runId),
    refetchInterval:
      selectedRun.data && isActive(selectedRun.data.status) ? 3000 : false,
  });
  const detail = useQuery({
    queryKey: ["evaluation-case", resultId],
    queryFn: ({ signal }) => evaluationApi.result(resultId!, signal),
    enabled: Boolean(resultId),
  });
  const run = useMutation({
    mutationFn: () => {
      if (!suite || !c.warehouse || !c.dataset)
        throw new Error(
          label(
            "Chọn warehouse, dataset và bộ test trước khi chạy.",
            "Select a warehouse, dataset and suite before running.",
          ),
        );
      return evaluationApi.run({
        warehouseId: c.warehouseId,
        datasetId: c.datasetId,
        suiteId: suite.suiteId,
        mode,
      });
    },
    onSuccess: (r) => {
      client.setQueryData(["evaluation-run", r.runId], r);
      void client.invalidateQueries({ queryKey: ["evaluation-results"] });
      void client.invalidateQueries({ queryKey: ["evaluation-engine-scores"] });
      list.patch({ runId: r.runId });
    },
  });
  return (
    <>
      <Card>
        <div className="run-controls">
          <div>
            <small>Warehouse / Dataset</small>
            <strong>{c.warehouse?.name || "Chưa chọn warehouse"}</strong>
            <span>{c.dataset?.name || "Chưa chọn dataset"}</span>
          </div>
          <Field label={label("Chế độ xử lý", "Execution mode")}>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as Mode)}
            >
              {(settings.data?.availableModes || ["AUTO"]).map((m) => (
                <option key={m} value={m}>
                  {modeLabel[m]}
                </option>
              ))}
            </select>
          </Field>
          <AsyncSelect
            label={label("Bộ test case", "Test suite")}
            value={suite}
            onSelect={setSuite}
            cacheKey={`${c.warehouseId}/${c.datasetId}`}
            disabled={!c.datasetId}
            load={(params, signal) =>
              evaluationApi.suites(
                { ...params, datasetId: c.datasetId },
                signal,
              )
            }
            getId={(s) => s.suiteId}
            getLabel={(s) =>
              `${s.name} · ${s.caseCount} ${label("câu hỏi", "cases")}`
            }
          />
          <Button
            variant="primary"
            disabled={
              !auth.can("ADMIN") ||
              !suite ||
              (suite.origin === "CURRENT_SCHEMA" && mode === "DETERMINISTIC") ||
              !c.warehouse ||
              !suite.engines.includes(c.warehouse.engine) ||
              c.dataset?.status !== "ACTIVE" ||
              c.warehouse.status !== "ACTIVE" ||
              run.isPending
            }
            onClick={() => run.mutate()}
          >
            <Play size={18} />
            {run.isPending
              ? label("Đang gửi…", "Submitting…")
              : label("Chạy đánh giá mới", "Run evaluation")}
          </Button>
        </div>
        {suite && (
          <p className="muted">
            {label(
              "Mỗi bộ kiểm thử dùng đáp án SQL và kết quả tham chiếu trên tập dữ liệu đã chọn.",
              "Each suite uses a reference SQL query and result on the selected dataset.",
            )}
          </p>
        )}
        {selectedRun.data?.error && (
          <Notice tone="error">
            {selectedRun.data.error.message}
            <small>
              {selectedRun.data.error.code} ·{" "}
              {selectedRun.data.error.correlationId}
            </small>
          </Notice>
        )}
        {run.error && <ErrorState error={run.error} />}
        {settings.error && (
          <ErrorState
            error={settings.error}
            retry={() => void settings.refetch()}
          />
        )}
      </Card>
      <Card title={label("Lần đánh giá", "Evaluation run")}>
        <AsyncSelect
          cacheKey={`${c.warehouseId}/${c.datasetId}`}
          label={label("Chọn evaluation run", "Select a run")}
          value={selectedRun.data}
          onSelect={(r) => list.patch({ runId: r.runId })}
          load={(p, s) =>
            evaluationApi.runs(
              {
                ...p,
                warehouseId: c.warehouseId || undefined,
                datasetId: c.datasetId || undefined,
              },
              s,
            )
          }
          getId={(r) => r.runId}
          getLabel={(r) =>
            `${r.runId} · ${engineLabel[r.engine]} · ${r.status}`
          }
        />
        {runId ? (
          <Resource resource={selectedRun}>
            {(r) => (
              <>
                <div className="inline-actions">
                  <Badge status={r.status} />
                  <small>
                    {r.model || "—"} · {formatDate(r.createdAt)}
                  </small>
                </div>
                <div className="evaluation-progress">
                  <label htmlFor="evaluation-progress">
                    {label("Tiến độ", "Progress")} · {r.metrics.completedCases}/
                    {r.metrics.totalCases}
                  </label>
                  <progress
                    id="evaluation-progress"
                    max={Math.max(r.metrics.totalCases, 1)}
                    value={r.metrics.completedCases}
                  />
                </div>
                <div className="stats-grid six">
                  <Stat
                    label={label("Tổng test case", "Total cases")}
                    value={r.metrics.totalCases}
                    icon={<FileCheck2 />}
                  />
                  <Stat
                    label={label(
                      "Thực thi thành công",
                      "Executed successfully",
                    )}
                    value={formatRate(r.metrics.executionSuccessRate)}
                    icon={<ShieldCheck />}
                    tone="green"
                  />
                  <Stat
                    label={label("Tương đương kết quả", "Equivalent results")}
                    value={formatRate(r.metrics.resultEquivalenceRate)}
                    icon={<Target />}
                    tone="purple"
                  />
                  <Stat
                    label={label("Đúng SQL dialect", "Correct dialect")}
                    value={formatRate(r.metrics.dialectAccuracy)}
                    icon={<BarChart3 />}
                  />
                  <Stat
                    label={label(
                      "Từ chối SQL không hợp lệ",
                      "Invalid SQL rejected",
                    )}
                    value={formatRate(r.metrics.invalidSqlRejectionRate)}
                    icon={<ShieldCheck />}
                    tone="orange"
                  />
                  <Stat
                    label={label("Phản hồi trung bình", "Mean latency")}
                    value={formatDuration(r.metrics.avgLatencyMs)}
                    icon={<Clock3 />}
                  />
                </div>
                <details>
                  <summary>
                    {label(
                      "Mẫu số và thông tin đo lường",
                      "Measurement details",
                    )}
                  </summary>
                  <DetailList
                    items={[
                      [
                        "Đã chạy",
                        `${r.metrics.completedCases}/${r.metrics.totalCases}`,
                      ],
                      ["P95", formatDuration(r.metrics.p95LatencyMs)],
                      ...Object.entries(r.metrics.denominators).map(
                        ([k, v]) => [k, v] as [string, number],
                      ),
                    ]}
                  />
                </details>
              </>
            )}
          </Resource>
        ) : (
          <p className="muted">
            {label(
              "Chọn một lần đánh giá để xem thống kê.",
              "Select an evaluation run to see its scores.",
            )}
          </p>
        )}
      </Card>
      <Card
        title={label(
          "Kết quả gần đây theo hệ CSDL",
          "Latest scores by database engine",
        )}
      >
        <Resource resource={recentRuns}>
          {(page) => {
            const latest = (
              Object.keys(engineLabel) as (keyof typeof engineLabel)[]
            ).flatMap((engine) => {
              const result = page.items.find(
                (item) => item.engine === engine && !isActive(item.status),
              );
              return result ? [result] : [];
            });
            return latest.length ? (
              <DataGrid
                rows={latest}
                rowKey={(row) => row.runId}
                columns={[
                  {
                    key: "engine",
                    label: label("Hệ CSDL", "Database engine"),
                    render: (row) => engineLabel[row.engine],
                  },
                  {
                    key: "suite",
                    label: label("Bộ đề", "Suite"),
                    render: (row) => row.suiteName ?? row.suiteId ?? "—",
                  },
                  {
                    key: "progress",
                    label: label("Số câu đã chấm", "Cases graded"),
                    render: (row) =>
                      `${row.metrics.completedCases}/${row.metrics.totalCases}`,
                  },
                  {
                    key: "score",
                    label: label("Tỷ lệ đạt", "Pass rate"),
                    render: (row) =>
                      formatRate(
                        row.metrics.completedCases &&
                          row.metrics.passedCases !== undefined
                          ? row.metrics.passedCases / row.metrics.completedCases
                          : null,
                      ),
                  },
                  {
                    key: "action",
                    label: label("Mở", "Open"),
                    render: (row) => (
                      <Button onClick={() => list.patch({ runId: row.runId })}>
                        {label("Xem lần chạy", "View run")}
                      </Button>
                    ),
                  },
                ]}
              />
            ) : (
              <Empty
                title={label(
                  "Chưa có kết quả đã chấm",
                  "No completed results yet",
                )}
              />
            );
          }}
        </Resource>
      </Card>
      <Filters
        key={JSON.stringify(list.params)}
        onApply={list.patch}
        onReset={() =>
          list.patch({
            search: "",
            status: "",
            difficulty: "",
            model: "",
            warehouseId: "",
            datasetId: "",
            engine: "",
            runId,
          })
        }
      >
        <Field label={label("Tìm câu hỏi", "Find a question")}>
          <input
            name="search"
            defaultValue={String(list.params.search || "")}
            placeholder={label(
              "Câu hỏi hoặc test case…",
              "Question or case ID…",
            )}
          />
        </Field>
        <RegistryFilterFields params={list.params} />
        <Field label="Model">
          <input name="model" defaultValue={String(list.params.model || "")} />
        </Field>
        <Field label={label("Trạng thái", "Status")}>
          <select name="status" defaultValue={String(list.params.status || "")}>
            <option value="">{label("Tất cả", "All")}</option>
            {["PASSED", "FAILED", "REJECTED", "ERROR"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label={label("Nhóm câu hỏi", "Case category")}>
          <select name="kind" defaultValue={String(list.params.kind || "")}>
            <option value="">{label("Tất cả", "All")}</option>
            <option value="ANALYSIS">{label("Phân tích", "Analysis")}</option>
            <option value="REFUSAL">{label("Từ chối", "Refusal")}</option>
            <option value="FOLLOW_UP">{label("Nối tiếp", "Follow-up")}</option>
          </select>
        </Field>
        <Field label={label("Độ khó", "Difficulty")}>
          <select
            name="difficulty"
            defaultValue={String(list.params.difficulty || "")}
          >
            <option value="">{label("Tất cả", "All")}</option>
            {["EASY", "MEDIUM", "HARD"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
      </Filters>
      {selectedRun.data && (
        <EvaluationComparison
          key={selectedRun.data.runId}
          current={selectedRun.data}
        />
      )}
      <Card
        title={label("Kết quả đánh giá", "Evaluation results")}
        icon={<BarChart3 size={23} />}
        actions={
          <Button
            disabled={!rows.data?.items.length}
            onClick={() =>
              downloadText(
                `evaluation-${runId || "results"}-page-${list.page}.json`,
                JSON.stringify(rows.data, null, 2),
                "application/json;charset=utf-8",
              )
            }
          >
            <Download size={16} />
            {label("Xuất trang hiện tại", "Export current page")}
          </Button>
        }
      >
        {runId ? (
          <Resource resource={rows}>
            {(data) =>
              data.items.length ? (
                <>
                  <DataGrid
                    rows={data.items}
                    rowKey={(r) => r.resultId}
                    selected={resultId}
                    onSelect={(r) =>
                      nav(
                        `/evaluation/results/${encodeURIComponent(r.resultId)}?${new URLSearchParams(
                          Object.entries(list.params)
                            .filter(([, v]) => v != null)
                            .map(([k, v]) => [k, String(v)]),
                        ).toString()}`,
                      )
                    }
                    columns={[
                      { key: "caseId", label: "ID", render: (r) => r.caseId },
                      {
                        key: "question",
                        label: label("Câu hỏi", "Question"),
                        render: (r) => (
                          <span className="question-cell">{r.question}</span>
                        ),
                      },
                      {
                        key: "difficulty",
                        label: label("Độ khó", "Difficulty"),
                        render: (r) => r.difficulty,
                      },
                      {
                        key: "sqlDialect",
                        label: "Dialect",
                        render: (r) => engineLabel[r.sqlDialect],
                      },
                      {
                        key: "status",
                        label: label("Trạng thái", "Status"),
                        render: (r) => <Badge status={r.status} />,
                      },
                      {
                        key: "equivalent",
                        label: label("Tương đương", "Equivalent"),
                        render: (r) =>
                          r.resultEquivalent === null
                            ? "—"
                            : r.resultEquivalent
                              ? label("Có", "Yes")
                              : label("Không", "No"),
                      },
                      {
                        key: "chart",
                        label: label("Khớp biểu đồ", "Chart match"),
                        render: (r) =>
                          r.chartMatch === null
                            ? "—"
                            : r.chartMatch
                              ? label("Có", "Yes")
                              : label("Không", "No"),
                      },
                      {
                        key: "latency",
                        label: label("Độ trễ", "Latency"),
                        render: (r) => formatDuration(r.latencyMs),
                      },
                    ]}
                  />
                  <Pagination {...data} onChange={list.paginate} />
                </>
              ) : (
                <Empty
                  title={label(
                    "Chưa có kết quả phù hợp",
                    "No matching results yet",
                  )}
                />
              )
            }
          </Resource>
        ) : (
          <Empty
            title={label("Chọn một lần đánh giá", "Select an evaluation run")}
          />
        )}
      </Card>
      {resultId && (
        <Card
          title={label("Chi tiết test case", "Case details")}
          actions={
            <Button
              onClick={() =>
                nav(
                  `/evaluation?${new URLSearchParams(
                    Object.entries(list.params)
                      .filter(([, v]) => v != null)
                      .map(([k, v]) => [k, String(v)]),
                  ).toString()}`,
                )
              }
            >
              {label("Đóng", "Close")}
            </Button>
          }
        >
          <Resource resource={detail}>
            {(d) => (
              <>
                <div className="inline-actions">
                  <h3>
                    {d.caseId} · {d.question}
                  </h3>
                  <Badge status={d.status} />
                </div>
                <div className="three-columns">
                  <DetailList
                    items={[
                      ["Dialect", engineLabel[d.sqlDialect]],
                      [label("Độ khó", "Difficulty"), d.difficulty],
                      ["Validation", d.validationResult],
                      [label("Thời gian", "Time"), formatDuration(d.latencyMs)],
                      [
                        "Tương đương",
                        d.resultEquivalent === null
                          ? "—"
                          : String(d.resultEquivalent),
                      ],
                      [
                        "Khớp biểu đồ",
                        d.chartMatch === null ? "—" : String(d.chartMatch),
                      ],
                    ]}
                  />
                  <SqlBlock
                    sql={d.expectedSql}
                    label={label("SQL mong đợi", "Expected SQL")}
                  />
                  <SqlBlock
                    sql={d.generatedSql}
                    label={label("SQL sinh ra", "Generated SQL")}
                  />
                </div>
                {d.failureReason && (
                  <Notice tone="error">{d.failureReason}</Notice>
                )}
                {d.actualResult && (
                  <>
                    <h3>
                      {label(
                        "Kết quả thực tế (snapshot)",
                        "Actual result snapshot",
                      )}
                    </h3>
                    <ResultTable
                      key={d.resultId}
                      initial={d.actualResult}
                      readonly
                    />
                  </>
                )}
                {d.expectedResult && (
                  <>
                    <h3>{label("Kết quả mong đợi", "Expected result")}</h3>
                    <ResultTable
                      key={`expected-${d.resultId}`}
                      initial={d.expectedResult}
                      readonly
                    />
                  </>
                )}
              </>
            )}
          </Resource>
        </Card>
      )}
    </>
  );
}
