import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { useChartDatumTooltip } from "./ChartDatumTooltip";

function Plot() {
  const inspected = useChartDatumTooltip((key) =>
    key === "day-01"
      ? { heading: "January 1", fields: [["Revenue", "18.3500 USD"]] }
      : undefined,
  );
  return (
    <div {...inspected.handlers}>
      <button data-chart-datum="day-01">January observation</button>
      <button>Other action</button>
      {inspected.tooltip}
    </div>
  );
}

it("shows exact data on hover and keyboard focus, then dismisses on pointer exit or Escape", () => {
  render(<Plot />);
  const mark = screen.getByRole("button", { name: "January observation" });
  const other = screen.getByRole("button", { name: "Other action" });
  fireEvent.pointerOver(mark);
  expect(screen.getByRole("tooltip")).toHaveTextContent("18.3500 USD");
  fireEvent.pointerOut(mark, { relatedTarget: other });
  expect(screen.queryByRole("tooltip")).toBeNull();
  fireEvent.focus(mark);
  expect(screen.getByRole("tooltip")).toHaveTextContent("January 1");
  fireEvent.keyDown(mark, { key: "Escape" });
  expect(screen.queryByRole("tooltip")).toBeNull();
});
