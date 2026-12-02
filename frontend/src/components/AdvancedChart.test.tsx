import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Column, QueryResult } from "../api/schema";
import { AdvancedChart } from "./AdvancedChart";

const volume: Column = {
  name: "volume",
  label: "Orders",
  dataType: "INTEGER",
  semanticRole: "METRIC",
};

function snapshot(columns: Column[], rows: QueryResult["rows"]): QueryResult {
  return {
    columns,
    rows,
    returnedRowCount: rows.length,
    page: 1,
    pageSize: 20,
    truncated: false,
  };
}

describe("AdvancedChart", () => {
  it("shows funnel stage labels, values and baseline shares in chart and accessible data", () => {
    const result = snapshot(
      [
        {
          name: "stage",
          label: "Stage",
          dataType: "STRING",
          semanticRole: "DIMENSION",
        },
        {
          name: "sequence",
          label: "Sequence",
          dataType: "INTEGER",
          semanticRole: "OTHER",
        },
        volume,
      ],
      [
        { stage: "Checkouts", sequence: 2, volume: 25 },
        { stage: "Visits", sequence: 1, volume: 100 },
      ],
    );
    render(
      <AdvancedChart
        result={result}
        language="en"
        numberLocale="en-US"
        config={{
          kind: "funnel",
          dimension: "stage",
          measures: [volume.name],
          order: "sequence",
        }}
      />,
    );
    const visits = screen.getByRole("img", { name: "Visits · 100 · 100%" });
    const checkouts = screen.getByRole("img", { name: "Checkouts · 25 · 25%" });
    expect(visits.firstElementChild).toHaveStyle({ width: "100%" });
    expect(checkouts.firstElementChild).toHaveStyle({ width: "25%" });
    screen.getByText("View chart data").click();
    expect(
      within(screen.getByRole("table")).getByRole("cell", { name: "25%" }),
    ).toBeVisible();
  });

  it("draws observed zero, a missing day and excludes other dates outside the result bounds", () => {
    const result = snapshot(
      [
        { name: "day", label: "Day", dataType: "DATE", semanticRole: "TIME" },
        volume,
      ],
      [
        { day: "2025-01-02", volume: 0 },
        { day: "2025-01-04", volume: null },
        { day: "2025-01-05", volume: 15 },
      ],
    );
    render(
      <AdvancedChart
        result={result}
        language="en"
        numberLocale="en-US"
        config={{ kind: "calendar", dimension: "day", measures: [volume.name] }}
      />,
    );
    expect(screen.getByLabelText("Jan 2, 2025 · 0")).toHaveAttribute(
      "data-empty",
      "false",
    );
    expect(screen.getByLabelText("Jan 3, 2025 · Missing data")).toHaveAttribute(
      "data-empty",
      "true",
    );
    expect(screen.getByLabelText("Jan 4, 2025 · Missing data")).toHaveAttribute(
      "data-empty",
      "true",
    );
    expect(screen.queryByLabelText("Jan 1, 2025 · Missing data")).toBeNull();
  });
});
