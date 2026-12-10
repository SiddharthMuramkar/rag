import type { CashFlowTimelineChartProps } from "@/lib/a2ui/schemas";
import { computeCashFlowTimeline } from "@/lib/finance/calculators";
import { formatNumber } from "@/lib/finance/format";
import { SourceChunkChips, WidgetCard, type WidgetActionHandler } from "./shared";
import {
  bodyCellClass,
  ChartTable,
  ExperimentPrompt,
  rowHeadClass,
  WidgetHeading,
} from "./ChartTable";

type Props = CashFlowTimelineChartProps & { onAction?: WidgetActionHandler };

const shown = (value: number | null) => (value === null ? "—" : formatNumber(value));

/** Each year's cash flow beside its present value, and what they add up to today (pure SVG in M6). */
export function CashFlowTimelineChart({
  title,
  subtitle,
  unit,
  discountRate,
  terminalGrowth,
  initialOutflow,
  periods,
  experimentPrompt,
  sourceChunkIds,
}: Props) {
  const timeline = computeCashFlowTimeline({
    discountRate,
    terminalGrowth,
    initialOutflow,
    periods,
  });
  const outflow = Math.abs(initialOutflow);
  return (
    <WidgetCard name="CashFlowTimelineChart" className="flex flex-col gap-3.5">
      <WidgetHeading title={title} subtitle={subtitle} />
      <p className="text-[13px] text-[var(--muted)]">
        Discount rate {formatNumber(discountRate)}% · terminal growth {formatNumber(terminalGrowth)}%
        {outflow > 0 ? ` · initial outflow ${formatNumber(outflow)} ${unit}` : ""}
      </p>
      <ChartTable
        caption="Cash flows and their present values"
        head={["Period", `Cash flow (${unit})`, `Present value (${unit})`]}
      >
        {timeline.bars.map((bar, index) => (
          <tr key={`${index}-${bar.label}`} data-terminal={bar.isTerminal ? "true" : undefined}>
            <th scope="row" className={rowHeadClass}>
              {bar.label}
            </th>
            <td className={bodyCellClass}>{shown(bar.nominal)}</td>
            <td className={bodyCellClass}>{shown(bar.presentValue)}</td>
          </tr>
        ))}
      </ChartTable>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13.5px]">
        <dt className="text-[var(--muted)]">Total present value</dt>
        <dd className="font-mono tabular-nums" data-testid="timeline-total">
          {shown(timeline.totalPresentValue)} {unit}
        </dd>
        {outflow > 0 ? (
          <>
            <dt className="text-[var(--muted)]">Net present value</dt>
            <dd className="font-mono tabular-nums">
              {shown(timeline.netPresentValue)} {unit}
            </dd>
          </>
        ) : null}
        {timeline.terminalShare !== null ? (
          <>
            <dt className="text-[var(--muted)]">Terminal value share</dt>
            <dd className="font-mono tabular-nums">{formatNumber(timeline.terminalShare, 1)}%</dd>
          </>
        ) : null}
      </dl>
      <ExperimentPrompt text={experimentPrompt} />
      <SourceChunkChips ids={sourceChunkIds} />
    </WidgetCard>
  );
}
