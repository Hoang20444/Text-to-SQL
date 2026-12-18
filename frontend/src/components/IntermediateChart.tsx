import { useId, useMemo, useState } from "react";
import type { QueryResult } from "../api/schema";
import { useLocale } from "../app/providers";
import {
  blue,
  formatNumber,
  makeEntries,
  makeHistogram,
  makeIntermediateOption,
  messages,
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
import { ScatterChart } from "./ScatterChart";
import { HeatmapChart } from "./HeatmapChart";
import "./intermediate-chart.css";

function IntermediateLegend({
  plot,
  words,
}: {
  plot: IntermediatePlot;
  words: Messages;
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
  return null;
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
  const plot = useMemo(
    () => buildIntermediateChart(result, config),
    [result, config],
  );
  const entries = useMemo(
    () =>
      "kind" in plot &&
      (plot.kind === "combo" ||
        plot.kind === "histogram" ||
        plot.kind === "treemap")
        ? makeEntries(plot, region, words)
        : [],
    [plot, region, words],
  );
  if ("error" in plot)
    return (
      <p className="intermediate-chart-message" role="status">
        {words[plot.error]}
      </p>
    );
  if (plot.kind === "heatmap")
    return (
      <HeatmapChart
        plot={plot}
        partial={
          result.truncated || result.returnedRowCount > result.rows.length
        }
      />
    );
  if ("groups" in plot)
    return (
      <ScatterChart
        plot={plot}
        result={result}
        words={words}
        region={region}
        language={locale === "en" ? "en" : "vi"}
      />
    );
  const index = Math.min(selection, entries.length - 1);
  const selected = entries[index];
  const label = words[plot.kind];
  return (
    <figure className="intermediate-chart" aria-labelledby={id}>
      <figcaption id={id} className="intermediate-chart-title">
        <strong>{label}</strong>
      </figcaption>
      <IntermediateLegend plot={plot} words={words} />
      {plot.kind === "treemap" && plot.columns[2] && (
        <p className="intermediate-chart-note">
          {words.group} · {title(plot.columns[2])}. {words.treemapNavigate}
        </p>
      )}
      {plot.kind === "combo" && !plot.sharedAxis && (
        <p className="intermediate-chart-note">
          {words.leftAxis} · {title(plot.columns[1])} / {words.rightAxis} ·{" "}
          {title(plot.columns[2])}
        </p>
      )}
      {plot.kind === "histogram" && (
        <>
          <dl className="histogram-stats">
            <div>
              <dt>{words.count}</dt>
              <dd>{formatNumber(plot.sampleSize, region)}</dd>
            </div>
            <div>
              <dt>{words.median}</dt>
              <dd>{formatNumber(plot.median, region)}</dd>
            </div>
            <div>
              <dt>{words.histogramScope}</dt>
              <dd>
                {formatNumber(plot.minimum, region)} –{" "}
                {formatNumber(plot.maximum, region)}
              </dd>
            </div>
            <div>
              <dt>{words.histogramBins}</dt>
              <dd>{formatNumber(plot.bins.length, region)}</dd>
            </div>
          </dl>
          <p className="intermediate-chart-note">
            {
              {
                iqr: words.histogramIqr,
                root: words.histogramRoot,
                selected: words.histogramSelected,
                constant: words.histogramConstant,
              }[plot.rule]
            }
          </p>
        </>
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
          )}
          label={label}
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
