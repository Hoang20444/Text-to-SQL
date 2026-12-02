import {
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { createPortal } from "react-dom";
import "./chart-datum-tooltip.css";

export type DatumDetails = {
  heading?: string;
  fields: readonly (readonly [string, string])[];
};

type Selection = {
  mark: Element;
  from: "pointer" | "focus";
  details: DatumDetails;
};

/** Shared interaction for SVG marks and HTML cells. Portal avoids clipping in scrollable plots. */
export function useChartDatumTooltip(
  lookup: (key: string) => DatumDetails | undefined,
) {
  const [selection, setSelection] = useState<Selection>();
  const findMark = (target: EventTarget | null) =>
    target instanceof Element ? target.closest("[data-chart-datum]") : null;

  function select(target: EventTarget | null, from: Selection["from"]) {
    const mark = findMark(target);
    const key = mark?.getAttribute("data-chart-datum");
    const details = key && lookup(key);
    if (mark && details) {
      setSelection((previous) =>
        previous?.mark === mark && previous.from === from
          ? previous
          : { mark, details, from },
      );
    }
  }

  return {
    handlers: {
      onPointerOver: (event: PointerEvent<HTMLElement>) => {
        if (findMark(event.target) !== findMark(event.relatedTarget))
          select(event.target, "pointer");
      },
      onPointerOut: (event: PointerEvent<HTMLElement>) => {
        if (findMark(event.target) !== findMark(event.relatedTarget))
          setSelection((previous) =>
            previous?.from === "pointer" ? undefined : previous,
          );
      },
      onFocusCapture: (event: FocusEvent<HTMLElement>) =>
        select(event.target, "focus"),
      onBlurCapture: () =>
        setSelection((previous) =>
          previous?.from === "focus" ? undefined : previous,
        ),
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
        if (event.key === "Escape" && selection) {
          event.stopPropagation();
          setSelection(undefined);
        }
      },
    },
    tooltip: selection ? (
      <ChartDatumTooltip
        key={selection.mark.getAttribute("data-chart-datum")}
        selection={selection}
      />
    ) : null,
  };
}

function ChartDatumTooltip({ selection }: { selection: Selection }) {
  const tooltip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    function layout() {
      const node = tooltip.current;
      if (!node || !selection.mark.isConnected) return;
      const target = selection.mark.getBoundingClientRect();
      const { width, height } = node.getBoundingClientRect();
      const inset = 8;
      const edge = innerWidth - width - inset;
      const left = Math.max(
        inset,
        Math.min(target.left + target.width / 2 - width / 2, edge),
      );
      const above = target.top - height - inset;
      const top = Math.max(
        inset,
        Math.min(
          above >= inset ? above : target.bottom + inset,
          innerHeight - height - inset,
        ),
      );
      node.style.transform = `translate(${left}px, ${top}px)`;
    }
    layout();
    window.addEventListener("resize", layout);
    window.addEventListener("scroll", layout, true);
    return () => {
      window.removeEventListener("resize", layout);
      window.removeEventListener("scroll", layout, true);
    };
  }, [selection]);

  return createPortal(
    <div className="chart-datum-tooltip" role="tooltip" ref={tooltip}>
      {selection.details.heading && (
        <strong>{selection.details.heading}</strong>
      )}
      <dl>
        {selection.details.fields.map(([name, value], index) => (
          <div key={index}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>,
    document.body,
  );
}
