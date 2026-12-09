import type { FormulaBreakdownCardProps } from "@/lib/a2ui/schemas";
import { formatNumber } from "@/lib/finance/format";
import {
  KatexFormula,
  sectionLabelClass,
  SourceChunkChips,
  WidgetCard,
  type WidgetActionHandler,
} from "./shared";
import { MarkdownAnswer } from "./MarkdownAnswer";

type Props = FormulaBreakdownCardProps & { onAction?: WidgetActionHandler };

export function FormulaBreakdownCard({
  title,
  latex,
  plainSummary,
  variables,
  workedExample,
  sourceChunkIds,
}: Props) {
  return (
    <WidgetCard name="FormulaBreakdownCard" className="flex flex-col gap-4">
      <h3 className="break-words font-display text-[21px] font-semibold leading-snug tracking-[-0.02em] text-[var(--ink)]">
        {title}
      </h3>

      <div className="rounded-[8px] border border-[var(--rule)] bg-[var(--wash)] px-3.5 py-2">
        <KatexFormula latex={latex} displayMode />
      </div>

      {plainSummary ? (
        <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">{plainSummary}</p>
      ) : null}

      {variables.length > 0 ? (
        <div className="flex flex-col gap-2">
          <span className={sectionLabelClass()}>Variables</span>
          <div className="max-w-full overflow-x-auto rounded-[8px] border border-[var(--line)]">
            <table className="w-full min-w-max border-collapse text-[13.5px]">
              <thead>
                <tr>
                  <th
                    scope="col"
                    className="border-b border-[var(--rule)] bg-[var(--wash)] px-3 py-2 text-left font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]"
                  >
                    Symbol
                  </th>
                  <th
                    scope="col"
                    className="border-b border-[var(--rule)] bg-[var(--wash)] px-3 py-2 text-left font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]"
                  >
                    Name
                  </th>
                  <th
                    scope="col"
                    className="border-b border-[var(--rule)] bg-[var(--wash)] px-3 py-2 text-left font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]"
                  >
                    Meaning
                  </th>
                  <th
                    scope="col"
                    className="border-b border-[var(--rule)] bg-[var(--wash)] px-3 py-2 text-left font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]"
                  >
                    Unit
                  </th>
                  <th
                    scope="col"
                    className="border-b border-[var(--rule)] bg-[var(--wash)] px-3 py-2 text-right font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]"
                  >
                    Example
                  </th>
                </tr>
              </thead>
              <tbody>
                {variables.map((variable, index) => (
                  <tr
                    key={`${variable.symbol}-${index}`}
                    className="hover:bg-[var(--wash)]/60"
                  >
                    <td className="border-t border-[var(--rule)] px-3 py-2 align-top font-mono font-medium text-[var(--blue)]">
                      {variable.symbol}
                    </td>
                    <td className="border-t border-[var(--rule)] px-3 py-2 align-top font-medium text-[var(--ink)]">
                      {variable.name}
                    </td>
                    <td className="border-t border-[var(--rule)] px-3 py-2 align-top text-[var(--muted)]">
                      {variable.meaning}
                    </td>
                    <td className="border-t border-[var(--rule)] px-3 py-2 align-top font-mono text-[12px] text-[var(--muted)]">
                      {variable.unit}
                    </td>
                    <td className="border-t border-[var(--rule)] px-3 py-2 text-right align-top font-mono tabular-nums text-[var(--ink)]">
                      {typeof variable.exampleValue === "number"
                        ? formatNumber(variable.exampleValue)
                        : variable.exampleValue}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {workedExample ? (
        <div className="flex flex-col gap-2 border-t border-[var(--rule)] pt-3">
          <span className={sectionLabelClass()}>Worked example</span>
          <MarkdownAnswer text={workedExample} />
        </div>
      ) : null}

      <SourceChunkChips ids={sourceChunkIds} />
    </WidgetCard>
  );
}
