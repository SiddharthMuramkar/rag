import { useState } from "react";
import {
  FOCUS_DIMENSIONS,
  LIFECYCLE_STAGES,
  type CorporateLifeCycleMapProps,
  type FocusDimension,
  type LifecycleStage,
} from "@/lib/a2ui/schemas";
import { triggerHaptic } from "@/lib/ios/haptics";
import {
  useWidgetInteraction,
  WidgetInteractionBar,
  type InteractionReport,
} from "@/components/studio/WidgetInteractionBar";
import { smoothPath } from "./charts";
import { WIDGET_GUIDES } from "./guides";
import {
  ACCENT_CLASS,
  cn,
  finColor,
  sectionLabelClass,
  WidgetCard,
  WidgetHeading,
  type FinAccent,
  type WidgetActionHandler,
} from "./shared";

type Props = CorporateLifeCycleMapProps & { onAction?: WidgetActionHandler };

const GUIDE = WIDGET_GUIDES.CorporateLifeCycleMap;

/** One vivid domain color per stage, startup violet through decline coral (SPEC 6.5). */
export const STAGE_ACCENT: Record<LifecycleStage, FinAccent> = {
  startup: "growth",
  young_growth: "equity",
  high_growth: "structure",
  mature_growth: "cash",
  mature_stable: "debt",
  decline: "risk",
};

/** What each stage looks like in general, when the lesson has no insight for it. */
export const STAGE_SUMMARY: Record<LifecycleStage, string> = {
  startup: "Little or no revenue and negative cash flow; owners and venture capital fund the losses.",
  young_growth: "Revenue starts growing fast, but cash flow stays negative as the firm invests ahead of growth.",
  high_growth: "Revenue grows quickly and operating income turns positive, while reinvestment keeps free cash flow thin.",
  mature_growth: "Growth slows, margins hold and free cash flow turns solidly positive; debt capacity opens up.",
  mature_stable: "Growth tracks the economy; large free cash flows support debt, dividends and buybacks.",
  decline: "Revenue shrinks and the firm returns cash to its owners as investment opportunities dry up.",
};

// The silhouette: stylized revenue and cash-flow paths over the six stages (shapes, not data).
// 360×104 keeps stage markers >=11px effective size and natural height >=84px on 375px portrait viewports.
const SIL_WIDTH = 360;
const SIL_HEIGHT = 104;
const REVENUE = [0.06, 0.2, 0.5, 0.78, 0.9, 0.62];
const CASH_FLOW = [-0.22, -0.3, -0.05, 0.38, 0.55, 0.3];

const STAGE_SHORT_MARKER: Record<LifecycleStage, string> = {
  startup: "1",
  young_growth: "2",
  high_growth: "3",
  mature_growth: "4",
  mature_stable: "5",
  decline: "6",
};

export const STAGE_LABEL: Record<LifecycleStage, string> = {
  startup: "Startup",
  young_growth: "Young growth",
  high_growth: "High growth",
  mature_growth: "Mature growth",
  mature_stable: "Mature stable",
  decline: "Decline",
};

export const FOCUS_LABEL: Record<FocusDimension, string> = {
  assets: "Assets",
  financing: "Financing",
  dividend: "Dividend",
  valuation: "Valuation",
  risk: "Risk",
};

function stageX(index: number): number {
  return (SIL_WIDTH / LIFECYCLE_STAGES.length) * (index + 0.5);
}

function silhouetteY(share: number): number {
  // Zero sits at 54% of the height; reserve bottom 22 units for stage marker labels.
  const zero = SIL_HEIGHT * 0.54;
  return zero - share * (zero - 10);
}

export function CorporateLifeCycleMap({
  title,
  activeStages,
  focusDimension,
  stageInsights,
  onAction,
}: Props) {
  const [selected, setSelected] = useState<LifecycleStage | null>(null);
  const selectStage = (stage: LifecycleStage) => {
    triggerHaptic("selection");
    setSelected(stage);
  };
  const isActive = (stage: LifecycleStage) => activeStages.includes(stage);
  const insights = [...stageInsights].sort(
    (a, b) => LIFECYCLE_STAGES.indexOf(a.stage) - LIFECYCLE_STAGES.indexOf(b.stage),
  );
  const focus = FOCUS_DIMENSIONS.includes(focusDimension) ? FOCUS_LABEL[focusDimension] : null;
  const selectedInsight = selected ? insights.find((insight) => insight.stage === selected) : undefined;
  const activeLabels = LIFECYCLE_STAGES.filter(isActive).map((stage) => STAGE_LABEL[stage]);

  const report: InteractionReport | null = selected
    ? {
        widget: "CorporateLifeCycleMap",
        interactionType: "stage_select",
        summary:
          `You selected the ${STAGE_LABEL[selected]} stage${focus ? ` (focus: ${focus})` : ""}` +
          (activeLabels.length
            ? `; this lesson's firm sits in ${activeLabels.join(" and ")}.`
            : "."),
        inputs: { stage: selected, ...(focus ? { focus: focusDimension } : {}) },
        outputs: {
          activeStages: LIFECYCLE_STAGES.filter(isActive).join(", "),
          headline: selectedInsight?.headline ?? null,
          keyMetric: selectedInsight?.keyMetric || null,
        },
      }
    : null;
  const interaction = useWidgetInteraction(report, onAction);

  const revenuePath = smoothPath(REVENUE.map((share, index) => [stageX(index), silhouetteY(share)] as const));
  const cashPath = smoothPath(CASH_FLOW.map((share, index) => [stageX(index), silhouetteY(share)] as const));
  const band = SIL_WIDTH / LIFECYCLE_STAGES.length;

  return (
    <WidgetCard
      name="CorporateLifeCycleMap"
      accent={GUIDE.accent}
      howToRead={GUIDE.howToRead}
      experimentPrompt={GUIDE.experimentPrompt}
      heading={<WidgetHeading title={title} subtitle={focus ? `Focus: ${focus}` : undefined} accent={GUIDE.accent} />}
    >
      <svg
        role="img"
        aria-label={`Revenue and cash flow across the corporate life cycle: revenue climbs from startup to a peak in maturity and falls in decline; cash flow is negative early, turns positive in high growth and peaks when mature.${
          activeLabels.length ? ` Highlighted: ${activeLabels.join(", ")}.` : ""
        }`}
        viewBox={`0 0 ${SIL_WIDTH} ${SIL_HEIGHT}`}
        className="block h-auto min-h-[84px] w-full"
        data-chart="life-cycle"
      >
        {LIFECYCLE_STAGES.map((stage, index) => (
          <rect
            key={stage}
            data-stage-band={stage}
            x={band * index + 1}
            y="2"
            width={band - 2}
            height={SIL_HEIGHT - 4}
            rx="6"
            fill={finColor(STAGE_ACCENT[stage], "bg")}
            stroke={selected === stage ? finColor(STAGE_ACCENT[stage]) : "none"}
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
            opacity={isActive(stage) || selected === stage ? 1 : 0.55}
            className="cursor-pointer transition-opacity duration-[140ms]"
            onClick={() => selectStage(stage)}
          />
        ))}
        <line
          x1="0"
          x2={SIL_WIDTH}
          y1={silhouetteY(0)}
          y2={silhouetteY(0)}
          stroke="var(--line)"
          strokeDasharray="4 4"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={revenuePath}
          fill="none"
          stroke="var(--fin-equity)"
          strokeWidth="2.5"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          className="pointer-events-none"
          data-line="revenue"
        />
        <path
          d={cashPath}
          fill="none"
          stroke="var(--fin-cash)"
          strokeWidth="2.5"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          className="pointer-events-none"
          data-line="cash-flow"
        />
        {LIFECYCLE_STAGES.map((stage, index) => (
          <g key={stage} className="pointer-events-none">
            <circle
              cx={stageX(index)}
              cy={silhouetteY(REVENUE[index])}
              r={isActive(stage) ? 6 : 4.5}
              fill={finColor(STAGE_ACCENT[stage])}
              stroke="var(--paper)"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
            <text
              x={stageX(index)}
              y={SIL_HEIGHT - 7}
              textAnchor="middle"
              fontSize="12.5"
              fontWeight={isActive(stage) || selected === stage ? "700" : "600"}
              fill={isActive(stage) || selected === stage ? finColor(STAGE_ACCENT[stage], "ink") : "var(--muted)"}
              className="font-mono"
              data-stage-marker={stage}
            >
              {STAGE_SHORT_MARKER[stage]}
            </text>
          </g>
        ))}
      </svg>
      <p aria-hidden className="-mt-2 flex gap-4 font-mono text-[12px] uppercase tracking-[0.06em] text-[var(--muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-[3px] w-4 rounded-full" style={{ backgroundColor: "var(--fin-equity)" }} />
          Revenue
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-[3px] w-4 rounded-full" style={{ backgroundColor: "var(--fin-cash)" }} />
          Cash flow
        </span>
      </p>

      {/* Responsive segmented stage rail: 2×3 touch grid on narrow panes, 6-col rail at @lg+. */}
      <ol
        aria-label="Corporate life cycle stages"
        className="lg-glass-segment grid grid-cols-2 gap-1.5 rounded-[12px] p-1.5 @lg:grid-cols-6 @lg:gap-1"
      >
        {LIFECYCLE_STAGES.map((stage) => {
          const active = isActive(stage);
          const accent = STAGE_ACCENT[stage];
          const isSelected = selected === stage;
          return (
            <li
              key={stage}
              aria-current={active ? "step" : undefined}
              data-active={active ? "true" : "false"}
              data-selected={isSelected ? "true" : undefined}
              className="flex min-w-0"
            >
              <button
                type="button"
                aria-pressed={isSelected}
                onClick={() => selectStage(stage)}
                className={cn(
                  "flex min-h-[44px] w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-left transition-all duration-[140ms] @lg:flex-col @lg:justify-center @lg:gap-1.5 @lg:px-1.5 @lg:py-2 @lg:text-center",
                  isSelected
                    ? "lg-glass-segment-active"
                    : "border border-transparent [@media(hover:hover)]:hover:bg-[var(--paper)]/50",
                )}
              >
                <span
                  aria-hidden
                  className="size-3 shrink-0 rounded-full border-2"
                  style={{
                    borderColor: finColor(accent),
                    backgroundColor: active || isSelected ? finColor(accent) : "var(--paper)",
                  }}
                />
                <span
                  className={cn(
                    "text-[12.5px] leading-tight",
                    active || isSelected ? "font-semibold text-[var(--ink)]" : "text-[var(--muted)]",
                  )}
                  style={active ? { color: finColor(accent, "ink") } : undefined}
                >
                  {STAGE_LABEL[stage]}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      {/* Synchronized active-stage summary directly below the rail so tapping any stage gives instant visible feedback. */}
      {selected ? (
        <div
          aria-live="polite"
          data-testid="stage-detail"
          className={cn(
            "flex flex-col gap-1.5 rounded-[12px] border px-3.5 py-3",
            ACCENT_CLASS[STAGE_ACCENT[selected]].soft,
          )}
        >
          <span className={cn("inline-flex items-center gap-1.5", sectionLabelClass(), ACCENT_CLASS[STAGE_ACCENT[selected]].text)}>
            <span
              aria-hidden
              className="size-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: finColor(STAGE_ACCENT[selected]) }}
            />
            {STAGE_LABEL[selected]}
            {isActive(selected) ? " · this lesson's firm" : ""}
          </span>
          {selectedInsight ? (
            <>
              <p className="font-display text-[15.5px] font-semibold leading-snug text-[var(--ink)]">
                {selectedInsight.headline}
              </p>
              <p className="text-[13.5px] leading-relaxed text-[var(--ink-2)]">{selectedInsight.detail}</p>
              {selectedInsight.keyMetric ? (
                <p className="font-mono text-[12px] font-medium tabular-nums text-[var(--ink)]">
                  {selectedInsight.keyMetric}
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-[13.5px] leading-relaxed text-[var(--ink-2)]">{STAGE_SUMMARY[selected]}</p>
          )}
        </div>
      ) : null}

      <WidgetInteractionBar interaction={interaction} accent={selected ? STAGE_ACCENT[selected] : "structure"} />

      {insights.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 @md:grid-cols-2">
          {insights.map((insight, index) => {
            const active = isActive(insight.stage);
            const isSelectedCard = selected === insight.stage;
            const accent = STAGE_ACCENT[insight.stage];
            return (
              <article
                key={`${insight.stage}-${index}`}
                data-stage={insight.stage}
                className={cn(
                  "fin-metric-tile flex min-w-0 flex-col gap-2 p-3.5 transition-all duration-[160ms]",
                  active && ACCENT_CLASS[accent].soft,
                  isSelectedCard && "ring-2 ring-offset-1 ring-offset-[var(--paper)]",
                )}
                style={isSelectedCard ? { ["--tw-ring-color" as string]: finColor(accent) } : undefined}
              >
                <span className={cn("inline-flex items-center gap-1.5", sectionLabelClass(), ACCENT_CLASS[accent].text)}>
                  <span
                    aria-hidden
                    className="size-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: finColor(accent) }}
                  />
                  {STAGE_LABEL[insight.stage]}
                  {active ? " · this lesson's firm" : ""}
                </span>
                <h4 className="break-words font-display text-[16px] font-semibold leading-snug text-[var(--ink)]">
                  {insight.headline}
                </h4>
                <p className="text-[13.5px] leading-relaxed text-[var(--muted)]">
                  {insight.detail}
                </p>
                {insight.keyMetric ? (
                  <p className="mt-auto border-t border-[var(--rule)] pt-2 font-mono text-[12.5px] font-medium tabular-nums text-[var(--ink)]">
                    {insight.keyMetric}
                  </p>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : null}
    </WidgetCard>
  );
}
