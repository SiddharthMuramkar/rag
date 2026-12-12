import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { BridgeStepKind, FinancialStatementBridgeProps } from "@/lib/a2ui/schemas";
import { computeStatementBridge, type BridgeBar } from "@/lib/finance/calculators";
import { formatNumber } from "@/lib/finance/format";
import { triggerHaptic } from "@/lib/ios/haptics";
import {
  useWidgetInteraction,
  WidgetInteractionBar,
  type InteractionReport,
} from "@/components/studio/WidgetInteractionBar";
import { ChartScroller, formatCompactAxis, linearScale, niceTicks, paddedDomain } from "./charts";
import { WIDGET_GUIDES } from "./guides";
import {
  ACCENT_CLASS,
  buttonClass,
  cn,
  finColor,
  signedNumber,
  useNarrowContainer,
  WidgetCard,
  WidgetHeading,
  type FinAccent,
  type WidgetActionHandler,
} from "./shared";

type Props = FinancialStatementBridgeProps & { onAction?: WidgetActionHandler };

const GUIDE = WIDGET_GUIDES.FinancialStatementBridge;

const WIDTH = 560;
const HEIGHT = 240;
const GUTTER = 56;
const RIGHT = 10;
const TOP = 12;
const BOTTOM = 10;
const COLUMN_MIN = 84;

/** Levels (start, total) in cobalt, additions in emerald, deductions in coral, subtotals in teal (SPEC 6.4). */
export const BRIDGE_ACCENT: Record<BridgeStepKind, FinAccent> = {
  start: "equity",
  total: "equity",
  add: "cash",
  subtract: "risk",
  subtotal: "structure",
};

const KIND_LABEL: Record<BridgeStepKind, string> = {
  start: "Starting level",
  add: "Adds",
  subtract: "Subtracts",
  subtotal: "Subtotal",
  total: "Total",
};

/** "+120", "−80" for moves; the plain level for start, subtotal and total. */
export function bridgeAmount(bar: Pick<BridgeBar, "kind" | "value">): string {
  if (bar.kind === "add" || bar.kind === "subtract") return signedNumber(bar.value);
  return formatNumber(bar.value);
}

/** The level a dashed connector joins bar `index` to the next one at. */
function connectorLevel(bars: readonly BridgeBar[], index: number): number {
  const next = bars[index + 1];
  if (next && (next.kind === "add" || next.kind === "subtract")) return next.from;
  return bars[index].to;
}

/**
 * One figure walked to another as a colored waterfall: each bar is a line item, dashed connectors carry the
 * running total, and selecting a bar (click or keyboard focus) opens its explanation (pure SVG).
 */
export function FinancialStatementBridge({
  title,
  subtitle,
  unit,
  modeLabel,
  steps,
  experimentPrompt,
  onAction,
}: Props) {
  const { ref: containerRef, isNarrow } = useNarrowContainer<HTMLDivElement>(448);
  const [userView, setUserView] = useState<"list" | "chart" | null>(null);
  const itemButtonRefs = useRef(new Map<number, HTMLButtonElement>());
  const [selection, setSelection] = useState<{ basis: string; index: number | null }>({
    basis: "",
    index: null,
  });
  const [preview, setPreview] = useState<{ basis: string; index: number | null }>({
    basis: "",
    index: null,
  });
  const basis = steps.map((step) => `${step.id}:${step.amount}`).join(",");
  const active = selection.basis === basis ? selection.index : null;
  const previewIndex = preview.basis === basis ? preview.index : null;

  const bridge = computeStatementBridge(steps);
  const bars = bridge.bars;
  const viewMode: "list" | "chart" = userView ?? (isNarrow ? "list" : "chart");

  useEffect(() => {
    if (!bridge.consistent) {
      triggerHaptic("warning");
    }
  }, [basis, bridge.consistent]);

  const select = (index: number) => {
    const bar = bars[index];
    if (bar) {
      if (bar.kind === "subtotal" || bar.kind === "total") {
        triggerHaptic("impact_medium");
      } else {
        triggerHaptic("selection");
      }
    }
    setSelection({ basis, index });
    setPreview({ basis, index: null });
    if (viewMode === "chart") {
      itemButtonRefs.current.get(index)?.scrollIntoView?.({ inline: "center", block: "nearest" });
    }
  };

  // Calmly preview the largest mover (or final total) on load so the explanation strip starts educational,
  // without triggering WidgetInteractionBar until an explicit click/activation.
  let defaultMoverIndex: number | null = null;
  let largestMove = -1;
  bars.forEach((bar, index) => {
    if ((bar.kind === "add" || bar.kind === "subtract") && Math.abs(bar.value) > largestMove) {
      largestMove = Math.abs(bar.value);
      defaultMoverIndex = index;
    }
  });
  if (defaultMoverIndex === null && bars.length > 0) defaultMoverIndex = bars.length - 1;

  const activeBar = active !== null ? bars[active] ?? null : null;
  const shownIndex = previewIndex ?? active ?? defaultMoverIndex;
  const shownBar = shownIndex !== null ? bars[shownIndex] ?? null : null;
  const shownStep = shownIndex !== null ? steps[shownIndex] ?? null : null;
  const u = unit ? ` ${unit}` : "";

  const report: InteractionReport | null = activeBar
    ? {
        widget: "FinancialStatementBridge",
        interactionType: "bridge_stage_click",
        summary: bridgeSummary(activeBar, u),
        inputs: { stepId: activeBar.id, stepLabel: activeBar.label },
        outputs: {
          amount: activeBar.value,
          runningTotal: activeBar.runningTotal,
          bridgeTotal: bridge.total,
        },
      }
    : null;
  const interaction = useWidgetInteraction(report, onAction);

  const domain = paddedDomain(bridge.domain);
  const svgWidth = Math.max(WIDTH, GUTTER + RIGHT + bars.length * COLUMN_MIN);
  const y = linearScale(domain, [HEIGHT - BOTTOM, TOP]);
  const ticks = niceTicks(domain[0], domain[1], 4).filter((tick) => tick >= domain[0] && tick <= domain[1]);
  const band = bars.length ? (svgWidth - GUTTER - RIGHT) / bars.length : svgWidth;
  const barWidth = Math.min(44, band * 0.58);
  const listScale = linearScale(domain, [0, 100]);
  const zeroPct = listScale(0);
  const ariaLabel =
    `${modeLabel || "Bridge"}${unit ? ` in ${unit}` : ""}: ` +
    bars.map((bar) => `${bar.label} ${bridgeAmount(bar)}`).join(", ") +
    (bridge.total !== null ? `. Total ${formatNumber(bridge.total)}.` : ".");

  const subtitleParts = [
    subtitle.trim(),
    modeLabel.trim(),
    unit.trim() ? `Values in ${unit.trim()}` : "",
  ].filter(Boolean);
  const headingSubtitle = subtitleParts.join(" · ") || undefined;

  const stepBy = (delta: -1 | 1) => {
    if (bars.length === 0) return;
    const baseIdx = shownIndex ?? 0;
    const nextIdx = Math.min(bars.length - 1, Math.max(0, baseIdx + delta));
    if (nextIdx !== baseIdx || active === null) select(nextIdx);
  };

  const renderExplanationBody = (bar: BridgeBar, stepExplanation: string, currentIdx: number) => (
    <div
      aria-live="polite"
      data-testid="bridge-explanation"
      className={cn(
        "flex flex-col gap-2 rounded-[12px] border px-3.5 py-3",
        ACCENT_CLASS[BRIDGE_ACCENT[bar.kind]].soft,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            className={cn(
              "fin-pill-glass border px-2 py-0.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em]",
              ACCENT_CLASS[BRIDGE_ACCENT[bar.kind]].pill,
            )}
          >
            {KIND_LABEL[bar.kind]}
          </span>
          <span className="text-[14.5px] font-semibold text-[var(--ink)]">{bar.label}</span>
          <span
            className="font-mono text-[14px] font-semibold tabular-nums"
            style={{ color: finColor(BRIDGE_ACCENT[bar.kind], "ink") }}
          >
            {bridgeAmount(bar)}
            {u}
          </span>
        </div>
        {bars.length > 1 ? (
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              aria-label="Previous line item"
              disabled={currentIdx <= 0}
              onClick={() => stepBy(-1)}
              className={buttonClass("secondary", "min-h-[44px] min-w-[44px] @md:min-h-8 @md:min-w-8 px-2.5 py-1.5 @md:py-1 text-[12px]")}
            >
              <ChevronLeft aria-hidden className="size-4 @md:size-3.5" />
              <span className="sr-only @sm:not-sr-only">Prev</span>
            </button>
            <button
              type="button"
              aria-label="Next line item"
              disabled={currentIdx >= bars.length - 1}
              onClick={() => stepBy(1)}
              className={buttonClass("secondary", "min-h-[44px] min-w-[44px] @md:min-h-8 @md:min-w-8 px-2.5 py-1.5 @md:py-1 text-[12px]")}
            >
              <span className="sr-only @sm:not-sr-only">Next</span>
              <ChevronRight aria-hidden className="size-4 @md:size-3.5" />
            </button>
          </div>
        ) : null}
      </div>
      <p className="text-[13.5px] leading-relaxed text-[var(--ink-2)]">
        {stepExplanation.trim() || "The course material has no explanation for this line."}
      </p>
      <p className="font-mono text-[12px] tabular-nums text-[var(--muted)]">
        Running total after this line: {formatNumber(bar.runningTotal)}
        {u}
      </p>
    </div>
  );

  return (
    <WidgetCard
      name="FinancialStatementBridge"
      accent={GUIDE.accent}
      howToRead={GUIDE.howToRead}
      experimentPrompt={experimentPrompt.trim() || GUIDE.experimentPrompt}
      heading={<WidgetHeading title={title} subtitle={headingSubtitle} accent={GUIDE.accent} />}
    >
      <div ref={containerRef} className="flex min-w-0 flex-col gap-3.5">
        {bars.length > 0 && (isNarrow || userView !== null) ? (
          <div
            role="group"
            aria-label="Bridge view"
            data-testid="bridge-view-toggle"
            className="lg-glass-segment inline-flex w-fit items-center gap-1 rounded-[12px] p-1"
          >
            {(
              [
                ["list", "List"],
                ["chart", "Chart"],
              ] as const
            ).map(([mode, labelText]) => (
              <button
                key={mode}
                type="button"
                aria-pressed={viewMode === mode}
                onClick={() => {
                  if (viewMode !== mode) {
                    triggerHaptic("selection");
                    setUserView(mode);
                  }
                }}
                className={cn(
                  "min-h-[44px] rounded-[9px] px-3.5 py-2 text-[12.5px] font-medium transition-colors duration-[140ms]",
                  viewMode === mode
                    ? "lg-glass-segment-active text-[var(--ink)]"
                    : "text-[var(--muted)] [@media(hover:hover)]:hover:text-[var(--ink)]",
                )}
              >
                {labelText}
              </button>
            ))}
          </div>
        ) : null}

        {bars.length === 0 ? (
          <p className="text-[14px] text-[var(--muted)]">No line items to bridge.</p>
        ) : viewMode === "list" ? (
          <div
            role="group"
            aria-label="Bridge line items"
            data-testid="bridge-vertical-list"
            className="flex flex-col gap-2"
          >
            {bars.map((bar, index) => {
              const isSelected = active === index;
              const isShown = shownIndex === index;
              const barAccent = BRIDGE_ACCENT[bar.kind];
              const leftPct = Math.min(listScale(bar.from), listScale(bar.to));
              const rightPct = Math.max(listScale(bar.from), listScale(bar.to));
              const widthPct = Math.max(2, rightPct - leftPct);
              const step = steps[index];
              return (
                <div key={bar.id || index} className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => select(index)}
                    className={cn(
                      "fin-metric-tile flex min-h-[52px] w-full flex-col gap-2 px-3.5 py-2.5 text-left transition-all duration-[140ms]",
                      isSelected && cn(ACCENT_CLASS[barAccent].soft, "ring-2 ring-offset-1 ring-offset-[var(--paper)]"),
                    )}
                    style={isSelected ? { ["--tw-ring-color" as string]: finColor(barAccent) } : undefined}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={cn(
                            "fin-pill-glass shrink-0 border px-1.5 py-0 font-mono text-[10px] font-semibold uppercase tracking-[0.06em]",
                            ACCENT_CLASS[barAccent].pill,
                          )}
                        >
                          {KIND_LABEL[bar.kind]}
                        </span>
                        <span className="min-w-0 truncate text-[13.5px] font-semibold text-[var(--ink)]">
                          {bar.label}
                        </span>
                      </div>
                      <span
                        className="shrink-0 font-mono text-[13.5px] font-semibold tabular-nums"
                        style={{ color: finColor(barAccent, "ink") }}
                      >
                        {bridgeAmount(bar)}
                        {u}
                      </span>
                    </div>
                    <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[var(--track)]">
                      <span
                        aria-hidden
                        className="absolute inset-y-0 w-[1px] bg-[var(--line)]"
                        style={{ left: `${Math.min(100, Math.max(0, zeroPct))}%` }}
                      />
                      <span
                        aria-hidden
                        className="absolute inset-y-0 rounded-full transition-all duration-[180ms]"
                        style={{
                          left: `${Math.min(98, Math.max(0, leftPct))}%`,
                          width: `${Math.min(100 - Math.max(0, leftPct), widthPct)}%`,
                          backgroundColor: finColor(barAccent),
                        }}
                      />
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-[var(--muted)]">
                      Running total: {formatNumber(bar.runningTotal)}
                      {u}
                    </span>
                  </button>
                  {isShown && step
                    ? renderExplanationBody(bar, step.explanation, index)
                    : null}
                </div>
              );
            })}
          </div>
        ) : (
          <ChartScroller minWidth={svgWidth} contentKey={bars.length}>
            <svg
              role="img"
              aria-label={ariaLabel}
              viewBox={`0 0 ${svgWidth} ${HEIGHT}`}
              className="block h-auto w-full overflow-visible"
              data-chart="statement-bridge"
            >
              {ticks.map((tick) => (
                <g key={tick}>
                  <line x1={GUTTER} x2={svgWidth - RIGHT} y1={y(tick)} y2={y(tick)} stroke="var(--rule)" />
                  <text
                    x={GUTTER - 8}
                    y={y(tick)}
                    textAnchor="end"
                    dominantBaseline="middle"
                    fontSize="11"
                    fill="var(--muted)"
                    className="font-mono"
                  >
                    {formatCompactAxis(tick, 0)}
                  </text>
                </g>
              ))}
              {bars.map((bar, index) => {
                const center = GUTTER + band * (index + 0.5);
                const top = y(Math.max(bar.from, bar.to));
                const height = Math.max(Math.abs(y(bar.from) - y(bar.to)), bar.value === 0 ? 0 : 1);
                const isHighlighted = (previewIndex ?? active) === index;
                const next = bars[index + 1];
                const level = next ? y(connectorLevel(bars, index)) : null;
                return (
                  <g
                    key={bar.id || index}
                    data-step={bar.kind}
                    className="cursor-pointer"
                    onClick={() => select(index)}
                  >
                    <rect
                      x={center - band / 2 + 2}
                      y={TOP}
                      width={Math.max(4, band - 4)}
                      height={HEIGHT - TOP - BOTTOM}
                      rx="6"
                      fill={isHighlighted ? "var(--wash)" : "transparent"}
                      data-hit-column={bar.id || index}
                    />
                    <rect
                      data-bar={bar.kind}
                      x={center - barWidth / 2}
                      y={top}
                      width={barWidth}
                      height={height}
                      rx="3"
                      fill={finColor(BRIDGE_ACCENT[bar.kind])}
                      stroke={isHighlighted ? finColor(BRIDGE_ACCENT[bar.kind], "ink") : "none"}
                      strokeWidth="2"
                      className="fin-geometry"
                    />
                    {level !== null ? (
                      <line
                        data-connector=""
                        x1={center + barWidth / 2}
                        x2={center + band - barWidth / 2}
                        y1={level}
                        y2={level}
                        stroke="var(--muted)"
                        strokeDasharray="3 3"
                        className="pointer-events-none"
                      />
                    ) : null}
                  </g>
                );
              })}
              <line x1={GUTTER} x2={svgWidth - RIGHT} y1={y(0)} y2={y(0)} stroke="var(--ink)" data-zero-line="" />
            </svg>
            <div
              className="pt-1.5"
              style={{
                paddingLeft: `${(GUTTER / svgWidth) * 100}%`,
                paddingRight: `${(RIGHT / svgWidth) * 100}%`,
              }}
            >
              <div
                role="group"
                aria-label="Bridge line items"
                className="lg-glass-segment grid gap-1 rounded-[10px] p-1"
                style={{
                  gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))`,
                }}
              >
                {bars.map((bar, index) => (
                  <button
                    key={bar.id || index}
                    ref={(el) => {
                      if (el) itemButtonRefs.current.set(index, el);
                      else itemButtonRefs.current.delete(index);
                    }}
                    type="button"
                    aria-pressed={active === index}
                    title={bar.label}
                    onClick={() => select(index)}
                    onFocus={() => setPreview({ basis, index })}
                    onBlur={() => setPreview((cur) => (cur.index === index ? { basis, index: null } : cur))}
                    className={cn(
                      "flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-[7px] px-1 py-1.5 text-center transition-all duration-[140ms] @md:min-h-[40px] @md:py-1",
                      active === index
                        ? "lg-glass-segment-active"
                        : "border border-transparent [@media(hover:hover)]:hover:bg-[var(--paper)]/50",
                    )}
                  >
                    <span className="line-clamp-2 w-full break-words text-[11.5px] font-medium leading-tight text-[var(--ink)]">
                      {bar.label}
                    </span>
                    <span
                      className="font-mono text-[11px] font-semibold tabular-nums"
                      style={{ color: finColor(BRIDGE_ACCENT[bar.kind], "ink") }}
                    >
                      {bridgeAmount(bar)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </ChartScroller>
        )}

        {bridge.consistent ? null : (
          <p role="note" className="text-[12.5px] text-fin-risk-ink">
            These figures do not add up: a subtotal or the total differs from the running total.
          </p>
        )}

        {viewMode === "chart" && shownBar && shownIndex !== null
          ? renderExplanationBody(shownBar, shownStep?.explanation ?? "", shownIndex)
          : null}

        <WidgetInteractionBar interaction={interaction} accent="structure" shareLabel="Ask Tutor about this line" />
      </div>
    </WidgetCard>
  );
}

function bridgeSummary(bar: BridgeBar, unit: string): string {
  const amount = `${bridgeAmount(bar)}${unit}`;
  const total = `${formatNumber(bar.runningTotal)}${unit}`;
  if (bar.kind === "start") return `You opened “${bar.label}”: the bridge starts at ${amount}.`;
  if (bar.kind === "subtotal" || bar.kind === "total") {
    return `You opened “${bar.label}” (${bar.kind}): ${amount}, against a running total of ${total}.`;
  }
  const verb = bar.kind === "add" ? "raises" : "lowers";
  return `You opened “${bar.label}” (${amount}): it ${verb} the running total to ${total}.`;
}
