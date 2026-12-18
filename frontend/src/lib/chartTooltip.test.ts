import { describe, expect, it } from "vitest";
import { chartTooltipHtml } from "./chartTooltip";

describe("light chart tooltip", () => {
  it("renders warehouse labels and exact values as text", () => {
    const host = document.createElement("div");
    host.innerHTML = chartTooltipHtml(
      "R&D <West>",
      [
        {
          label: "<span>Revenue</span>",
          value: "1,234.567800 kWh",
          color: "#125AAD",
        },
        { label: "Unknown", value: "NULL", color: 'blue"; background:invalid' },
      ],
      { note: "1 < 2" },
    );
    const card = host.querySelector('[role="tooltip"]');
    expect(card?.querySelector(".chart-tooltip-heading")?.textContent).toBe(
      "R&D <West>",
    );
    expect(card?.querySelector("dd")?.textContent).toBe("1,234.567800 kWh");
    expect(card?.querySelector("dt span")?.textContent).toBe(
      "<span>Revenue</span>",
    );
    expect(card?.querySelectorAll("i")).toHaveLength(1);
    expect(card?.querySelector(".chart-tooltip-note")?.textContent).toBe(
      "1 < 2",
    );
  });

  it("exposes all rows in a scrollable list at either layout width", () => {
    const items = Array.from({ length: 24 }, (_, i) => ({
      label: `Series ${i}`,
      value: String(i),
    }));
    const host = document.createElement("div");
    host.innerHTML = chartTooltipHtml("2 December", items, { columns: 2 });
    expect(host.querySelectorAll(".chart-tooltip-row")).toHaveLength(24);
    expect(
      host.querySelector(".chart-tooltip-rows")?.getAttribute("tabindex"),
    ).toBe("0");
    expect(host.querySelector(".chart-tooltip-card--wide")).not.toBeNull();
  });
});
