import { ApiError } from "../api/client";
import { queryApi } from "../api/queryApi";
import type { QueryResult } from "../api/schema";

const chartRowBudget = 1000;
const chartByteBudget = 5 * 1024 * 1024;

/** Read immutable result pages, never rerun SQL/model or silently fall back to the preview. */
export async function loadChartSnapshot(
  queryId: string,
  preview: QueryResult,
  signal?: AbortSignal,
): Promise<QueryResult> {
  signal?.throwIfAborted();
  const target = Math.min(preview.returnedRowCount, chartRowBudget);
  if (preview.page === 1 && preview.rows.length >= target) {
    const selected = preview.rows.slice(0, target);
    checkBytes(new TextEncoder().encode(JSON.stringify(selected)).byteLength);
    return { ...preview, rows: selected };
  }
  const rows: QueryResult["rows"] = [];
  const encoder = new TextEncoder();
  const header = JSON.stringify(preview.columns);
  const pageSize = 100;
  const lastPage = Math.ceil(target / pageSize);
  // Each nonempty page contributes its JSON contents and one separator.
  let bytes = 1;

  function acceptPage(part: QueryResult, page: number) {
    if (
      part.returnedRowCount !== preview.returnedRowCount ||
      part.truncated !== preview.truncated ||
      JSON.stringify(part.columns) !== header ||
      part.page !== page ||
      part.pageSize !== pageSize ||
      part.rows.length !==
        Math.min(pageSize, preview.returnedRowCount - (page - 1) * pageSize)
    )
      throw new ApiError(
        "CONTRACT_MISMATCH",
        "Các trang snapshot không nhất quán. Không thể vẽ biểu đồ đầy đủ.",
      );
    const limit = target - (page - 1) * pageSize;
    const selected =
      part.rows.length <= limit ? part.rows : part.rows.slice(0, limit);
    bytes += encoder.encode(JSON.stringify(selected)).byteLength - 1;
    checkBytes(bytes);
    return selected;
  }

  const reuseFirstPage =
    preview.page === 1 &&
    preview.pageSize === pageSize &&
    preview.rows.length === pageSize;
  if (reuseFirstPage) rows.push(...acceptPage(preview, 1));

  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  signal?.addEventListener("abort", abort, { once: true });
  const fetchPage = async (page: number) => {
    const part = await queryApi.result(
      queryId,
      { page, pageSize },
      controller.signal,
    );
    controller.signal.throwIfAborted();
    return acceptPage(part, page);
  };
  try {
    // A fixed pair keeps continuation latency bounded without flooding the API.
    for (let page = reuseFirstPage ? 2 : 1; page <= lastPage; page += 2) {
      controller.signal.throwIfAborted();
      const parts = await Promise.all(
        page === lastPage
          ? [fetchPage(page)]
          : [fetchPage(page), fetchPage(page + 1)],
      );
      controller.signal.throwIfAborted();
      for (const part of parts) rows.push(...part);
    }
  } catch (error) {
    controller.abort();
    // Preserve the page error rather than substituting the sibling's cancellation.
    throw error;
  } finally {
    signal?.removeEventListener("abort", abort);
  }
  return { ...preview, rows, page: 1 };
}

function checkBytes(bytes: number) {
  if (bytes > chartByteBudget)
    throw new ApiError(
      "RESPONSE_TOO_LARGE",
      "Snapshot vượt giới hạn 5 MiB của biểu đồ. Xem bảng hoặc xuất CSV để giữ dữ liệu đầy đủ.",
    );
}
