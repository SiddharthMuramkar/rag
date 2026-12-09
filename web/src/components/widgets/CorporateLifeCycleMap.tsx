import {
  FOCUS_DIMENSIONS,
  LIFECYCLE_STAGES,
  type CorporateLifeCycleMapProps,
  type FocusDimension,
  type LifecycleStage,
} from "@/lib/a2ui/schemas";
import {
  Chip,
  cn,
  sectionLabelClass,
  SourceChunkChips,
  WidgetCard,
  type WidgetActionHandler,
} from "./shared";

type Props = CorporateLifeCycleMapProps & { onAction?: WidgetActionHandler };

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

export function CorporateLifeCycleMap({
  title,
  activeStages,
  focusDimension,
  stageInsights,
  sourceChunkIds,
}: Props) {
  const isActive = (stage: LifecycleStage) => activeStages.includes(stage);
  const insights = [...stageInsights].sort(
    (a, b) => LIFECYCLE_STAGES.indexOf(a.stage) - LIFECYCLE_STAGES.indexOf(b.stage),
  );

  return (
    <WidgetCard name="CorporateLifeCycleMap" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 break-words font-display text-[21px] font-semibold leading-snug tracking-[-0.02em] text-[var(--ink)]">
          {title}
        </h3>
        {FOCUS_DIMENSIONS.includes(focusDimension) ? (
          <Chip tone="accent" className="font-medium">
            Focus: {FOCUS_LABEL[focusDimension]}
          </Chip>
        ) : null}
      </div>

      {/* Horizontal timeline when right pane is @md or wider; vertical rail when narrow. */}
      <ol
        aria-label="Corporate life cycle stages"
        className="relative flex flex-col gap-3.5 rounded-[8px] border border-[var(--rule)] bg-[var(--wash)] p-3.5 @md:flex-row @md:gap-0"
      >
        <span
          aria-hidden
          className="absolute bottom-5 left-[1.3125rem] top-5 w-px bg-[var(--line)] @md:bottom-auto @md:left-5 @md:right-5 @md:top-[1.3125rem] @md:h-px @md:w-auto"
        />
        {LIFECYCLE_STAGES.map((stage) => {
          const active = isActive(stage);
          return (
            <li
              key={stage}
              aria-current={active ? "step" : undefined}
              data-active={active ? "true" : "false"}
              className="relative z-10 flex flex-1 items-start gap-3 @md:flex-col @md:items-center @md:gap-2 @md:text-center"
            >
              <span
                aria-hidden
                className={cn(
                  "mt-0.5 size-3.5 shrink-0 rounded-full border-2 @md:mt-0",
                  active
                    ? "border-[var(--blue)] bg-[var(--blue)]"
                    : "border-[var(--line)] bg-[var(--paper)]",
                )}
              />
              <span
                className={cn(
                  "text-[12.5px] leading-tight",
                  active ? "font-semibold text-[var(--ink)]" : "text-[var(--muted)]",
                )}
              >
                {STAGE_LABEL[stage]}
              </span>
            </li>
          );
        })}
      </ol>

      {insights.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 @md:grid-cols-2">
          {insights.map((insight, index) => {
            const active = isActive(insight.stage);
            return (
              <article
                key={`${insight.stage}-${index}`}
                data-stage={insight.stage}
                className={cn(
                  "flex min-w-0 flex-col gap-2 rounded-[8px] border p-3.5",
                  active
                    ? "border-[var(--blue)]/50 bg-[var(--blue-wash)]/55"
                    : "border-[var(--rule)] bg-[var(--wash)]/50",
                )}
              >
                <span className={sectionLabelClass()}>{STAGE_LABEL[insight.stage]}</span>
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

      <SourceChunkChips ids={sourceChunkIds} />
    </WidgetCard>
  );
}
