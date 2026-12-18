import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, BrainCircuit, RefreshCw, Search } from "lucide-react";
import { knowledgeApi } from "../api/knowledgeApi";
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
  Modal,
  Notice,
  Resource,
  SqlBlock,
  Stat,
} from "../components/ui";
import { formatDate } from "../lib/format";

export function KnowledgePage() {
  const { t } = useLocale();
  const { datasetId } = useWarehouse();
  return (
    <ApiAccess>
      <PageHeading
        title={t("Tri thức AI")}
        description={t(
          "Quản lý chỉ mục và ví dụ truy vấn của dataset đang chọn.",
        )}
      />
      <ContextGate>
        <KnowledgeWorkbench key={datasetId} datasetId={datasetId} />
      </ContextGate>
    </ApiAccess>
  );
}

function KnowledgeWorkbench({ datasetId }: { datasetId: string }) {
  const { t } = useLocale();
  const { can } = useAuth();
  const admin = can("ADMIN");
  const client = useQueryClient();
  const [question, setQuestion] = useState("");
  const [filter, setFilter] = useState("");
  const [openExample, setOpenExample] = useState("");
  const [deleteId, setDeleteId] = useState("");
  const statusKey = ["knowledge-status", datasetId];
  const examplesKey = ["knowledge-examples", datasetId];
  const status = useQuery({
    queryKey: statusKey,
    queryFn: ({ signal }) => knowledgeApi.status(datasetId, signal),
    refetchInterval: (query) =>
      query.state.data?.status === "INDEXING" ? 2000 : false,
  });
  const examples = useQuery({
    queryKey: examplesKey,
    queryFn: ({ signal }) => knowledgeApi.examples(datasetId, signal),
  });
  const search = useMutation({
    mutationFn: (text: string) => knowledgeApi.search(datasetId, text),
  });
  const reindex = useMutation({
    mutationFn: () => knowledgeApi.reindex(datasetId),
    onSuccess: async () => {
      search.reset();
      await client.invalidateQueries({ queryKey: statusKey });
    },
  });
  const remove = useMutation({
    mutationFn: (entryId: string) => knowledgeApi.remove(datasetId, entryId),
    onSuccess: async () => {
      setDeleteId("");
      search.reset();
      await Promise.all([
        client.invalidateQueries({ queryKey: statusKey }),
        client.invalidateQueries({ queryKey: examplesKey }),
      ]);
    },
  });
  return (
    <div className="stack">
      <Resource resource={status}>
        {(state) => (
          <>
            <div className="stats-grid">
              <Stat
                label={t("Trạng thái chỉ mục")}
                value={<Badge status={state.status} />}
                icon={<BrainCircuit />}
              />
              <Stat label={t("Mục metadata")} value={state.schemaItems} />
              <Stat
                label={t("Ví dụ đã duyệt")}
                value={state.approvedExampleCount}
                icon={<BookOpen />}
              />
            </div>
            <Card
              title={t("Chỉ mục của dataset")}
              actions={
                admin && (
                  <Button
                    onClick={() => reindex.mutate()}
                    disabled={reindex.isPending || state.status === "INDEXING"}
                  >
                    <RefreshCw size={16} /> {t("Lập lại chỉ mục")}
                  </Button>
                )
              }
            >
              <p>
                {state.embeddingModel} ·{" "}
                {formatDate(state.indexedAt, navigator.language)}
              </p>
              {state.status === "EMPTY" && (
                <Notice>{t("Dataset chưa có chỉ mục.")}</Notice>
              )}
              {state.status === "STALE" && (
                <Notice tone="warning">
                  {t("Cấu trúc hoặc ngữ nghĩa đã đổi. Hãy lập lại chỉ mục.")}
                </Notice>
              )}
              {state.lastRun && (
                <p className="muted">
                  {t("Lần chạy gần nhất")} ·{" "}
                  <Badge status={state.lastRun.status} /> ·{" "}
                  {state.lastRun.rememberedCount} {t("ví dụ đã lập chỉ mục")}
                </p>
              )}
              {state.lastRun?.skippedExamples.map((entry) => (
                <p key={entry.entryId} className="muted">
                  {entry.entryId} · {entry.reason}
                </p>
              ))}
              {(state.error || state.lastRun?.error) && (
                <Notice tone="error">
                  {state.error || state.lastRun?.error}
                </Notice>
              )}
              {reindex.error && <ErrorState error={reindex.error} />}
            </Card>
            <Card title={t("Tra cứu ngữ cảnh")}>
              <form
                className="stack"
                onSubmit={(event) => {
                  event.preventDefault();
                  search.mutate(question.trim());
                }}
              >
                <Field label={t("Câu hỏi cần phân tích")}>
                  <input
                    value={question}
                    maxLength={1000}
                    onChange={(event) => setQuestion(event.target.value)}
                    required
                  />
                </Field>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={
                    state.status !== "READY" ||
                    !question.trim() ||
                    search.isPending
                  }
                >
                  <Search size={16} />
                  {t("Tìm kiếm")}
                </Button>
              </form>
              {search.error && <ErrorState error={search.error} />}
              {search.data && (
                <div className="stack">
                  {!search.data.hits.length && !search.data.examples.length && (
                    <Empty title={t("Không tìm thấy ngữ cảnh phù hợp")} />
                  )}
                  {search.data.hits.map((hit, index) => (
                    <article key={`${hit.itemType}-${index}`}>
                      <strong>{hit.name}</strong>
                      <p>{hit.text}</p>
                    </article>
                  ))}
                  {search.data.examples.map((item) => (
                    <p key={item.entryId}>{item.question}</p>
                  ))}
                </div>
              )}
            </Card>
          </>
        )}
      </Resource>
      <Card title={t("Thư viện ví dụ")}>
        <Field label={t("Tìm câu hỏi mẫu")}>
          <input
            type="search"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
        </Field>
        <Resource resource={examples}>
          {(data) => {
            const filtered = data.items.filter((item) =>
              item.question.toLowerCase().includes(filter.trim().toLowerCase()),
            );
            return filtered.length ? (
              <div className="stack">
                {filtered.map((item) => (
                  <article key={item.entryId} className="knowledge-example">
                    <Button
                      aria-expanded={item.entryId === openExample}
                      onClick={() =>
                        setOpenExample(
                          openExample === item.entryId ? "" : item.entryId,
                        )
                      }
                    >
                      {item.question}
                    </Button>
                    <small>
                      {t(
                        item.source === "approved-query"
                          ? "Ví dụ đã duyệt"
                          : "Từ mô hình ngữ nghĩa",
                      )}{" "}
                      · {item.sqlDialect}
                    </small>
                    {openExample === item.entryId && (
                      <div className="stack">
                        <SqlBlock sql={item.sql} />
                        {admin && item.source === "approved-query" && (
                          <Button
                            variant="danger"
                            onClick={() => setDeleteId(item.entryId)}
                          >
                            {t("Xóa ví dụ")}
                          </Button>
                        )}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <Empty title={t("Không có dữ liệu")} />
            );
          }}
        </Resource>
      </Card>
      {deleteId && (
        <Modal
          title={t("Xóa ví dụ đã duyệt?")}
          onClose={() => {
            if (!remove.isPending) {
              remove.reset();
              setDeleteId("");
            }
          }}
        >
          <p>{t("Ví dụ sẽ bị xóa khỏi thư viện và chỉ mục của dataset.")}</p>
          <Button
            variant="danger"
            disabled={remove.isPending}
            onClick={() => remove.mutate(deleteId)}
          >
            {t("Xóa ví dụ")}
          </Button>
          {remove.error && <ErrorState error={remove.error} />}
        </Modal>
      )}
    </div>
  );
}
