import { describe, expect, it } from "vitest";
import type { Column, QueryResult } from "../api/schema";
import {
  prepareAdvancedChart,
  type AdvancedChartConfig,
} from "./advancedCharts";

const stage: Column = {
  name: "stage",
  label: "Stage",
  dataType: "STRING",
  semanticRole: "DIMENSION",
};
const order: Column = {
  name: "position",
  label: "Position",
  dataType: "INTEGER",
  semanticRole: "OTHER",
};
const value: Column = {
  name: "value",
  label: "Value",
  dataType: "DECIMAL",
  semanticRole: "METRIC",
  unit: "USD",
};
const day: Column = {
  name: "day",
  label: "Day",
  dataType: "DATE",
  semanticRole: "TIME",
};

function snapshot(
  columns: Column[],
  rows: QueryResult["rows"],
  truncated = false,
): QueryResult {
  return {
    columns,
    rows,
    returnedRowCount: rows.length,
    page: 1,
    pageSize: rows.length,
    truncated,
  };
}

const config = (
  kind: AdvancedChartConfig["kind"],
  dimension = stage.name,
): AdvancedChartConfig => ({
  kind,
  dimension,
  measures: [value.name],
});

describe("Advanced chart transforms", () => {
  it("orders waterfall movements with exact running totals and row provenance", () => {
    const result = snapshot(
      [stage, order, value],
      [
        { stage: "Refunds", position: 2, value: "-0.20" },
        { stage: "Sales", position: 1, value: "0.3" },
        { stage: "Interest", position: 3, value: 1e-8 },
      ],
    );
    const waterfall = { ...config("waterfall"), order: order.name };
    expect(prepareAdvancedChart(result, waterfall)).toMatchObject({
      ok: true,
      data: {
        points: [
          {
            label: "Sales",
            values: [0, 0.3],
            original: ["0.3", "0.3"],
            rows: [1],
          },
          {
            label: "Refunds",
            values: [0.3, 0.1],
            original: ["-0.20", "0.10"],
            rows: [0],
          },
          { label: "Interest", values: [0.1, 0.10000001], rows: [2] },
          {
            isTotal: true,
            original: ["0.10000001", "0.10000001"],
            rows: [1, 0, 2],
          },
        ],
      },
    });
    expect(prepareAdvancedChart(result, config("waterfall"))).toEqual({
      ok: false,
      reason: "missing-order",
    });
    result.rows[0].position = 1;
    expect(prepareAdvancedChart(result, waterfall)).toEqual({
      ok: false,
      reason: "missing-order",
    });
  });

  it("sorts Pareto by exact value, retains ties, and refuses incomplete or negative groups", () => {
    const result = snapshot(
      [stage, value],
      [
        { stage: "A", value: "0.10" },
        { stage: "B", value: "0.3" },
        { stage: "C", value: "0.1" },
      ],
    );
    expect(prepareAdvancedChart(result, config("pareto"))).toMatchObject({
      ok: true,
      data: {
        points: [
          { label: "B", values: [0.3, 0.6] },
          { label: "A", values: [0.1, 0.8] },
          { label: "C", values: [0.1, 1] },
        ],
      },
    });
    expect(
      prepareAdvancedChart({ ...result, truncated: true }, config("pareto")),
    ).toEqual({
      ok: false,
      reason: "partial-rows",
    });
    result.rows[2].value = -0.1;
    expect(prepareAdvancedChart(result, config("pareto"))).toEqual({
      ok: false,
      reason: "negative-values",
    });
  });

  it("builds box quartiles and identifies observations outside the whiskers", () => {
    const result = snapshot(
      [stage, value],
      [2, 9, 2, 1, 2].map((measure) => ({
        stage: "A",
        value: measure,
      })),
    );
    expect(prepareAdvancedChart(result, config("box"))).toMatchObject({
      ok: true,
      data: {
        points: [
          { label: "A", values: [2, 2, 2, 2, 2, 1, 9], rows: [0, 1, 2, 3, 4] },
        ],
      },
    });
    result.rows[0].stage = "B";
    expect(prepareAdvancedChart(result, config("box"))).toEqual({
      ok: false,
      reason: "sparse-groups",
    });
  });

  it("uses the first funnel stage as baseline and rejects increasing stage totals", () => {
    const result = snapshot(
      [stage, order, value],
      [
        { stage: "Paid", position: 3, value: 0 },
        { stage: "Visited", position: 1, value: 50 },
        { stage: "Added", position: 2, value: 10 },
      ],
    );
    const funnel = { ...config("funnel"), order: order.name };
    expect(prepareAdvancedChart(result, funnel)).toMatchObject({
      ok: true,
      data: {
        points: [
          { values: [50, 1] },
          { values: [10, 0.2] },
          { values: [0, 0] },
        ],
      },
    });
    result.rows[0].value = 11;
    expect(prepareAdvancedChart(result, funnel)).toEqual({
      ok: false,
      reason: "invalid-funnel",
    });
  });

  it("assigns competition ranks to ties only when the comparison set is complete", () => {
    const rows = ["2025-01-01", "2025-01-02"].flatMap((date) => [
      { stage: "A", day: date, value: "9.0" },
      { stage: "B", day: date, value: 9 },
      { stage: "C", day: date, value: "8.9999999999999999" },
    ]);
    const result = snapshot([stage, day, value], rows);
    const bump = { ...config("bump", day.name), series: stage.name };
    expect(prepareAdvancedChart(result, bump)).toMatchObject({
      ok: true,
      data: {
        points: [...Array(2)].flatMap(() => [
          { series: "A", values: [1] },
          { series: "B", values: [1] },
          { series: "C", values: [3] },
        ]),
      },
    });
    expect(
      prepareAdvancedChart(snapshot([stage, day, value], rows.slice(1)), bump),
    ).toEqual({
      ok: false,
      reason: "sparse-groups",
    });
  });

  it("uses explicit same-unit OHLC and rejects bars with an impossible high", () => {
    const fields = ["open", "high", "low", "close"];
    const result = snapshot(
      [day, ...fields.map((name) => ({ ...value, name }))],
      [{ day: "2025-01-01", open: 10, high: "12.2", low: 8, close: "12.200" }],
    );
    const candlestick = {
      ...config("candlestick", day.name),
      measures: fields,
    };
    expect(prepareAdvancedChart(result, candlestick)).toMatchObject({
      ok: true,
      data: { points: [{ values: [10, 12.2, 8, 12.2] }] },
    });
    result.rows[0].close = "12.20000000000000001";
    expect(prepareAdvancedChart(result, candlestick)).toEqual({
      ok: false,
      reason: "invalid-ohlc",
    });
  });

  it("marks outliers against a robust baseline on seven consecutive days", () => {
    const rows = [10, 12, 9, 100, 11, 11, 12].map((measurement, index) => ({
      day: `2025-01-0${index + 1}`,
      value: measurement,
    }));
    const result = snapshot([day, value], rows);
    const anomaly = config("anomaly", day.name);
    const analysis = prepareAdvancedChart(result, anomaly);
    expect(analysis.ok && analysis.data.baseline).toBe(11);
    expect(
      analysis.ok &&
        analysis.data.points
          .filter(({ flagged }) => flagged)
          .map(({ rows }) => rows[0]),
    ).toEqual([3]);
    expect(
      prepareAdvancedChart(snapshot([day, value], rows.slice(1)), anomaly),
    ).toEqual({
      ok: false,
      reason: "insufficient-observations",
    });
    const constant = snapshot(
      [day, value],
      rows.map((row, index) => ({ ...row, value: index === 3 ? 100 : 10 })),
    );
    const plateau = prepareAdvancedChart(constant, anomaly);
    expect(
      plateau.ok && plateau.data.points.some(({ flagged }) => flagged),
    ).toBe(false);
    rows[6].day = "2025-01-08";
    expect(prepareAdvancedChart(result, anomaly)).toEqual({
      ok: false,
      reason: "insufficient-observations",
    });
  });

  it("distinguishes calendar zero, explicit null and gaps in observed dates", () => {
    const result = snapshot(
      [day, value],
      [
        { day: "2024-12-31", value: 0 },
        { day: "2025-01-02", value: null },
        { day: "2025-01-03", value: "2.5" },
      ],
    );
    const calendar = config("calendar", day.name);
    expect(prepareAdvancedChart(result, calendar)).toMatchObject({
      ok: true,
      data: {
        points: [
          { time: Date.UTC(2024, 11, 31), values: [0] },
          { time: Date.UTC(2025, 0, 2), values: [], missing: true },
          { time: Date.UTC(2025, 0, 3), values: [2.5] },
        ],
      },
    });
    result.rows[0].day = "2022-12-31";
    expect(prepareAdvancedChart(result, calendar)).toEqual({
      ok: false,
      reason: "calendar-span",
    });
  });
});
