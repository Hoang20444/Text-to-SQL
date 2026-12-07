import { afterEach, describe, expect, it, vi } from "vitest";
import { queryApi } from "../api/queryApi";
import type { QueryResult } from "../api/schema";
import { loadChartSnapshot } from "./chartSnapshot";

afterEach(() => vi.restoreAllMocks());
const columns: QueryResult["columns"] = [
  {
    name: "country",
    label: "Country",
    dataType: "STRING",
    semanticRole: "DIMENSION",
  },
  {
    name: "amount",
    label: "Amount",
    dataType: "DECIMAL",
    semanticRole: "METRIC",
  },
];
function result(count: number, start = 0, size = 20): QueryResult {
  return {
    columns,
    returnedRowCount: count,
    rows: Array.from({ length: Math.min(size, count - start) }, (_, i) => ({
      country: "Group " + (start + i),
      amount: String(start + i),
    })),
    page: Math.floor(start / 100) + 1,
    pageSize: 100,
    truncated: false,
  };
}
describe("complete chart snapshot", () => {
  it("includes groups beyond the initial preview without generating a query again", async () => {
    const pages = vi
      .spyOn(queryApi, "result")
      .mockResolvedValueOnce(result(124, 0, 100))
      .mockResolvedValueOnce(result(124, 100, 24));
    const generation = vi.spyOn(queryApi, "run");
    const signal = new AbortController().signal;
    const actual = await loadChartSnapshot(
      "query-real-pages",
      result(124),
      signal,
    );
    expect(actual.rows).toHaveLength(124);
    expect(actual.rows.at(-1)?.country).toBe("Group 123");
    expect(pages).toHaveBeenNthCalledWith(
      2,
      "query-real-pages",
      { page: 2, pageSize: 100 },
      expect.any(AbortSignal),
    );
    expect(generation).not.toHaveBeenCalled();
  });
  it("fails on a later-page error instead of returning a partial chart", async () => {
    vi.spyOn(queryApi, "result")
      .mockResolvedValueOnce(result(124, 0, 100))
      .mockRejectedValueOnce(new Error("Stored result expired"));
    await expect(loadChartSnapshot("expired", result(124))).rejects.toThrow(
      "expired",
    );
  });
  it("cancels an in-flight sibling when a page has incompatible semantic metadata", async () => {
    const cancelled = vi.fn();
    const pages = vi
      .spyOn(queryApi, "result")
      .mockImplementation(async (_id, parameters, signal) => {
        if (parameters?.page === 1)
          return new Promise((_, reject) => {
            signal!.addEventListener("abort", () => {
              cancelled();
              reject(signal!.reason);
            });
          });
        const corrupted = result(250, 100, 100);
        return {
          ...corrupted,
          columns: corrupted.columns.map((column) =>
            column.name === "amount" ? { ...column, unit: "USD" } : column,
          ),
        };
      });

    await expect(
      loadChartSnapshot("schema-drift", result(250)),
    ).rejects.toMatchObject({
      code: "CONTRACT_MISMATCH",
    });
    expect(pages).toHaveBeenCalledTimes(2);
    expect(cancelled).toHaveBeenCalledExactlyOnceWith();
  });

  it("propagates caller cancellation and starts no further pages", async () => {
    const caller = new AbortController();
    const signal = vi.fn();
    const pages = vi.spyOn(queryApi, "result").mockImplementation(
      async (_id, _parameters, requestSignal) =>
        new Promise((_, reject) => {
          requestSignal!.addEventListener("abort", () => {
            signal();
            reject(requestSignal!.reason);
          });
        }),
    );
    const snapshot = loadChartSnapshot("cancelled", result(250), caller.signal);
    caller.abort();
    await expect(snapshot).rejects.toMatchObject({ name: "AbortError" });
    expect(signal).toHaveBeenCalledTimes(2);
    expect(pages).toHaveBeenCalledTimes(2);
    await expect(
      loadChartSnapshot("scalar", result(1), caller.signal),
    ).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(pages).toHaveBeenCalledTimes(2);
  });

  it("rejects inconsistent empty pages rather than looping or silently omitting rows", async () => {
    vi.spyOn(queryApi, "result").mockResolvedValueOnce(result(124, 0, 0));
    await expect(
      loadChartSnapshot("inconsistent", result(124)),
    ).rejects.toMatchObject({ code: "CONTRACT_MISMATCH" });
  });
  it("bounds plotted rows while preserving the full snapshot count", async () => {
    const pages = vi
      .spyOn(queryApi, "result")
      .mockImplementation(async (_id, params) =>
        result(1500, (Number(params?.page) - 1) * 100, 100),
      );
    const actual = await loadChartSnapshot("bounded", result(1500));
    expect(pages).toHaveBeenCalledTimes(10);
    expect(actual.rows).toHaveLength(1000);
    expect(actual.returnedRowCount).toBe(1500);
  });
  it("fetches two pages concurrently and appends them in page order", async () => {
    const complete = new Map<number, (part: QueryResult) => void>();
    const fetch = vi
      .spyOn(queryApi, "result")
      .mockImplementation(
        (_id, parameters) =>
          new Promise((resolve) =>
            complete.set(Number(parameters?.page), resolve),
          ),
      );
    const pending = loadChartSnapshot("paired", result(205));
    expect([...complete.keys()]).toEqual([1, 2]);
    complete.get(2)!(result(205, 100, 100));
    complete.get(1)!(result(205, 0, 100));
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
    complete.get(3)!(result(205, 200, 5));
    const actual = await pending;
    expect(actual.rows.map((row) => row.amount)).toEqual(
      Array.from({ length: 205 }, (_, index) => String(index)),
    );
  });

  it("reuses a complete first page and rejects mismatched truncation", async () => {
    const pages = vi.spyOn(queryApi, "result").mockResolvedValueOnce({
      ...result(124, 100, 24),
      truncated: true,
    });
    await expect(
      loadChartSnapshot("reused", result(124, 0, 100)),
    ).rejects.toMatchObject({
      code: "CONTRACT_MISMATCH",
    });
    expect(pages).toHaveBeenCalledExactlyOnceWith(
      "reused",
      { page: 2, pageSize: 100 },
      expect.any(AbortSignal),
    );
  });

  it("preserves exact scalar and complete results without requesting pages", async () => {
    const pages = vi.spyOn(queryApi, "result");
    const initial = result(1);
    expect(await loadChartSnapshot("scalar", initial)).toEqual(initial);
    expect(pages).not.toHaveBeenCalled();
  });
  it("counts the final JSON array size exactly at the byte limit across pages", async () => {
    const first = result(101, 0, 100);
    const last = result(101, 100, 1);
    const rows = [...first.rows, ...last.rows];
    const budget = 5 * 1024 * 1024;
    const extension =
      budget - new TextEncoder().encode(JSON.stringify(rows)).byteLength;
    last.rows[0].country += "x".repeat(extension);
    vi.spyOn(queryApi, "result").mockResolvedValue(last);

    expect((await loadChartSnapshot("fits", first)).rows).toHaveLength(101);
    last.rows[0].country += "x";
    await expect(loadChartSnapshot("over", first)).rejects.toMatchObject({
      code: "RESPONSE_TOO_LARGE",
    });
  });

  it("rejects incomplete nonempty pages and oversized complete data", async () => {
    vi.spyOn(queryApi, "result").mockResolvedValueOnce(result(124, 0, 20));
    await expect(
      loadChartSnapshot("incomplete-page", result(124)),
    ).rejects.toMatchObject({ code: "CONTRACT_MISMATCH" });
    const huge = result(1);
    huge.rows[0].country = "x".repeat(5 * 1024 * 1024);
    await expect(loadChartSnapshot("oversized", huge)).rejects.toMatchObject({
      code: "RESPONSE_TOO_LARGE",
    });
  });
});
