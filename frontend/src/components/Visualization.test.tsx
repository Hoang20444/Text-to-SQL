import type { QueryResult } from "../api/schema";
import { describe, it, expect } from "vitest";
import { suggestChart, validateChart } from "./Visualization";
import * as f from "../test/fixtures";
describe("chart allowlist and field validation", () => {
  it("accepts a real dimension + metric", () =>
    expect(validateChart(f.query.chart, f.query.result!).spec.type).toBe(
      "bar",
    ));
  it.each([
    { type: "javascript", code: "alert(1)" },
    { ...f.query.chart, x: "missing" },
    { ...f.query.chart, series: [{ column: "region", label: "text" }] },
  ])("falls back to a table for unsafe or invalid chart metadata", (spec) =>
    expect(validateChart(spec, f.query.result!).spec.type).toBe("table"),
  );
  it("requires one scalar for number and a time dimension for trends", () => {
    expect(
      validateChart({ ...f.query.chart, type: "number" }, f.query.result!).spec
        .type,
    ).toBe("table");
    expect(
      validateChart({ ...f.query.chart, type: "line" }, f.query.result!).spec
        .type,
    ).toBe("table");
  });
  it("rejects mixed units and unsafe integer chart coercion", () => {
    const result = {
      ...f.query.result!,
      columns: [
        ...f.query.result!.columns,
        {
          name: "orders",
          label: "Orders",
          dataType: "INTEGER" as const,
          semanticRole: "METRIC" as const,
          unit: "count",
        },
      ],
      rows: [{ region: "A", total_revenue: "1", orders: 2 }],
    };
    expect(
      validateChart(
        {
          ...f.query.chart,
          series: [
            ...f.query.chart!.series,
            { column: "orders", label: "orders" },
          ],
        },
        result,
      ).spec.type,
    ).toBe("table");
    expect(
      validateChart(f.query.chart, {
        ...f.query.result!,
        rows: [{ region: "A", total_revenue: "900719925474099300" }],
      }).spec.type,
    ).toBe("table");
  });
  it("rejects negative pie values and empty results", () => {
    expect(
      validateChart(
        { ...f.query.chart, type: "pie" },
        { ...f.query.result!, rows: [{ region: "A", total_revenue: "-1" }] },
      ).spec.type,
    ).toBe("table");
    expect(
      validateChart(f.query.chart, {
        ...f.query.result!,
        rows: [],
        returnedRowCount: 0,
      }).spec.type,
    ).toBe("table");
  });
});

it("accepts declared mixed units on a line but refuses a mixed-unit stack", () => {
  const result: QueryResult = {
    columns: [
      {
        name: "stamp",
        label: "Time",
        dataType: "TIMESTAMP",
        semanticRole: "TIME",
      },
      ...["kW", "V", "A", "Hz"].map((unit, i) => ({
        name: "m" + i,
        label: "Measure " + i,
        dataType: "FLOAT" as const,
        semanticRole: "METRIC" as const,
        unit,
      })),
    ],
    rows: [
      { stamp: "2025-01-01T00:00:00Z", m0: -1, m1: 330, m2: 3, m3: 50 },
      { stamp: "2025-01-01T00:05:00Z", m0: 0, m1: 320, m2: null, m3: 49.9 },
    ],
    page: 1,
    pageSize: 20,
    returnedRowCount: 2,
    truncated: false,
  };
  const series = result.columns
    .slice(1)
    .map(({ name, label }) => ({ column: name, label }));
  const spec = {
    type: "line",
    title: "Telemetry",
    x: "stamp",
    series: series.slice(0, 3),
  };
  expect(validateChart(spec, result).spec.type).toBe("line");
  expect(validateChart({ ...spec, series }, result).reason).toContain(
    "ba đơn vị",
  );
  expect(
    validateChart({ ...spec, type: "stacked-bar" }, result).reason,
  ).toContain("cùng đơn vị");
  expect(
    validateChart(spec, {
      ...result,
      columns: result.columns.map((column) =>
        column.name === "m2" ? { ...column, unit: undefined } : column,
      ),
    }).reason,
  ).toContain("Khai báo đơn vị");
});

it("prefers a valid semantic dimension when time does not uniquely identify observations", () => {
  const result: QueryResult = {
    ...f.query.result!,
    columns: [
      {
        name: "identifier",
        label: "Identifier",
        dataType: "INTEGER",
        semanticRole: "OTHER",
      },
      {
        name: "period",
        label: "Period",
        dataType: "DATE",
        semanticRole: "TIME",
      },
      ...f.query.result!.columns,
    ],
    rows: [
      {
        identifier: 17,
        period: "2025-01-01",
        region: "A",
        total_revenue: "10",
      },
      {
        identifier: 18,
        period: "2025-01-01",
        region: "B",
        total_revenue: "20",
      },
    ],
    returnedRowCount: 2,
  };
  expect(suggestChart(result)).toMatchObject({
    type: "bar",
    x: "region",
    series: [{ column: "total_revenue" }],
  });
});

it("recommends a KPI only for complete, single-row semantic measures", () => {
  const [dimension, metric] = f.query.result!.columns;
  const count = {
    name: "orders",
    label: "Orders",
    semanticRole: "METRIC",
    dataType: "INTEGER",
    unit: "orders",
  } as const;
  const result: QueryResult = {
    ...f.query.result!,
    columns: [dimension, metric, count],
    rows: [{ [dimension.name]: "West", [metric.name]: "18.20", orders: 2 }],
    returnedRowCount: 1,
  };
  expect(suggestChart(result)).toMatchObject({
    type: "number",
    series: [{ column: metric.name }, { column: "orders" }],
  });
  expect(suggestChart({ ...result, truncated: true }).type).not.toBe("number");
  expect(
    suggestChart({
      ...result,
      columns: [{ ...count, semanticRole: "DIMENSION" }],
    }).type,
  ).toBe("table");
});
