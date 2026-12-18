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
  it("rejects invalid volume without mixing volume with the OHLC price unit", () => {
    const fields = ["open", "high", "low", "close"];
    const volume: Column = { ...value, name: "volume", unit: "shares" };
    const result = snapshot(
      [day, volume, ...fields.map((name) => ({ ...value, name }))],
      [{ day: "2025-01-01", open: 10, high: 14, low: 8, close: 12, volume: 0 }],
    );
    const candlestick = {
      ...config("candlestick", day.name),
      measures: fields,
      volume: volume.name,
    };
    expect(prepareAdvancedChart(result, candlestick)).toMatchObject({
      ok: true,
      data: {
        unit: "USD",
        volumeColumn: { unit: "shares" },
        points: [{ volume: { value: 0, original: 0 } }],
      },
    });
    expect(
      prepareAdvancedChart(result, { ...candlestick, volume: "close" }),
    ).toEqual({
      ok: false,
      reason: "invalid-volume",
    });
    result.rows[0].volume = -1;
    expect(prepareAdvancedChart(result, candlestick)).toEqual({
      ok: false,
      reason: "invalid-volume",
    });
  });

  it("accepts actual four-digit years for bump and rejects numeric labels that are not years", () => {
    const year: Column = { ...order, name: "year" };
    const result = snapshot(
      [year, stage, value],
      [
        { year: 2024, stage: "A", value: 1 },
        { year: 2024, stage: "B", value: 2 },
        { year: 2025, stage: "A", value: 4 },
        { year: 2025, stage: "B", value: 1 },
      ],
    );
    const bump = { ...config("bump", year.name), series: stage.name };
    expect(prepareAdvancedChart(result, bump)).toMatchObject({
      ok: true,
      data: { periods: [Date.UTC(2024, 0, 1), Date.UTC(2025, 0, 1)] },
    });
    result.rows[0].year = 123;
    expect(prepareAdvancedChart(result, bump)).toEqual({
      ok: false,
      reason: "invalid-time",
    });
  });

  it("preserves chronology and rank when a SQL year has a decimal scale", () => {
    const result = snapshot(
      [{ ...order, name: "year", dataType: "DECIMAL" }, stage, value],
      [
        { year: "2025.00", stage: "A", value: "7" },
        { year: "2025.000", stage: "B", value: "10" },
        { year: "2024.00", stage: "A", value: "9" },
        { year: "2024.000", stage: "B", value: "4" },
      ],
    );
    const bump = { ...config("bump", "year"), series: stage.name };
    expect(prepareAdvancedChart(result, bump)).toMatchObject({
      ok: true,
      data: {
        periods: [Date.UTC(2024, 0, 1), Date.UTC(2025, 0, 1)],
        points: [
          { series: "A", values: [1] },
          { series: "B", values: [2] },
          { series: "B", values: [1] },
          { series: "A", values: [2] },
        ],
      },
    });
    result.rows[2].year = "2024.5";
    expect(prepareAdvancedChart(result, bump)).toEqual({
      ok: false,
      reason: "invalid-time",
    });
  });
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
        paretoCrossingIndex: 1,
        paretoLeadingCount: 3,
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
    result.rows[0].day = "2014-12-31";
    expect(prepareAdvancedChart(result, calendar)).toEqual({
      ok: false,
      reason: "calendar-span",
    });
  });
});

describe("Advanced warehouse values and precomputed ranks", () => {
  it("raises an incompatibility for a noninteger funnel population", () => {
    const result = snapshot(
      [stage, order, value],
      [
        { stage: "Signed up", position: 1, value: 10 },
        { stage: "Confirmed", position: 2, value: "9.999999999999999999" },
      ],
    );
    expect(
      prepareAdvancedChart(result, { ...config("funnel"), order: order.name }),
    ).toEqual({ ok: false, reason: "invalid-funnel" });
  });

  it("retains typed waterfall checkpoints and detects a contradictory warehouse total", () => {
    const movement = { ...stage, name: "movement" };
    const result = snapshot(
      [stage, order, value, movement],
      [
        { stage: "Start", position: 1, value: 100, movement: "absolute" },
        { stage: "Return", position: 2, value: " -.50 ", movement: "relative" },
        { stage: "Close", position: 3, value: "99.50", movement: "total" },
      ],
    );
    const waterfall = {
      ...config("waterfall"),
      order: order.name,
      waterfallMeasure: movement.name,
    };
    expect(prepareAdvancedChart(result, waterfall)).toMatchObject({
      ok: true,
      data: {
        points: [
          { values: [0, 100], waterfallMeasure: "absolute" },
          { values: [100, 99.5], waterfallMeasure: "relative" },
          { values: [0, 99.5], waterfallMeasure: "total" },
        ],
      },
    });
    result.rows[2].value = "100.50";
    expect(prepareAdvancedChart(result, waterfall)).toEqual({
      ok: false,
      reason: "invalid-waterfall",
    });
    result.rows[2].value = "invalid";
    expect(prepareAdvancedChart(result, waterfall)).toEqual({
      ok: false,
      reason: "invalid-number",
    });
  });

  it("accepts consistent dense ranks and rejects rank conventions mixed across periods", () => {
    const rank = { ...order, name: "given_rank" };
    const result = snapshot(
      [day, stage, value, rank],
      [
        { day: "2025-01-01", stage: "A", value: 20, given_rank: 1 },
        { day: "2025-01-01", stage: "B", value: 20, given_rank: "1.00" },
        { day: "2025-01-01", stage: "C", value: 10, given_rank: 2 },
        { day: "2025-02-01", stage: "A", value: 9, given_rank: 2 },
        { day: "2025-02-01", stage: "B", value: 11, given_rank: 1 },
        { day: "2025-02-01", stage: "C", value: 11, given_rank: 1 },
      ],
    );
    const bump = {
      ...config("bump", day.name),
      series: stage.name,
      rank: rank.name,
    };
    const prepared = prepareAdvancedChart(result, bump);
    expect(
      prepared.ok &&
        prepared.data.points.map(({ series, values, original }) => [
          series,
          values[0],
          original[0],
        ]),
    ).toEqual([
      ["A", 1, 20],
      ["B", 1, 20],
      ["C", 2, 10],
      ["B", 1, 11],
      ["C", 1, 11],
      ["A", 2, 9],
    ]);
    result.rows[5].given_rank = 3;
    result.rows[3].given_rank = 3;
    expect(prepareAdvancedChart(result, bump)).toEqual({
      ok: false,
      reason: "invalid-rank",
    });
  });

  it("keeps observations on leap day while rejecting an impossible calendar date", () => {
    const calendar = config("calendar", day.name);
    const result = snapshot(
      [day, value],
      [
        { day: "2024-02-29", value: 5 },
        { day: "2024-03-01", value: -3 },
        { day: "2024-03-03", value: 0 },
      ],
    );
    expect(prepareAdvancedChart(result, calendar)).toMatchObject({
      ok: true,
      data: {
        points: [
          { time: Date.UTC(2024, 1, 29), values: [5] },
          { time: Date.UTC(2024, 2, 1), values: [-3] },
          { time: Date.UTC(2024, 2, 3), values: [0] },
        ],
      },
    });
    result.rows[0].day = "2023-02-29";
    expect(prepareAdvancedChart(result, calendar)).toEqual({
      ok: false,
      reason: "invalid-time",
    });
  });
});

it("validates precomputed box quartiles, units, and both whiskers within the Tukey fences", () => {
  const fields = [
    "whisker_low",
    "first_quartile",
    "median",
    "third_quartile",
    "whisker_high",
  ] as const;
  const result = snapshot(
    [stage, ...fields.map((name) => ({ ...value, name }))],
    [
      {
        stage: "A",
        whisker_low: "-0.20",
        first_quartile: "0.10",
        median: "0.20",
        third_quartile: "0.30",
        whisker_high: "0.60",
      },
    ],
  );
  const box = { ...config("box"), boxSummary: fields };
  expect(prepareAdvancedChart(result, box)).toMatchObject({
    ok: true,
    data: {
      boxPrecomputed: true,
      points: [{ values: [-0.2, 0.1, 0.2, 0.3, 0.6] }],
    },
  });
  result.rows[0].whisker_high = "0.6000000000000000001";
  expect(prepareAdvancedChart(result, box)).toEqual({
    ok: false,
    reason: "invalid-box",
  });
  result.rows[0].whisker_high = "0.60";
  result.rows[0].first_quartile = "0.21";
  expect(prepareAdvancedChart(result, box)).toEqual({
    ok: false,
    reason: "invalid-box",
  });
  result.rows[0].first_quartile = "0.10";
  result.columns[1].unit = "VND";
  expect(prepareAdvancedChart(result, box)).toEqual({
    ok: false,
    reason: "missing-columns",
  });
});
