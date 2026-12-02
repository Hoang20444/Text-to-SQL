import { useQuery } from "@tanstack/react-query";
import { History, ScrollText } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { historyApi, type AuditEvent } from "../api/operationsApi";
import { QueryStatusSchema } from "../api/schema";
import { useAuth } from "../app/auth";
import { useLocale, useWarehouse } from "../app/providers";
import {
  DateFilterFields,
  RegistryFilterFields,
} from "../components/FilterFields";
import { PageHeading } from "../components/Shell";
import {
  ApiAccess,
  Badge,
  Card,
  DataGrid,
  Empty,
  Field,
  Filters,
  Pagination,
  Resource,
  Tabs,
  useListState,
} from "../components/ui";
import {
  engineLabel,
  formatDate,
  formatDuration,
  utcDateRange,
} from "../lib/format";
import { executionLabel } from "../lib/modelProvider";

export function HistoryPage() {
  const { can } = useAuth();
  const { locale } = useLocale();
  const [params] = useSearchParams();
  const audit = can("ADMIN") && params.get("view") === "audit";
  const english = locale === "en";
  return (
    <>
      <PageHeading
        title={english ? "Query history" : "Lịch sử truy vấn"}
        description={
          english
            ? "Find saved queries or review administrative activity."
            : "Tra cứu truy vấn đã chạy và hoạt động quản trị."
        }
      />
      <ApiAccess>
        {can("ADMIN") && (
          <Tabs
            items={[
              {
                to: "/history",
                label: english ? "Queries" : "Truy vấn",
                icon: <History size={17} />,
                active: !audit,
              },
              {
                to: "/history?view=audit",
                label: english ? "Audit log" : "Nhật ký kiểm toán",
                icon: <ScrollText size={17} />,
                active: audit,
              },
            ]}
          />
        )}
        <HistoryContent key={audit ? "audit" : "queries"} audit={audit} />
      </ApiAccess>
    </>
  );
}

function HistoryContent({ audit }: { audit: boolean }) {
  const { locale } = useLocale();
  const { enabled } = useWarehouse();
  const list = useListState();
  const english = locale === "en";
  const queries = useQuery({
    queryKey: ["query-history", list.params],
    queryFn: ({ signal }) => historyApi.list(list.params, signal),
    enabled: enabled && !audit,
  });
  const events = useQuery({
    queryKey: ["audit-events", list.params],
    queryFn: ({ signal }) => historyApi.audit(list.params, signal),
    enabled: enabled && audit,
  });
  return (
    <>
      <Filters
        key={JSON.stringify(list.params)}
        onApply={(form) => {
          const { fromDate, toDate, ...filters } = form;
          list.patch({ ...filters, ...utcDateRange(fromDate, toDate) });
        }}
        onReset={() =>
          list.patch({
            search: "",
            status: "",
            warehouseId: "",
            datasetId: "",
            engine: "",
            from: "",
            to: "",
            fromDate: "",
            toDate: "",
          })
        }
      >
        <Field label={english ? "Search" : "Tìm kiếm"}>
          <input
            name="search"
            defaultValue={String(list.params.search || "")}
            placeholder={
              audit
                ? english
                  ? "Action, resource or trace ID…"
                  : "Hành động, tài nguyên hoặc mã truy vết…"
                : english
                  ? "Question or query ID…"
                  : "Câu hỏi hoặc mã truy vấn…"
            }
          />
        </Field>
        {!audit && (
          <>
            <RegistryFilterFields params={list.params} />
            <Field label={english ? "Status" : "Trạng thái"}>
              <select
                name="status"
                defaultValue={String(list.params.status || "")}
              >
                <option value="">
                  {english ? "All statuses" : "Tất cả trạng thái"}
                </option>
                {QueryStatusSchema.options.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </Field>
          </>
        )}
        <DateFilterFields params={list.params} />
      </Filters>
      {audit ? (
        <Card title={english ? "Audit events" : "Sự kiện kiểm toán"}>
          <Resource resource={events}>
            {(page) =>
              page.items.length ? (
                <>
                  <AuditEvents events={page.items} />
                  <Pagination {...page} onChange={list.paginate} />
                </>
              ) : (
                <Empty
                  title={
                    english ? "No matching events" : "Không có sự kiện phù hợp"
                  }
                />
              )
            }
          </Resource>
        </Card>
      ) : (
        <Card title={english ? "Saved queries" : "Danh sách truy vấn"}>
          <Resource resource={queries}>
            {(page) =>
              page.items.length ? (
                <>
                  <DataGrid
                    rows={page.items}
                    rowKey={(query) => query.queryId}
                    columns={[
                      {
                        key: "question",
                        label: english ? "Question" : "Câu hỏi",
                        render: (query) => (
                          <Link
                            className="question-cell"
                            to={`/query/${encodeURIComponent(query.queryId)}/overview`}
                          >
                            {query.question}
                          </Link>
                        ),
                      },
                      {
                        key: "dataset",
                        label: english ? "Source" : "Nguồn dữ liệu",
                        render: (query) => (
                          <div>
                            {query.datasetId}
                            <small className="history-engine">
                              {engineLabel[query.engine]}
                            </small>
                          </div>
                        ),
                      },
                      {
                        key: "status",
                        label: english ? "Status" : "Trạng thái",
                        render: (query) => <Badge status={query.status} />,
                      },
                      {
                        key: "version",
                        label: english ? "Version" : "Phiên bản",
                        render: (query) =>
                          query.versionDrift?.schemaChanged ||
                          query.versionDrift?.semanticChanged ? (
                            <span className="history-drift">
                              {english ? "Version changed" : "Phiên bản đã đổi"}
                            </span>
                          ) : (
                            query.semanticVersion
                          ),
                      },
                      {
                        key: "model",
                        label: english ? "Execution" : "Cơ chế xử lý",
                        render: (query) => executionLabel(query),
                      },
                      {
                        key: "latencyMs",
                        label: english ? "Latency" : "Độ trễ",
                        render: (query) => formatDuration(query.latencyMs),
                      },
                      {
                        key: "createdAt",
                        label: english ? "Created" : "Thời gian tạo",
                        render: (query) => formatDate(query.createdAt),
                      },
                    ]}
                  />
                  <Pagination {...page} onChange={list.paginate} />
                </>
              ) : (
                <Empty
                  title={
                    english
                      ? "No matching queries"
                      : "Không có truy vấn phù hợp"
                  }
                  description={
                    english
                      ? "Ask a question or change the filters."
                      : "Đặt một câu hỏi hoặc thay đổi bộ lọc."
                  }
                />
              )
            }
          </Resource>
        </Card>
      )}
    </>
  );
}

export function AuditEvents({ events }: { events: AuditEvent[] }) {
  const english = useLocale().locale === "en";
  return events.length ? (
    <DataGrid
      rows={events}
      rowKey={(event) => event.id}
      columns={[
        {
          key: "action",
          label: english ? "Action" : "Hành động",
          render: (event) => event.action,
        },
        {
          key: "actor",
          label: english ? "Actor" : "Người thực hiện",
          render: (event) => event.actor,
        },
        {
          key: "resource",
          label: english ? "Resource" : "Tài nguyên",
          render: (event) => event.resourceId ?? "—",
        },
        {
          key: "trace",
          label: english ? "Trace ID" : "Mã truy vết",
          render: (event) => <code>{event.correlationId}</code>,
        },
        {
          key: "createdAt",
          label: english ? "Time" : "Thời gian",
          render: (event) => formatDate(event.createdAt),
        },
      ]}
    />
  ) : (
    <Empty title={english ? "No events yet" : "Chưa có sự kiện"} />
  );
}
