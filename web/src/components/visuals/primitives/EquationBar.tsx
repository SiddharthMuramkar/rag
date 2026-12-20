"use client";

import type { EquationBar as EquationBarSpec, EquationOperator } from "@/generated/visuals";
import { PlainText } from "../PlainText";
import { asFiniteNumber, formatVisualValue, resolveComputed } from "../pointer";
import { SERIES_PALETTE } from "../tones";
import type { PrimitiveRenderContext } from "../types";

export interface EquationBarProps {
  component: EquationBarSpec;
  ctx: PrimitiveRenderContext;
}

const OPERATOR_GLYPH: Readonly<Record<EquationOperator, string>> = {
  "=": "=",
  "+": "+",
  "-": "−",
  x: "×",
  "/": "÷",
};

interface BalanceSegment {
  readonly x: number;
  readonly width: number;
  readonly color: string;
  readonly label: string;
}

function buildRightSegments(
  items: ReadonlyArray<{ norm: number; sign: "+" | "-"; color: string; label: string }>,
  maxNorm: number,
): BalanceSegment[] {
  const segments: BalanceSegment[] = [];
  let offset = 0;
  for (const item of items) {
    const rawWidth = maxNorm > 0 ? (item.norm / maxNorm) * 100 : 0;
    const width = Number.isFinite(rawWidth) ? Math.max(0, Math.min(100 - offset, rawWidth)) : 0;
    segments.push({
      x: offset,
      width,
      color: item.sign === "-" ? "var(--fin-risk)" : item.color,
      label: item.label,
    });
    offset += width;
  }
  return segments;
}

/**
 * Visual accounting or valuation identity bar comparing deterministic left and right
 * /computed/* terms with a proportional pure-SVG balance strip.
 */
export function EquationBar({ component, ctx }: EquationBarProps) {
  const leftRaw = resolveComputed(ctx.dataModel, component.left_value);
  const leftNum = asFiniteNumber(leftRaw);
  const rightItems = component.right_terms.map((term, idx) => {
    const raw = resolveComputed(ctx.dataModel, term.value);
    return {
      ...term,
      raw,
      num: asFiniteNumber(raw),
      color: SERIES_PALETTE[(idx + 1) % SERIES_PALETTE.length],
    };
  });

  const balancedRaw = component.balanced
    ? resolveComputed(ctx.dataModel, component.balanced)
    : undefined;
  const isBalanced = typeof balancedRaw === "boolean" ? balancedRaw : null;

  const leftAbs = Math.abs(leftNum ?? 0);
  const maxSingle = Math.max(
    leftAbs,
    ...rightItems.map((item) => Math.abs(item.num ?? 0)),
    1,
  );
  const leftNorm = leftAbs / maxSingle;
  const normalizedRight = rightItems.map((item) => ({
    ...item,
    norm: Math.abs(item.num ?? 0) / maxSingle,
  }));
  const rightNormTotal = normalizedRight.reduce((sum, item) => sum + item.norm, 0);
  const maxNorm = Math.max(leftNorm, rightNormTotal, 1e-12);
  const leftWidthPct =
    leftAbs === 0 && rightNormTotal === 0 ? 0 : Math.min(100, (leftNorm / maxNorm) * 100);

  const rightSegments = buildRightSegments(normalizedRight, maxNorm);

  return (
    <div
      data-visual-primitive="EquationBar"
      data-visual-id={component.id}
      className="min-w-0 space-y-3 rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <div className="min-w-0 max-w-full rounded-[12px] border border-[var(--fin-equity-border)] bg-[var(--fin-equity-bg)] px-3 py-2">
            <div data-course-content className="break-words text-[11.5px] font-medium text-[var(--ink-2)]">
              <PlainText text={component.left_label} />
            </div>
            <div className="break-all font-mono text-[18px] font-semibold tabular-nums text-[var(--fin-equity-ink)]">
              {formatVisualValue(leftRaw)}
            </div>
          </div>

          <span
            aria-hidden="true"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--paper)] font-mono text-[16px] font-bold text-[var(--ink)]"
          >
            {OPERATOR_GLYPH[component.operator]}
          </span>

          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {rightItems.map((term, idx) => (
              <div key={`${term.label}-${idx}`} className="flex min-w-0 max-w-full items-center gap-2">
                {idx > 0 || term.sign === "-" ? (
                  <span
                    aria-hidden="true"
                    className="shrink-0 font-mono text-[15px] font-semibold text-[var(--ink-2)]"
                  >
                    {term.sign === "-" ? "−" : "+"}
                  </span>
                ) : null}
                <div className="min-w-0 max-w-full rounded-[12px] border border-[var(--line)] bg-[var(--paper)] px-3 py-2">
                  <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--ink-2)]">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: term.sign === "-" ? "var(--fin-risk)" : term.color }}
                    />
                    <span data-course-content className="min-w-0 break-words">
                      <PlainText text={term.label} />
                    </span>
                  </div>
                  <div className="break-all font-mono text-[17px] font-semibold tabular-nums text-[var(--ink)]">
                    {formatVisualValue(term.raw)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {isBalanced !== null ? (
          <span
            className="inline-flex items-center rounded-full border px-2.5 py-1 text-[12px] font-medium"
            style={
              isBalanced
                ? {
                    backgroundColor: "var(--fin-cash-bg)",
                    borderColor: "var(--fin-cash-border)",
                    color: "var(--fin-cash-ink)",
                  }
                : {
                    backgroundColor: "var(--fin-risk-bg)",
                    borderColor: "var(--fin-risk-border)",
                    color: "var(--fin-risk-ink)",
                  }
            }
          >
            {isBalanced ? "Balances" : "Out of balance"}
          </span>
        ) : null}
      </div>

      <svg
        viewBox="0 0 100 18"
        preserveAspectRatio="none"
        role="img"
        aria-label="Visual proportion comparing left and right sides of the equation"
        className="h-5 w-full overflow-hidden rounded-[8px] border border-[var(--rule)] bg-[var(--paper)]"
      >
        <title>Equation balance bars</title>
        <rect
          x={0}
          y={1.5}
          width={Math.max(0, leftWidthPct)}
          height={6.5}
          rx={1.5}
          fill="var(--fin-equity)"
        />
        {rightSegments.map((seg, idx) => (
          <rect
            key={`${seg.label}-${idx}`}
            x={seg.x}
            y={10}
            width={Math.max(0, seg.width - (idx < rightSegments.length - 1 ? 0.5 : 0))}
            height={6.5}
            rx={1.5}
            fill={seg.color}
          />
        ))}
      </svg>
    </div>
  );
}
