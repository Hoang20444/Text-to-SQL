export type TooltipRow = {
  label: string;
  value: string;
  color?: string;
};

export const lightChartTooltip = {
  renderMode: "html",
  confine: true,
  enterable: true,
  transitionDuration: 0,
  hideDelay: 160,
  padding: 0,
  borderWidth: 0,
  backgroundColor: "transparent",
  extraCssText: "box-shadow:none;max-width:100%;",
} as const;

function escapeText(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function chartTooltipHtml(
  heading: string,
  rows: readonly TooltipRow[],
  options: { note?: string; columns?: 1 | 2 } = {},
) {
  const marks = rows
    .map(({ label, value, color }) => {
      const style =
        color && /^#[0-9a-f]{6}$/i.test(color)
          ? ` style="background-color:${color}"`
          : "";
      return `<div class="chart-tooltip-row"><dt>${style ? `<i aria-hidden="true"${style}></i>` : ""}<span>${escapeText(label)}</span></dt><dd>${escapeText(value)}</dd></div>`;
    })
    .join("");
  const layout = options.columns === 2 ? " chart-tooltip-card--wide" : "";
  const overflow = rows.length > 8 ? ' tabindex="0"' : "";
  return `<div class="chart-tooltip-card${layout}" role="tooltip"><div class="chart-tooltip-heading">${escapeText(heading)}</div>${options.note ? `<p class="chart-tooltip-note">${escapeText(options.note)}</p>` : ""}<dl class="chart-tooltip-rows"${overflow}>${marks}</dl></div>`;
}
