/* Local QA for the production React route with live OIDC and real SQL snapshots. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.CHART_QA_PLAYWRIGHT || "playwright");

const base = process.env.CHART_QA_FRONTEND || "http://127.0.0.1:4173";
const api = process.env.CHART_QA_JAVA || "http://127.0.0.1:18088";
const oidc = process.env.CHART_QA_ISSUER || "http://127.0.0.1:8180/realms/nla";
const username = process.env.CHART_QA_USERNAME || "admin";
const password = process.env.CHART_QA_PASSWORD;
const reportId = process.env.CHART_QA_REPORT_ID;
const dataset = process.env.CHART_QA_DATASET || "ds-chinook-mssql";
const input = process.argv[2];
const output = process.argv[3];
assert.ok(
  input && output && reportId && password,
  "Supply snapshots, output, report ID and test-user password.",
);
const catalog = JSON.parse(fs.readFileSync(input, "utf-8"));
assert.equal(catalog.sql.length, 22);
assert.equal(catalog.fixtures.length, 22);

const nativeTypes = {
  column: "bar",
  line: "line",
  pie: "pie",
  donut: "pie",
  area: "line",
  "grouped-bar": "bar",
  "stacked-bar": "bar",
  scatter: "scatter",
  heatmap: "heatmap",
  bubble: "scatter",
  combo: "bar",
  treemap: "treemap",
  pareto: "bar",
  box: "boxplot",
  funnel: "funnel",
  bump: "line",
  candlestick: "candlestick",
  anomaly: "line",
  calendar: "heatmap",
};
const chartButton = "Chọn kiểu biểu đồ";
const fieldButton = "Thiết lập cột";
const cohort = "Các bước đếm cùng một tập đối tượng theo đúng thứ tự";
const setupControls = {
  scatter: [["Nhãn điểm", "category"]],
  bubble: [["Nhãn điểm", "category"]],
  waterfall: [["Loại bước", "movement"]],
  candlestick: [["Khối lượng", "volume"]],
};
const desktop = { width: 1440, height: 1000 };
const mobile = { width: 390, height: 844 };

async function accessToken() {
  const response = await fetch(oidc + "/protocol/openid-connect/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "password",
      client_id: "nla-local-cli",
      username,
      password,
    }),
  });
  assert.equal(response.status, 200, "OIDC developer account authentication");
  return (await response.json()).access_token;
}

async function recordedReport(token) {
  const response = await fetch(
    api + "/api/v1/datasets/" + dataset + "/reports/monthly/" + reportId,
    { headers: { Authorization: "Bearer " + token } },
  );
  assert.equal(
    response.status,
    200,
    "Retrieve a report with an executed breakdown",
  );
  const report = await response.json();
  assert.equal(report.sections.flatMap((section) => section.queries).length, 4);
  return report;
}

async function signIn(page, target) {
  await page.goto(base + target);
  const login = page.locator("#username");
  await login.waitFor();
  await login.fill(username);
  await page.locator("#password").fill(password);
  await page.locator("#kc-login").click();
  await page.locator(".chart-workbench").waitFor();
}

function seedSnapshots(page, template) {
  const suites = new Map(
    Object.entries(catalog).flatMap(([suite, entries]) =>
      entries.map((entry) => [suite + ":" + (entry.name ?? entry.kind), entry]),
    ),
  );
  return page.route(/\/api\/v1\/query\/qa-chart-/, async (route) => {
    const url = new URL(route.request().url());
    const match =
      /\/api\/v1\/query\/(qa-chart-(sql|fixtures|multiseries|weather|rejects)-(.*?))(\/result)?$/.exec(
        url.pathname,
      );
    if (!match) return route.continue();
    const [, id, suite, kind, resultPath] = match;
    const example = suites.get(suite + ":" + kind);
    if (!example) return route.continue();
    const source = example.result;
    if (resultPath) {
      const page = Number(url.searchParams.get("page"));
      const pageSize = Number(url.searchParams.get("pageSize"));
      const start = (page - 1) * pageSize;
      return route.fulfill({
        json: {
          ...source,
          rows: source.rows.slice(start, start + pageSize),
          page,
          pageSize,
        },
      });
    }
    return route.fulfill({
      json: {
        ...template,
        engine: "POSTGRESQL",
        sqlDialect: "POSTGRESQL",
        chart: example.chart,
        generatedSql: example.sql,
        candidateSql: null,
        provider: null,
        queryId: id,
        question: example.question,
        result: { ...source, rows: source.rows.slice(0, 20), pageSize: 20 },
      },
    });
  });
}

async function chooseChart(page, kind, rejects = false) {
  const workbench = page.locator(".chart-workbench");
  const open = workbench.getByRole("button", { name: chartButton });
  const chooser = workbench.getByLabel("Loại biểu đồ");
  await open.or(chooser).first().waitFor();
  if (await open.isVisible()) await open.click();
  await chooser.selectOption(kind);
  assert.equal(await chooser.locator("option").count(), 22);
  if (setupControls[kind]) {
    const fields = workbench.getByRole("button", { name: fieldButton });
    const enabled = await fields.isEnabled();
    if (enabled) await fields.click();
    for (const [name, value] of setupControls[kind]) {
      await workbench
        .locator("label.field > span")
        .filter({ hasText: new RegExp("^" + name + "$") })
        .locator("..")
        .locator("select")
        .selectOption(value);
    }
    if (enabled) await fields.click();
  }
  if (kind === "area" && !rejects)
    await workbench.getByText("Chồng theo tổng").click();
  if (kind === "funnel") {
    assert.equal(await workbench.locator("[data-renderer]").count(), 0);
    await workbench.getByRole("checkbox", { name: cohort }).check();
  }
  return workbench;
}

function valueOf(mark) {
  return mark !== null && typeof mark === "object" && "value" in mark
    ? mark.value
    : mark;
}

function ordered(numbers) {
  return numbers.filter((value) => value !== null).sort((a, b) => a - b);
}

function numeric(value) {
  return value === null ? null : Number(value);
}

function quartile(sorted, fraction) {
  const index = (sorted.length - 1) * fraction;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
}

function assertData(actual, entry) {
  const { kind, result, chart } = entry;
  const rows = result.rows;
  const source = (field) => rows.map((row) => numeric(row[field]));
  const series = actual.series.map(({ data }) => data.map(valueOf));
  const measures = chart.series.map(({ column }) => column);
  if (["column", "pie", "donut", "pareto"].includes(kind)) {
    assert.deepEqual(ordered(series[0]), ordered(source(measures[0])));
  } else if (kind === "line" || kind === "area") {
    assert.deepEqual(
      series,
      measures.map((measure) =>
        rows.map((row) => [
          Date.parse(row[chart.x]),
          kind === "area" && measures.some((field) => row[field] === null)
            ? null
            : numeric(row[measure]),
        ]),
      ),
    );
  } else if (kind === "grouped-bar" || kind === "stacked-bar") {
    const groups = new Set(rows.map((row) => row[chart.group]));
    const wholePeriod = (period) =>
      new Set(
        rows
          .filter((row) => row[chart.x] === period && row[measures[0]] !== null)
          .map((row) => row[chart.group]),
      ).size === groups.size;
    const expected =
      kind === "stacked-bar"
        ? rows
            .filter((row) => wholePeriod(row[chart.x]))
            .map((row) => numeric(row[measures[0]]))
        : source(measures[0]);
    assert.deepEqual(ordered(series.flat()), ordered(expected));
  } else if (kind === "scatter" || kind === "bubble") {
    const encoded = (points) =>
      points.map((tuple) => JSON.stringify(tuple)).sort();
    assert.deepEqual(
      encoded(series.flat()),
      encoded(
        rows.map((row) =>
          [chart.x, ...measures].map((field) => numeric(row[field])),
        ),
      ),
    );
  } else if (kind === "heatmap") {
    const measured = series.at(-1).map((point) => point[2]);
    assert.deepEqual(ordered(measured), ordered(source(measures[0])));
  } else if (kind === "combo") {
    assert.deepEqual(
      series,
      measures.map((measure) =>
        rows.map((row) => [Date.parse(row.period), numeric(row[measure])]),
      ),
    );
  } else if (kind === "treemap") {
    const leaves = actual.series[0].data.flatMap(
      (parent) => parent.children ?? [parent],
    );
    assert.deepEqual(
      ordered(leaves.map((leaf) => leaf.value)),
      ordered(source("tracks")),
    );
  } else if (kind === "box") {
    const samples = new Map();
    for (const row of rows) {
      const group = JSON.stringify([
        row[chart.x],
        chart.group ? row[chart.group] : null,
      ]);
      const values = samples.get(group) ?? [];
      values.push(numeric(row[measures[0]]));
      samples.set(group, values);
    }
    const expected = [...samples.values()].map((values) => {
      const sample = ordered(values);
      const lower = quartile(sample, 0.25);
      const middle = quartile(sample, 0.5);
      const upper = quartile(sample, 0.75);
      const iqr = upper - lower;
      const inliers = sample.filter(
        (value) => value >= lower - 1.5 * iqr && value <= upper + 1.5 * iqr,
      );
      return [inliers[0], lower, middle, upper, inliers.at(-1)];
    });
    assert.deepEqual(
      series[0].map(JSON.stringify).sort(),
      expected.map(JSON.stringify).sort(),
    );
    if (!chart.group)
      assert.ok(series[1].length > 0, "Box datasets include outliers");
  } else if (kind === "bump") {
    const periods = [...new Set(rows.map((row) => row.period))].sort();
    actual.series.forEach(({ name }, group) => {
      const expected = periods.map((period) => {
        const current = rows.filter((row) => row.period === period);
        const measure = numeric(
          current.find((point) => point.category === name).revenue,
        );
        return (
          1 + current.filter((point) => numeric(point.revenue) > measure).length
        );
      });
      assert.deepEqual(series[group], expected);
    });
  } else if (kind === "anomaly") {
    assert.deepEqual(series[0], source("revenue"));
  } else if (kind === "calendar") {
    assert.deepEqual(
      series.flat(),
      rows
        .filter((row) => row[measures[0]] !== null)
        .map((row) => [row[chart.x], numeric(row[measures[0]])]),
    );
  }
}

async function inspectRenderer(workbench, entry) {
  const { kind } = entry;
  if (kind === "number") {
    const cards = workbench.locator(".bi-chart-kpi");
    assert.equal(await cards.count(), 4);
    assert.equal(await workbench.locator("[data-renderer]").count(), 0);
    const text = await cards.allTextContents();
    const expected = Number(entry.result.rows[0].invoices).toLocaleString(
      "vi-VN",
    );
    assert.ok(text.some((card) => card.includes(expected)));
    return { chart: "kpi", values: text };
  }
  const renderer = workbench.locator("[data-renderer]").first();
  const host = renderer.locator(".runtime-chart-surface");
  await host.locator("svg").first().waitFor();
  const type = await renderer.getAttribute("data-renderer");
  if (kind === "histogram" || kind === "waterfall") {
    assert.equal(type, "plotly");
    const native = await host.evaluate((element) => ({
      type: element._fullData?.[0]?.type,
      measure: element._fullData?.[0]?.measure,
      y: element._fullData?.[0]?.y,
      values: element.calcdata?.[0]
        ?.filter((bin) => "s" in bin)
        .map((bin) => bin.s),
    }));
    assert.equal(native.type, kind);
    if (kind === "histogram") {
      assert.equal(
        native.values.reduce((sum, n) => sum + n, 0),
        entry.result.rows.length,
      );
    } else {
      assert.equal(native.measure[0], "absolute");
      assert.equal(native.measure.at(-1), "total");
      const expected = [...entry.result.rows].sort(
        (a, b) => Number(a.stage_order) - Number(b.stage_order),
      );
      assert.deepEqual(
        native.measure,
        expected.map((row) => row.movement),
      );
      assert.deepEqual(
        native.y,
        expected.map((row) => Number(row.change)),
      );
    }
    return native;
  }

  assert.equal(type, "echarts");
  const actual = await host.evaluate(async (element) => {
    const url = performance
      .getEntriesByType("resource")
      .find(({ name }) => name.includes("/echarts_core.js?"))?.name;
    if (!url) throw new Error("Run QA with the Vite development server");
    const { getInstanceByDom } = await import(url);
    const option = getInstanceByDom(element).getOption();
    return {
      types: option.series.map(({ type }) => type),
      series: option.series.map((series) => ({
        name: series.name,
        data: series.data,
        radius: series.radius,
        area: Boolean(series.areaStyle),
        stack: series.stack,
        inverse: series.inverse,
      })),
      inverse: option.yAxis?.[0]?.inverse,
      calendar: option.calendar?.length,
      dataZoom: option.dataZoom?.length,
    };
  });
  assert.equal(actual.types[0], nativeTypes[kind]);
  assert.ok(
    actual.series.find(({ data }) => data.length > 0),
    "No native series data",
  );
  if (kind === "pie" || kind === "donut") {
    const radius = actual.series[0].radius;
    if (kind === "pie")
      assert.ok(
        typeof radius === "string" || Number.parseFloat(radius[0]) === 0,
      );
    else assert.ok(Array.isArray(radius) && Number.parseFloat(radius[0]) > 0);
  }
  if (kind === "area") {
    assert.equal(actual.series.length, 3);
    assert.ok(actual.series.every(({ area, stack }) => area && stack));
  }
  if (kind === "grouped-bar" || kind === "stacked-bar") {
    assert.ok(
      actual.series.every(
        ({ stack }) => Boolean(stack) === (kind === "stacked-bar"),
      ),
    );
  }
  if (kind === "combo" || kind === "pareto")
    assert.deepEqual(actual.types, ["bar", "line"]);
  if (kind === "pareto") assert.equal(actual.series[1].data.at(-1).value, 100);
  if (kind === "funnel") {
    const expected = [...entry.result.rows]
      .sort((a, b) => Number(a.stage_order) - Number(b.stage_order))
      .map((row) => Number(row.buyers));
    assert.deepEqual(
      actual.series[0].data.map(({ value }) => value),
      expected.map((count) => count / expected[0]),
    );
  }
  if (kind === "bump") {
    assert.equal(actual.inverse, true);
    const winning = actual.series[0].data.map(({ value }) => value);
    assert.ok(new Set(winning).size > 1, "Bump path demonstrates movement");
  }
  if (kind === "candlestick") {
    const candle = entry.result.rows[0];
    assert.deepEqual(actual.series[0].data[0].value, [
      Number(candle.open),
      Number(candle.close),
      Number(candle.low),
      Number(candle.high),
    ]);
    assert.equal(actual.types[1], "bar");
    assert.equal(actual.series[1].data[0].value, Number(candle.volume));
    assert.ok(actual.dataZoom > 0);
  }
  if (kind === "anomaly") {
    assert.equal(actual.types[1], "scatter");
    assert.equal(
      actual.series[1].data.length,
      entry.oracle.flaggedDays?.length ?? 2,
    );
  }
  if (kind === "calendar") {
    const source = entry.result.rows;
    const date = entry.chart.x;
    const metric = entry.chart.series[0].column;
    const expectedYears =
      Number(source.at(-1)[date].slice(0, 4)) -
      Number(source[0][date].slice(0, 4)) +
      1;
    assert.equal(actual.calendar, expectedYears);
    assert.equal(
      actual.series.flatMap(({ data }) => data).length,
      source.filter((row) => row[metric] !== null).length,
    );
  }
  if (entry.result) assertData(actual, entry);
  return { chart: type, series: actual.types };
}

async function inspectMultiseries(workbench, entry) {
  const host = workbench.locator(
    '.runtime-chart[data-renderer="echarts"] .runtime-chart-surface',
  );
  await host.locator("svg").first().waitFor();
  const readOptions = (element) => {
    const runtime = performance
      .getEntriesByType("resource")
      .find(({ name }) => name.includes("/echarts_core.js?")).name;
    return import(runtime).then(({ getInstanceByDom }) => {
      const option = getInstanceByDom(element).getOption();
      return {
        series: option.series.map(({ name, data, yAxisIndex }) => ({
          name,
          data,
          yAxisIndex,
        })),
        legend: option.legend[0],
        firstLegendLabel:
          option.legend[0].formatter?.(option.series[0].name) ??
          option.series[0].name,
        axes: option.yAxis.map(({ name }) => name),
        zoom: option.dataZoom?.length ?? 0,
      };
    });
  };
  const options = await host.evaluate(readOptions);
  assert.equal(options.series.length, entry.oracle.series);
  assert.equal(options.axes.length, entry.oracle.axes);
  assert.equal(
    new Set(options.series.map(({ yAxisIndex = 0 }) => yAxisIndex)).size,
    entry.oracle.axes,
  );
  const source = entry.result.rows;
  const { x, group, series } = entry.chart;
  const periods = [...new Set(source.map((row) => row[x]))];
  const timed = entry.kind === "line";
  if (entry.name === "annual-24") {
    const tickLabels = await host.locator("svg text").allTextContents();
    for (const period of periods)
      assert.equal(
        tickLabels.filter((text) => text === period.slice(0, 4)).length,
        1,
      );
  }
  for (const [index, observed] of options.series.entries()) {
    const measure = group ? series[0].column : series[index].column;
    const expected = periods.map((period) => {
      const row = source.find(
        (row) => row[x] === period && (!group || row[group] === observed.name),
      );
      const measurement = row ? Number(row[measure]) : null;
      return timed ? [Date.parse(period), measurement] : measurement;
    });
    assert.deepEqual(observed.data, expected);
  }
  if (entry.oracle.series > 4) {
    assert.equal(options.legend.type, "scroll");
    const firstSeries = options.series[0].name;
    const legendItem = host
      .locator("svg")
      .getByText(options.firstLegendLabel, { exact: true });
    await legendItem.first().click();
    const toggled = await host.evaluate(readOptions);
    assert.equal(toggled.legend.selected[firstSeries], false);
    await legendItem.first().click();
    const restored = await host.evaluate(readOptions);
    assert.equal(restored.legend.selected[firstSeries], true);
  }
  return {
    chart: "echarts",
    series: options.series.length,
    axes: options.axes,
    zoom: options.zoom,
  };
}

async function validateMobile(page, workbench) {
  await page.setViewportSize(mobile);
  await page.waitForFunction(() => {
    const sidebar = document.querySelector("aside.sidebar");
    return !sidebar || sidebar.getBoundingClientRect().right <= 1;
  });
  await workbench.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    mobile.width,
  );
  const rect = await workbench.boundingBox();
  assert.ok(rect.width > 0 && rect.width <= mobile.width);
  const native = workbench.locator(".runtime-chart-surface").first();
  if (await native.count()) {
    const bounds = await native.boundingBox();
    const calendarViewport = workbench.locator(
      ".advanced-chart-surface--calendar-year[role=region]",
    );
    if (await calendarViewport.count()) {
      const viewport = await calendarViewport.boundingBox();
      assert.ok(viewport.width > 0 && viewport.width <= rect.width);
      assert.ok(bounds.width >= 740 && bounds.width > viewport.width);
    } else {
      assert.ok(bounds.width > 0 && bounds.width <= rect.width);
    }
  }
}

async function chartDownload(page, workbench) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    workbench
      .getByRole("button", { name: /Tải biểu đồ SVG/ })
      .first()
      .click(),
  ]);
  assert.equal(file.suggestedFilename(), "chart.svg");
  const data = fs.readFileSync(await file.path(), "utf8");
  assert.match(data, /<svg[ >]/);
  assert.ok(data.length > 1000);
}

async function kpiDownload(page, workbench) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    workbench.getByRole("button", { name: "Tải ảnh chỉ số" }).click(),
  ]);
  assert.equal(file.suggestedFilename(), "kpis.png");
  const data = fs.readFileSync(await file.path());
  assert.equal(data.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.ok(data.readUInt32BE(16) > 100);
  assert.ok(data.readUInt32BE(20) > 100);
}

async function hoverMark(page, workbench, kind, expected) {
  const host = workbench.locator(".runtime-chart-surface").first();
  await host.scrollIntoViewIfNeeded();
  const before = await host.textContent();
  const positions = await host.evaluate(async (element, kind) => {
    const url = performance
      .getEntriesByType("resource")
      .find(({ name }) => name.includes("/echarts_core.js?"))?.name;
    const { getInstanceByDom } = await import(url);
    const chart = getInstanceByDom(element);
    const box = element.getBoundingClientRect();
    const option = chart.getOption();
    return option.series[0].data
      .map((point, index) => {
        const value = point.value ?? point;
        const [x, y] = chart.convertToPixel(
          { seriesIndex: 0 },
          kind === "pareto" ? [index, value / 2] : value.slice(0, 2),
        );
        return [box.left + x, box.top + y];
      })
      .filter(
        ([x, y]) =>
          y > 0 && y < window.innerHeight && x > 0 && x < window.innerWidth,
      );
  }, kind);
  for (const [x, y] of positions) {
    await page.mouse.move(x, y);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(resolve)),
    );
    const displayed = await host.evaluate(
      (element) =>
        element.querySelector(".chart-tooltip-card")?.innerText ??
        element.textContent ??
        "",
    );
    if (displayed !== before && expected.test(displayed)) return true;
  }
  return false;
}

async function verifyChartTooltip(page, workbench, kind) {
  if (kind === "number") {
    const kpi = workbench.locator(".bi-chart-kpi").first();
    await kpi.hover();
    const tooltip = kpi.getByRole("tooltip");
    await tooltip.waitFor();
    const text = await tooltip.innerText();
    await kpi.focus();
    await page.keyboard.press("Escape");
    await tooltip.waitFor({ state: "hidden" });
    await page.mouse.move(3, 3);
    await kpi.blur();
    await kpi.hover();
    await tooltip.waitFor();
    return text.trim();
  }
  const surface = workbench.locator(".runtime-chart-surface").first();
  await surface.scrollIntoViewIfNeeded();
  if (kind === "histogram" || kind === "waterfall") {
    const marks = surface.locator(
      ".trace.bars .point path, .trace.waterfall .point path, .waterfalllayer .point path",
    );
    for (const mark of await marks.all()) {
      const rect = await mark.boundingBox();
      if (!rect?.width || !rect.height) continue;
      await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
      const tip = surface.locator(".hoverlayer .hovertext").first();
      await tip.waitFor({ timeout: 550 }).catch(() => {});
      if (await tip.isVisible()) return (await tip.textContent()).trim();
    }
    assert.fail("Plotly hover returned no visible values for " + kind);
  }
  const marks = await surface.evaluate(async (element) => {
    const url = performance
      .getEntriesByType("resource")
      .find(({ name }) => name.includes("/echarts_core.js?")).name;
    const { getInstanceByDom } = await import(url);
    const instance = getInstanceByDom(element);
    const host = element.getBoundingClientRect();
    const positions = [];
    if (element && instance.getOption().xAxis?.[0]?.type === "time") {
      const grid = instance
        .getModel()
        .getComponent("grid")
        .coordinateSystem.getRect();
      const y = host.top + grid.y + grid.height / 2;
      for (const datum of instance.getOption().series[0].data.slice(0, 30)) {
        const coords = datum.value ?? datum;
        if (Array.isArray(coords)) {
          const [relative] = instance.convertToPixel(
            { seriesIndex: 0 },
            coords,
          );
          if (Number.isFinite(relative))
            positions.push([host.left + relative, y]);
        }
      }
    }
    for (const model of instance.getModel().getSeries()) {
      const data = model.getData();
      for (let index = 0; index < Math.min(data.count(), 36); index++) {
        const mark = data.getItemGraphicEl(index);
        if (!mark && model.subType === "line") {
          const [x, y] = data.getItemLayout(index) ?? [];
          const screenX = host.left + x;
          const screenY = host.top + y;
          if (
            screenX > 0 &&
            screenX < innerWidth &&
            screenY > 0 &&
            screenY < innerHeight
          )
            positions.push([screenX, screenY]);
        }
        if (!mark) continue;
        const variants = [mark];
        if (mark.isGroup)
          mark.traverse((child) => {
            if (child.shape) variants.push(child);
          });
        for (const graphic of variants.slice(0, 5)) {
          const shape = graphic.shape;
          const bounds = graphic.getBoundingRect().clone();
          const transform = graphic.getComputedTransform();
          if (transform) bounds.applyTransform(transform);
          let x = bounds.x + bounds.width / 2;
          let y = bounds.y + bounds.height / 2;
          if (graphic.type === "sector") {
            const angle = (shape.startAngle + shape.endAngle) / 2;
            const radius = (shape.r + shape.r0) / 2;
            x = shape.cx + radius * Math.cos(angle);
            y = shape.cy + radius * Math.sin(angle);
          } else if (
            Array.isArray(shape?.points) &&
            graphic.type === "polygon"
          ) {
            x =
              shape.points.reduce((sum, point) => sum + point[0], 0) /
              shape.points.length;
            y =
              shape.points.reduce((sum, point) => sum + point[1], 0) /
              shape.points.length;
          }
          if (
            x >= 0 &&
            x < host.width &&
            y >= 0 &&
            y < host.height &&
            x + host.left > 0 &&
            x + host.left < innerWidth &&
            y + host.top > 0 &&
            y + host.top < innerHeight
          )
            positions.push([host.left + x, host.top + y]);
        }
      }
    }
    return positions;
  });
  for (const [x, y] of marks) {
    if (x < 1 || y < 1 || x >= desktop.width || y >= desktop.height) continue;
    await page.mouse.move(x, y);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(resolve)),
    );
    const text = await surface.evaluate(async (element) => {
      const url = performance
        .getEntriesByType("resource")
        .find(({ name }) => name.includes("/echarts_core.js?")).name;
      const { getInstanceByDom } = await import(url);
      const instance = getInstanceByDom(element);
      const model = instance.getModel().getComponent("tooltip");
      const tooltip = instance.getViewOfComponentModel(model)?._tooltipContent;
      if (!tooltip?.isShow()) return "";
      return (
        tooltip.el?.querySelector?.(".chart-tooltip-card")?.innerText ||
        tooltip.el?.textContent ||
        tooltip.el?.style?.text ||
        ""
      );
    });
    if (text.trim()) return text.trim();
  }
  assert.fail("ECharts hover returned no visible values for " + kind);
}

async function readLineRendering(workbench) {
  return workbench
    .locator(".runtime-chart-surface")
    .evaluate(async (element) => {
      const dependency = performance
        .getEntriesByType("resource")
        .find(({ name }) => name.includes("/echarts_core.js?"))?.name;
      const { getInstanceByDom } = await import(dependency);
      const chart = getInstanceByDom(element);
      const option = chart.getOption();
      const paths = chart
        .getZr()
        .storage.getDisplayList()
        .filter((shape) => shape.type === "ec-polyline")
        .map((shape) => shape.style.opacity ?? 1)
        .sort();
      const grid = chart
        .getModel()
        .getComponent("grid")
        .coordinateSystem.getRect();
      return {
        axes: option.yAxis.map(({ name, interval }) => ({ name, interval })),
        observed: option.series[0].data,
        visibleSeries: option.series.length,
        paths,
        plotWidth: grid.width,
        hostWidth: element.clientWidth,
      };
    });
}

async function checkResponsiveUnits(workbench) {
  const picker = workbench.getByLabel("Đơn vị trên biểu đồ");
  const initial = await readLineRendering(workbench);
  assert.deepEqual(
    initial.axes.map(({ name }) => name),
    ["°C"],
  );
  assert.equal(initial.visibleSeries, 8);
  assert.ok(initial.plotWidth / initial.hostWidth >= 0.75);
  for (const unit of ["L/min", "bar"]) {
    await picker.selectOption(unit);
    const view = await readLineRendering(workbench);
    assert.deepEqual(
      view.axes.map(({ name }) => name),
      [unit],
    );
    assert.equal(view.visibleSeries, 8);
  }
  await picker.selectOption("");
  const expanded = await readLineRendering(workbench);
  assert.deepEqual(
    expanded.axes.map(({ name }) => name),
    ["°C", "L/min", "bar"],
  );
  assert.equal(expanded.visibleSeries, 24);
  await picker.selectOption("°C");
  await workbench.getByText("Ẩn hoặc hiện chuỗi", { exact: true }).click();
  const first = workbench
    .locator(".runtime-series-list")
    .getByRole("checkbox")
    .first();
  const before = await readLineRendering(workbench);
  await first.uncheck();
  assert.equal(await first.isChecked(), false);
  assert.equal(
    (await readLineRendering(workbench)).paths.length,
    before.paths.length - 1,
  );
  await picker.selectOption("L/min");
  await picker.selectOption("°C");
  assert.equal(await first.isChecked(), false);
  await first.check();
  return {
    mobileAxes: initial.axes.length,
    mobilePlotRatio: initial.plotWidth / initial.hostWidth,
  };
}

async function readHeatmap(workbench, cellIndex) {
  const surface = workbench.locator(".heatmap-chart .runtime-chart-surface");
  return surface.evaluate(async (element, target) => {
    const script = performance
      .getEntriesByType("resource")
      .find(({ name }) => name.includes("/echarts_core.js?"))?.name;
    const { getInstanceByDom } = await import(script);
    const chart = getInstanceByDom(element);
    const option = chart.getOption();
    const { min, max } = option.visualMap[1];
    const cell = option.series[1].data[target];
    let hit;
    if (cell) {
      const [x, y] = chart.convertToPixel(
        { seriesIndex: 1 },
        cell.value.slice(0, 2),
      );
      const rect = element.getBoundingClientRect();
      hit = { x: rect.left + x, y: rect.top + y, value: cell.value[2] };
    }
    return { columns: option.xAxis[0].data, min, max, hit };
  }, cellIndex);
}

async function checkHeatmapDesktop(page, workbench, suite, entry) {
  const surface = workbench.locator(".heatmap-chart .runtime-chart-surface");
  await surface.scrollIntoViewIfNeeded();
  const { hit } = await readHeatmap(workbench, 1);
  assert.ok(hit);
  await page.mouse.move(hit.x, hit.y);
  const tip = surface.locator(".chart-tooltip-row dd").first();
  await tip.waitFor();
  await page.mouse.click(hit.x, hit.y);
  const value = workbench.locator(".heatmap-inspector output strong");
  const selected = (await value.textContent()).replaceAll(",", ".");
  assert.equal(Number(selected), hit.value, "Click opens the observed cell");
  if (suite === "fixtures") {
    const [row, column] = await workbench
      .locator(".heatmap-inspector select")
      .all();
    await row.selectOption({ label: "T3" });
    await column.selectOption({ label: "01" });
    assert.equal(await value.textContent(), "0");
    await column.selectOption({ label: "03" });
    assert.equal(await value.textContent(), "Không có bản ghi");
    const explicitNull = entry.result.rows.some(
      ({ period, category, revenue }) =>
        period === "01" && category === "T4" && revenue === null,
    );
    if (explicitNull) {
      await row.selectOption({ label: "T4" });
      await column.selectOption({ label: "01" });
      assert.equal(await value.textContent(), "Bản ghi có giá trị NULL");
    }
  }
  return { heatmapCellSelection: true };
}

async function checkHeatmapMobile(workbench) {
  const first = await readHeatmap(workbench);
  assert.ok(first.columns.length < 12);
  await workbench.getByRole("button", { name: "Cột sau" }).click();
  const next = await readHeatmap(workbench);
  assert.notDeepEqual(next.columns, first.columns);
  assert.equal(next.min, first.min, "Color scale minimum is global");
  assert.equal(next.max, first.max, "Color scale maximum is global");
  await workbench.getByRole("button", { name: "Cột trước" }).click();
  return {
    heatmapVisibleColumnsAt390: first.columns.length,
    heatmapColorScaleStable: true,
  };
}

async function verifyWeatherCalendar(workbench, directory, ledger) {
  const filter = workbench.getByLabel("Khoảng lịch hiển thị");
  const read = () =>
    workbench.locator(".runtime-chart-surface").evaluate(async (element) => {
      const url = performance
        .getEntriesByType("resource")
        .find(({ name }) => name.includes("/echarts_core.js?"))?.name;
      const { getInstanceByDom } = await import(url);
      const option = getInstanceByDom(element).getOption();
      const values = option.series
        .filter(({ type }) => type === "heatmap")
        .flatMap(({ data }) => data.map((point) => point.value ?? point));
      return {
        days: values,
        scale: option.visualMap.map(({ min, max }) => [min, max]),
      };
    });
  const full = await read();
  assert.equal(full.days.length, ledger.result.rows.length);
  await filter.selectOption("month");
  await workbench.getByLabel("Ngày trong kỳ").fill("2012-02-29");
  const feb = await read();
  assert.equal(feb.days.length, 29);
  assert.deepEqual(feb.days.at(-1), ["2012-02-29", 1.1]);
  assert.deepEqual(feb.scale, full.scale);
  await workbench.screenshot({
    path: path.join(directory, "seattle-february.png"),
  });
  await filter.selectOption("week");
  const week = await read();
  assert.equal(week.days.length, 7);
  assert.ok(
    week.days.some(
      ([date, reading]) => date === "2012-02-29" && reading === 1.1,
    ),
  );
  assert.deepEqual(week.scale, full.scale);
  await workbench.screenshot({
    path: path.join(directory, "seattle-leap-week.png"),
  });
  await filter.selectOption("year");
  const year = await read();
  assert.equal(year.days.length, 366);
  return { calendarWeek: 7, leapMonth: 29, leapYear: 366, scaleStable: true };
}

async function main() {
  const token = await accessToken();
  const report = await recordedReport(token);
  const live = report.sections.find((section) => section.kind === "BREAKDOWN")
    .queries[0];
  fs.mkdirSync(path.resolve(output, "fixtures"), { recursive: true });
  if (catalog.weather)
    fs.mkdirSync(path.resolve(output, "weather"), { recursive: true });
  if (catalog.multiseries) {
    fs.mkdirSync(path.resolve(output, "multiseries"), { recursive: true });
  }

  const browser = await chromium.launch({
    channel: process.env.CHART_QA_CHROME || "chrome",
    headless: true,
  });
  try {
    const page = await browser.newPage({
      viewport: desktop,
      locale: "vi-VN",
      acceptDownloads: true,
    });
    const faults = [];
    const failures = [];
    const outcomes = [];
    page.setDefaultTimeout(20000);
    page.on("pageerror", (error) => faults.push(error.message));
    await signIn(page, "/query/" + live.queryId + "/visualization");
    const pareto = await chooseChart(page, "pareto");
    const checks = await inspectRenderer(pareto, { kind: "pareto" });
    assert.deepEqual(checks.series, ["bar", "line"]);
    await pareto.screenshot({
      path: path.join(output, "pareto-live-sql-server.png"),
    });
    const hover = await hoverMark(page, pareto, "pareto", /Lũy kế\s+\d/);
    assert.ok(hover, "Pareto pointer tooltip");
    await pareto.screenshot({ path: path.join(output, "hover-pareto.png") });

    await seedSnapshots(page, live);
    for (const [suite, entries] of Object.entries(catalog)) {
      for (const [index, entry] of entries.entries()) {
        const { kind } = entry;
        const name = entry.name ?? kind;
        if (
          process.env.CHART_QA_FILTER &&
          !new RegExp(process.env.CHART_QA_FILTER).test(name)
        )
          continue;
        try {
          await page.setViewportSize(desktop);
          await page.goto(
            base + "/query/qa-chart-" + suite + "-" + name + "/visualization",
          );
          const workbench = await chooseChart(page, kind, suite === "rejects");
          if (suite === "rejects") {
            assert.equal(
              await workbench.locator("[data-renderer], .bi-chart-kpi").count(),
              0,
            );
            const diagnostic = await workbench
              .getByRole("status")
              .first()
              .textContent();
            assert.ok(diagnostic?.trim());
            outcomes.push({ suite, kind, name, rejected: true, diagnostic });
            console.log(suite, name, "PASS");
            continue;
          }
          const audit =
            suite === "multiseries"
              ? await inspectMultiseries(workbench, entry)
              : await inspectRenderer(workbench, entry);
          if (suite === "sql") {
            audit.pointerTooltip = await verifyChartTooltip(
              page,
              workbench,
              kind,
            );
            assert.match(
              audit.pointerTooltip,
              /\d/,
              "Tooltip shows a data value",
            );
            if (
              ["number", "histogram", "waterfall", "candlestick"].includes(kind)
            ) {
              const directory = path.join(output, "tooltips");
              fs.mkdirSync(directory, { recursive: true });
              const bounds = await workbench.boundingBox();
              const left = Math.max(0, bounds.x);
              const top = Math.max(0, bounds.y);
              await page.screenshot({
                path: path.join(directory, kind + ".png"),
                clip: {
                  x: left,
                  y: top,
                  width:
                    Math.min(desktop.width, bounds.x + bounds.width) - left,
                  height:
                    Math.min(desktop.height, bounds.y + bounds.height) - top,
                },
              });
            }
            await page.mouse.move(3, 3);
            await workbench.evaluate(
              () => new Promise((resolve) => requestAnimationFrame(resolve)),
            );
          }
          if (suite === "fixtures" && kind === "line") {
            const rendering = await readLineRendering(workbench);
            assert.equal(rendering.observed[2][1], null);
            assert.equal(rendering.axes[0].interval, 25);
            await workbench
              .getByText("Đường ngắt tại mốc thiếu dữ liệu.")
              .waitFor();
          }
          const prefix = String(index + 1).padStart(2, "0");
          const directory = path.resolve(output, suite === "sql" ? "" : suite);
          const filename = path.join(directory, prefix + "-" + name + ".png");
          if (suite === "weather" && kind === "box") {
            await workbench
              .getByRole("checkbox", { name: "Hiện từng quan sát" })
              .check();
          }
          await workbench.screenshot({
            path: filename,
            animations: "disabled",
          });
          if (suite === "weather" && kind === "calendar")
            Object.assign(
              audit,
              await verifyWeatherCalendar(workbench, directory, entry),
            );
          if (kind === "heatmap") {
            Object.assign(
              audit,
              await checkHeatmapDesktop(page, workbench, suite, entry),
            );
          }
          if (suite === "sql") {
            if (kind === "histogram" || kind === "column")
              await chartDownload(page, workbench);
            if (kind === "number") await kpiDownload(page, workbench);
            if (kind === "bubble") {
              const hovered = await hoverMark(
                page,
                workbench,
                kind,
                /Thời lượng/,
              );
              assert.ok(hovered, "Bubble pointer tooltip");
              await workbench.screenshot({
                path: path.join(output, "hover-bubble.png"),
              });
            }
          }
          if (suite === "multiseries" && name === "annual-24") {
            await page.mouse.move(3, 3);
            const idle = await readLineRendering(workbench);
            assert.equal(idle.paths.length, 24);
            const moved = await hoverMark(
              page,
              workbench,
              "multiseries",
              /USD/,
            );
            assert.ok(moved, "Pointer tooltip for dense chart");
            const active = await readLineRendering(workbench);
            assert.deepEqual(
              active.paths,
              idle.paths,
              "Axis hover preserves the opacity of all lines",
            );
            audit.hoverPreservesAllSeries = true;
            await workbench.screenshot({
              path: path.join(directory, "hover-annual-24.png"),
            });
            await page.mouse.move(5, 5);
          }
          if (suite === "multiseries" && name === "annual-top-seven") {
            await verifyChartTooltip(page, workbench, kind);
            const chart = workbench.locator(".runtime-chart-surface").first();
            const panel = chart.locator(".chart-tooltip-card");
            assert.equal(await panel.locator(".chart-tooltip-row").count(), 7);
            assert.equal(
              await panel
                .locator("dd")
                .first()
                .evaluate((cell) => getComputedStyle(cell).textAlign),
              "end",
            );
            const clip = await panel.boundingBox();
            await page.screenshot({
              path: path.join(directory, "light-seven-series.png"),
              clip,
            });
            await page.mouse.move(3, 3);
          }
          await validateMobile(page, workbench);
          if (suite === "sql" && kind === "number") {
            const items = workbench.locator(".bi-chart-kpi");
            assert.equal(await items.count(), entry.chart.series.length);
            const width = await items.first().evaluate((item) => {
              const style = getComputedStyle(item);
              return {
                top: style.borderTopWidth,
                background: style.backgroundColor,
                outline: style.borderRadius,
              };
            });
            assert.equal(width.top, "0px");
            assert.equal(width.background, "rgba(0, 0, 0, 0)");
            assert.equal(width.outline, "0px");
            await workbench.locator(".bi-kpi-grid").screenshot({
              path: path.join(output, "kpi-mobile.png"),
            });
          }
          if (suite === "multiseries" && name === "annual-24") {
            await hoverMark(page, workbench, "multiseries", /USD/);
            const chart = workbench.locator(".runtime-chart-surface").first();
            const panel = chart.locator(".chart-tooltip-card");
            await panel.waitFor();
            const layout = await panel.evaluate((card) => {
              const shell = card
                .closest(".runtime-chart-surface")
                .getBoundingClientRect();
              const box = card.getBoundingClientRect();
              const rows = card.querySelector(".chart-tooltip-rows");
              return {
                inBounds:
                  box.left >= shell.left - 1 && box.right <= shell.right + 1,
                scrolls: rows.scrollHeight > rows.clientHeight,
                items: rows.childElementCount,
              };
            });
            assert.ok(layout.inBounds && layout.scrolls && layout.items > 8);
            const clip = await panel.boundingBox();
            await page.screenshot({
              path: path.join(directory, "light-dense-mobile.png"),
              clip,
            });
            audit.lightTooltipMobile = layout;
            await page.mouse.move(3, 3);
          }
          if (suite === "sql" && kind === "heatmap") {
            Object.assign(audit, await checkHeatmapMobile(workbench));
            await workbench.locator(".heatmap-chart").screenshot({
              path: path.join(output, "heatmap-mobile.png"),
            });
          }
          if (suite === "multiseries" && name === "telemetry-24") {
            Object.assign(audit, await checkResponsiveUnits(workbench));
            await workbench.locator(".bi-chart-figure").screenshot({
              path: path.join(directory, "telemetry-mobile.png"),
            });
          }
          if (suite === "sql" && kind === "calendar") {
            const figure = workbench.locator(".advanced-chart");
            const mode = figure.getByLabel("Khoảng lịch hiển thị");
            assert.equal(await mode.inputValue(), "month");
            await figure.evaluate((element) =>
              element.scrollIntoView({ block: "center" }),
            );
            await figure.screenshot({
              path: path.join(output, "calendar-mobile.png"),
            });
            await mode.selectOption("year");
            const annual = figure.getByRole("region", {
              name: await figure
                .locator(".runtime-chart-surface")
                .getAttribute("aria-label"),
            });
            await annual.waitFor();
            const dimensions = await annual.evaluate((region) => {
              region.scrollLeft = region.scrollWidth;
              return {
                viewport: region.clientWidth,
                plot: region.querySelector(".runtime-chart-surface")
                  .clientWidth,
                offset: region.scrollLeft,
                page: document.documentElement.scrollWidth,
              };
            });
            assert.ok(
              dimensions.plot >= 740 && dimensions.viewport < mobile.width,
            );
            assert.ok(
              dimensions.offset > 0,
              "Annual calendar can be scrolled locally",
            );
            assert.equal(dimensions.page, mobile.width);
            audit.mobileYearScroll = true;
          }
          outcomes.push({
            suite,
            kind,
            name,
            rows: entry.result.rows.length,
            ...audit,
            mobile: true,
          });
          console.log(suite, name, entry.result.rows.length, "PASS");
        } catch (error) {
          failures.push({
            suite,
            kind,
            name,
            error: error.message.split("\n")[0],
          });
          console.error(failures.at(-1), error.message);
        }
      }
    }
    fs.writeFileSync(
      path.join(output, "qa-run.json"),
      JSON.stringify({ outcomes, failures, faults, hover }, null, 2),
    );
    assert.deepEqual(faults, []);
    assert.deepEqual(failures, []);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
