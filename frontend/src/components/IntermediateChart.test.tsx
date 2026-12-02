import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Column, QueryResult } from "../api/schema";
import { LocaleProvider } from "../app/providers";
import { makeEntries, messages } from "../lib/intermediateChartOptions";
import { buildIntermediateChart } from "../lib/intermediateCharts";
import { IntermediateChart } from "./IntermediateChart";

const columns: Column[] = [
  {
    name: "name",
    label: "Product",
    dataType: "STRING",
    semanticRole: "DIMENSION",
  },
  {
    name: "region",
    label: "Region",
    dataType: "STRING",
    semanticRole: "DIMENSION",
  },
  { name: "day", label: "Day", dataType: "DATE", semanticRole: "TIME" },
  {
    name: "sales",
    label: "Sales",
    dataType: "DECIMAL",
    semanticRole: "METRIC",
    unit: "VND",
  },
  {
    name: "rate",
    label: "Growth",
    dataType: "DECIMAL",
    semanticRole: "METRIC",
    unit: "%",
  },
  {
    name: "quantity",
    label: "Quantity",
    dataType: "DECIMAL",
    semanticRole: "METRIC",
    unit: "VND",
  },
];
const result = (rows: QueryResult["rows"]): QueryResult => ({
  columns,
  rows,
  returnedRowCount: rows.length,
  page: 1,
  pageSize: 100,
  truncated: false,
});

afterEach(() => localStorage.removeItem("nla-locale"));

describe("analysis chart transformations", () => {
  it("puts a maximum on the final inclusive histogram boundary and keeps empty bins", () => {
    const output = buildIntermediateChart(
      result([
        { sales: "0" },
        { sales: "0" },
        { sales: "10" },
        { sales: null },
      ]),
      {
        kind: "histogram",
        x: "sales",
        bins: 4,
      },
    );
    expect(output).toMatchObject({
      skipped: 1,
      bins: [
        { start: 0, end: 2.5, count: 2 },
        { start: 2.5, end: 5, count: 0 },
        { start: 5, end: 7.5, count: 0 },
        { start: 7.5, end: 10, count: 1 },
      ],
    });
  });

  it("keeps exact decimal strings and rejects numeric values exceeding the safe visual range", () => {
    const config = { kind: "scatter", x: "sales", y: "quantity" } as const;
    expect(
      buildIntermediateChart(
        result([{ sales: "9007199254740993", quantity: "1" }]),
        config,
      ),
    ).toEqual({ error: "precision" });
    expect(
      buildIntermediateChart(
        result([{ sales: "12.3450600", quantity: "6" }]),
        config,
      ),
    ).toMatchObject({
      points: [{ x: 12.34506, y: 6, values: ["12.3450600", "6"] }],
    });
  });

  it("omits zero-area bubbles and rejects negative sizes", () => {
    const config = {
      kind: "bubble",
      x: "sales",
      y: "rate",
      size: "quantity",
    } as const;
    const row = { sales: "3", rate: "4" };
    expect(
      buildIntermediateChart(
        result([
          { ...row, quantity: "0" },
          { ...row, quantity: "4" },
        ]),
        config,
      ),
    ).toMatchObject({
      points: [{ size: 4 }],
      skipped: 1,
    });
    expect(
      buildIntermediateChart(result([{ ...row, quantity: "-1" }]), config),
    ).toEqual({ error: "negative" });
  });

  it("leaves unobserved heatmap cells absent and refuses duplicate cells", () => {
    const config = {
      kind: "heatmap",
      x: "name",
      y: "region",
      size: "sales",
    } as const;
    const row = { name: "A", region: "North", sales: "0" };
    expect(
      buildIntermediateChart(
        result([row, { name: "B", region: "South", sales: "-2" }]),
        config,
      ),
    ).toMatchObject({
      labelsX: ["A", "B"],
      labelsY: ["North", "South"],
      cells: [
        { x: 0, y: 0, value: 0 },
        { x: 1, y: 1, value: -2 },
      ],
    });
    expect(buildIntermediateChart(result([row, row]), config)).toEqual({
      error: "duplicates",
    });
  });

  it("orders combo dates and shares an axis only for the same explicit unit", () => {
    const source = result([
      { day: "2026-01-03", sales: "5", rate: "20", quantity: "8" },
      { day: "2026-01-01", sales: "3", rate: null, quantity: "4" },
    ]);
    const config = { kind: "combo", x: "day", y: "sales" } as const;
    expect(
      buildIntermediateChart(source, { ...config, secondary: "rate" }),
    ).toMatchObject({
      sharedAxis: false,
      points: [
        { label: "2026-01-01", line: null },
        { label: "2026-01-03", line: 20 },
      ],
    });
    expect(
      buildIntermediateChart(source, { ...config, secondary: "quantity" }),
    ).toMatchObject({ sharedAxis: true });
  });

  it("blocks treemap shares from incomplete results and detects repeated zero contributions", () => {
    const source = result([
      { name: "Chair", region: "North", sales: "0" },
      { name: "Chair", region: "North", sales: "7" },
    ]);
    const config = {
      kind: "treemap",
      x: "name",
      y: "sales",
      secondary: "region",
    } as const;
    expect(
      buildIntermediateChart({ ...source, truncated: true }, config),
    ).toEqual({ error: "partialTreemap" });
    expect(buildIntermediateChart(source, config)).toEqual({
      error: "duplicates",
    });
  });

  it("keeps wall timestamps and formats zoned hover times in the UTC axis coordinate", () => {
    const source = result([
      { day: "2026-01-03 14:30:00", sales: "5", rate: "20" },
      { day: "2026-01-03T14:30:00+02:00", sales: "3", rate: "18" },
    ]);
    source.columns = source.columns.map((column) =>
      column.name === "day" ? { ...column, dataType: "TIMESTAMP" } : column,
    );
    const output = buildIntermediateChart(source, {
      kind: "combo",
      x: "day",
      y: "sales",
      secondary: "rate",
    });
    if ("error" in output || output.kind !== "combo")
      throw new Error("Expected timestamp combo chart");
    const entries = makeEntries(output, "en-GB", messages.en);
    expect(entries[0].values[0][1]).toMatch(/12:30:00.*UTC/);
    expect(entries[1].values[0][1]).toBe("2026-01-03 14:30:00");
  });

  it("keeps same-named treemap leaves independent in different parent groups", () => {
    const source = result([
      { name: "Chair", region: "North", sales: "13" },
      { name: "Chair", region: "South", sales: "7" },
    ]);
    const config = { kind: "treemap", x: "name", y: "sales" } as const;
    expect(
      buildIntermediateChart(source, { ...config, secondary: "region" }),
    ).toMatchObject({
      leaves: [
        { label: "Chair", group: "North", weight: 13 },
        { label: "Chair", group: "South", weight: 7 },
      ],
    });
    expect(buildIntermediateChart(source, config)).toEqual({
      error: "duplicates",
    });
  });
});

const renderer = vi.hoisted(() => ({
  echarts: vi.fn(),
  plotly: vi.fn(),
}));
vi.mock("./RuntimeChart", () => ({
  RuntimeChart: (props: { option: unknown; label: string }) => {
    renderer.echarts(props.option);
    return <div role="img" aria-label={props.label} />;
  },
  PlotlyChart: (props: { data: unknown; layout: unknown; label: string }) => {
    renderer.plotly(props);
    return <div role="img" aria-label={props.label} />;
  },
}));

describe("analysis chart runtime mapping and interaction", () => {
  it("views different source observations through named keyboard controls", () => {
    localStorage.setItem("nla-locale", "en");
    const source = result([
      { sales: "5.00", rate: "10" },
      { sales: "7.10", rate: "20" },
    ]);
    const { container } = render(
      <LocaleProvider>
        <IntermediateChart
          result={source}
          config={{ kind: "scatter", x: "sales", y: "rate" }}
        />
      </LocaleProvider>,
    );
    const detail = within(container.querySelector("dl")!);
    expect(detail.getByText("5.00")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Previous mark" }),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next mark" }));
    expect(detail.getByText("7.10")).toBeVisible();
    expect(screen.getByRole("button", { name: "Next mark" })).toBeDisabled();
    expect(renderer.echarts).toHaveBeenLastCalledWith(
      expect.objectContaining({
        series: [
          expect.objectContaining({
            type: "scatter",
            data: [
              expect.objectContaining({ rowKey: 0 }),
              expect.objectContaining({ rowKey: 1 }),
            ],
          }),
        ],
      }),
    );
  });

  it("preserves optional color grouping, labels and explicit median guides", () => {
    const source = result([
      { sales: "5", rate: "10", name: "<img src=x>", region: "North" },
      { sales: "1", rate: "2", name: null, region: null },
    ]);
    const config = {
      kind: "scatter",
      x: "sales",
      y: "rate",
      label: "name",
      group: "region",
    } as const;
    expect(buildIntermediateChart(source, config)).toMatchObject({
      groups: ["North", null],
      points: [
        { pointLabel: "<img src=x>", group: 0 },
        { pointLabel: undefined, group: 1 },
      ],
      skipped: 0,
    });
    render(<IntermediateChart result={source} config={config} />);
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Hiện đường trung vị" }),
    );
    const option = renderer.echarts.mock.lastCall![0];
    expect(option.series[0].markLine.data).toEqual([
      { name: "Trung vị", xAxis: 3 },
      { name: "Trung vị", yAxis: 6 },
    ]);
    expect(
      option.series.map((series: { name: string }) => series.name),
    ).toEqual(["North", "Thiếu quan sát"]);
    const tip = option.tooltip.formatter({ data: { rowKey: 0 } });
    expect(tip).toContain("&lt;img src=x&gt;");
    expect(tip).not.toContain("<img");
  });

  it("puts the combo period above right-aligned source values and preserves series colors", () => {
    render(
      <LocaleProvider>
        <IntermediateChart
          result={result([
            { day: "2025-05-13", sales: "0.00", rate: "0.12345000" },
          ])}
          config={{ kind: "combo", x: "day", y: "sales", secondary: "rate" }}
        />
      </LocaleProvider>,
    );
    const option = renderer.echarts.mock.lastCall![0];
    const tip = new DOMParser().parseFromString(
      option.tooltip.formatter([{ data: { rowKey: 0 } }]),
      "text/html",
    );
    expect(tip.querySelector(".chart-tooltip-heading")?.textContent).toBe(
      "2025-05-13",
    );
    const rows = [...tip.querySelectorAll(".chart-tooltip-row")];
    expect(
      rows.map((row) => [
        row.querySelector("dt span")?.textContent,
        row.querySelector("dd")?.textContent,
      ]),
    ).toEqual([
      ["Sales", expect.stringMatching(/^0[.,]00 VND$/)],
      ["Growth", expect.stringMatching(/^0[.,]12345000 %$/)],
    ]);
    expect(
      rows.map((row) => row.querySelector("i")?.getAttribute("style")),
    ).toEqual(["background-color:#1764d8", "background-color:#007f75"]);
  });

  it("encodes bubble size by area proportional to the source measure", () => {
    const source = result([
      { sales: "5", rate: "10", quantity: "4" },
      { sales: "1", rate: "2", quantity: "1" },
    ]);
    render(
      <IntermediateChart
        result={source}
        config={{ kind: "bubble", x: "sales", y: "rate", size: "quantity" }}
      />,
    );
    const option = renderer.echarts.mock.lastCall![0];
    expect(option.series[0].symbolSize([5, 10, 4])).toBe(38);
    expect(option.series[0].symbolSize([1, 2, 1])).toBe(19);
    expect(
      screen.getByText("Diện tích bong bóng · Quantity (VND)"),
    ).toBeVisible();
  });

  it("passes contiguous bins and includes the maximum in a native Plotly histogram", () => {
    const source = result([{ sales: "0" }, { sales: "5" }, { sales: "10" }]);
    render(
      <IntermediateChart
        result={source}
        config={{ kind: "histogram", x: "sales", bins: 2 }}
      />,
    );
    expect(renderer.plotly).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({
            type: "histogram",
            xbins: { start: 0, end: 2, size: 1 },
            x: [0.5, 1.5, 1.5],
          }),
        ],
        layout: expect.objectContaining({
          bargap: 0,
          xaxis: expect.objectContaining({ ticktext: ["0", "5", "10"] }),
        }),
      }),
    );
  });

  it("keeps a category with only null observations, separate from zero in native heatmap", () => {
    const source = result([
      { name: "A", region: "North", sales: null },
      { name: "B", region: "North", sales: "0" },
      { name: "B", region: "South", sales: "4" },
    ]);
    render(
      <IntermediateChart
        result={source}
        config={{ kind: "heatmap", x: "name", y: "region", size: "sales" }}
      />,
    );
    const option = renderer.echarts.mock.lastCall![0];
    expect(option.xAxis.data).toEqual(["A", "B"]);
    expect(
      option.series.map((series: { type: string }) => series.type),
    ).toEqual(["heatmap", "heatmap"]);
    expect(option.series[0].data).toHaveLength(2);
    expect(option.series[1].data[0].value).toEqual([1, 0, 0]);
    expect(option.visualMap[1].seriesIndex).toBe(1);
  });

  it("mixes two same-unit grouped bars and a different unit line with explicit gaps", () => {
    const source = result([
      { day: "2026-01-01", sales: "5", rate: "10", quantity: "1" },
      { day: "2026-02-01", sales: "7", rate: "20", quantity: "2" },
      { day: "2026-03-01", sales: "8", rate: null, quantity: "3" },
      { day: "2026-04-01", sales: "8", rate: "25", quantity: "4" },
    ]);
    const config = {
      kind: "combo",
      x: "day",
      y: "sales",
      secondary: "rate",
      extraBar: "quantity",
    } as const;
    expect(
      buildIntermediateChart(source, {
        ...config,
        secondary: "quantity",
        extraBar: "rate",
      }),
    ).toEqual({ error: "units" });
    render(<IntermediateChart result={source} config={config} />);
    const option = renderer.echarts.mock.lastCall![0];
    expect(option.xAxis.type).toBe("time");
    expect(option.yAxis.map(({ name }: { name: string }) => name)).toEqual([
      "VND",
      "%",
    ]);
    expect(option.series.map(({ type }: { type: string }) => type)).toEqual([
      "bar",
      "bar",
      "line",
    ]);
    expect(option.series[2]).toMatchObject({
      yAxisIndex: 1,
      connectNulls: false,
    });
    expect(option.series[2].data[2].value[1]).toBeNull();
    expect(option.series[2].data[1].value[1]).toBe(20);
  });

  it("sends real values and separate child observations to native hierarchical treemap", () => {
    const source = result([
      { name: "Chair", region: "North", sales: "13" },
      { name: "Chair", region: "South", sales: "7" },
    ]);
    render(
      <IntermediateChart
        result={source}
        config={{ kind: "treemap", x: "name", y: "sales", secondary: "region" }}
      />,
    );
    expect(renderer.echarts.mock.lastCall![0].series[0]).toMatchObject({
      type: "treemap",
      data: [
        { name: "North", children: [{ name: "Chair", value: 13, rowKey: 0 }] },
        { name: "South", children: [{ name: "Chair", value: 7, rowKey: 1 }] },
      ],
    });
  });
});
