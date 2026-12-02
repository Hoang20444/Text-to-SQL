import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Column, QueryResult } from "../api/schema";
import { LocaleProvider } from "../app/providers";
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

describe("rendered analysis charts", () => {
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
    expect(container.querySelectorAll("svg circle")).toHaveLength(2);
  });

  it("breaks combo lines at an explicitly missing measure and labels both sourced units", () => {
    const source = result([
      { day: "2026-01-01", sales: "5", rate: "10" },
      { day: "2026-01-02", sales: "7", rate: "20" },
      { day: "2026-01-03", sales: "8", rate: null },
      { day: "2026-01-05", sales: "8", rate: "25" },
    ]);
    const { container } = render(
      <IntermediateChart
        result={source}
        config={{ kind: "combo", x: "day", y: "sales", secondary: "rate" }}
      />,
    );
    expect(container.querySelectorAll("svg rect")).toHaveLength(4);
    expect(container.querySelectorAll("svg circle")).toHaveLength(3);
    const segments = container.querySelectorAll("svg polyline");
    expect(segments).toHaveLength(1);
    expect(segments[0].getAttribute("points")?.split(" ")).toHaveLength(2);
    expect(container.querySelector("svg")?.textContent).toContain(
      "Sales (VND)",
    );
    expect(container.querySelector("svg")?.textContent).toContain("Growth (%)");
  });
});

it("draws a continuous line across observed monthly DATE buckets in a combo chart", () => {
  const { container } = render(
    <LocaleProvider>
      <IntermediateChart
        result={result([
          { day: "2025-01-01", sales: "20", rate: "4" },
          { day: "2025-02-01", sales: "18", rate: "7" },
          { day: "2025-03-01", sales: "25", rate: "9" },
        ])}
        config={{ kind: "combo", x: "day", y: "sales", secondary: "rate" }}
      />
    </LocaleProvider>,
  );
  expect(
    container.querySelector("polyline")?.getAttribute("points")?.split(" "),
  ).toHaveLength(3);
});
