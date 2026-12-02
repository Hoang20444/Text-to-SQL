import { describe, expect, it } from "vitest";
import type { Column, Query, QueryResult } from "../api/schema";
import { analyzeReportQuery } from "./reportInsights";

const revenue: Column = {
  name: "revenue",
  label: "Revenue",
  dataType: "DECIMAL",
  semanticRole: "METRIC",
  unit: "USD",
};
const country: Column = {
  name: "country",
  label: "Country",
  dataType: "STRING",
  semanticRole: "DIMENSION",
};
const date: Column = {
  name: "day",
  label: "Day",
  dataType: "DATE",
  semanticRole: "TIME",
};

function snapshot(
  columns: Column[],
  rows: QueryResult["rows"],
  partial = false,
): Pick<Query, "queryId" | "status" | "result"> {
  return {
    queryId: "query-verified",
    status: "SUCCESS",
    result: {
      columns,
      rows,
      returnedRowCount: rows.length,
      page: 1,
      pageSize: 20,
      truncated: partial,
    },
  };
}

describe("report insights computed from warehouse snapshots", () => {
  it("gives exact KPI values and avoids putting different units on one axis", () => {
    const orders: Column = {
      name: "orders",
      label: "Orders",
      dataType: "BIGINT",
      semanticRole: "METRIC",
      unit: "count",
    };
    const data = snapshot(
      [revenue, orders],
      [{ revenue: "9007199254740993.001", orders: "12" }],
    );
    const insights = analyzeReportQuery(data, {
      kind: "OVERVIEW",
      language: "en",
      numberLocale: "vi-VN",
      metricNames: ["revenue", "orders"],
    });
    expect(insights.chart.type).toBe("table");
    expect(insights.facts).toMatchObject([
      {
        id: "value-revenue",
        text: "Revenue · 9.007.199.254.740.993,001 USD",
        queryId: data.queryId,
        columns: ["revenue"],
        rowIndexes: [0],
      },
      {
        id: "value-orders",
        text: "Orders · 12",
        queryId: data.queryId,
        columns: ["orders"],
        rowIndexes: [0],
      },
    ]);
    expect(insights.followUps[0].question).toContain("previous month");
    const scalar = analyzeReportQuery(
      snapshot([revenue], [{ revenue: "10.50" }]),
      { kind: "OVERVIEW", language: "en" },
    );
    expect(scalar.chart).toMatchObject({
      type: "number",
      series: [{ column: "revenue" }],
    });
  });

  it("ranks exact decimals when plotting would lose precision", () => {
    const data = snapshot(
      [country, revenue],
      [
        { country: "A", revenue: "9007199254740993.02" },
        { country: "B", revenue: "9007199254740993.021" },
        { country: "C", revenue: null },
      ],
      true,
    );
    const insights = analyzeReportQuery(data, {
      kind: "BREAKDOWN",
      dimension: "country",
      language: "en",
    });
    expect(insights.chart.type).toBe("table");
    expect(insights.facts).toMatchObject([
      { id: "partial" },
      {
        id: "leading-group",
        text: "B had the highest Revenue among the groups shown at 9,007,199,254,740,993.021 USD.",
        rowIndexes: [1],
      },
    ]);
    expect(insights.facts.map(({ text }) => text).join(" ")).not.toContain("%");
  });

  it("keeps zero and negative values distinct from null and exposes ties", () => {
    const data = snapshot(
      [country, revenue],
      [
        { country: "A", revenue: "0.000" },
        { country: "B", revenue: "-1.00" },
        { country: "C", revenue: null },
        { country: "D", revenue: "0" },
      ],
    );
    const insights = analyzeReportQuery(data, {
      kind: "BREAKDOWN",
      language: "vi",
    });
    expect(insights.chart).toMatchObject({ type: "bar", x: "country" });
    expect(insights.facts[0]).toMatchObject({
      rowIndexes: [0, 3],
      columns: ["country", "revenue"],
    });
    expect(insights.facts[0].text).toContain("2 nhóm cùng");
  });

  it("orders noncontiguous dates but avoids filling missing days or inventing a baseline", () => {
    const data = snapshot(
      [date, revenue],
      [
        { day: "2025-03-05", revenue: "10" },
        { day: "2025-03-01", revenue: "0" },
        { day: "2025-03-03", revenue: null },
      ],
    );
    const result = analyzeReportQuery(data, {
      kind: "TREND",
      dimension: "day",
      language: "en",
    });
    expect(result.chart).toMatchObject({ type: "line", x: "day" });
    expect(result.facts).toMatchObject([
      { id: "sparse", rowIndexes: [1, 0] },
      {
        id: "endpoints",
        text: "Revenue rose between the observations on Mar 1, 2025 (0 USD) and Mar 5, 2025 (10 USD).",
        rowIndexes: [1, 0],
      },
    ]);
  });

  it("flags a transparent modified z-score only with sufficient contiguous uncapped coverage", () => {
    const rows = ["10", "11", "10", "9", "70", "11", "10"].map(
      (value, index) => ({ day: `2025-03-0${index + 1}`, revenue: value }),
    );
    const options = { kind: "TREND", language: "en" } as const;
    const data = snapshot([date, revenue], rows);
    const insight = analyzeReportQuery(data, options).facts.find(
      (fact) => fact.id === "unusual-day",
    );
    expect(insight).toMatchObject({
      text: expect.stringContaining("Mar 5, 2025"),
      method: expect.stringContaining("3.5"),
      rowIndexes: [0, 1, 2, 3, 4, 5, 6],
    });
    for (const insufficient of [
      snapshot([date, revenue], rows, true),
      snapshot([date, revenue], rows.slice(1)),
      snapshot(
        [date, revenue],
        rows.map((row, index) =>
          index === 1 ? { ...row, revenue: null } : row,
        ),
      ),
      snapshot(
        [date, revenue],
        rows.map((row, index) =>
          index === 4 ? row : { ...row, revenue: "10" },
        ),
      ),
    ]) {
      expect(
        analyzeReportQuery(insufficient, options).facts.some(
          (fact) => fact.id === "unusual-day",
        ),
      ).toBe(false);
    }
  });

  it("does not offer dated change claims when an axis has duplicate or invalid day keys", () => {
    const data = snapshot(
      [date, revenue],
      [
        { day: "2025-02-30", revenue: "1" },
        { day: "2025-03-02", revenue: "2" },
        { day: "2025-03-02", revenue: "3" },
      ],
    );
    const result = analyzeReportQuery(data, { kind: "TREND", language: "en" });
    expect(result.chart.type).toBe("table");
    expect(result.facts).toEqual([]);
  });

  it("distinguishes an empty warehouse result, unknown numeric values, and a failed query", () => {
    const options = { kind: "OVERVIEW", language: "en" } as const;
    expect(
      analyzeReportQuery(snapshot([date, revenue], []), options).facts[0].id,
    ).toBe("empty");
    expect(
      analyzeReportQuery(snapshot([revenue], [{ revenue: null }]), options)
        .facts[0].id,
    ).toBe("missing");
    expect(
      analyzeReportQuery(
        { queryId: "query-rejected", status: "REJECTED", result: null },
        options,
      ).facts[0].id,
    ).toBe("failed");
  });
});
