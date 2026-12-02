import { describe, expect, it } from "vitest";
import type { Column, QueryResult } from "../api/schema";
import {
  heatmapGridSize,
  heatmapScale,
  makeHeatmapOption,
  type HeatmapPlot,
} from "./heatmapOptions";
import { buildIntermediateChart } from "./intermediateCharts";

const columns: Column[] = [
  {
    name: "hour",
    label: "Hour",
    dataType: "INTEGER",
    semanticRole: "DIMENSION",
  },
  {
    name: "store",
    label: "Store",
    dataType: "STRING",
    semanticRole: "DIMENSION",
  },
  {
    name: "amount",
    label: "Change",
    dataType: "DECIMAL",
    semanticRole: "METRIC",
    unit: "USD",
  },
];

function matrix(rows: QueryResult["rows"]) {
  return buildIntermediateChart(
    {
      columns,
      rows,
      page: 1,
      pageSize: 100,
      returnedRowCount: rows.length,
      truncated: false,
    },
    { kind: "heatmap", x: "hour", y: "store", size: "amount" },
  );
}

describe("heatmap matrix and encoding", () => {
  it("orders declared numeric keys, preserves explicit query order for labels, distinguishes NULL and no row", () => {
    const result = matrix([
      { hour: 10, store: "West", amount: "20.25" },
      { hour: 2, store: "East", amount: "-10.30" },
      { hour: 2, store: "West", amount: "0" },
      { hour: 6, store: "East", amount: null },
    ]);
    expect(result).toMatchObject({
      labelsX: [2, 6, 10],
      labelsY: ["West", "East"],
      cells: [
        { x: 2, y: 0, value: 20.25 },
        { x: 0, y: 1, value: -10.3 },
        { x: 0, y: 0, value: 0 },
      ],
      nullCells: [{ x: 1, y: 1 }],
      skipped: 0,
    });
    const plot = result as HeatmapPlot;
    expect(heatmapScale(plot)).toMatchObject({
      min: -20.25,
      max: 20.25,
      midpoint: true,
    });
    const option = makeHeatmapOption({
      plot,
      region: "en-US",
      selected: { x: 0, y: 0 },
      width: 350,
      offset: 0,
      count: 2,
      left: 70,
      cellWidth: 130,
      headings: ["Hour", "Store", "Change (USD)"],
      missingText: "No source row",
      nullText: "Source row has NULL",
    });
    expect(option.xAxis).toMatchObject({ data: ["2", "6"], position: "top" });
    expect(option.yAxis).toMatchObject({
      inverse: true,
      data: ["West", "East"],
    });
    expect(option.visualMap).toMatchObject([
      {},
      { min: -20.25, max: 20.25, seriesIndex: 1 },
    ]);
    const tooltip = Array.isArray(option.tooltip)
      ? option.tooltip[0]
      : option.tooltip;
    const format = tooltip?.formatter;
    if (typeof format !== "function")
      throw new Error("Missing heatmap tooltip");
    const hover = (x: number, y: number) => {
      const params = {
        componentType: "series",
        componentSubType: "heatmap",
        componentIndex: 0,
        name: "",
        dataIndex: 0,
        data: { value: [x, y], heatmapPosition: { x, y } },
        value: [x, y],
        $vars: [],
      };
      const html = format(params, "", () => {});
      if (typeof html !== "string")
        throw new Error("Expected formatted tooltip HTML");
      return new DOMParser().parseFromString(html, "text/html");
    };
    const zero = hover(0, 0);
    expect(zero.querySelector(".chart-tooltip-heading")?.textContent).toBe(
      "West · 2",
    );
    expect(zero.querySelector("dd")?.textContent).toBe("0 USD");
    expect(hover(1, 0).querySelector("dd")?.textContent).toBe("No source row");
    expect(hover(1, 1).querySelector("dd")?.textContent).toBe(
      "Source row has NULL",
    );
    expect(hover(0, 1).querySelector("dd")?.textContent).toBe("-10.30 USD");
    const series = Array.isArray(option.series) ? option.series : [];
    expect(series).toMatchObject([
      {
        data: [
          { heatmapPosition: { x: 1, y: 0 } },
          { heatmapPosition: { x: 1, y: 1 } },
        ],
      },
      { data: [{ value: [0, 1, -10.3] }, { value: [0, 0, 0] }] },
    ]);
  });

  it("rejects repeated coordinate even with a NULL in one row", () => {
    expect(
      matrix([
        { hour: 2, store: "West", amount: "5" },
        { hour: 2, store: "West", amount: null },
      ]),
    ).toEqual({ error: "duplicates" });
  });

  it("accepts 24 hours by 7 days and keeps mobile bands readable", () => {
    const plot = matrix(
      Array.from({ length: 168 }, (_, index) => ({
        hour: index % 24,
        store: String(Math.floor(index / 24)),
        amount: "1",
      })),
    ) as HeatmapPlot;
    expect(plot.cells).toHaveLength(168);
    expect(heatmapScale(plot)).toMatchObject({
      min: 1,
      max: 1,
      stops: [expect.any(String)],
      midpoint: false,
    });
    expect(heatmapGridSize(322, 10, 24)).toMatchObject({ count: 3 });
    expect(heatmapGridSize(322, 3, 24)).toMatchObject({ count: 4 });
    expect(heatmapGridSize(980, 10, 12)).toMatchObject({ count: 12 });
  });
});
