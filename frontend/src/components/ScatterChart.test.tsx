import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Column, QueryResult } from "../api/schema";
import { messages } from "../lib/intermediateChartOptions";
import { buildIntermediateChart } from "../lib/intermediateCharts";
import { ScatterChart } from "./ScatterChart";

const renderer = vi.hoisted(() => vi.fn());

vi.mock("./RuntimeChart", () => ({
  RuntimeChart: (props: {
    onSelectDatum: (datum: unknown) => void;
    option: unknown;
  }) => {
    renderer(props.option);
    return (
      <button onClick={() => props.onSelectDatum({ rowKey: 1 })}>
        Select row two
      </button>
    );
  },
}));

const columns: Column[] = [
  {
    name: "x",
    label: "Duration",
    unit: "s",
    dataType: "FLOAT",
    semanticRole: "METRIC",
  },
  {
    name: "y",
    label: "Volume",
    unit: "MB",
    dataType: "FLOAT",
    semanticRole: "METRIC",
  },
  {
    name: "name",
    label: "Track",
    dataType: "STRING",
    semanticRole: "DIMENSION",
  },
];

function plot(rows: QueryResult["rows"]) {
  const result: QueryResult = {
    columns,
    rows,
    page: 1,
    pageSize: rows.length,
    truncated: false,
    returnedRowCount: rows.length,
  };
  const scatter = buildIntermediateChart(result, {
    kind: "scatter",
    x: "x",
    y: "y",
    label: "name",
  });
  if (!("groups" in scatter)) throw new Error("Test expected a scatter plot");
  return render(
    <ScatterChart
      plot={scatter}
      result={result}
      words={messages.en}
      region="en-US"
      language="en"
    />,
  );
}

describe("ScatterChart", () => {
  it("selects the source row and lets users inspect other rows at the same position", () => {
    const { container } = plot([
      { x: 1, y: 2, name: "First" },
      { x: 1, y: 2, name: "Second" },
      { x: 2, y: 4, name: "Third" },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Select row two" }));
    const detail = within(
      container.querySelector(".intermediate-chart-details") as HTMLElement,
    );
    expect(detail.getByText("Second")).toBeVisible();
    expect(detail.getByText("Rows at this position")).toBeVisible();
    fireEvent.click(
      detail.getByRole("button", { name: "Next row at the same position" }),
    );
    expect(detail.getByText("First")).toBeVisible();
    expect(renderer.mock.lastCall?.[0].series[0].data).toHaveLength(3);
  });

  it("zooms both axes to the dense region and restores every original point", () => {
    const clusters = Array.from({ length: 20 }, (_, i) => ({
      x: 290000 + i * 2000,
      y: 5000000 + i * 250000,
      name: "Sample " + i,
    }));
    plot([...clusters, { x: 2000000, y: 500000000, name: "Outlier" }]);
    fireEvent.click(
      screen.getByRole("button", { name: "Zoom to the dense region" }),
    );
    const zoom = renderer.mock.lastCall?.[0];
    expect(zoom.xAxis).toMatchObject({
      type: "value",
      min: 286200,
      max: 331800,
    });
    expect(zoom.yAxis.min).toBeLessThan(5000000);
    expect(zoom.yAxis.max).toBeLessThan(11000000);
    expect(
      zoom.series[0].data.map(({ value }: { value: number[] }) => value),
    ).toEqual(clusters.map(({ x, y }) => [x, y]));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Dense region retains 20 / 21",
    );
    expect(zoom.dataZoom).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "slider", xAxisIndex: 0 }),
        expect.objectContaining({ type: "slider", yAxisIndex: 0 }),
      ]),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Reset to full range" }),
    );
    expect(renderer.mock.lastCall?.[0].series[0].data).toHaveLength(21);
  });

  it("uses log scales for compressed positive data and preserves values when switching to linear", () => {
    plot(
      [1, 2, 3, 4, 5, 6, 8, 120].map((x) => ({ x, y: 2 * x, name: String(x) })),
    );
    const auto = renderer.mock.lastCall?.[0];
    expect(auto.xAxis.type).toBe("log");
    expect(auto.yAxis.type).toBe("log");
    expect(screen.getByText(/Position represents ratios/)).toBeVisible();
    fireEvent.change(screen.getByLabelText("Scale"), {
      target: { value: "linear" },
    });
    const linear = renderer.mock.lastCall?.[0];
    expect(linear.xAxis.type).toBe("value");
    expect(
      linear.series[0].data.map(({ value }: { value: number[] }) => value),
    ).toEqual(
      auto.series[0].data.map(({ value }: { value: number[] }) => value),
    );
    const disclosure = screen.getByText("Linear association");
    fireEvent.click(disclosure);
    fireEvent.click(screen.getByLabelText("Show linear trend"));
    const fit = renderer.mock.lastCall?.[0].series[0].markLine.data[0];
    expect(fit.map(({ coord }: { coord: number[] }) => coord[0])).toEqual([
      1, 120,
    ]);
    expect(fit[0].coord[1]).toBeCloseTo(2);
    expect(fit[1].coord[1]).toBeCloseTo(240);
  });
});
