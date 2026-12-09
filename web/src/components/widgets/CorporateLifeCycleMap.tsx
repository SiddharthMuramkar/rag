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
        <h3 className="min-w-0 break-words font-serif text-xl leading-snug text-foreground">{title}</h3>
        {FOCUS_DIMENSIONS.includes(focusDimension) ? (
          <Chip tone="accent" className="font-medium">
            Focus: {FOCUS_LABEL[focusDimension]}
          </Chip>
        ) : null}
      </div>

      {/* Horizontal timeline on md and up; the same stages stack vertically on phones. */}
      <ol aria-label="Corporate life cycle stages" className="relative flex flex-col gap-4 md:flex-row md:gap-0">
        <span
          aria-hidden
          className="absolute bottom-2 left-[0.4375rem] top-2 w-px bg-border md:bottom-auto md:left-2 md:right-2 md:top-[0.4375rem] md:h-px md:w-auto"
        />
        {LIFECYCLE_STAGES.map((stage) => {
          const active = isActive(stage);
          return (
            <li
              key={stage}
              aria-current={active ? "step" : undefined}
              data-active={active ? "true" : "false"}
              className="relative z-10 flex flex-1 items-start gap-3 md:flex-col md:items-center md:gap-2 md:text-center"
            >
              <span
                aria-hidden
                className={cn(
                  "mt-0.5 size-3.5 shrink-0 rounded-full border-2 md:mt-0",
                  active ? "border-accent bg-accent" : "border-border bg-background",
                )}
              />
              <span
                className={cn(
                  "text-sm leading-tight",
                  active ? "font-semibold text-foreground" : "text-muted-foreground",
                )}
              >
                {STAGE_LABEL[stage]}
              </span>
            </li>
          );
        })}
      </ol>

      {insights.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {insights.map((insight, index) => {
            const active = isActive(insight.stage);
            return (
              <article
                key={`${insight.stage}-${index}`}
                data-stage={insight.stage}
                className={cn(
                  "flex min-w-0 flex-col gap-2 rounded-md border bg-background p-3",
                  active ? "border-accent" : "border-border",
                )}
              >
                <span className={sectionLabelClass()}>{STAGE_LABEL[insight.stage]}</span>
                <h4 className="break-words font-serif text-base leading-snug text-foreground">
                  {insight.headline}
                </h4>
                <p className="text-sm leading-relaxed text-muted-foreground">{insight.detail}</p>
                {insight.keyMetric ? (
                  <p className="mt-auto font-mono text-sm tabular-nums text-foreground">{insight.keyMetric}</p>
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
