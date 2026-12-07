import { describe, expect, it } from "vitest";
import { buildHistogram } from "./histogram";

describe("histogram bin calculation", () => {
  it("uses the interquartile rule and retains extremes and empty intervals", () => {
    const result = buildHistogram([0, 1, 2, 3, 4, 100]);
    expect(result.rule).toBe("iqr");
    expect(result.bins.length).toBe(24);
    expect(result.median).toBe(2.5);
    expect(result.bins[0]).toMatchObject({ start: 0, count: 5 });
    expect(result.bins.at(-1)).toMatchObject({ end: 100, count: 1 });
    expect(result.bins.some((bin) => bin.count === 0)).toBe(true);
  });

  it("keeps a constant sample and handles zero IQR with nonconstant observations", () => {
    expect(buildHistogram([4, 4, 4], 12)).toMatchObject({
      rule: "constant",
      bins: [{ start: 4, end: 4, count: 3 }],
    });
    const flat = buildHistogram([-1, 0, 0, 0, 0, 0, 0, 0]);
    expect(flat.rule).toBe("root");
    expect(flat.bins.reduce((sum, bin) => sum + bin.count, 0)).toBe(8);
  });
});
