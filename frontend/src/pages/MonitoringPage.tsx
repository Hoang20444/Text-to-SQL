import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Clock3,
  Database,
  RefreshCw,
  ShieldAlert,
  Zap,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useLocale, useWarehouse } from "../app/providers";
import { useAuth } from "../app/auth";
import { AuditEvents } from "./HistoryPage";
import { Link } from "react-router-dom";
import { monitoringApi } from "../api/monitoringApi";
import {
  engineLabel,
  formatDate,
  formatDuration,
  formatRate,
  utcDateRange,
} from "../lib/format";
import { PageHeading } from "../components/Shell";
import {
  DateFilterFields,
  RegistryFilterFields,
} from "../components/FilterFields";
import {
  ApiAccess,
  Badge,
  Button,
  Card,
  Empty,
  Filters,
  Resource,
  Stat,
  useListState,
} from "../components/ui";
export function MonitoringPage() {
  const { locale } = useLocale();
  const english = locale === "en";
  const admin = useAuth().can("ADMIN");
  const c = useWarehouse(),
    list = useListState(),
    [auto, setAuto] = useState(true);
  const summary = useQuery({
    queryKey: ["monitoring", list.params],
    queryFn: ({ signal }) => monitoringApi.summary(list.params, signal),
    enabled: c.enabled,
    refetchInterval: c.enabled && auto ? 30000 : false,
  });
  const operations = useQuery({
    queryKey: ["monitoring-operations"],
    queryFn: ({ signal }) => monitoringApi.operations(signal),
    enabled: c.enabled && admin,
    refetchInterval: c.enabled && admin && auto ? 30000 : false,
  });
  return (
    <>
      <PageHeading
        title={english ? "System monitoring" : "Giám sát hệ thống"}
        description={
          english
            ? "Review query outcomes, response times and live service checks."
            : "Theo dõi kết quả truy vấn, thời gian phản hồi và tình trạng dịch vụ."
        }
        actions={
          <Button
            onClick={() => {
              void summary.refetch();
              if (admin) void operations.refetch();
            }}
            disabled={
              !c.enabled ||
              summary.isFetching ||
              (admin && operations.isFetching)
            }
          >
            <RefreshCw size={17} />
            {english ? "Refresh" : "Làm mới"}
          </Button>
        }
      />
      <ApiAccess>
        <Filters
          key={JSON.stringify(list.params)}
          onApply={(v) => {
            const { fromDate, toDate, ...rest } = v;
            list.patch({ ...rest, ...utcDateRange(fromDate, toDate) });
          }}
          onReset={list.reset}
        >
          <RegistryFilterFields params={list.params} />
          <DateFilterFields params={list.params} />
        </Filters>
        <label className="inline-actions">
          <input
            type="checkbox"
            checked={auto}
            onChange={(e) => setAuto(e.target.checked)}
          />
          {english ? "Refresh every 30 seconds" : "Tự cập nhật mỗi 30 giây"}
        </label>
        <Resource resource={summary}>
          {(m) => (
            <>
              <p className="muted">
                {formatDate(m.from)} → {formatDate(m.to)} · Mẫu số tỷ lệ:{" "}
                {m.denominator}
              </p>
              <div className="stats-grid four">
                <Stat
                  label={english ? "Total queries" : "Tổng số truy vấn"}
                  value={m.queryVolume}
                  icon={<Activity />}
                />
                <Stat
                  label={english ? "Success rate" : "Tỷ lệ thành công"}
                  value={formatRate(m.successRate)}
                  icon={<Zap />}
                  tone="green"
                />
                <Stat
                  label={english ? "Mean response time" : "Phản hồi trung bình"}
                  value={formatDuration(m.avgLatencyMs)}
                  icon={<Clock3 />}
                  tone="purple"
                />
                <Stat
                  label="P95 latency"
                  value={formatDuration(m.p95LatencyMs)}
                  icon={<Clock3 />}
                  tone="orange"
                />
              </div>
              <div className="stats-grid three">
                <Stat
                  label={english ? "LLM errors" : "Lỗi LLM"}
                  value={m.llmErrorCount}
                  icon={<AlertTriangle />}
                  tone="pink"
                />
                <Stat
                  label={
                    english
                      ? "SQL rejected by validation"
                      : "SQL validation từ chối"
                  }
                  value={m.sqlValidationRejectionCount}
                  icon={<ShieldAlert />}
                  tone="orange"
                />
                <Stat
                  label={english ? "Query timeouts" : "Truy vấn timeout"}
                  value={m.timeoutCount}
                  icon={<Clock3 />}
                  tone="purple"
                />
              </div>
              <div className="content-grid equal">
                {m.statusCounts && (
                  <Card
                    title={
                      english ? "Query outcomes" : "Kết quả theo trạng thái"
                    }
                  >
                    <CountChart
                      items={Object.entries(m.statusCounts).map(
                        ([name, count]) => ({ name, count }),
                      )}
                    />
                  </Card>
                )}
                <Card
                  title={
                    english
                      ? "Queries by database engine"
                      : "Truy vấn theo engine"
                  }
                  icon={<Database size={22} />}
                >
                  <CountChart
                    items={m.queriesByEngine.map((e) => ({
                      name: engineLabel[e.engine],
                      count: e.count,
                    }))}
                  />
                </Card>
                <Card
                  title={
                    english ? "Queries by dataset" : "Truy vấn theo dataset"
                  }
                  icon={<Activity size={22} />}
                >
                  <CountChart
                    items={m.queriesByDataset.map((d) => ({
                      name: d.name,
                      count: d.count,
                    }))}
                  />
                </Card>
                {!admin && (
                  <Card
                    title={english ? "Registered warehouses" : "Kho đã đăng ký"}
                  >
                    <HealthList items={m.warehouseHealth} />
                  </Card>
                )}
                {m.ingestionHealth.length > 0 && (
                  <Card
                    title={
                      english ? "Latest ingestion tasks" : "Tác vụ nạp gần đây"
                    }
                  >
                    <HealthList items={m.ingestionHealth} />
                  </Card>
                )}
              </div>
            </>
          )}
        </Resource>
        {admin && (
          <Resource resource={operations}>
            {(details) => (
              <>
                <p className="muted" role="status">
                  {english ? "Last checked " : "Đã kiểm tra lúc "}
                  {formatDate(details.checkedAt)}
                </p>
                <div className="content-grid equal">
                  <Card
                    title={english ? "Service checks" : "Tình trạng dịch vụ"}
                  >
                    <HealthList
                      items={details.services.map((item) => ({
                        ...item,
                        name:
                          {
                            java: "Java API",
                            ai: "AI Service",
                            parser: "File Service",
                          }[item.id] ?? item.id,
                      }))}
                    />
                  </Card>
                  <Card
                    title={
                      english
                        ? "Live warehouse connections"
                        : "Kết nối kho hiện tại"
                    }
                  >
                    <HealthList
                      items={details.warehouses.map((item) => ({
                        ...item,
                        name: item.name ?? item.id,
                      }))}
                    />
                  </Card>
                </div>
                <Card
                  title={
                    english
                      ? "Recent operational events"
                      : "Sự kiện vận hành gần đây"
                  }
                  actions={
                    <Link to="/history?view=audit" className="button">
                      {english ? "Open audit log" : "Mở nhật ký kiểm toán"}
                    </Link>
                  }
                >
                  <AuditEvents events={details.events} />
                </Card>
              </>
            )}
          </Resource>
        )}
      </ApiAccess>
    </>
  );
}
function CountChart({ items }: { items: { name: string; count: number }[] }) {
  const english = useLocale().locale === "en";
  if (!items.length)
    return (
      <Empty
        title={english ? "No statistics yet" : "Chưa có thống kê"}
        description={
          english
            ? "Statistics will appear after queries are recorded."
            : "Dữ liệu sẽ xuất hiện sau khi hệ thống ghi nhận truy vấn."
        }
      />
    );
  return (
    <>
      <div className="chart-area short">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={items}>
            <CartesianGrid vertical={false} stroke="#e8effa" />
            <XAxis dataKey="name" />
            <YAxis allowDecimals={false} />
            <Tooltip />
            <Bar
              dataKey="count"
              name={english ? "Query count" : "Số truy vấn"}
              fill="#1673ff"
              radius={[5, 5, 0, 0]}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ul className="sr-only">
        {items.map((i) => (
          <li key={i.name}>
            {i.name}: {i.count}
          </li>
        ))}
      </ul>
    </>
  );
}
function HealthList({
  items,
}: {
  items: {
    id: string;
    name: string;
    status: string;
    active?: number;
    waiting?: number;
    limit?: number;
  }[];
}) {
  const english = useLocale().locale === "en";
  return items.length ? (
    <div className="health-list">
      {items.map((i) => (
        <div key={i.id}>
          <span>
            <Database size={21} />
            <span>
              {i.name}
              {i.active !== undefined && (
                <small className="history-engine">
                  {english ? "Active " : "Đang chạy "}
                  {i.active}
                  {i.limit !== undefined ? `/${i.limit}` : ""}
                  {i.waiting !== undefined &&
                    (english
                      ? ` · Waiting ${i.waiting}`
                      : ` · Đang chờ ${i.waiting}`)}
                </small>
              )}
            </span>
          </span>
          <Badge status={i.status} />
        </div>
      ))}
    </div>
  ) : (
    <Empty
      title={
        english ? "No registered connections" : "Chưa có kết nối được ghi nhận"
      }
    />
  );
}
