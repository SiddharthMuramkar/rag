import type { CapitalStructureCurveChartProps } from "@/lib/a2ui/schemas";
import { computeCapitalStructureCurve } from "@/lib/finance/calculators";
import { formatNumber } from "@/lib/finance/format";
import { cn, SourceChunkChips, WidgetCard, type WidgetActionHandler } from "./shared";
import {
  bodyCellClass,
  ChartTable,
  ExperimentPrompt,
  rowHeadClass,
  WidgetHeading,
} from "./ChartTable";

type Props = CapitalStructureCurveChartProps & { onAction?: WidgetActionHandler };

/** The cost of capital at each debt ratio, with the lowest WACC marked (the U-curve in M6). */
export function CapitalStructureCurveChart({
  title,
  subtitle,
  firmName,
  currentDebtRatio,
  unleveredValue,
  points,
  experimentPrompt,
  sourceChunkIds,
}: Props) {
  const curve = computeCapitalStructureCurve({ points, currentDebtRatio });
  const optimal = curve.optimal;
  return (
    <WidgetCard name="CapitalStructureCurveChart" className="flex flex-col gap-3.5">
      <WidgetHeading title={title} subtitle={subtitle} />
      <p className="text-[13px] text-[var(--muted)]">
        {firmName}: debt ratio today {formatNumber(currentDebtRatio)}%
        {curve.current ? `, WACC ${formatNumber(curve.current.wacc)}%` : ""} · value with no debt{" "}
        {formatNumber(unleveredValue)}
      </p>
      <ChartTable
        caption="Cost of capital and firm value by debt ratio"
        head={["Debt ratio", "Rating", "Cost of equity", "After-tax cost of debt", "WACC", "Firm value"]}
      >
        {curve.points.map((point) => {
          const lowest = optimal !== null && point.debtRatio === optimal.debtRatio;
          return (
            <tr
              key={point.debtRatio}
              data-optimal={lowest ? "true" : undefined}
              className={cn(lowest && "bg-[var(--blue-wash)]")}
            >
              <th scope="row" className={rowHeadClass}>
                {formatNumber(point.debtRatio)}%
              </th>
              <td className={bodyCellClass}>{point.creditRating}</td>
              <td className={bodyCellClass}>{formatNumber(point.costOfEquity)}%</td>
              <td className={bodyCellClass}>{formatNumber(point.afterTaxCostOfDebt)}%</td>
              <td className={cn(bodyCellClass, lowest && "font-semibold")}>
                {formatNumber(point.wacc)}%
              </td>
              <td className={bodyCellClass}>{formatNumber(point.firmValue, 1)}</td>
            </tr>
          );
        })}
      </ChartTable>
      {optimal ? (
        <p className="text-[13.5px] text-[var(--ink)]" data-testid="curve-optimal">
          The WACC is lowest, {formatNumber(optimal.wacc)}%, at a {formatNumber(optimal.debtRatio)}% debt
          ratio ({optimal.creditRating} rating).
        </p>
      ) : null}
      <ExperimentPrompt text={experimentPrompt} />
      <SourceChunkChips ids={sourceChunkIds} />
    </WidgetCard>
  );
}
