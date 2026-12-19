"use client";

import type { MetricStrip as MetricStripSpec } from "@/generated/visuals";
import { PlainText } from "../PlainText";
import { asFiniteNumber, formatVisualValue, resolveComputed } from "../pointer";
import { SEMANTIC_TONE_TOKENS } from "../tones";
import type { PrimitiveRenderContext } from "../types";

export interface MetricStripProps {
  component: MetricStripSpec;
  ctx: PrimitiveRenderContext;
}

function formatDelta(
  raw: ReturnType<typeof resolveComputed>,
  unit: string | null,
): string | null {
  if (raw === undefined || raw === null) return null;
  const num = asFiniteNumber(raw);
  if (num !== null) {
    const prefix = num > 0 ? "+" : "";
    return `${prefix}${formatVisualValue(num, unit)}`;
  }
  return formatVisualValue(raw, unit);
}

/** Compact horizontal strip of 1 to 4 deterministic KPI tiles bound strictly to /computed/*. */
export function MetricStrip({ component, ctx }: MetricStripProps) {
  const count = component.items.length;
  const gridCols =
    count === 1
      ? "grid-cols-1"
      : count === 2
        ? "grid-cols-1 @sm:grid-cols-2"
        : count === 3
          ? "grid-cols-1 @sm:grid-cols-3"
          : "grid-cols-1 @sm:grid-cols-2 @lg:grid-cols-4";

  return (
    <div
      data-visual-primitive="MetricStrip"
      data-visual-id={component.id}
      className={`grid gap-3 ${gridCols}`}
    >
      {component.items.map((item, idx) => {
        const tokens = SEMANTIC_TONE_TOKENS[item.tone];
        const value = resolveComputed(ctx.dataModel, item.value);
        const deltaRaw = item.delta ? resolveComputed(ctx.dataModel, item.delta) : undefined;
        const deltaText = formatDelta(deltaRaw, item.unit);
        const deltaNum = asFiniteNumber(deltaRaw);
        const deltaColor =
          deltaNum === null
            ? "var(--ink-2)"
            : deltaNum > 0
              ? "var(--fin-cash-ink)"
              : deltaNum < 0
                ? "var(--fin-risk-ink)"
                : "var(--ink-2)";

        return (
          <div
            key={`${item.label}-${idx}`}
            className="fin-metric-tile flex min-w-0 flex-col justify-between gap-1.5 rounded-[14px] border p-3.5"
            style={{
              backgroundColor: tokens.bg,
              borderColor: tokens.border,
            }}
          >
            <div className="flex min-w-0 items-center gap-1.5 text-[12px] font-medium text-[var(--ink-2)]">
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: tokens.accent }}
              />
              <span data-course-content className="min-w-0 break-words">
                <PlainText text={item.label} />
              </span>
            </div>
            <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              <span
                className="break-all font-mono text-[20px] font-semibold leading-tight tabular-nums"
                style={{ color: tokens.ink }}
              >
                {formatVisualValue(value, item.unit)}
              </span>
              {deltaText ? (
                <span
                  className="break-all font-mono text-[12px] font-medium tabular-nums"
                  style={{ color: deltaColor }}
                >
                  {deltaText}
                </span>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
