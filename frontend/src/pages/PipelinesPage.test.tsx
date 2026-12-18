import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import type { Pipeline, PipelineRun } from "../api/pipelineSchema";
import * as fixture from "../test/fixtures";
import { renderApp } from "../test/render";
import { server } from "../test/server";

const start = "2026-12-02T03:20:00Z";
const finish = "2026-12-02T03:20:02Z";
const transform = {
  columns: [{ name: "sale_id", expression: "sale_id" }],
  filter: "",
  groupBy: [],
};
const pipeline: Pipeline = {
  pipelineId: "pipe-sales",
  name: "Revenue pipeline",
  sourceWarehouseId: fixture.warehouses[0].warehouseId,
  sourceDatasetId: fixture.datasets[0].datasetId,
  sourceTable: { name: fixture.table.name, schema: fixture.table.schema },
  targetWarehouseId: fixture.warehouses[0].warehouseId,
  targetSchema: "nla_output",
  targetTable: "revenue",
  datasetName: "Revenue mart",
  stages: { staging: transform, warehouse: transform, mart: transform },
  maxRows: 1000,
  maxBytes: 1048576,
  timeoutSeconds: 30,
  status: "ACTIVE",
};
const completed: PipelineRun = {
  runId: "transform-001",
  pipelineId: pipeline.pipelineId,
  datasetId: null,
  status: "SUCCESS",
  startedAt: start,
  completedAt: finish,
  stages: ["RAW", "STAGING", "WAREHOUSE", "MART"].map((name, index) => ({
    name,
    status: "SUCCESS",
    rowsWritten: [5, 4, 4, 2][index],
    startedAt: start,
    completedAt: finish,
  })),
  createdTables: [{ name: "revenue_mart", schema: "nla_output" }],
  error: null,
  partialFailure: false,
};

describe("Sprint 6 pipeline workbench", () => {
  it("starts the saved pipeline and displays the four persisted stage results", async () => {
    let requested: unknown;
    server.use(
      http.get("*/api/v1/pipelines", () =>
        HttpResponse.json(fixture.page([pipeline])),
      ),
      http.get("*/api/v1/pipelines/runs", () =>
        HttpResponse.json(fixture.page([])),
      ),
      http.get("*/api/v1/pipelines/runs/:id", () =>
        HttpResponse.json(completed),
      ),
      http.post("*/api/v1/pipelines/:id/run", async ({ request }) => {
        requested = await request.json();
        return HttpResponse.json(completed, { status: 202 });
      }),
    );
    const user = userEvent.setup();
    renderApp("/pipelines");
    await user.click(await screen.findByRole("button", { name: /^Chạy$/ }));
    const mart = (
      await screen.findByRole("heading", { name: "Mart · Báo cáo" })
    ).closest("article");
    expect(mart).toBeTruthy();
    expect(within(mart!).getByText("2 dòng")).toBeVisible();
    expect(within(mart!).getByText(/Bắt đầu:/)).toBeVisible();
    expect(within(mart!).getByText(/Kết thúc:/)).toBeVisible();
    expect(requested).toEqual({
      idempotencyKey: expect.stringMatching(/^[a-f0-9-]{36}$/),
    });
  });

  it("allows an analyst to view pipeline history without administrator controls", async () => {
    server.use(
      http.get("*/api/v1/pipelines", () =>
        HttpResponse.json(fixture.page([pipeline])),
      ),
      http.get("*/api/v1/pipelines/runs", () =>
        HttpResponse.json(fixture.page([completed])),
      ),
    );
    renderApp("/pipelines", ["ANALYST"]);
    await screen.findByText(completed.runId);
    expect(
      screen.queryByRole("button", { name: "Tạo pipeline" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Chạy$/ }),
    ).not.toBeInTheDocument();
  });
});
