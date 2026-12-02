import { useId, useState } from "react";
import type { QueryResult } from "../api/schema";
import { useLocale } from "../app/providers";
import { formatValue } from "../lib/format";
import {
  blue,
  formatNumber,
  makeEntries,
  makeHistogram,
  makeIntermediateOption,
  messages,
  pointColors,
  teal,
  title,
  violet,
  type Messages,
} from "../lib/intermediateChartOptions";
import {
  buildIntermediateChart,
  type IntermediateChartConfig,
  type IntermediatePlot,
} from "../lib/intermediateCharts";
import { PlotlyChart, RuntimeChart } from "./RuntimeChart";
import "./intermediate-chart.css";

function IntermediateLegend({
  plot,
  words,
  region,
}: {
  plot: IntermediatePlot;
  words: Messages;
  region: string;
}) {
  if (plot.kind === "combo")
    return (
      <ul className="intermediate-chart-legend">
        <li>
          <span style={{ background: blue }} />
          {words.col} · {title(plot.columns[1])}
        </li>
        {plot.columns[3] && (
          <li>
            <span style={{ background: violet }} />
            {words.col} · {title(plot.columns[3])}
          </li>
        )}
        <li>
          <span style={{ background: teal }} />
          {words.line} · {title(plot.columns[2])}
        </li>
      </ul>
    );
  if (plot.kind !== "bubble" && plot.kind !== "scatter") return null;
  const max = Math.max(...plot.points.map((point) => point.size ?? 0));
  return (
    <div>
      {plot.groups.length > 0 && (
        <ul className="intermediate-chart-legend">
          {plot.groups.map((group, index) => (
            <li key={index}>
              <span
                style={{ background: pointColors[index], borderRadius: "50%" }}
              />
              {group === null
                ? words.missing
                : formatValue(group, undefined, region)}
            </li>
          ))}
        </ul>
      )}
      {max > 0 && (
        <div className="intermediate-size-legend">
          <strong>
            {words.size} · {title(plot.columns[2])}
          </strong>
          <ul className="intermediate-chart-legend">
            {[0.25, 0.5, 1].map((fraction) => (
              <li key={fraction}>
                <span
                  className="intermediate-size-dot"
                  style={{
                    width: 38 * Math.sqrt(fraction),
                    height: 38 * Math.sqrt(fraction),
                  }}
                />
                {formatNumber(max * fraction, region, true)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function IntermediateChart({
  result,
  config,
}: {
  result: QueryResult;
  config: IntermediateChartConfig;
}) {
  const { locale } = useLocale();
  const words = locale === "en" ? messages.en : messages.vi;
  const region =
    globalThis.navigator?.language || (locale === "en" ? "en-US" : "vi-VN");
  const id = useId();
  const [selection, setSelection] = useState(0);
  const [guides, setGuides] = useState(false);
  const plot = buildIntermediateChart(result, config);
  if ("error" in plot)
    return (
      <p className="intermediate-chart-message" role="status">
        {words[plot.error]}
      </p>
    );
  const entries = makeEntries(plot, region, words);
  const index = Math.min(selection, entries.length - 1);
  const selected = entries[index];
  const label = words[plot.kind];
  return (
    <figure className="intermediate-chart" aria-labelledby={id}>
      <figcaption id={id} className="intermediate-chart-title">
        <strong>{label}</strong>
        {(plot.kind === "scatter" || plot.kind === "bubble") &&
          plot.points.length > 1 && (
            <label>
              <input
                type="checkbox"
                checked={guides}
                onChange={(event) => setGuides(event.target.checked)}
              />
              {words.guides}
            </label>
          )}
      </figcaption>
      <IntermediateLegend plot={plot} words={words} region={region} />
      {plot.kind === "treemap" && plot.columns[2] && (
        <p className="intermediate-chart-note">
          {words.group} · {title(plot.columns[2])}
        </p>
      )}
      {plot.kind === "heatmap" && (
        <p className="intermediate-chart-note">
          {title(plot.columns[2])} · {words.missing}
        </p>
      )}
      {plot.kind === "histogram" ? (
        <PlotlyChart {...makeHistogram(plot, words, region)} label={label} />
      ) : (
        <RuntimeChart
          option={makeIntermediateOption(
            plot,
            entries,
            words,
            region,
            selected.key,
            guides,
          )}
          label={label}
          height={
            plot.kind === "heatmap"
              ? Math.max(374, 130 + 26 * plot.labelsY.length)
              : undefined
          }
        />
      )}
      <div className="intermediate-chart-details">
        <div className="intermediate-chart-navigation">
          <strong>{words.detail}</strong>
          {entries.length > 1 && (
            <span>
              <button
                type="button"
                aria-label={words.previous}
                disabled={index === 0}
                onClick={() => setSelection(index - 1)}
              >
                ‹
              </button>
              <span>
                {formatNumber(index + 1, region)} /{" "}
                {formatNumber(entries.length, region)}
              </span>
              <button
                type="button"
                aria-label={words.next}
                disabled={index === entries.length - 1}
                onClick={() => setSelection(index + 1)}
              >
                ›
              </button>
            </span>
          )}
        </div>
        <dl aria-live="polite">
          {selected.values.map(([name, value], i) => (
            <div key={i}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {plot.skipped > 0 && (
        <p className="intermediate-chart-note">
          {words.skipped} · {formatNumber(plot.skipped, region)}
        </p>
      )}
      {(result.truncated || result.returnedRowCount > result.rows.length) && (
        <p className="intermediate-chart-note">{words.partial}</p>
      )}
    </figure>
  );
}
