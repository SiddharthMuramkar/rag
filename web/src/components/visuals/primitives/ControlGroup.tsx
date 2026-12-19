"use client";

import { useId, useRef, type CSSProperties, type KeyboardEvent } from "react";
import type { ControlGroup as ControlGroupSpec, VisualControl } from "@/generated/visuals";
import { PlainText } from "../PlainText";
import { asFiniteNumber, formatVisualValue, resolveInput } from "../pointer";
import type { PrimitiveRenderContext } from "../types";

export interface ControlGroupProps {
  component: ControlGroupSpec;
  ctx: PrimitiveRenderContext;
}

function SliderControl({ control, ctx }: { control: VisualControl; ctx: PrimitiveRenderContext }) {
  const inputId = useId();
  const rawMin = control.min_value ?? 0;
  const rawMax = control.max_value ?? 100;
  const safeMin = Number.isFinite(rawMin) ? rawMin : 0;
  const safeMax = Number.isFinite(rawMax) ? rawMax : 100;
  const min = Math.min(safeMin, safeMax);
  const max = Math.max(safeMin, safeMax);
  const rawStep = control.step ?? 1;
  const step = Number.isFinite(rawStep) && rawStep > 0 ? rawStep : 1;
  const raw = resolveInput(ctx.dataModel, control.binding);
  const numeric = asFiniteNumber(raw) ?? min;
  const clamped = Math.min(max, Math.max(min, numeric));
  const span = max - min;
  let pct = 0;
  if (Number.isFinite(span) && span > 0) {
    pct = Math.min(100, Math.max(0, ((clamped - min) / span) * 100));
  } else if (!Number.isFinite(span)) {
    const halfSpan = max / 2 - min / 2;
    pct =
      Number.isFinite(halfSpan) && halfSpan > 0
        ? Math.min(100, Math.max(0, ((clamped / 2 - min / 2) / halfSpan) * 100))
        : 0;
  }
  const displayValue = formatVisualValue(clamped, control.unit);
  const sliderStyle = {
    "--slider-accent": "var(--fin-equity)",
    "--slider-pct": `${pct}%`,
  } as CSSProperties;

  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label
          htmlFor={inputId}
          data-course-content
          className="min-w-0 break-words text-[13px] font-medium text-[var(--ink)]"
        >
          <PlainText text={control.label} />
        </label>
        <span className="shrink-0 whitespace-nowrap font-mono text-[13px] font-semibold tabular-nums text-[var(--ink)]">
          {displayValue}
        </span>
      </div>
      <input
        id={inputId}
        type="range"
        aria-label={control.label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={clamped}
        aria-valuetext={displayValue}
        min={min}
        max={max}
        step={step}
        value={clamped}
        disabled={!ctx.interactive}
        style={sliderStyle}
        className="fin-slider"
        onChange={(event) => {
          if (!ctx.interactive) return;
          const next = Number(event.target.value);
          if (!Number.isFinite(next)) return;
          ctx.onInputChange(control.binding["@path"], Math.min(max, Math.max(min, next)));
        }}
      />
    </div>
  );
}

function ToggleControl({ control, ctx }: { control: VisualControl; ctx: PrimitiveRenderContext }) {
  const labelId = useId();
  const raw = resolveInput(ctx.dataModel, control.binding);
  const checked = Boolean(raw);

  return (
    <div className="flex min-w-0 items-center justify-between gap-3 rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] px-3.5 py-2.5">
      <span
        id={labelId}
        data-course-content
        className="min-w-0 break-words text-[13px] font-medium text-[var(--ink)]"
      >
        <PlainText text={control.label} />
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        disabled={!ctx.interactive}
        onClick={() => {
          if (!ctx.interactive) return;
          ctx.onInputChange(control.binding["@path"], !checked);
        }}
        className="relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] disabled:cursor-not-allowed disabled:opacity-50"
        style={{
          backgroundColor: checked ? "var(--fin-equity)" : "var(--pane)",
          borderColor: checked ? "var(--fin-equity)" : "var(--line-strong)",
        }}
      >
        <span
          aria-hidden="true"
          className={`inline-block h-5 w-5 rounded-full bg-[var(--paper)] shadow-sm transition-transform ${
            checked ? "translate-x-6" : "translate-x-1"
          }`}
        />
      </button>
    </div>
  );
}

function SegmentedControl({
  control,
  ctx,
}: {
  control: VisualControl;
  ctx: PrimitiveRenderContext;
}) {
  const groupId = useId();
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const current = String(resolveInput(ctx.dataModel, control.binding) ?? control.options[0] ?? "");
  const activeIdx = Math.max(0, control.options.indexOf(current));

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!ctx.interactive || control.options.length === 0) return;
    let nextIdx: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIdx = (index + 1) % control.options.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIdx = (index - 1 + control.options.length) % control.options.length;
    } else if (event.key === "Home") {
      nextIdx = 0;
    } else if (event.key === "End") {
      nextIdx = control.options.length - 1;
    }
    if (nextIdx === null) return;
    event.preventDefault();
    const nextOption = control.options[nextIdx];
    if (nextOption !== undefined) {
      ctx.onInputChange(control.binding["@path"], nextOption);
      buttonRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <div className="min-w-0 space-y-1.5">
      <div
        id={groupId}
        data-course-content
        className="min-w-0 break-words text-[13px] font-medium text-[var(--ink)]"
      >
        <PlainText text={control.label} />
      </div>
      <div
        role="radiogroup"
        aria-labelledby={groupId}
        className="lg-glass-segment inline-flex max-w-full flex-wrap gap-1 rounded-[12px] p-1"
      >
        {control.options.map((option, idx) => {
          const selected = current === option;
          return (
            <button
              key={option}
              ref={(el) => {
                buttonRefs.current[idx] = el;
              }}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={idx === activeIdx ? 0 : -1}
              disabled={!ctx.interactive}
              onClick={() => {
                if (!ctx.interactive) return;
                ctx.onInputChange(control.binding["@path"], option);
              }}
              onKeyDown={(event) => handleKeyDown(event, idx)}
              className={`min-h-[32px] max-w-full break-words rounded-[9px] px-3 py-1 text-[12.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[var(--blue)] disabled:cursor-not-allowed disabled:opacity-50 ${
                selected
                  ? "lg-glass-segment-active text-[var(--ink)]"
                  : "text-[var(--ink-2)] hover:text-[var(--ink)]"
              }`}
            >
              <PlainText text={option} interactive={false} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PresetControl({ control, ctx }: { control: VisualControl; ctx: PrimitiveRenderContext }) {
  const groupId = useId();
  const current = String(resolveInput(ctx.dataModel, control.binding) ?? "");

  return (
    <div className="min-w-0 space-y-1.5">
      <div
        id={groupId}
        data-course-content
        className="min-w-0 break-words text-[13px] font-medium text-[var(--ink)]"
      >
        <PlainText text={control.label} />
      </div>
      <div role="group" aria-labelledby={groupId} className="flex flex-wrap gap-2">
        {control.options.map((option) => {
          const active = current === option;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={active}
              disabled={!ctx.interactive}
              onClick={() => {
                if (!ctx.interactive) return;
                ctx.onInputChange(control.binding["@path"], option);
              }}
              className={`min-h-[34px] max-w-full break-words rounded-full border px-3.5 py-1 text-[12.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[var(--blue)] disabled:cursor-not-allowed disabled:opacity-50 ${
                active
                  ? "border-[var(--fin-equity)] bg-[var(--fin-equity-bg)] text-[var(--fin-equity-ink)]"
                  : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
              }`}
            >
              <PlainText text={option} interactive={false} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Bounded cluster of sliders, toggles, segmented switches, or presets writing strictly to /inputs/*. */
export function ControlGroup({ component, ctx }: ControlGroupProps) {
  return (
    <fieldset
      data-visual-primitive="ControlGroup"
      data-visual-id={component.id}
      className="min-w-0 space-y-3 rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] p-4"
    >
      {component.title ? (
        <legend
          data-course-content
          className="px-1 text-[12.5px] font-semibold text-[var(--ink-2)]"
        >
          <PlainText text={component.title} />
        </legend>
      ) : null}
      <div className="space-y-3.5">
        {component.controls.map((control) => {
          switch (control.control_kind) {
            case "slider":
              return <SliderControl key={control.control_id} control={control} ctx={ctx} />;
            case "toggle":
              return <ToggleControl key={control.control_id} control={control} ctx={ctx} />;
            case "segmented":
              return <SegmentedControl key={control.control_id} control={control} ctx={ctx} />;
            case "preset":
              return <PresetControl key={control.control_id} control={control} ctx={ctx} />;
          }
        })}
      </div>
    </fieldset>
  );
}
