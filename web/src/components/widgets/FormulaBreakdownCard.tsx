import type { FormulaBreakdownCardProps } from "@/lib/a2ui/schemas";
import { formatNumber } from "@/lib/finance/format";
import { KatexFormula, sectionLabelClass, SourceChunkChips, WidgetCard, type WidgetActionHandler } from "./shared";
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
      <h3 className="break-words font-serif text-xl leading-snug text-foreground">{title}</h3>

      <div className="rounded-md border border-border bg-background px-3">
        <KatexFormula latex={latex} displayMode />
      </div>

      {plainSummary ? (
        <p className="text-sm leading-relaxed text-foreground">{plainSummary}</p>
      ) : null}

      {variables.length > 0 ? (
        <div className="flex flex-col gap-2">
          <span className={sectionLabelClass()}>Variables</span>
          <div className="max-w-full overflow-x-auto rounded-md border border-border">
            <table className="w-full min-w-max border-collapse text-sm">
              <thead>
                <tr>
                  <th scope="col" className="border-b border-border bg-surface-muted px-3 py-2 text-left text-xs font-medium text-muted-foreground">
                    Symbol
                  </th>
                  <th scope="col" className="border-b border-border bg-surface-muted px-3 py-2 text-left text-xs font-medium text-muted-foreground">
                    Name
                  </th>
                  <th scope="col" className="border-b border-border bg-surface-muted px-3 py-2 text-left text-xs font-medium text-muted-foreground">
                    Meaning
                  </th>
                  <th scope="col" className="border-b border-border bg-surface-muted px-3 py-2 text-left text-xs font-medium text-muted-foreground">
                    Unit
                  </th>
                  <th scope="col" className="border-b border-border bg-surface-muted px-3 py-2 text-right text-xs font-medium text-muted-foreground">
                    Example
                  </th>
                </tr>
              </thead>
              <tbody>
                {variables.map((variable, index) => (
                  <tr key={`${variable.symbol}-${index}`}>
                    <td className="border-t border-border px-3 py-2 align-top font-mono text-foreground">
                      {variable.symbol}
                    </td>
                    <td className="border-t border-border px-3 py-2 align-top text-foreground">{variable.name}</td>
                    <td className="border-t border-border px-3 py-2 align-top text-muted-foreground">{variable.meaning}</td>
                    <td className="border-t border-border px-3 py-2 align-top text-muted-foreground">{variable.unit}</td>
                    <td className="border-t border-border px-3 py-2 text-right align-top font-mono tabular-nums text-foreground">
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
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          <span className={sectionLabelClass()}>Worked example</span>
          <MarkdownAnswer text={workedExample} />
        </div>
      ) : null}

      <SourceChunkChips ids={sourceChunkIds} />
    </WidgetCard>
  );
}
