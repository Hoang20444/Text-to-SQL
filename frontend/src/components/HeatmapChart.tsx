import { useId, useLayoutEffect, useRef, useState } from "react";
import { useLocale } from "../app/providers";
import { formatValue } from "../lib/format";
import {
  heatmapAxisLabel,
  heatmapGridSize,
  heatmapMissingColor,
  heatmapScale,
  makeHeatmapOption,
  type HeatmapPlot,
  type HeatmapPosition,
} from "../lib/heatmapOptions";
import { RuntimeChart } from "./RuntimeChart";
import { Button } from "./ui";
import "./heatmap-chart.css";

const copy = {
  vi: {
    row: "Hàng",
    column: "Cột",
    missing: "Không có bản ghi",
    null: "Bản ghi có giá trị NULL",
    blank: "Không có số liệu",
    color: "Thang màu",
    active: "Giá trị của ô",
    previous: "Cột trước",
    next: "Cột sau",
    partial: "Ma trận chỉ sử dụng các dòng kết quả hiện đang được tải.",
    axisSkipped: "Dòng thiếu giá trị hàng hoặc cột",
    measured: "ô có số liệu",
  },
  en: {
    row: "Rows",
    column: "Columns",
    missing: "No source row",
    null: "Source row has NULL",
    blank: "No value",
    color: "Color scale",
    active: "Selected cell value",
    previous: "Previous columns",
    next: "Next columns",
    partial: "The matrix shows the currently loaded result rows.",
    axisSkipped: "Rows missing a row or column key",
    measured: "cells with a value",
  },
};

type Props = { plot: HeatmapPlot; partial: boolean };

export function HeatmapChart({ plot, partial }: Props) {
  const { locale } = useLocale();
  const labels = locale === "en" ? copy.en : copy.vi;
  const region =
    globalThis.navigator?.language ?? (locale === "en" ? "en-US" : "vi-VN");
  const id = useId();
  const host = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(980);
  const [selected, setSelected] = useState<HeatmapPosition>(plot.cells[0]);
  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    const update = () => {
      if (element.clientWidth > 0) setWidth(element.clientWidth);
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const [column, row, metric] = plot.columns;
  const measureLabel = metric.unit
    ? `${metric.label || metric.name} (${metric.unit})`
    : metric.label || metric.name;
  const rowName = row.label || row.name;
  const columnName = column.label || column.name;
  const rows = plot.labelsY.map((value) =>
    heatmapAxisLabel(value, row, region),
  );
  const columns = plot.labelsX.map((value) =>
    heatmapAxisLabel(value, column, region),
  );
  const longest = Math.max(...rows.map((name) => name.length));
  const layout = heatmapGridSize(width, longest, columns.length);
  const position = {
    x: Math.min(selected.x, columns.length - 1),
    y: Math.min(selected.y, rows.length - 1),
  };
  const offset = Math.floor(position.x / layout.count) * layout.count;
  const selectedValue = plot.cells.find(
    ({ x, y }) => x === position.x && y === position.y,
  );
  const isNull = plot.nullCells.some(
    ({ x, y }) => x === position.x && y === position.y,
  );
  const scale = heatmapScale(plot);
  const colorPoints = scale.midpoint
    ? [scale.min, 0, scale.max]
    : scale.min !== scale.max
      ? [scale.min, scale.max]
      : [scale.min];
  const format = new Intl.NumberFormat(region, { maximumSignificantDigits: 7 });
  const countFormatter = new Intl.NumberFormat(region);
  const option = makeHeatmapOption({
    plot,
    region,
    selected: position,
    width,
    offset,
    count: layout.count,
    left: layout.left,
    cellWidth: layout.cellWidth,
    headings: [columnName, rowName, measureLabel],
    missingText: labels.missing,
    nullText: labels.null,
  });
  const selectDatum = (datum: unknown) => {
    const hit = (datum as { heatmapPosition?: HeatmapPosition } | null)
      ?.heatmapPosition;
    if (hit) setSelected(hit);
  };

  return (
    <figure
      className="heatmap-chart intermediate-chart"
      aria-labelledby={id}
      ref={host}
    >
      <figcaption className="heatmap-heading">
        <div>
          <strong id={id}>{measureLabel}</strong>
          <div className="heatmap-dimensions">
            <span>
              {labels.row} · {rowName}
            </span>
            <span>
              {labels.column} · {columnName}
            </span>
          </div>
        </div>
        <span className="heatmap-coverage">
          {countFormatter.format(plot.cells.length)} /{" "}
          {countFormatter.format(rows.length * columns.length)}{" "}
          {labels.measured}
        </span>
      </figcaption>
      <section className="heatmap-surface">
        <RuntimeChart
          option={option}
          label={measureLabel}
          height={49 + rows.length * 34}
          onSelectDatum={selectDatum}
        />
        <div className="heatmap-key">
          <div className="heatmap-scale" aria-label={labels.color}>
            <span>{labels.color}</span>
            <div
              aria-hidden="true"
              className="heatmap-ramp"
              style={{
                background:
                  scale.stops.length === 1
                    ? scale.stops[0]
                    : `linear-gradient(90deg, ${scale.stops.join(", ")})`,
              }}
            />
            <div className="heatmap-scale-labels">
              {colorPoints.map((value) => (
                <span key={value}>{format.format(value)}</span>
              ))}
            </div>
          </div>
          {plot.cells.length < rows.length * columns.length && (
            <span className="heatmap-missing">
              <span
                aria-hidden="true"
                style={{ background: heatmapMissingColor }}
              >
                —
              </span>
              {labels.blank}
            </span>
          )}
        </div>
      </section>
      {columns.length > layout.count && (
        <nav className="heatmap-pagination" aria-label={columnName}>
          <Button
            disabled={offset === 0}
            onClick={() =>
              setSelected({ ...position, x: offset - layout.count })
            }
          >
            {labels.previous}
          </Button>
          <span aria-live="polite">
            {countFormatter.format(offset + 1)}–
            {countFormatter.format(
              Math.min(offset + layout.count, columns.length),
            )}{" "}
            / {countFormatter.format(columns.length)}
          </span>
          <Button
            disabled={offset + layout.count >= columns.length}
            onClick={() =>
              setSelected({ ...position, x: offset + layout.count })
            }
          >
            {labels.next}
          </Button>
        </nav>
      )}
      <div className="heatmap-inspector">
        <label>
          <span>
            {labels.row} · {rowName}
          </span>
          <select
            value={position.y}
            onChange={(event) =>
              setSelected({ ...position, y: Number(event.target.value) })
            }
          >
            {rows.map((name, index) => (
              <option key={index} value={index}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>
            {labels.column} · {columnName}
          </span>
          <select
            value={position.x}
            onChange={(event) =>
              setSelected({ ...position, x: Number(event.target.value) })
            }
          >
            {columns.map((name, index) => (
              <option key={index} value={index}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <output aria-live="polite">
          <span>{labels.active}</span>
          <strong>
            {selectedValue
              ? formatValue(selectedValue.values[2], metric, region)
              : isNull
                ? labels.null
                : labels.missing}
          </strong>
        </output>
      </div>
      {plot.skipped > 0 && (
        <p className="intermediate-chart-note">
          {labels.axisSkipped} · {countFormatter.format(plot.skipped)}
        </p>
      )}
      {partial && <p className="intermediate-chart-note">{labels.partial}</p>}
    </figure>
  );
}
