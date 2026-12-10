import { useState } from "react";
import type { BridgeStepKind, FinancialStatementBridgeProps } from "@/lib/a2ui/schemas";
import { computeStatementBridge, type BridgeBar } from "@/lib/finance/calculators";
import { formatNumber } from "@/lib/finance/format";
import {
  useWidgetInteraction,
  WidgetInteractionBar,
  type InteractionReport,
} from "@/components/studio/WidgetInteractionBar";
import { ChartScroller, linearScale, niceTicks, paddedDomain } from "./charts";
import { WIDGET_GUIDES } from "./guides";
import {
  ACCENT_CLASS,
  Chip,
  cn,
  finColor,
  signedNumber,
  SourceChunkChips,
  WidgetCard,
  WidgetHeading,
  type FinAccent,
  type WidgetActionHandler,
} from "./shared";

type Props = FinancialStatementBridgeProps & { onAction?: WidgetActionHandler };

const GUIDE = WIDGET_GUIDES.FinancialStatementBridge;

const WIDTH = 560;
const HEIGHT = 240;
const GUTTER = 52;
const RIGHT = 10;
const TOP = 12;
const BOTTOM = 10;
const COLUMN_MIN = 72;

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
  sourceChunkIds,
  onAction,
}: Props) {
  const [selection, setSelection] = useState<{ basis: string; index: number | null }>({
    basis: "",
    index: null,
  });
  const basis = steps.map((step) => `${step.id}:${step.amount}`).join(",");
  const active = selection.basis === basis ? selection.index : null;
  const select = (index: number) => setSelection({ basis, index });

  const bridge = computeStatementBridge(steps);
  const bars = bridge.bars;
  const activeBar = active !== null ? bars[active] ?? null : null;
  const activeStep = active !== null ? steps[active] ?? null : null;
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
  const y = linearScale(domain, [HEIGHT - BOTTOM, TOP]);
  const ticks = niceTicks(domain[0], domain[1], 4).filter((tick) => tick >= domain[0] && tick <= domain[1]);
  const band = bars.length ? (WIDTH - GUTTER - RIGHT) / bars.length : WIDTH;
  const barWidth = Math.min(44, band * 0.58);
  const ariaLabel =
    `${modeLabel || "Bridge"}${unit ? ` in ${unit}` : ""}: ` +
    bars.map((bar) => `${bar.label} ${bridgeAmount(bar)}`).join(", ") +
    (bridge.total !== null ? `. Total ${formatNumber(bridge.total)}.` : ".");

  return (
    <WidgetCard
      name="FinancialStatementBridge"
      accent={GUIDE.accent}
      categoryLabel={GUIDE.categoryLabel}
      howToRead={GUIDE.howToRead}
      experimentPrompt={experimentPrompt.trim() || GUIDE.experimentPrompt}
      heading={
        <WidgetHeading
          title={title}
          subtitle={subtitle}
          aside={
            <div className="flex flex-wrap items-center gap-2">
              {modeLabel ? (
                <Chip tone="accent" className="font-medium">
                  {modeLabel}
                </Chip>
              ) : null}
              {unit ? <Chip title="Unit">{unit}</Chip> : null}
            </div>
          }
        />
      }
      className="flex flex-col gap-4"
    >
      {bars.length === 0 ? (
        <p className="text-[14px] text-[var(--muted)]">No line items to bridge.</p>
      ) : (
        <ChartScroller minWidth={Math.max(WIDTH, GUTTER + RIGHT + bars.length * COLUMN_MIN)}>
          <svg
            role="img"
            aria-label={ariaLabel}
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            className="block h-auto w-full overflow-visible"
            data-chart="statement-bridge"
          >
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={GUTTER} x2={WIDTH - RIGHT} y1={y(tick)} y2={y(tick)} stroke="var(--rule)" />
                <text
                  x={GUTTER - 8}
                  y={y(tick)}
                  textAnchor="end"
                  dominantBaseline="middle"
                  fontSize="10"
                  fill="var(--muted)"
                  className="font-mono"
                >
                  {formatNumber(tick, 0)}
                </text>
              </g>
            ))}
            {bars.map((bar, index) => {
              const center = GUTTER + band * (index + 0.5);
              const top = y(Math.max(bar.from, bar.to));
              const height = Math.max(Math.abs(y(bar.from) - y(bar.to)), bar.value === 0 ? 0 : 1);
              const isActive = active === index;
              const next = bars[index + 1];
              const level = next ? y(connectorLevel(bars, index)) : null;
              return (
                <g key={bar.id || index} data-step={bar.kind}>
                  <rect
                    data-bar={bar.kind}
                    x={center - barWidth / 2}
                    y={top}
                    width={barWidth}
                    height={height}
                    rx="3"
                    fill={finColor(BRIDGE_ACCENT[bar.kind])}
                    stroke={isActive ? "var(--ink)" : "none"}
                    strokeWidth="2"
                    className="cursor-pointer"
                    onClick={() => select(index)}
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
                    />
                  ) : null}
                </g>
              );
            })}
            <line x1={GUTTER} x2={WIDTH - RIGHT} y1={y(0)} y2={y(0)} stroke="var(--ink)" data-zero-line="" />
          </svg>
          <div
            role="group"
            aria-label="Bridge line items"
            className="grid gap-1 pt-1.5"
            style={{
              paddingLeft: `${(GUTTER / WIDTH) * 100}%`,
              paddingRight: `${(RIGHT / WIDTH) * 100}%`,
              gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))`,
            }}
          >
            {bars.map((bar, index) => (
              <button
                key={bar.id || index}
                type="button"
                aria-pressed={active === index}
                title={bar.label}
                onClick={() => select(index)}
                onFocus={() => select(index)}
                className={cn(
                  "flex min-w-0 flex-col items-center gap-0.5 rounded-[6px] border px-1 py-1 text-center transition-colors duration-[140ms]",
                  active === index ? "border-[var(--ink)] bg-[var(--wash)]" : "border-transparent hover:border-[var(--line)]",
                )}
              >
                <span className="w-full truncate text-[11.5px] font-medium text-[var(--ink)]">{bar.label}</span>
                <span
                  className="font-mono text-[11px] font-semibold tabular-nums"
                  style={{ color: finColor(BRIDGE_ACCENT[bar.kind], "ink") }}
                >
                  {bridgeAmount(bar)}
                </span>
              </button>
            ))}
          </div>
        </ChartScroller>
      )}

      {bridge.consistent ? null : (
        <p role="note" className="text-[12.5px] text-[var(--danger)]">
          These figures do not add up: a subtotal or the total differs from the running total.
        </p>
      )}

      <div
        aria-live="polite"
        data-testid="bridge-explanation"
        className={cn(
          "flex min-h-[4.5rem] flex-col gap-1.5 rounded-[8px] border px-3.5 py-3",
          activeBar ? ACCENT_CLASS[BRIDGE_ACCENT[activeBar.kind]].soft : "border-[var(--rule)] bg-[var(--wash)]",
        )}
      >
        {activeBar ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em]",
                  ACCENT_CLASS[BRIDGE_ACCENT[activeBar.kind]].pill,
                )}
              >
                {KIND_LABEL[activeBar.kind]}
              </span>
              <span className="text-[14.5px] font-semibold text-[var(--ink)]">{activeBar.label}</span>
              <span
                className="font-mono text-[14px] font-semibold tabular-nums"
                style={{ color: finColor(BRIDGE_ACCENT[activeBar.kind], "ink") }}
              >
                {bridgeAmount(activeBar)}
                {u}
              </span>
            </div>
            <p className="text-[13.5px] leading-relaxed text-[var(--ink-2)]">
              {activeStep?.explanation.trim() || "The course material has no explanation for this line."}
            </p>
            <p className="font-mono text-[12px] tabular-nums text-[var(--muted)]">
              Running total after this line: {formatNumber(activeBar.runningTotal)}
              {u}
            </p>
          </>
        ) : (
          <p className="text-[13px] text-[var(--muted)]">
            Click a bar, or tab to its label, to read what that line means and how it moves the total.
          </p>
        )}
      </div>

      <WidgetInteractionBar interaction={interaction} accent="structure" shareLabel="Ask Tutor about this line" />

      <SourceChunkChips ids={sourceChunkIds} />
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
