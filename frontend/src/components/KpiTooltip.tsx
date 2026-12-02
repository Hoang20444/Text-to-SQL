import { useId, useState, type ReactNode } from "react";
import "./kpi-tooltip.css";

export function KpiTooltip({
  children,
  className,
  label,
  value,
  unit,
  description,
}: {
  children: ReactNode;
  className: string;
  label: string;
  value: string;
  unit?: string;
  description?: string;
}) {
  const id = useId();
  const [dismissed, setDismissed] = useState(false);
  return (
    <div
      className={`${className} chart-kpi-tooltip-owner`}
      tabIndex={0}
      aria-describedby={id}
      onPointerEnter={() => setDismissed(false)}
      onFocus={() => setDismissed(false)}
      onKeyDown={(event) => {
        if (event.key === "Escape") setDismissed(true);
      }}
    >
      {children}
      <div
        id={id}
        className="chart-kpi-tooltip"
        role="tooltip"
        hidden={dismissed}
      >
        <div>{label}</div>
        <b>{unit ? `${value} ${unit}` : value}</b>
        {description && <div>{description}</div>}
      </div>
    </div>
  );
}
