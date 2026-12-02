export type Bucket = { start: number; end: number; count: number };

export function buildHistogram(values: number[], requested?: number) {
  const sorted = [...values].sort((a, b) => a - b);
  const minimum = sorted[0];
  const maximum = sorted.at(-1)!;
  const quantile = (fraction: number) => {
    const position = (sorted.length - 1) * fraction;
    const i = Math.floor(position);
    return (
      sorted[i] + ((sorted[i + 1] ?? sorted[i]) - sorted[i]) * (position - i)
    );
  };
  const span = maximum - minimum;
  const iqr = quantile(0.75) - quantile(0.25);
  const width = (2 * iqr) / Math.cbrt(values.length);
  const rule = !span
    ? "constant"
    : requested
      ? "selected"
      : width > 0
        ? "iqr"
        : "root";
  const suggestion =
    width > 0 ? Math.ceil(span / width) : Math.ceil(Math.sqrt(values.length));
  const count = span ? (requested ?? Math.max(2, Math.min(24, suggestion))) : 1;
  const bounds = Array.from(
    { length: count - 1 },
    (_, i) => minimum + span * ((i + 1) / count),
  ).filter(
    (edge, i, edges) =>
      edge > minimum && edge < maximum && edge !== edges[i - 1],
  );
  const edges = [minimum, ...bounds, maximum];
  const bins: Bucket[] = edges.slice(1).map((end, index) => ({
    start: edges[index],
    end,
    count: 0,
  }));
  for (const value of values) {
    const index = bins.findIndex(
      (bin, i) => value < bin.end || i === bins.length - 1,
    );
    bins[index].count += 1;
  }
  return {
    bins,
    median: quantile(0.5),
    minimum,
    maximum,
    sampleSize: values.length,
    rule,
  };
}

export type Histogram = ReturnType<typeof buildHistogram>;
