import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale } from "../app/providers";
import { evaluationApi } from "../api/evaluationApi";
import type { EvaluationRun } from "../api/schema";
import {
  engineLabel,
  formatDate,
  formatDuration,
  formatRate,
  isActive,
} from "../lib/format";
import { AsyncSelect, Card, DataGrid, Notice, Resource } from "./ui";

const labels = {
  vi: {
    title: "So sánh lần đánh giá",
    select: "Chọn lần đánh giá tham chiếu",
    revision:
      "Phiên bản bộ câu hỏi, schema hoặc định nghĩa khác nhau. Kết quả được hiển thị để đối chiếu.",
    metric: "Chỉ số",
    current: "Lần hiện tại",
    reference: "Lần tham chiếu",
    complete: "Số câu đã xử lý",
    equivalent: "Tương đương kết quả",
    executed: "Thực thi thành công",
    rejected: "Từ chối đúng",
    latency: "Phân vị độ trễ 95 (P95)",
  },
  en: {
    title: "Compare evaluation runs",
    select: "Select a reference run",
    revision:
      "The suite, schema or semantic revision differs. Compare these results with that context.",
    metric: "Measure",
    current: "Current run",
    reference: "Reference run",
    complete: "Cases processed",
    equivalent: "Equivalent results",
    executed: "Successful execution",
    rejected: "Correct refusals",
    latency: "95th percentile latency (P95)",
  },
} as const;

function completed(run: EvaluationRun) {
  return !isActive(run.status);
}

export function EvaluationComparison({ current }: { current: EvaluationRun }) {
  const { locale } = useLocale();
  const text = labels[locale === "en" ? "en" : "vi"];
  const [selected, setSelected] = useState<EvaluationRun>();
  const reference = useQuery({
    queryKey: ["evaluation-run", selected?.runId],
    queryFn: ({ signal }) => evaluationApi.get(selected!.runId, signal),
    enabled: Boolean(selected),
  });

  if (!completed(current) || !current.suiteId) return null;

  return (
    <Card title={text.title}>
      <AsyncSelect
        label={text.select}
        cacheKey={current.runId}
        value={selected}
        onSelect={setSelected}
        load={async (params, signal) => {
          const runs = await evaluationApi.runs(
            {
              ...params,
              suiteId: current.suiteId,
              datasetId: current.datasetId,
              warehouseId: current.warehouseId,
            },
            signal,
          );
          return {
            ...runs,
            items: runs.items.filter(
              (run) => run.runId !== current.runId && completed(run),
            ),
          };
        }}
        getId={(run) => run.runId}
        getLabel={(run) =>
          `${formatDate(run.createdAt, navigator.language)} · ${engineLabel[run.engine]} · ${run.model || run.mode || run.runId}`
        }
      />
      {selected && (
        <Resource resource={reference}>
          {(run) => {
            const revisionChanged =
              run.suiteVersion !== current.suiteVersion ||
              run.suiteDigest !== current.suiteDigest ||
              run.schemaVersion !== current.schemaVersion ||
              run.semanticVersion !== current.semanticVersion;
            const display = [
              {
                key: "complete",
                label: text.complete,
                value: (r: EvaluationRun) =>
                  `${r.metrics.completedCases}/${r.metrics.totalCases}`,
              },
              {
                key: "equivalent",
                label: text.equivalent,
                value: (r: EvaluationRun) =>
                  formatRate(r.metrics.resultEquivalenceRate),
              },
              {
                key: "executed",
                label: text.executed,
                value: (r: EvaluationRun) =>
                  formatRate(r.metrics.executionSuccessRate),
              },
              {
                key: "rejected",
                label: text.rejected,
                value: (r: EvaluationRun) =>
                  formatRate(r.metrics.invalidSqlRejectionRate),
              },
              {
                key: "latency",
                label: text.latency,
                value: (r: EvaluationRun) =>
                  formatDuration(r.metrics.p95LatencyMs),
              },
            ];
            return (
              <>
                {revisionChanged && (
                  <Notice tone="warning">{text.revision}</Notice>
                )}
                <DataGrid
                  rows={display}
                  rowKey={(row) => row.key}
                  columns={[
                    {
                      key: "metric",
                      label: text.metric,
                      render: (row) => row.label,
                    },
                    {
                      key: "current",
                      label: text.current,
                      render: (row) => row.value(current),
                    },
                    {
                      key: "reference",
                      label: text.reference,
                      render: (row) => row.value(run),
                    },
                  ]}
                />
              </>
            );
          }}
        </Resource>
      )}
    </Card>
  );
}
