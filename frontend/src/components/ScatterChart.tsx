import { useId, useState } from "react";
import type { QueryResult } from "../api/schema";
import {
  formatNumber,
  makeEntries,
  pointColors,
  title,
  type Messages,
} from "../lib/intermediateChartOptions";
import {
  fitScatter,
  profileScatter,
  type ScatterPlot,
} from "../lib/scatterAnalysis";
import {
  makeScatterOption,
  maxBubbleDiameter,
  pointShapeMarks,
  scatterGroups,
} from "../lib/scatterChartOptions";
import { RuntimeChart } from "./RuntimeChart";
import "./scatter-chart.css";

const messages = {
  vi: {
    scale: "Thang đo",
    automatic: "Tự động",
    linear: "Tuyến tính",
    logX: "Log trục X",
    logY: "Log trục Y",
    logBoth: "Log cả hai trục",
    logHelp:
      "Trục log giãn các cụm điểm sát nhau trên thang tuyến tính. Vị trí phản ánh tỷ lệ, nhãn trục và tooltip vẫn ghi giá trị gốc.",
    group: "Nhóm",
    observed: "Quan sát trên biểu đồ",
    overlap: "Tọa độ trùng",
    rowsHere: "Số dòng tại tọa độ này",
    nextAtPosition: "Dòng tiếp theo tại cùng tọa độ",
    relationship: "Liên hệ tuyến tính",
    trend: "Hiện đường xu hướng tuyến tính",
    trendLinear: "Đường xu hướng dùng thang tuyến tính.",
    fitHelp:
      "Pearson r nằm trong khoảng −1 đến 1. Đường khớp theo từng nhóm trong phạm vi X đã quan sát.",
    unfit: "Chưa đủ biến thiên",
  },
  en: {
    scale: "Scale",
    automatic: "Automatic",
    linear: "Linear",
    logX: "Log X",
    logY: "Log Y",
    logBoth: "Log both axes",
    logHelp:
      "Log axes spread out clustered points. Position represents ratios and axis labels and tooltips show the original values.",
    group: "Group",
    observed: "Plotted observations",
    overlap: "Overlapping positions",
    rowsHere: "Rows at this position",
    nextAtPosition: "Next row at the same position",
    relationship: "Linear association",
    trend: "Show linear trend",
    trendLinear: "The trend line uses linear scales.",
    fitHelp:
      "Pearson r ranges from −1 to 1. Lines are fitted per group within its observed X range.",
    unfit: "Insufficient variation",
  },
} as const;

type Scale = "automatic" | "linear" | "logX" | "logY" | "logBoth";

export function ScatterChart({
  plot,
  result,
  words,
  region,
  language,
}: {
  plot: ScatterPlot;
  result: QueryResult;
  words: Messages;
  region: string;
  language: "vi" | "en";
}) {
  const copy = messages[language];
  const id = useId();
  const [selection, setSelection] = useState(0);
  const [scale, setScale] = useState<Scale>("automatic");
  const [guides, setGuides] = useState(false);
  const [trend, setTrend] = useState(false);
  const bubble = plot.kind === "bubble";
  const label = words[plot.kind];
  const analysis = profileScatter(plot.points);
  const groups = scatterGroups(plot, words.missing);
  const fits = groups.map(({ points }) => fitScatter(points));
  const hasFit = fits.some(Boolean);
  const logX =
    analysis.x.canLog &&
    (scale === "automatic"
      ? analysis.x.suggestLog
      : scale === "logX" || scale === "logBoth");
  const logY =
    analysis.y.canLog &&
    (scale === "automatic"
      ? analysis.y.suggestLog
      : scale === "logY" || scale === "logBoth");
  const formatter = new Intl.NumberFormat(region, {
    maximumFractionDigits: 2,
    signDisplay: "exceptZero",
  });
  const entries = makeEntries(plot, region, words).map((entry) => {
    const combined = analysis.byIndex.get(entry.key);
    return combined
      ? {
          ...entry,
          values: [
            ...entry.values,
            [copy.rowsHere, formatNumber(combined.length, region)] as [
              string,
              string,
            ],
          ],
        }
      : entry;
  });
  const index = Math.min(selection, entries.length - 1);
  const selected = entries[index];
  const samePosition = analysis.byIndex.get(selected.key);
  const largest = bubble
    ? Math.max(...plot.points.map((point) => point.size ?? 0))
    : 0;
  const option = makeScatterOption({
    plot,
    words,
    entries,
    region,
    selected: selected.key,
    guides,
    logX,
    logY,
    trend,
  });

  function selectDatum(datum: unknown) {
    if (datum === null || typeof datum !== "object" || !("rowKey" in datum))
      return;
    const next = entries.findIndex(({ key }) => key === datum.rowKey);
    if (next >= 0) setSelection(next);
  }

  function nextCoincident() {
    if (!samePosition) return;
    const local = samePosition.indexOf(selected.key);
    const key = samePosition[(local + 1) % samePosition.length];
    selectDatum({ rowKey: key });
  }

  return (
    <figure className="intermediate-chart scatter-chart" aria-labelledby={id}>
      <figcaption className="scatter-chart-toolbar">
        <div>
          <strong id={id}>{label}</strong>
          <p>
            {formatNumber(plot.points.length, region)} {copy.observed}
            {analysis.overlappingPositions > 0 && (
              <>
                {" · "}
                {copy.overlap}{" "}
                {formatNumber(analysis.overlappingPositions, region)}
              </>
            )}
          </p>
        </div>
        <div className="scatter-chart-controls">
          {(analysis.x.canLog || analysis.y.canLog) && (
            <label>
              {copy.scale}
              <select
                aria-label={copy.scale}
                value={scale}
                onChange={(event) => setScale(event.target.value as Scale)}
              >
                <option value="automatic">{copy.automatic}</option>
                <option value="linear">{copy.linear}</option>
                {analysis.x.canLog && <option value="logX">{copy.logX}</option>}
                {analysis.y.canLog && <option value="logY">{copy.logY}</option>}
                {analysis.x.canLog && analysis.y.canLog && (
                  <option value="logBoth">{copy.logBoth}</option>
                )}
              </select>
            </label>
          )}
          {plot.points.length > 1 && (
            <label>
              <input
                type="checkbox"
                checked={guides}
                onChange={(event) => setGuides(event.target.checked)}
              />
              {words.guides}
            </label>
          )}
        </div>
      </figcaption>

      {(logX || logY) && <p className="scatter-chart-hint">{copy.logHelp}</p>}
      {plot.groups.length > 0 && (
        <ul className="scatter-group-legend" aria-label={copy.group}>
          {groups.map(({ label: groupLabel, points }, groupIndex) => (
            <li key={groupIndex}>
              <span
                aria-hidden="true"
                style={{ color: pointColors[groupIndex] }}
              >
                {bubble
                  ? pointShapeMarks[0]
                  : pointShapeMarks[groupIndex % pointShapeMarks.length]}
              </span>
              {groupLabel}
              <small>{formatNumber(points.length, region)}</small>
            </li>
          ))}
        </ul>
      )}
      {bubble && largest > 0 && (
        <div className="intermediate-size-legend scatter-size-legend">
          <strong>
            {words.size} · {title(plot.columns[2])}
          </strong>
          <ul className="intermediate-chart-legend">
            {[0.25, 0.5, 1].map((fraction) => (
              <li key={fraction}>
                <span
                  className="intermediate-size-dot"
                  style={{
                    width: maxBubbleDiameter * Math.sqrt(fraction),
                    height: maxBubbleDiameter * Math.sqrt(fraction),
                  }}
                />
                {formatNumber(largest * fraction, region)}
              </li>
            ))}
          </ul>
        </div>
      )}
      <RuntimeChart
        option={option}
        label={label}
        height={396}
        onSelectDatum={selectDatum}
      />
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
          {selected.values.map(([name, value], valueIndex) => (
            <div key={valueIndex}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {samePosition && (
          <button
            type="button"
            className="scatter-chart-next"
            onClick={nextCoincident}
          >
            {copy.nextAtPosition}
          </button>
        )}
      </div>
      {hasFit && (
        <details className="scatter-chart-relationship">
          <summary>{copy.relationship}</summary>
          <p>{copy.fitHelp}</p>
          <ul>
            {fits.map((fit, groupIndex) => (
              <li key={groupIndex}>
                <span>{groups[groupIndex].label}</span>
                <strong>
                  {fit
                    ? "r = " + formatter.format(fit.correlation)
                    : copy.unfit}
                </strong>
              </li>
            ))}
          </ul>
          <label>
            <input
              type="checkbox"
              checked={trend && !logX && !logY}
              disabled={logX || logY}
              onChange={(event) => setTrend(event.target.checked)}
            />
            {copy.trend}
          </label>
          {(logX || logY) && <p>{copy.trendLinear}</p>}
        </details>
      )}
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
