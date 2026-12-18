import { fireEvent, render, screen, within } from "@testing-library/react";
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

  it("places advanced metric values and source rows in an escaped HTML tooltip", () => {
    render(
      <AdvancedChart
        result={snapshot(
          [category, position, { ...volume, unit: "orders" }],
          [
            { stage: "<em>Visits</em>", position: 1, volume: 20 },
            { stage: "Checkout", position: 2, volume: 5 },
          ],
        )}
        language="en"
        numberLocale="en-US"
        config={{
          kind: "funnel",
          dimension: category.name,
          measures: [volume.name],
          order: position.name,
        }}
      />,
    );
    const tooltip = vi.mocked(RuntimeChart).mock.lastCall![0].option
      .tooltip as {
      renderMode: string;
      formatter: (payload: unknown) => string;
    };
    expect(tooltip.renderMode).toBe("html");
    const content = tooltip.formatter({ data: { pointIndex: 0 } });
    expect(content).toContain("&lt;em&gt;Visits&lt;/em&gt;");
    expect(content).not.toContain("<em>Visits</em>");
    expect(content).toContain("20 orders");
    expect(content).toContain("100%");
    expect(content).toContain("Source row");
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
      { range: ["2024-01-01", "2024-12-31"] },
      { range: ["2025-01-01", "2025-12-31"] },
      { range: ["2026-01-01", "2026-12-31"] },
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

  it("switches between native leap month, week and year while retaining one color scale", () => {
    const result = snapshot(
      [day, volume],
      [
        { day: "2024-02-26", volume: 2 },
        { day: "2024-02-29", volume: 0 },
        { day: "2024-03-02", volume: null },
        { day: "2025-02-01", volume: 12 },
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
    const calendarMode = screen.getByRole("combobox", {
      name: "Calendar period",
    });
    const option = () => vi.mocked(RuntimeChart).mock.lastCall![0].option;
    expect(option().calendar).toMatchObject([
      { range: ["2024-01-01", "2024-12-31"] },
      { range: ["2025-01-01", "2025-12-31"] },
    ]);
    expect(screen.getByText("3 / 731")).toBeVisible();
    fireEvent.change(calendarMode, { target: { value: "month" } });
    const targetDate = screen.getByLabelText("Date in period");
    fireEvent.change(targetDate, { target: { value: "2024-02-29" } });
    expect(option().calendar).toMatchObject([
      { range: ["2024-02-01", "2024-02-29"], orient: "vertical" },
    ]);
    expect(option().series).toMatchObject([
      { data: [{ value: ["2024-02-26", 2] }, { value: ["2024-02-29", 0] }] },
      { type: "scatter" },
    ]);
    expect(option().visualMap).toMatchObject({ min: 0, max: 12 });
    fireEvent.change(calendarMode, { target: { value: "week" } });
    expect(option().calendar).toMatchObject([
      { range: ["2024-02-26", "2024-03-03"], orient: "vertical" },
    ]);
    expect(screen.getByText("2 / 7")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Next period" }));
    expect(option().calendar).toMatchObject([
      { range: ["2024-03-04", "2024-03-10"] },
    ]);
    expect(option().series).toMatchObject([{ data: [] }, { type: "scatter" }]);
    expect(option().visualMap).toMatchObject({ min: 0, max: 12 });
    fireEvent.change(calendarMode, { target: { value: "year" } });
    expect(option().calendar).toMatchObject([
      { range: ["2024-01-01", "2024-12-31"], orient: "horizontal" },
    ]);
    expect(screen.getByText("2 / 366")).toBeVisible();
  });

  it("renders optional unaggregated Box samples in their own groups and leaves outliers distinct", () => {
    const grouping: Column = { ...category, name: "region", label: "Region" };
    const result = snapshot(
      [category, grouping, volume],
      [
        ...[1, 2, 2, 2, 10].map((measure) => ({
          stage: "Orders",
          region: "North",
          volume: measure,
        })),
        ...[10, 12, 12, 14].map((measure) => ({
          stage: "Orders",
          region: "South",
          volume: measure,
        })),
      ],
    );
    render(
      <AdvancedChart
        result={result}
        language="en"
        numberLocale="en-US"
        config={{
          kind: "box",
          dimension: category.name,
          series: grouping.name,
          measures: [volume.name],
        }}
      />,
    );
    const option = () => vi.mocked(RuntimeChart).mock.lastCall![0].option;
    expect(option().xAxis).toMatchObject({
      data: ["Orders\nNorth", "Orders\nSouth"],
    });
    expect(option().series).toMatchObject([
      { type: "boxplot" },
      {
        type: "scatter",
        data: [
          { value: [0, 1], sample: { row: 0, outside: true } },
          { value: [0, 10], sample: { row: 4, outside: true } },
        ],
      },
    ]);
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Show individual observations" }),
    );
    expect(option().series).toMatchObject([
      { type: "boxplot" },
      { type: "scatter" },
      {
        type: "scatter",
        data: [
          { value: [0, 2], sample: { row: 1, outside: false } },
          { value: [0, 2], sample: { row: 2, outside: false } },
          { value: [0, 2], sample: { row: 3, outside: false } },
          { value: [1, 10], sample: { row: 5, outside: false } },
          { value: [1, 12], sample: { row: 6, outside: false } },
          { value: [1, 12], sample: { row: 7, outside: false } },
          { value: [1, 14], sample: { row: 8, outside: false } },
        ],
      },
    ]);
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
        hovertext: [
          expect.stringContaining(
            "Step type  <b>Absolute level</b><br>Input value  <b>70</b><br>Cumulative  <b>70</b>",
          ),
          expect.stringContaining(
            "Step type  <b>Change</b><br>Input value  <b>-10</b><br>Cumulative  <b>60</b>",
          ),
          expect.stringContaining(
            "Step type  <b>Total</b><br>Input value  <b>—</b><br>Cumulative  <b>60</b>",
          ),
        ],
      },
    ]);
    screen.getByText("View chart data").click();
    expect(
      screen.getByRole("columnheader", { name: "Input value" }),
    ).toBeVisible();
    const closing = within(screen.getByRole("row", { name: /Closing/ }));
    expect(closing.getByRole("cell", { name: "60" })).toBeVisible();
  });
});
