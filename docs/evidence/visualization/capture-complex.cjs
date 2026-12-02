const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.CHART_QA_PLAYWRIGHT || "playwright");
const base = process.env.CHART_QA_FRONTEND || "http://127.0.0.1:4173";
const user = process.env.CHART_QA_USERNAME || "admin";
const password = process.env.CHART_QA_PASSWORD;
const input = process.argv[2];
const output = process.argv[3];
assert.ok(
  password && input && output,
  "Supply data, output folder, and CHART_QA_PASSWORD",
);
const spec = JSON.parse(fs.readFileSync(input));
const shapes = {
  pareto: ["bar", "line"],
  combo: ["bar", "line"],
  "stacked-bar": ["bar", "bar", "bar"],
  bubble: ["scatter"],
  funnel: ["funnel"],
  bump: ["line", "line", "line"],
};
assert.deepEqual(
  spec.map((item) => item.chart).sort(),
  Object.keys(shapes).sort(),
);

const numericSet = (values) =>
  values
    .map((row) =>
      [row]
        .flat()
        .map((value) =>
          typeof value === "number" ? Math.round(value * 1000) / 1000 : value,
        ),
    )
    .map((row) => JSON.stringify(row))
    .sort();

function compareMarks(record, series, axis) {
  const expected = record.oracle;
  assert.ok(expected, "SQL-derived oracle is required");
  const asDate = (time) => new Date(time).toISOString().slice(0, 10);
  switch (record.chart) {
    case "pareto": {
      const total = expected.reduce((sum, row) => sum + Number(row.revenue), 0);
      let running = 0;
      const marked = axis[0].data.map((name, index) => [
        name,
        series[0].values[index],
      ]);
      assert.deepEqual(
        numericSet(marked),
        numericSet(expected.map((row) => [row.genre, Number(row.revenue)])),
      );
      marked.forEach(([, value], index) => {
        running += value;
        assert.ok(
          Math.abs(series[1].values[index] - (running / total) * 100) < 0.0001,
        );
      });
      break;
    }
    case "stacked-bar": {
      const marked = series.flatMap(({ name, values }) =>
        values.map((value, index) => [
          String(axis[0].data[index]),
          name,
          value,
        ]),
      );
      assert.deepEqual(
        numericSet(marked),
        numericSet(
          expected.map((row) => [
            String(row.period),
            row.country,
            Number(row.revenue),
          ]),
        ),
      );
      break;
    }
    case "bubble":
      assert.deepEqual(
        numericSet(series[0].values),
        numericSet(
          expected.map((row) => [
            Number(row.avg_ms),
            Number(row.avg_bytes),
            Number(row.track_count),
          ]),
        ),
      );
      break;
    case "combo": {
      for (const [index, name] of ["revenue", "running_revenue"].entries()) {
        const marked = series[index].values.map(([time, value]) => [
          asDate(time),
          value,
        ]);
        assert.deepEqual(
          numericSet(marked),
          numericSet(expected.map((row) => [row.period, Number(row[name])])),
        );
      }
      break;
    }
    case "funnel": {
      const counts = expected
        .sort((a, b) => a.stage_order - b.stage_order)
        .map((row) => row.customers);
      assert.deepEqual(
        series[0].values,
        counts.map((count) => count / counts[0]),
      );
      break;
    }
    case "bump": {
      const periods = [...new Set(expected.map((row) => row.period))].sort();
      const ranked = periods.map((period) =>
        expected
          .filter((row) => row.period === period)
          .sort((a, b) => b.revenue - a.revenue),
      );
      const marks = series.flatMap(({ name, values }) =>
        values.map((rank, index) => [
          name,
          periods[index],
          Array.isArray(rank) ? rank[1] : rank,
        ]),
      );
      const ranks = ranked.flatMap((rows) =>
        rows.map((row) => [
          row.country,
          row.period,
          rows.findIndex((candidate) => candidate.revenue === row.revenue) + 1,
        ]),
      );
      assert.deepEqual(numericSet(marks), numericSet(ranks));
      break;
    }
  }
}

(async () => {
  const browser = await chromium.launch({
    channel: process.env.CHART_QA_CHROME || "chrome",
  });
  try {
    fs.mkdirSync(output, { recursive: true });
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1040 },
      locale: "vi-VN",
    });
    page.setDefaultTimeout(15000);
    let loggedIn = false;
    const audit = [];
    for (const record of spec) {
      if (!record.exact) {
        audit.push({
          chart: record.chart,
          rendered: false,
          reason:
            record.error || "SQL snapshot did not match independent values",
        });
        continue;
      }
      const route =
        "/query/" + encodeURIComponent(record.queryId) + "/visualization";
      await page.goto(base + route);
      if (!loggedIn) {
        await page.locator("#username").fill(user);
        await page.locator("#password").fill(password);
        await page.locator("#kc-login").click();
        loggedIn = true;
      }
      const workbench = page.locator(".chart-workbench");
      const type = workbench.getByLabel("Loại biểu đồ");
      try {
        await workbench.waitFor();
        if (!(await type.isVisible())) {
          await workbench
            .getByRole("button", { name: "Chọn kiểu biểu đồ" })
            .click();
        }
        const autoType = (await type.inputValue()) === record.chart;
        if (!autoType) await type.selectOption(record.chart);
        if (record.chart === "funnel")
          await workbench
            .getByRole("checkbox", { name: /Các bước đếm cùng một tập/ })
            .check();
        const native = workbench.locator(".runtime-chart-surface").first();
        await native.locator("svg").first().waitFor({ timeout: 2500 });
        const { trace, axis } = await native.evaluate(async (surface) => {
          const url = performance
            .getEntriesByType("resource")
            .find(({ name }) => name.includes("/echarts_core.js?")).name;
          const { getInstanceByDom } = await import(url);
          const option = getInstanceByDom(surface).getOption();
          return {
            axis: option.xAxis,
            trace: option.series.map(({ type, data, name }) => ({
              type,
              name,
              count: data.length,
              values: data.map((datum) =>
                datum && typeof datum === "object" && "value" in datum
                  ? datum.value
                  : datum,
              ),
            })),
          };
        });
        assert.deepEqual(
          trace.map((item) => item.type),
          shapes[record.chart],
        );
        const count = (
          ["combo", "pareto"].includes(record.chart) ? trace.slice(0, 1) : trace
        ).reduce((sum, item) => sum + item.count, 0);
        assert.equal(count, record.expectedRows);
        compareMarks(record, trace, axis);
        const file = path.join(output, record.chart + ".png");
        await workbench.screenshot({ path: file });
        let focus;
        if (record.chart === "bubble") {
          await workbench
            .getByRole("button", { name: "Phóng vùng tập trung" })
            .click();
          await workbench.getByText(/Vùng tập trung giữ/).waitFor();
          await native.locator("svg").first().waitFor();
          focus = await native.evaluate(async (surface) => {
            const module = performance
              .getEntriesByType("resource")
              .find(({ name }) => name.includes("/echarts_core.js?")).name;
            const { getInstanceByDom } = await import(module);
            const instance = getInstanceByDom(surface);
            const option = instance.getOption();
            const vertical = option.dataZoom.findIndex(
              (item) => item.type === "slider" && item.yAxisIndex !== undefined,
            );
            const horizontal = option.dataZoom.findIndex(
              (item) => item.type === "slider" && item.xAxisIndex !== undefined,
            );
            instance.dispatchAction({
              type: "dataZoom",
              dataZoomIndex: vertical,
              start: 35,
              end: 86,
            });
            return {
              x: [option.xAxis[0].min, option.xAxis[0].max],
              y: [option.yAxis[0].min, option.yAxis[0].max],
              points: option.series.flatMap(({ data }) =>
                data.map((point) => point.value),
              ),
              sliders: vertical >= 0 && horizontal >= 0,
              vertical,
              horizontal,
            };
          });
          assert.ok(
            focus.sliders &&
              focus.points.length < count &&
              focus.points.length >= count * 0.6,
          );
          const originals = new Set(
            numericSet(
              record.oracle.map((item) => [
                Number(item.avg_ms),
                Number(item.avg_bytes),
                Number(item.track_count),
              ]),
            ),
          );
          assert.ok(
            numericSet(focus.points).every((item) => originals.has(item)),
          );
          await workbench
            .getByRole("button", { name: "Điểm liền sau", exact: true })
            .click();
          const zoom = await native.evaluate(
            async (surface, indices) => {
              const module = performance
                .getEntriesByType("resource")
                .find(({ name }) => name.includes("/echarts_core.js?")).name;
              const { getInstanceByDom } = await import(module);
              const current = getInstanceByDom(surface).getOption().dataZoom;
              return indices.map((index) => [
                current[index].start,
                current[index].end,
              ]);
            },
            [focus.vertical, focus.horizontal],
          );
          assert.deepEqual(
            zoom,
            [
              [35, 86],
              [0, 100],
            ],
            "Dragging Y independently preserves X and survives selection",
          );
          await workbench.screenshot({
            path: path.join(output, "bubble-y-window.png"),
          });
          await workbench.getByRole("button", { name: "Về toàn miền" }).click();
          await native.locator("svg").first().waitFor();
          await workbench
            .getByRole("button", { name: "Phóng vùng tập trung" })
            .click();
          await native.locator("svg").first().waitFor();
          await workbench.screenshot({
            path: path.join(output, "bubble-focus.png"),
          });
        }
        audit.push({
          chart: record.chart,
          rendered: true,
          count,
          autoType,
          trace: trace.map(({ type, count }) => ({ type, count })),
          valuesVerified: true,
          ...(focus
            ? {
                focus: {
                  x: focus.x,
                  y: focus.y,
                  count: focus.points.length,
                  sliders: focus.sliders,
                  retainedZoom: true,
                },
              }
            : {}),
          file: path.basename(file),
        });
      } catch (error) {
        const diagnostic = await workbench
          .locator("[role=status],.notice")
          .allTextContents();
        audit.push({
          chart: record.chart,
          rendered: false,
          diagnostic,
          error: String(error.message).split("\n")[0],
        });
      }
    }
    fs.writeFileSync(
      path.join(output, "browser.json"),
      JSON.stringify(audit, null, 2) + "\n",
    );
    console.log(JSON.stringify(audit));
    if (
      !audit.length ||
      audit.some((item) => !item.valuesVerified || !item.autoType)
    )
      process.exitCode = 1;
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
