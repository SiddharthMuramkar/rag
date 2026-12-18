"use client";

import { useId, type CSSProperties, type ReactNode } from "react";

interface WidgetSliderProps {
  label: ReactNode;
  ariaLabel: string;
  value: number;
  displayValue: string;
  min: number;
  max: number;
  step: number;
  accentColor: string;
  disabled?: boolean;
  helperText?: ReactNode;
  onChange: (nextValue: number) => void;
}

/** Accessible range slider using global .fin-slider tokens with live formatted readout. */
export function WidgetSlider({
  label,
  ariaLabel,
  value,
  displayValue,
  min,
  max,
  step,
  accentColor,
  disabled = false,
  helperText,
  onChange,
}: WidgetSliderProps) {
  const inputId = useId();
  const helperId = useId();
  const span = max - min;
  const pct = span > 0 ? Math.min(100, Math.max(0, ((value - min) / span) * 100)) : 0;
  const sliderStyle = {
    "--slider-accent": accentColor,
    "--slider-pct": `${pct}%`,
  } as CSSProperties;

  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={inputId} className="min-w-0 text-[13px] font-medium text-[var(--ink)]">
          {label}
        </label>
        <span className="shrink-0 whitespace-nowrap font-mono text-[13px] font-semibold tabular-nums text-[var(--ink)]">
          {displayValue}
        </span>
      </div>
      <input
        id={inputId}
        type="range"
        aria-label={ariaLabel}
        aria-valuetext={displayValue}
        aria-describedby={helperText ? helperId : undefined}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={sliderStyle}
        className="fin-slider"
        onChange={(event) => onChange(Number(event.target.value))}
      />
      {helperText ? (
        <p id={helperId} className="text-[11.5px] leading-[1.4] text-[var(--muted)]">
          {helperText}
        </p>
      ) : null}
    </div>
  );
}
