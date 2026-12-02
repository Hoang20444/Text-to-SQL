import { describe, expect, it } from "vitest";
import { plotNumber, profileChartColumn } from "./chartProfile";

describe("warehouse chart column profile", () => {
  it("distinguishes zero, null and invalid numeric transport", () => {
    const rows = ["0", null, " ", "0x10", "-4.1", "1.25e1", true].map(
      (value) => ({ value }),
    );
    expect(profileChartColumn(rows, "value", "measure")).toEqual({
      missing: 1,
      invalid: 3,
      negative: 1,
      positive: 1,
      repeated: 0,
    });
    expect(plotNumber("9223372036854775807")).toBeNull();
    expect(plotNumber(".5")).toBe(0.5);
  });

  it("profiles duplicated instants rather than duplicated SQL representations", () => {
    const rows = [
      { time: "2025-01-01T00:00:00Z" },
      { time: "2025-01-01T07:00:00+07:00" },
      { time: "2025-02-30" },
    ];
    expect(profileChartColumn(rows, "time", "time")).toMatchObject({
      invalid: 1,
      repeated: 1,
    });
  });
});
