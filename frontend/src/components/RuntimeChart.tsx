import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { EChartsType } from "echarts/core";
import type { EChartsOption } from "echarts";
import { Download } from "lucide-react";
import { useLocale } from "../app/providers";
import { Button, Notice } from "./ui";
import "./runtime-chart.css";

export type PlotlyData = { type: "waterfall" | "histogram" } & Record<
  string,
  unknown
>;
export type PlotlyLayout = Record<string, unknown>;
type PlotlyRuntime = (typeof import("plotly.js-finance-dist-min"))["default"];

function useChartText() {
  const language = useLocale().locale;
  return language === "en"
    ? {
        loading: "Drawing chart…",
        error:
          "The chart could not be drawn. View the data or adjust the mapping.",
        download: "Download chart SVG",
        series: "Show or hide series",
      }
    : {
        loading: "Đang vẽ biểu đồ…",
        error:
          "Không vẽ được biểu đồ. Xem dữ liệu hoặc điều chỉnh cột đã chọn.",
        download: "Tải biểu đồ SVG",
        series: "Ẩn hoặc hiện chuỗi",
      };
}

const font = "Be Vietnam Pro, system-ui, sans-serif";

export function RuntimeChart({
  option,
  label,
  height = 374,
  showExport = true,
  seriesList = false,
  preserveZoom = false,
  onSelectDatum,
}: {
  option: EChartsOption;
  label: string;
  height?: number;
  showExport?: boolean;
  seriesList?: boolean;
  preserveZoom?: boolean;
  onSelectDatum?: (datum: unknown) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<EChartsType | null>(null);
  const datumSelection = useRef(onSelectDatum);
  const copy = useChartText();
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );

  const selectedSeries = useRef<Record<string, boolean>>({});
  const [selection, setSelection] = useState(selectedSeries.current);
  const legend =
    option.legend && !Array.isArray(option.legend) ? option.legend : undefined;
  const palette = Array.isArray(option.color) ? option.color : [];
  const names =
    seriesList && Array.isArray(option.series)
      ? option.series.flatMap((series, index) => {
          if (typeof series.name !== "string") return [];
          const color = palette[index];
          return [
            {
              name: series.name,
              color: typeof color === "string" ? color : undefined,
            },
          ];
        })
      : [];

  useLayoutEffect(() => {
    datumSelection.current = onSelectDatum;
  }, [onSelectDatum]);

  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    let observer: ResizeObserver | undefined;
    let resizeFrame = 0;
    let disposed = false;
    void import("../lib/echartsRuntime")
      .then(({ init }) => {
        if (disposed) return;
        chart.current = init(element, undefined, { renderer: "svg" });
        chart.current.on("click", ({ data }) => datumSelection.current?.(data));
        chart.current.on("legendselectchanged", (event) => {
          const { selected } = event as unknown as {
            selected: Record<string, boolean>;
          };
          selectedSeries.current = { ...selectedSeries.current, ...selected };
          setSelection(selectedSeries.current);
        });
        if (typeof ResizeObserver !== "undefined") {
          observer = new ResizeObserver(() => {
            cancelAnimationFrame(resizeFrame);
            resizeFrame = requestAnimationFrame(() => {
              const instance = chart.current;
              const width = element.clientWidth;
              const height = element.clientHeight;
              if (
                instance &&
                width &&
                height &&
                (Math.abs(instance.getWidth() - width) >= 1 ||
                  Math.abs(instance.getHeight() - height) >= 1)
              )
                instance.resize({ width, height });
            });
          });
          observer.observe(element);
        }
        setStatus("ready");
      })
      .catch(() => {
        if (!disposed) setStatus("error");
      });
    return () => {
      disposed = true;
      observer?.disconnect();
      cancelAnimationFrame(resizeFrame);
      chart.current?.dispose();
      chart.current = null;
    };
  }, []);
  const rendererReady = status !== "loading";
  useEffect(() => {
    if (!rendererReady || !chart.current) return;
    try {
      const previousZoom = preserveZoom
        ? (chart.current.getOption()?.dataZoom as
            Array<{ start?: number; end?: number }> | undefined)
        : undefined;
      const zoom =
        Array.isArray(option.dataZoom) && previousZoom
          ? option.dataZoom.map((setting, index) => ({
              ...setting,
              start: previousZoom[index]?.start ?? setting.start,
              end: previousZoom[index]?.end ?? setting.end,
            }))
          : option.dataZoom;
      const final = {
        animation: false,
        backgroundColor: "#ffffff",
        textStyle: { fontFamily: font, color: "#314861" },
        ...option,
        dataZoom: zoom,
        legend: legend
          ? { ...legend, selected: { ...legend.selected, ...selection } }
          : option.legend,
        tooltip: Array.isArray(option.tooltip)
          ? option.tooltip
          : {
              renderMode: "richText",
              confine: true,
              backgroundColor: "#ffffff",
              borderColor: "#cfdeeb",
              textStyle: { color: "#18324a", fontFamily: font, fontSize: 12 },
              ...option.tooltip,
            },
      } satisfies EChartsOption;
      chart.current.setOption(final, { notMerge: true });
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, [legend, option, rendererReady, preserveZoom]);

  return (
    <div className="runtime-chart" data-renderer="echarts">
      {status === "error" && <Notice tone="error">{copy.error}</Notice>}
      {status === "loading" && (
        <p role="status" className="runtime-chart-loading">
          {copy.loading}
        </p>
      )}
      <div
        className="runtime-chart-surface"
        ref={host}
        role="img"
        aria-label={label}
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === "Escape")
            chart.current?.dispatchAction({ type: "hideTip" });
        }}
        style={{ height }}
      />
      {status === "ready" && names.length > 1 && (
        <details className="runtime-series-list">
          <summary>{copy.series}</summary>
          <ul>
            {names.map(({ name, color }) => (
              <li key={name}>
                <label>
                  <input
                    type="checkbox"
                    checked={selection[name] !== false}
                    onChange={() =>
                      chart.current?.dispatchAction({
                        type: "legendToggleSelect",
                        name,
                      })
                    }
                  />
                  <span
                    className="runtime-series-color"
                    style={{ backgroundColor: color }}
                    aria-hidden="true"
                  />
                  {typeof legend?.formatter === "function"
                    ? legend.formatter(name)
                    : name}
                </label>
              </li>
            ))}
          </ul>
        </details>
      )}
      {showExport && (
        <div className="runtime-chart-actions">
          <Button
            disabled={status !== "ready"}
            onClick={() => {
              const uri = chart.current?.getDataURL({
                type: "svg",
                backgroundColor: "#ffffff",
              });
              if (!uri) return;
              const download = document.createElement("a");
              download.href = uri;
              download.download = "chart.svg";
              download.click();
            }}
          >
            <Download size={15} aria-hidden="true" /> {copy.download}
          </Button>
        </div>
      )}
    </div>
  );
}

export function PlotlyChart({
  data,
  layout,
  label,
  height = 374,
}: {
  data: PlotlyData[];
  layout?: Partial<PlotlyLayout>;
  label: string;
  height?: number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<PlotlyRuntime | null>(null);
  const mounted = useRef(false);
  const copy = useChartText();
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );

  useEffect(() => {
    const element = host.current;
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (element) api.current?.purge(element);
    };
  }, []);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let cancelled = false;
    const render = async () => {
      try {
        const engine = (await import("plotly.js-finance-dist-min")).default;
        if (cancelled) return;
        api.current = engine;
        await engine.react(
          element,
          data,
          {
            autosize: true,
            margin: { l: 70, r: 22, t: 27, b: 66 },
            font: { family: font, color: "#314861", size: 12 },
            paper_bgcolor: "#ffffff",
            plot_bgcolor: "#ffffff",
            ...layout,
          },
          {
            responsive: true,
            displaylogo: false,
            showLink: false,
            scrollZoom: false,
            modeBarButtonsToRemove: ["toImage", "select2d", "lasso2d"],
          },
        );
        if (cancelled || !mounted.current) return;
        setStatus("ready");
      } catch {
        if (!cancelled && mounted.current) setStatus("error");
      }
    };
    void render();
    return () => {
      cancelled = true;
    };
  }, [data, layout]);

  return (
    <div className="runtime-chart" data-renderer="plotly">
      {status === "error" && <Notice tone="error">{copy.error}</Notice>}
      {status === "loading" && (
        <p role="status" className="runtime-chart-loading">
          {copy.loading}
        </p>
      )}
      <div
        className="runtime-chart-surface"
        ref={host}
        aria-label={label}
        role="img"
        style={{ height }}
      />
      <div className="runtime-chart-actions">
        <Button
          disabled={status !== "ready"}
          onClick={() => {
            if (host.current)
              void api.current
                ?.downloadImage(host.current, {
                  format: "svg",
                  filename: "chart",
                })
                .catch(() => setStatus("error"));
          }}
        >
          <Download size={15} aria-hidden="true" /> {copy.download}
        </Button>
      </div>
    </div>
  );
}
