import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import * as fixture from "../test/fixtures";
import { readyDataset, renderApp } from "../test/render";
import { server } from "../test/server";

describe("query admission", () => {
  it("keeps the question and resubmits it after a busy response", async () => {
    const bodies: unknown[] = [];
    server.use(
      http.post("*/api/v1/query", async ({ request }) => {
        bodies.push(await request.json());
        return bodies.length === 1
          ? HttpResponse.json(
              {
                error: {
                  code: "QUERY_BUSY",
                  message: "Too many concurrent queries",
                  correlationId: "s6-busy",
                  retryable: true,
                  details: {},
                },
              },
              { status: 429 },
            )
          : HttpResponse.json(fixture.query, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp("/query");
    await readyDataset();
    const input = await screen.findByRole("textbox", {
      name: "Câu hỏi phân tích",
    });
    await user.type(input, "Đếm số lượng album");
    const send = screen.getByRole("button", { name: "Gửi" });
    await waitFor(() => expect(send).toBeEnabled());
    await user.click(send);
    const retry = await screen.findByRole("button", {
      name: "Thử lại truy vấn",
    });
    expect(input).toHaveValue("Đếm số lượng album");
    await user.click(retry);
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toEqual(bodies[0]);
  });

  it("aborts the browser request, restores focus and preserves the draft", async () => {
    let signal: AbortSignal | undefined;
    server.use(
      http.post("*/api/v1/query", async ({ request }) => {
        signal = request.signal;
        await delay(400);
        return HttpResponse.json(fixture.query, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp("/query");
    await readyDataset();
    const input = await screen.findByRole("textbox", {
      name: "Câu hỏi phân tích",
    });
    await user.type(input, "How many albums?");
    const send = screen.getByRole("button", { name: "Gửi" });
    await waitFor(() => expect(send).toBeEnabled());
    await user.click(send);
    await waitFor(() => expect(signal).toBeDefined());
    expect(screen.getByText(/Thời gian chờ/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Dừng chờ" }));
    await waitFor(() => expect(signal?.aborted).toBe(true));
    expect(await screen.findByText(/Đã hủy chờ phản hồi/)).toBeVisible();
    expect(input).toHaveValue("How many albums?");
    await waitFor(() => expect(input).toHaveFocus());
    expect(send).toBeEnabled();
  });
});
