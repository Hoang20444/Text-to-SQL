import { describe, expect, it } from "vitest";
import type { QueryResult } from "../api/schema";
import {
  catalogueKinds,
  chartCatalogue,
  inferLongChartFields,
  pivotCategory,
  requestedChartFields,
  requestedChartKind,
} from "./chartCatalogue";

const result: QueryResult = {
  columns: [
    { name: "month", label: "Month", dataType: "DATE", semanticRole: "TIME" },
    {
      name: "category",
      label: "Category",
      dataType: "STRING",
      semanticRole: "DIMENSION",
    },
    {
      name: "revenue",
      label: "Revenue",
      dataType: "DECIMAL",
      semanticRole: "METRIC",
      unit: "USD",
    },
  ],
  rows: [
    { month: "2025-01-01", category: "Ebooks", revenue: "16.30" },
    { month: "2025-01-01", category: "Vinyl", revenue: "18.70" },
    { month: "2025-02-01", category: "Vinyl", revenue: "28.70" },
  ],
  returnedRowCount: 3,
  page: 1,
  pageSize: 3,
  truncated: false,
};

describe("analytical chart catalogue", () => {
  it("exposes all 22 shapes with column inputs in Vietnamese and English", () => {
    const levels = [1, 2, 3].map(
      (level) =>
        catalogueKinds.filter((kind) => chartCatalogue[kind].level === level)
          .length,
    );
    expect(levels).toEqual([6, 8, 8]);
    for (const kind of catalogueKinds) {
      const translations = [
        chartCatalogue[kind].title,
        ...chartCatalogue[kind].inputs.map((input) => input.label),
      ];
      expect(
        translations.every((pair) =>
          pair.every((text) => Boolean(text.trim())),
        ),
      ).toBe(true);
    }
  });
  it("pivots two series from the same metric without inventing zero values", () => {
    const long = pivotCategory(result, "month", "category", "revenue");
    expect(long?.series).toEqual([
      { column: "__chart_value_0", label: "Ebooks" },
      { column: "__chart_value_1", label: "Vinyl" },
    ]);
    expect(long?.result.rows[1]).toEqual({
      __chart_category: "2025-02-01",
      __chart_value_0: null,
      __chart_value_1: "28.70",
    });
    expect(long?.result.columns[2].unit).toBe("USD");
  });
  it("pivots equivalent timestamps and rejects duplicate observations for the same group", () => {
    const rows = [
      { month: "2025-01-01T00:00:00Z", category: "A", revenue: "0" },
      { month: "2025-01-01T07:00:00+07:00", category: "B", revenue: "5" },
    ];
    const input = { ...result, rows, returnedRowCount: rows.length };
    expect(
      pivotCategory(input, "month", "category", "revenue")?.result.rows,
    ).toEqual([
      {
        __chart_category: rows[0].month,
        __chart_value_0: "0",
        __chart_value_1: "5",
      },
    ]);
    const repeated = { ...rows[1], category: "A" };
    expect(
      pivotCategory(
        { ...input, rows: [rows[0], repeated] },
        "month",
        "category",
        "revenue",
      ),
    ).toBeNull();
  });
  it("requires complete snapshots and explicit aggregation of repeated groups", () => {
    expect(
      pivotCategory(
        { ...result, truncated: true },
        "month",
        "category",
        "revenue",
      ),
    ).toBeNull();
    expect(
      pivotCategory(
        {
          ...result,
          rows: [...result.rows, result.rows[0]],
          returnedRowCount: 4,
        },
        "month",
        "category",
        "revenue",
      ),
    ).toBeNull();
  });
});

it("recognizes chart names in Vietnamese and English while leaving ordinary questions alone", () => {
  expect(requestedChartKind("Vẽ biểu đồ cột đứng theo nước")).toBe("column");
  expect(requestedChartKind("Use a calendar heatmap")).toBe("calendar");
  expect(requestedChartKind("Vẽ biểu đồ cột chồng")).toBe("stacked-bar");
  expect(
    requestedChartKind("So sánh bằng hình tròn và histogram"),
  ).toBeUndefined();
  expect(requestedChartKind("Tổng mỗi tháng là bao nhiêu?")).toBeUndefined();
});

it("pivots 24 SQL groups with stable identity and retains missing cells as null", () => {
  const rows = Array.from({ length: 24 }, (_, index) => ({
    month: "2025-01-01",
    category: "Group " + index,
    revenue: String(index),
  }));
  const snapshot = {
    ...result,
    rows: [...rows, { month: "2025-02-01", category: "Group 0", revenue: "0" }],
    returnedRowCount: 25,
  };
  const pivot = pivotCategory(snapshot, "month", "category", "revenue");
  expect(pivot?.series).toHaveLength(24);
  expect(pivot?.result.rows[1]).toMatchObject({
    __chart_value_0: "0",
    __chart_value_1: null,
  });
  expect(
    pivotCategory(
      {
        ...snapshot,
        rows: [
          ...snapshot.rows,
          { month: "2025-01-01", category: "Group 24", revenue: "1" },
        ],
        returnedRowCount: 26,
      },
      "month",
      "category",
      "revenue",
    ),
  ).toBeNull();
});

it("recovers a long chart mapping from a unique year, group and metric", () => {
  const snapshot: QueryResult = {
    ...result,
    columns: [
      {
        name: "period",
        label: "Period",
        dataType: "DECIMAL",
        semanticRole: "METRIC",
      },
      ...result.columns.slice(1),
    ],
    rows: [
      { period: "2025", category: "Canada", revenue: "0" },
      { period: "2025", category: "USA", revenue: "12" },
      { period: "2026", category: "USA", revenue: "18" },
    ],
  };
  expect(inferLongChartFields(snapshot)).toEqual({
    x: "period",
    group: "category",
    value: "revenue",
  });
  expect(inferLongChartFields({ ...snapshot, truncated: true })).toEqual({});
  const ambiguous = {
    ...snapshot,
    columns: [
      ...snapshot.columns,
      {
        name: "profit",
        label: "Profit",
        dataType: "DECIMAL",
        semanticRole: "METRIC",
      } as const,
    ],
  };
  expect(inferLongChartFields(ambiguous)).toEqual({});
});

it("maps only explicitly stated and valid bubble aliases", () => {
  const columns: QueryResult["columns"] = [
    result.columns[1],
    ...["avg_ms", "avg_bytes", "track_count"].map((name) => ({
      name,
      label: name,
      dataType: "DECIMAL" as const,
      semanticRole: "METRIC" as const,
    })),
  ];
  const text =
    "Dùng avg_ms trục X, avg_bytes trục Y, độ lớn theo track_count, nhãn category.";
  expect(requestedChartFields(text, "bubble", columns)).toEqual({
    x: "avg_ms",
    value: "avg_bytes",
    second: "track_count",
    label: "category",
  });
  expect(
    requestedChartFields("category trục X, missing trục Y", "bubble", columns),
  ).toEqual({});
});

it("ignores quoted values and earlier context when choosing a chart", () => {
  expect(
    requestedChartKind("Đếm các mẫu có nhãn 'bubble chart'"),
  ).toBeUndefined();
  expect(
    requestedChartKind(
      'Đếm các mẫu có nhãn "box plot" hoặc “histogram” và vẽ lịch nhiệt.',
    ),
  ).toBe("calendar");
  expect(
    requestedChartKind(
      "Previous question context: Draw a pie chart\r\nFollow-up question: Use a histogram",
    ),
  ).toBe("histogram");
  expect(
    requestedChartKind(
      "Previous question context: Draw a pie chart\nFollow-up question: Keep only 2025",
    ),
  ).toBeUndefined();
});

it("matches explicit group, volume and rank to typed output aliases", () => {
  const columns: QueryResult["columns"] = [
    ...result.columns,
    {
      name: "Khối_lượng",
      label: "Volume",
      dataType: "BIGINT",
      semanticRole: "METRIC",
    },
    {
      name: "rank_by_period",
      label: "Rank",
      dataType: "INTEGER",
      semanticRole: "METRIC",
    },
  ];
  expect(
    requestedChartFields(
      'Vẽ biểu đồ bong bóng, màu theo "category".',
      "bubble",
      columns,
    ),
  ).toEqual({ group: "category" });
  expect(
    requestedChartFields(
      'Vẽ nến OHLC, cột khối lượng "Khối_lượng".',
      "candlestick",
      columns,
    ),
  ).toEqual({ volume: "Khối_lượng" });
  expect(
    requestedChartFields(
      "Draw a bump chart; series by category; precomputed rank:rank_by_period.",
      "bump",
      columns,
    ),
  ).toEqual({ rank: "rank_by_period", group: "category" });
  expect(
    requestedChartFields(
      "Use a candlestick chart; volume column category.",
      "candlestick",
      columns,
    ),
  ).toEqual({});
  expect(
    requestedChartFields(
      "Draw a bump chart for the tag 'precomputed rank: rank_by_period'.",
      "bump",
      columns,
    ),
  ).toEqual({});
  expect(
    requestedChartFields(
      "Previous question context: group series by category\nFollow-up question: Plot the data by month",
      "bubble",
      columns,
    ),
  ).toEqual({});
  expect(
    requestedChartFields(
      "Draw a bump chart, precomputed rank: rank_by_period and precomputed rank: revenue.",
      "bump",
      columns,
    ),
  ).toEqual({});
});
