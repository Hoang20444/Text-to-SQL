import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Column, QueryResult } from "../api/schema";
import { AdvancedChart } from "./AdvancedChart";
import { PlotlyChart, RuntimeChart } from "./RuntimeChart";

vi.mock("./RuntimeChart", () => ({
  RuntimeChart: vi.fn(({ label }: { label: string }) => (
    <div role="img" aria-label={label} />
  )),
  PlotlyChart: vi.fn(({ label }: { label: string }) => (
    <div role="img" aria-label={label} />
  )),
}));

const category: Column = {
  name: "stage",
  label: "Stage",
  dataType: "STRING",
  semanticRole: "DIMENSION",
};
const position: Column = {
  name: "position",
  label: "Position",
  dataType: "INTEGER",
  semanticRole: "OTHER",
};
const day: Column = {
  name: "day",
  label: "Day",
  dataType: "DATE",
  semanticRole: "TIME",
};
const volume: Column = {
  name: "volume",
  label: "Orders",
  dataType: "INTEGER",
  semanticRole: "METRIC",
};

function snapshot(columns: Column[], rows: QueryResult["rows"]): QueryResult {
  return {
    columns,
    rows,
    returnedRowCount: rows.length,
    page: 1,
    pageSize: 20,
    truncated: false,
  };
}

describe("Advanced charts from real query snapshots", () => {
  it("renders a native funnel and preserves conversion, dropout and source provenance", () => {
    const result = snapshot(
      [category, position, volume],
      [
        { stage: "Checkouts", position: 3, volume: 25 },
        { stage: "Visits", position: 1, volume: 100 },
        { stage: "View cart", position: 2, volume: 25 },
      ],
    );
    render(
      <AdvancedChart
        result={result}
        language="en"
        numberLocale="en-US"
        config={{
          kind: "funnel",
          dimension: "stage",
          measures: [volume.name],
          order: "position",
        }}
      />,
    );
    expect(
      screen.getByRole("img", { name: "Conversion funnel" }),
    ).toBeVisible();
    expect(
      vi.mocked(RuntimeChart).mock.lastCall?.[0].option.series,
    ).toMatchObject([
      {
        type: "funnel",
        min: 0.25,
        max: 1,
        minSize: "25%",
        sort: "none",
        data: [{ value: 1 }, { value: 0.25 }, { value: 0.25 }],
      },
    ]);
    screen.getByText("View chart data").click();
    const table = within(screen.getByRole("table"));
    expect(
      table.getByRole("columnheader", { name: "Source row" }),
    ).toBeVisible();
    expect(table.getByRole("cell", { name: "75 (75%)" })).toBeVisible();
    expect(table.getByRole("cell", { name: "0 (0%)" })).toBeVisible();
  });

  it("uses distinct ECharts calendar regions and plots a warehouse zero while excluding null", () => {
    const result = snapshot(
      [day, volume],
      [
        { day: "2024-12-31", volume: 0 },
        { day: "2025-01-02", volume: null },
        { day: "2026-01-05", volume: 15 },
      ],
    );
    render(
      <AdvancedChart
        result={result}
        language="en"
        numberLocale="en-US"
        config={{ kind: "calendar", dimension: "day", measures: [volume.name] }}
      />,
    );
    const { calendar, series } =
      vi.mocked(RuntimeChart).mock.lastCall![0].option;
    expect(calendar).toMatchObject([
      { range: ["2024-12-31", "2024-12-31"] },
      { range: ["2025-01-01", "2025-12-31"] },
      { range: ["2026-01-01", "2026-01-05"] },
    ]);
    expect(series).toMatchObject([
      {
        type: "heatmap",
        calendarIndex: 0,
        data: [{ value: ["2024-12-31", 0] }],
      },
      { type: "heatmap", calendarIndex: 1, data: [] },
      {
        type: "heatmap",
        calendarIndex: 2,
        data: [{ value: ["2026-01-05", 15] }],
      },
    ]);
    screen.getByText("View chart data").click();
    expect(screen.getByRole("cell", { name: "Missing data" })).toBeVisible();
  });

  it("labels annual rank periods and names each native ECharts line", () => {
    const result = snapshot(
      [position, category, volume],
      [
        { position: 2024, stage: "Direct", volume: 15 },
        { position: 2024, stage: "Referral", volume: 12 },
        { position: 2025, stage: "Direct", volume: 14 },
        { position: 2025, stage: "Referral", volume: 21 },
      ],
    );
    render(
      <AdvancedChart
        result={result}
        language="en"
        numberLocale="en-US"
        config={{
          kind: "bump",
          dimension: position.name,
          measures: [volume.name],
          series: category.name,
        }}
      />,
    );
    const { xAxis, yAxis, series } =
      vi.mocked(RuntimeChart).mock.lastCall![0].option;
    expect(xAxis).toMatchObject({ data: ["2024", "2025"] });
    expect(yAxis).toMatchObject({ inverse: true, min: 1, max: 2 });
    expect(series).toMatchObject([
      {
        type: "line",
        name: "Direct",
        endLabel: { show: true },
        data: [{ value: 1 }, { value: 2 }],
      },
      {
        type: "line",
        name: "Referral",
        endLabel: { show: true },
        data: [{ value: 2 }, { value: 1 }],
      },
    ]);
  });

  it("uses ECharts OHLC order and a separate aligned volume grid", () => {
    const measures = ["open", "high", "low", "close"];
    const result = snapshot(
      [
        day,
        ...measures.map((name): Column => ({
          name,
          label: name,
          dataType: "DECIMAL",
          semanticRole: "METRIC",
          unit: "USD",
        })),
        volume,
      ],
      [
        {
          day: "2025-01-01",
          open: "10.50",
          high: "12.00",
          low: "10.10",
          close: "11.00",
          volume: 1500,
        },
      ],
    );
    render(
      <AdvancedChart
        result={result}
        language="en"
        numberLocale="en-US"
        config={{
          kind: "candlestick",
          dimension: day.name,
          measures,
          volume: volume.name,
        }}
      />,
    );
    const { grid, series } = vi.mocked(RuntimeChart).mock.lastCall![0].option;
    expect(grid).toHaveLength(2);
    expect(series).toMatchObject([
      { type: "candlestick", data: [{ value: [10.5, 11, 10.1, 12] }] },
      { type: "bar", xAxisIndex: 1, yAxisIndex: 1, data: [{ value: 1500 }] },
    ]);
    screen.getByText("View chart data").click();
    expect(screen.getByRole("cell", { name: "10.50 USD" })).toBeVisible();
    expect(screen.getByRole("cell", { name: "1,500" })).toBeVisible();
  });

  it("uses Plotly waterfall trace semantics for explicit absolute, relative and named totals", () => {
    const measure: Column = { ...category, name: "measure" };
    const result = snapshot(
      [measure, category, position, volume],
      [
        { stage: "Opening", position: 1, volume: 70, measure: "absolute" },
        { stage: "Refund", position: 2, volume: -10, measure: "relative" },
        { stage: "Closing", position: 3, volume: null, measure: "total" },
      ],
    );
    render(
      <AdvancedChart
        result={result}
        language="en"
        numberLocale="en-US"
        config={{
          kind: "waterfall",
          dimension: category.name,
          measures: [volume.name],
          order: position.name,
          waterfallMeasure: measure.name,
        }}
      />,
    );
    expect(vi.mocked(PlotlyChart).mock.lastCall?.[0].data).toMatchObject([
      {
        type: "waterfall",
        measure: ["absolute", "relative", "total"],
        x: ["Opening", "Refund", "Closing"],
        y: [70, -10, 0],
      },
    ]);
    screen.getByText("View chart data").click();
    const closing = within(screen.getByRole("row", { name: /Closing/ }));
    expect(closing.getByRole("cell", { name: "60" })).toBeVisible();
  });
});
