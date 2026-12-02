import { describe, expect, it } from "vitest";
import type { QueryResult } from "../api/schema";
import {
  catalogueKinds,
  chartCatalogue,
  pivotCategory,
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
