import { describe, expect, it } from "vitest";
import type { BasicChartSpec, Column } from "../api/schema";
import { buildBasicChartOptions } from "./basicChartOptions";
import type { ChartPoint } from "./chartPoints";

const time: Column = {
  name: "logged_at",
  label: "Logged at",
  dataType: "TIMESTAMP",
  semanticRole: "TIME",
};
const fields: Column[] = ["kW", "A", "V"].flatMap((unit, group) =>
  Array.from({ length: 8 }, (_, index) => ({
    name: `sensor_${group}_${index}`,
    label: `Measure ${group + 1}:${index + 1}`,
    dataType: "DECIMAL",
    semanticRole: "METRIC",
    unit,
  })),
);
const observations: ChartPoint[] = [0, 1, 2].map((index) => {
  const value = Date.UTC(2026, 0, 1, 9, index * 30);
  const raw = fields.map(
    (_, sensor) =>
      (1 + index / 4 + (sensor % 8) / 8) * 10 ** Math.floor(sensor / 8),
  );
  return {
    index,
    category: new Date(value).toISOString(),
    time: value,
    series: raw,
    original: raw.map(String),
  };
});

function makeOptions(
  type: BasicChartSpec["type"],
  {
    columns = fields,
    width = 356,
    stackedArea = false,
  }: { columns?: Column[]; width?: number; stackedArea?: boolean } = {},
) {
  const points = observations.map((point) => ({
    ...point,
    series: point.series.slice(0, columns.length),
    original: point.original.slice(0, columns.length),
  }));
  return buildBasicChartOptions({
    points,
    allPoints: points,
    spec: {
      type,
      title: "Telemetry window",
      x: time.name,
      series: columns.map(({ name, label }) => ({ column: name, label })),
    },
    columns: [time, ...columns],
    region: "en-US",
    width,
    compact: false,
    verticalGroup: false,
    stackedArea,
    daily: false,
    copy: (word) => word,
  });
}

describe("Telemetry chart axes", () => {
  it("maps 24 native line series to ordered unit axes with distinct independent ranges", () => {
    const option = makeOptions("line");
    expect(option.yAxis).toMatchObject([
      {
        name: "kW",
        position: "left",
        offset: 0,
        max: 2.5,
        splitLine: { show: true },
      },
      {
        name: "A",
        position: "right",
        offset: 0,
        max: 25,
        splitLine: { show: false },
      },
      {
        name: "V",
        position: "right",
        offset: 42,
        max: 250,
        splitLine: { show: false },
      },
    ]);
    const rendered = Array.isArray(option.series) ? option.series : [];
    expect(rendered).toHaveLength(24);
    expect(rendered[0]).toMatchObject({ type: "line", yAxisIndex: 0 });
    expect(rendered[8]).toMatchObject({ type: "line", yAxisIndex: 1 });
    expect(rendered[23]).toMatchObject({ type: "line", yAxisIndex: 2 });
    expect(option.legend).toMatchObject({
      show: true,
      type: "scroll",
      selectedMode: "multiple",
    });
    expect(option.grid).toMatchObject({ right: 101 });
  });

  it("assigns grouped bars of unlike units to their vertical axes", () => {
    const option = makeOptions("grouped-bar", {
      columns: [fields[0], fields[8], fields[16]],
      width: 1050,
    });
    expect(option.xAxis).toMatchObject({ type: "category" });
    expect(option.yAxis).toMatchObject([
      { name: "kW", offset: 0, min: 0 },
      { name: "A", offset: 0, min: 0 },
      { name: "V", offset: 57, min: 0 },
    ]);
    expect(option.series).toMatchObject([
      { type: "bar", yAxisIndex: 0 },
      { type: "bar", yAxisIndex: 1 },
      { type: "bar", yAxisIndex: 2 },
    ]);
  });

  it("preserves exact tooltip values and only lists visible series with stock units", () => {
    const rows = observations.map((point) => ({
      ...point,
      original: point.original.map((value, index) =>
        index ? value : "1.123456789012345",
      ),
    }));
    const options = buildBasicChartOptions({
      points: rows,
      allPoints: rows,
      spec: {
        type: "line",
        x: time.name,
        title: "Variables",
        series: fields.map(({ name, label }, index) => ({
          column: name,
          label: index === 0 ? "Unit <1>" : label,
        })),
      },
      columns: [time, ...fields],
      region: "en-US",
      width: 360,
      compact: false,
      verticalGroup: false,
      stackedArea: false,
      daily: false,
      copy: (word) => word,
    });
    const tooltip = Array.isArray(options.tooltip)
      ? options.tooltip[0]
      : options.tooltip;
    expect(tooltip).toMatchObject({ renderMode: "html", enterable: true });
    const formatter = tooltip?.formatter as (params: unknown) => string;
    const html = formatter([
      { dataIndex: 0, seriesIndex: 0 },
      { dataIndex: 0, seriesIndex: 17 },
    ]);
    expect(html).toContain("Unit &lt;1&gt;");
    expect(html).toContain("1.123456789012345 kW");
    expect(html).toContain("112.5 V");
    expect(html).not.toContain("Measure 1:2");
    expect(html).toContain("overflow-y:auto");
  });

  it("keeps stacked areas in a single unit and preserves signed-series stacking", () => {
    const option = makeOptions("area", {
      columns: fields.slice(0, 3),
      stackedArea: true,
    });
    expect(option.yAxis).toHaveLength(1);
    const rendered = Array.isArray(option.series) ? option.series : [];
    expect(rendered).toHaveLength(3);
    expect(
      rendered.every(
        (series) =>
          series.type === "line" &&
          series.stackStrategy === "samesign" &&
          series.yAxisIndex === 0,
      ),
    ).toBe(true);
  });
});
