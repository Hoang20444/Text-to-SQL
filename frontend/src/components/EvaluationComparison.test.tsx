import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { evalRun, page } from "../test/fixtures";
import { renderApp } from "../test/render";
import { server } from "../test/server";

describe("evaluation comparison", () => {
  it("compares two persisted runs and signals a changed schema", async () => {
    const current = {
      ...evalRun,
      status: "SUCCESS",
      suiteId: "regression-suite",
      schemaVersion: "2",
    };
    const reference = {
      ...current,
      runId: "eval-reference",
      model: "reference-model-4b",
      schemaVersion: "1",
      metrics: { ...current.metrics, completedCases: 1 },
    };
    server.use(
      http.get("*/api/v1/evaluation/runs", () =>
        HttpResponse.json(page([current, reference])),
      ),
      http.get("*/api/v1/evaluation/runs/:id", ({ params }) =>
        HttpResponse.json(params.id === reference.runId ? reference : current),
      ),
    );
    renderApp(`/evaluation?runId=${current.runId}`);
    const heading = await screen.findByRole("heading", {
      name: "So sánh lần đánh giá",
    });
    const panel = within(heading.closest("section")!);
    const user = userEvent.setup();
    await user.click(
      panel.getByRole("button", { name: "Chọn lần đánh giá tham chiếu" }),
    );
    await user.click(
      await panel.findByRole("option", { name: /reference-model-4b/ }),
    );
    expect(
      await panel.findByText(
        /Phiên bản bộ câu hỏi, schema hoặc định nghĩa khác nhau/,
      ),
    ).toBeVisible();
    expect(
      panel.getByRole("columnheader", { name: "Lần tham chiếu" }),
    ).toBeVisible();
  });
});
