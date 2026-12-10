import type { FinancialStatementBridgeProps } from "@/lib/a2ui/schemas";
import { computeStatementBridge } from "@/lib/finance/calculators";
import { formatNumber } from "@/lib/finance/format";
import { Chip, cn, SourceChunkChips, WidgetCard, type WidgetActionHandler } from "./shared";
import { ExperimentPrompt, WidgetHeading } from "./ChartTable";

type Props = FinancialStatementBridgeProps & { onAction?: WidgetActionHandler };

function signed(value: number, kind: string): string {
  if (kind === "add") return `+${formatNumber(value)}`;
  if (kind === "subtract") return `−${formatNumber(Math.abs(value))}`;
  return formatNumber(value);
}

/** One figure walked to another, line by line (the waterfall in M6). */
export function FinancialStatementBridge({
  title,
  subtitle,
  unit,
  modeLabel,
  steps,
  experimentPrompt,
  sourceChunkIds,
}: Props) {
  const bridge = computeStatementBridge(steps);
  return (
    <WidgetCard name="FinancialStatementBridge" className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone="accent" className="font-medium">
          {modeLabel}
        </Chip>
        <Chip title="Unit">{unit}</Chip>
      </div>
      <WidgetHeading title={title} subtitle={subtitle} />
      <ol className="flex flex-col rounded-[8px] border border-[var(--line)]">
        {bridge.bars.map((bar, index) => {
          const level = bar.kind === "start" || bar.kind === "subtotal" || bar.kind === "total";
          return (
            <li
              key={bar.id}
              data-kind={bar.kind}
              className={cn(
                "flex flex-col gap-0.5 px-3 py-2",
                index > 0 && "border-t border-[var(--rule)]",
                level && "bg-[var(--wash)]",
              )}
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className={cn("text-[14px]", level && "font-semibold")}>{bar.label}</span>
                <span className="font-mono text-[14px] tabular-nums">{signed(bar.value, bar.kind)}</span>
              </div>
              {steps[index]?.explanation ? (
                <p className="text-[12.5px] text-[var(--muted)]">{steps[index].explanation}</p>
              ) : null}
            </li>
          );
        })}
      </ol>
      {bridge.consistent ? null : (
        <p role="note" className="text-[12.5px] text-[var(--danger)]">
          These figures do not add up: a subtotal or the total differs from the running total.
        </p>
      )}
      <ExperimentPrompt text={experimentPrompt} />
      <SourceChunkChips ids={sourceChunkIds} />
    </WidgetCard>
  );
}
