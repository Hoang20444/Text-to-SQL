import { describe, expect, it } from "vitest";
import { fitScatter, profileScatter } from "./scatterAnalysis";

const points = (rows: [number, number][]) =>
  rows.map(([x, y], index) => ({ index, x, y, values: [x, y] }));

describe("scatter evidence", () => {
  it("identifies true coincident positions without rounding either measurement", () => {
    const profile = profileScatter(
      points([
        [1, 2],
        [1, 2],
        [1.001, 2],
        [1, 3],
        [1, 2],
      ]),
    );
    expect(profile.overlappingPositions).toBe(1);
    expect(profile.byIndex.get(1)).toEqual([0, 1, 4]);
    expect(profile.byIndex.has(2)).toBe(false);
  });

  it("only suggests a log scale when the positive distribution is compressed in linear space", () => {
    const sample = points([
      [1, 4],
      [2, 5],
      [3, 6],
      [4, 3],
      [5, 5],
      [6, 8],
      [8, 6],
      [120, 7],
    ]);
    expect(profileScatter(sample)).toMatchObject({
      x: { canLog: true, suggestLog: true },
      y: { canLog: true, suggestLog: false },
    });
    sample[0].x = 0;
    expect(profileScatter(sample).x).toEqual({
      canLog: false,
      suggestLog: false,
    });
  });

  it("fits only the measured x interval, with signed correlation and no false fit for constant dimensions", () => {
    const fit = fitScatter(
      points([
        [1, 10],
        [2, 8],
        [3, 6],
        [4, 4],
      ]),
    );
    expect(fit?.correlation).toBeCloseTo(-1);
    expect(fit?.bounds.map(([x]) => x)).toEqual([1, 4]);
    expect(fit?.bounds[0][1]).toBeCloseTo(10);
    expect(fit?.bounds[1][1]).toBeCloseTo(4);
    expect(
      fitScatter(
        points([
          [1, 2],
          [1, 3],
          [1, 4],
        ]),
      ),
    ).toBeUndefined();
    expect(
      fitScatter(
        points([
          [1, 2],
          [2, 3],
        ]),
      ),
    ).toBeUndefined();
  });
});
