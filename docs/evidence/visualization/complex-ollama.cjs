const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const out = process.argv[2];
const user = process.env.CHART_QA_USERNAME || "admin";
const password = process.env.CHART_QA_PASSWORD;
const prior = process.argv[3] && JSON.parse(fs.readFileSync(process.argv[3]));
if (!out || !password)
  throw new Error("Supply output path and CHART_QA_PASSWORD");
const tests = [
  {
    chart: "pareto",
    aliases: ["genre", "revenue"],
    question:
      "Vẽ Pareto doanh số theo thể loại nhạc Chinook. Nối invoice_line với track qua track_id và genre qua genre_id. Với mỗi thể loại có giao dịch, trả genre (tên thể loại) và revenue (tổng unit_price * quantity), sắp theo revenue giảm dần. Lấy toàn bộ nhóm, không giới hạn.",
    sql: "SELECT g.name AS genre, SUM(l.unit_price*l.quantity) AS revenue FROM invoice_line l JOIN track t ON t.track_id=l.track_id JOIN genre g ON g.genre_id=t.genre_id GROUP BY g.name ORDER BY revenue DESC",
  },
  {
    chart: "combo",
    aliases: ["period", "revenue", "running_revenue"],
    question:
      "Chinook: từ bảng invoice, lấy doanh số hóa đơn từng tháng năm 2025 và doanh số lũy kế từ đầu năm. Dùng hai bước: nhóm SUM(total) theo ngày đầu tháng trước, rồi SUM của doanh số tháng OVER theo thứ tự tháng. Trả period kiểu date, revenue và running_revenue. Vẽ cột kết hợp đường, cột revenue và đường running_revenue.",
    sql: "WITH totals AS (SELECT date_trunc('month',invoice_date)::date AS period,SUM(total) AS revenue FROM invoice WHERE invoice_date>=DATE '2025-01-01' AND invoice_date<DATE '2026-01-01' GROUP BY 1) SELECT period,revenue,SUM(revenue) OVER (ORDER BY period) AS running_revenue FROM totals ORDER BY period",
  },
  {
    chart: "stacked-bar",
    aliases: ["period", "country", "revenue"],
    question:
      "Trong Chinook, nối invoice và customer theo customer_id. Với khách hàng trong 'USA', 'Canada', 'France', tính tổng invoice.total theo năm hóa đơn và quốc gia của khách hàng. Trả period (năm dạng số), country (customer.country) và revenue. Giữ tất cả cặp năm/quốc gia có giao dịch. Vẽ biểu đồ cột chồng với country là nhóm.",
    sql: "SELECT EXTRACT(YEAR FROM i.invoice_date)::int AS period,c.country,SUM(i.total) AS revenue FROM invoice i JOIN customer c ON c.customer_id=i.customer_id WHERE c.country IN ('USA','Canada','France') GROUP BY 1,2",
  },
  {
    chart: "bubble",
    aliases: ["genre", "avg_ms", "avg_bytes", "track_count"],
    question:
      "Thống kê từng thể loại nhạc trong Chinook từ track nối genre theo genre_id. Mỗi thể loại có bài chứa dung lượng: tính AVG(milliseconds) và AVG(bytes) trên các bài có bytes, kèm COUNT(*) trên cùng tập. Trả genre, avg_ms, avg_bytes, track_count. Vẽ biểu đồ bong bóng: avg_ms trục X, avg_bytes trục Y, độ lớn theo track_count, nhãn genre.",
    sql: "SELECT g.name AS genre, AVG(t.milliseconds) AS avg_ms, AVG(t.bytes) AS avg_bytes, COUNT(*) AS track_count FROM track t JOIN genre g ON g.genre_id=t.genre_id WHERE t.bytes IS NOT NULL GROUP BY g.name",
  },
  {
    chart: "funnel",
    aliases: ["stage", "stage_order", "customers"],
    question:
      "Dựng phễu mua lại Chinook từ invoice. Đếm số hóa đơn riêng cho mỗi customer_id, rồi đếm số khách đã đạt ít nhất 2, 5, 7, 8 hóa đơn. Cùng một nhóm khách, theo đúng thứ tự ngưỡng tăng dần. Mỗi dòng là một ngưỡng: stage là nhãn, stage_order là số ngưỡng, customers là số khách. Trả đủ 4 bước kể cả số 0.",
    sql: "WITH counts AS(SELECT customer_id,COUNT(*) AS orders FROM invoice GROUP BY customer_id) SELECT v.stage_order, COUNT(c.orders) AS customers FROM (VALUES(2),(5),(7),(8)) v(stage_order) LEFT JOIN counts c ON c.orders>=v.stage_order GROUP BY 1",
  },
  {
    chart: "bump",
    aliases: ["period", "country", "revenue"],
    question:
      "Chinook: sóng thay đổi thứ hạng của 'USA', 'Canada', 'France' theo doanh số từng năm. Trả tất cả tổng invoice.total theo từng năm và billing_country của ba quốc gia đó. Trả period là kiểu date (ngày 01/01 của năm tính theo invoice_date), country và revenue. Dùng bump chart, mỗi năm xếp hạng ba nước theo doanh số.",
    sql: "SELECT date_trunc('year',invoice_date)::date AS period,billing_country AS country,SUM(total) AS revenue FROM invoice WHERE billing_country IN ('USA','Canada','France') GROUP BY 1,2",
  },
];
const api = process.env.CHART_QA_JAVA || "http://127.0.0.1:18088";
const issuer =
  process.env.CHART_QA_ISSUER || "http://127.0.0.1:8180/realms/nla";
const pgContainer =
  process.env.CHART_QA_POSTGRES || "hoang-s56-qa-data-postgres-1";
const columnAliases = {
  funnel: ["stage_order", "customers"],
};
const normalize = (rows, columns) =>
  rows
    .map((row) =>
      columns.map((column) => {
        const value = row[column];
        if (value == null) return null;
        if (column === "period" && /^\d{4}-\d{2}-\d{2}/.test(value))
          return String(value).slice(0, 10);
        if (
          [
            "revenue",
            "running_revenue",
            "avg_ms",
            "avg_bytes",
            "track_count",
            "stage_order",
            "customers",
          ].includes(column)
        )
          return Math.round(Number(value) * 1000) / 1000;
        return String(value);
      }),
    )
    .map((row) => JSON.stringify(row))
    .sort();

async function login() {
  const response = await fetch(issuer + "/protocol/openid-connect/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "password",
      client_id: "nla-local-cli",
      username: user,
      password,
    }),
  });
  if (!response.ok) throw new Error("OIDC " + response.status);
  return {
    Authorization: "Bearer " + (await response.json()).access_token,
    "Content-Type": "application/json",
  };
}
(async () => {
  const headers = await login();
  const profiles = await (
    await fetch(api + "/api/v1/settings/model-providers", { headers })
  ).json();
  const profile = (profiles.items || profiles.providers || profiles).find(
    (p) =>
      p.kind === "OLLAMA" &&
      p.model === "qwen3:4b" &&
      p.enabled &&
      p.configured,
  );
  if (!profile) throw new Error("Missing enabled qwen3:4b Ollama profile");
  const outcomes = [];
  for (const test of tests) {
    const expected = JSON.parse(
      execFileSync(
        "docker",
        [
          "exec",
          pgContainer,
          "sh",
          "-c",
          'exec psql -XqAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d nla_chinook -c "$1"',
          "psql",
          `BEGIN READ ONLY; SELECT COALESCE(json_agg(q),'[]'::json) FROM (${test.sql}) q; ROLLBACK;`,
        ],
        { encoding: "utf8" },
      ).trim(),
    );
    let run = prior?.find((item) => item.chart === test.chart);
    if (prior && !run) throw Error("Missing prior case " + test.chart);
    if (!run) {
      const response = await fetch(api + "/api/v1/query", {
        method: "POST",
        headers,
        body: JSON.stringify({
          warehouseId: "wh-chinook-pg",
          datasetId: "ds-chinook-pg",
          mode: "API",
          providerId: profile.providerId,
          question: test.question,
        }),
      });
      const data = await response.json();
      run = {
        status: data.status,
        http: response.status,
        error: data.error?.code,
        queryId: data.queryId,
        model: data.model,
        chartHint: data.chart?.type,
        latencyMs: data.latencyMs,
        generatedSql: data.generatedSql,
      };
    }
    const rows = [];
    let columns = [];
    let columnTypes = {};
    let complete = false;
    let truncated;
    let rowCount;
    if (run.status === "SUCCESS") {
      for (let page = 1; page <= 10; page++) {
        const result = await fetch(
          api +
            "/api/v1/query/" +
            encodeURIComponent(run.queryId) +
            "/result?page=" +
            page +
            "&pageSize=100",
          { headers },
        );
        if (!result.ok)
          throw Error("Result page " + page + ": " + result.status);
        const snapshot = await result.json();
        columns = snapshot.columns.map((column) => column.name);
        columnTypes = Object.fromEntries(
          snapshot.columns.map(({ name, dataType }) => [name, dataType]),
        );
        truncated = snapshot.truncated;
        rowCount = snapshot.returnedRowCount;
        rows.push(...snapshot.rows);
        if (rows.length >= rowCount) break;
      }
      complete = !truncated && rows.length === rowCount;
    }
    const aliases = test.aliases;
    const aliasesExact =
      aliases.length === columns.length &&
      aliases.every((alias) => columns.includes(alias));
    const acceptedNumbers = new Set(["INTEGER", "BIGINT", "DECIMAL", "FLOAT"]);
    const periodType =
      test.chart === "combo" || test.chart === "bump"
        ? columnTypes.period === "DATE"
        : test.chart !== "stacked-bar" ||
          acceptedNumbers.has(columnTypes.period);
    const stageLabels = rows.map((row) => String(row.stage ?? "").trim());
    const labelsValid =
      test.chart !== "funnel" ||
      (stageLabels.every(Boolean) && new Set(stageLabels).size === rows.length);
    const valuesColumns = columnAliases[test.chart] ?? aliases;
    const exact =
      complete &&
      aliasesExact &&
      periodType &&
      labelsValid &&
      JSON.stringify(normalize(rows, valuesColumns)) ===
        JSON.stringify(normalize(expected, valuesColumns));
    const item = {
      ...run,
      chart: test.chart,
      question: test.question,
      expectedSql: test.sql,
      expectedRows: expected.length,
      oracle: exact ? expected : undefined,
      columns,
      columnTypes,
      rows: rowCount,
      complete,
      aliasesExact,
      exact,
    };
    outcomes.push(item);
    fs.writeFileSync(out, JSON.stringify(outcomes, null, 2) + "\n");
    console.log(JSON.stringify(item));
  }
  if (outcomes.some((item) => !item.exact)) process.exitCode = 1;
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
