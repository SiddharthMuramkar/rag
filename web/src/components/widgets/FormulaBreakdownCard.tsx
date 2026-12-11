import { useState } from "react";
import type { FormulaBreakdownCardProps, FormulaVariable } from "@/lib/a2ui/schemas";
import { formatNumber } from "@/lib/finance/format";
import {
  useWidgetInteraction,
  WidgetInteractionBar,
  type InteractionReport,
} from "@/components/studio/WidgetInteractionBar";
import { WIDGET_GUIDES } from "./guides";
import {
  ACCENT_CLASS,
  cn,
  FIN_ACCENTS,
  finColor,
  KatexFormula,
  sectionLabelClass,
  SourceChunkChips,
  WidgetCard,
  WidgetHeading,
  type FinAccent,
  type WidgetActionHandler,
} from "./shared";
import { useOverflowFocus } from "./useOverflowFocus";
import { MarkdownAnswer } from "./MarkdownAnswer";

type Props = FormulaBreakdownCardProps & { onAction?: WidgetActionHandler };

const GUIDE = WIDGET_GUIDES.FormulaBreakdownCard;

/** Each variable gets its own domain color, in a fixed order, so a chip and its table row match. */
export function variableAccent(index: number): FinAccent {
  const order: readonly FinAccent[] = ["equity", "cash", "debt", "growth", "structure", "risk"];
  return order[index % order.length] ?? FIN_ACCENTS[0];
}

function exampleText(variable: FormulaVariable): string {
  return typeof variable.exampleValue === "number" ? formatNumber(variable.exampleValue) : variable.exampleValue;
}

/** The report of a variable the learner opened: what it means and its value in the worked example. */
export function variableReport(title: string, variable: FormulaVariable): InteractionReport {
  const example = exampleText(variable);
  const unit = variable.unit && typeof variable.exampleValue === "number" ? ` ${variable.unit}` : "";
  return {
    widget: "FormulaBreakdownCard",
    interactionType: "scenario_select",
    summary:
      `You opened ${variable.symbol} (${variable.name}) in ${title}: ${variable.meaning}` +
      (example ? `; in the example it is ${example}${unit}.` : "."),
    inputs: { symbol: variable.symbol, variable: variable.name },
    outputs: { exampleValue: variable.exampleValue === "" ? null : variable.exampleValue, unit: variable.unit || null },
  };
}

export function FormulaBreakdownCard({
  title,
  latex,
  plainSummary,
  variables,
  workedExample,
  sourceChunkIds,
  onAction,
}: Props) {
  const [focused, setFocused] = useState<number | null>(null);
  // A tab stop only while the variables table is wider than its pane (it holds no control of its own).
  const { ref: variablesRef, focusProps: variablesProps } = useOverflowFocus("Variables table");
  const focusedVariable = focused !== null ? variables[focused] : undefined;
  const interaction = useWidgetInteraction(focusedVariable ? variableReport(title, focusedVariable) : null, onAction);
  return (
    <WidgetCard
      name="FormulaBreakdownCard"
      accent={GUIDE.accent}
      categoryLabel={GUIDE.categoryLabel}
      howToRead={variables.length > 0 ? GUIDE.howToRead : undefined}
      experimentPrompt={variables.length > 0 ? GUIDE.experimentPrompt : undefined}
      heading={<WidgetHeading title={title} />}
      className="flex flex-col gap-4"
    >
      <div
        data-formula-box=""
        className={cn("rounded-[10px] border border-l-[4px] px-4 py-2.5", ACCENT_CLASS.growth.soft)}
        style={{ borderLeftColor: finColor("growth") }}
      >
        <KatexFormula latex={latex} displayMode />
      </div>

      {variables.length > 0 ? (
        <div className="flex flex-col gap-2">
          <div role="group" aria-label="Formula variables" className="flex flex-wrap gap-1.5">
            {variables.map((variable, index) => {
              const accent = variableAccent(index);
              const isFocused = focused === index;
              return (
                <button
                  key={`${variable.symbol}-${index}`}
                  type="button"
                  aria-pressed={isFocused}
                  aria-label={`${variable.symbol}: ${variable.name}`}
                  onClick={() => setFocused(isFocused ? null : index)}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 font-mono text-[12.5px] font-semibold transition-colors duration-[140ms]",
                    ACCENT_CLASS[accent].pill,
                    isFocused && "ring-2 ring-offset-1 ring-offset-[var(--paper)]",
                  )}
                  style={isFocused ? { ["--tw-ring-color" as string]: finColor(accent) } : undefined}
                >
                  {variable.symbol}
                </button>
              );
            })}
          </div>
          {focusedVariable ? (
            <p
              aria-live="polite"
              data-testid="variable-detail"
              className={cn(
                "rounded-[8px] border px-3 py-2 text-[13.5px] leading-relaxed",
                ACCENT_CLASS[variableAccent(focused ?? 0)].soft,
              )}
            >
              <span className="font-semibold">{focusedVariable.name}</span>: {focusedVariable.meaning}
              {exampleText(focusedVariable) ? (
                <>
                  {" "}
                  In the example it is{" "}
                  <span className="font-mono font-semibold">
                    {exampleText(focusedVariable)}
                    {focusedVariable.unit && typeof focusedVariable.exampleValue === "number"
                      ? ` ${focusedVariable.unit}`
                      : ""}
                  </span>
                  .
                </>
              ) : null}
            </p>
          ) : null}
          {interaction.canShare ? (
            <WidgetInteractionBar
              interaction={interaction}
              accent="growth"
              shareLabel="Ask Tutor about this variable"
            />
          ) : null}
        </div>
      ) : null}

      {plainSummary ? (
        <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">{plainSummary}</p>
      ) : null}

      {variables.length > 0 ? (
        <div className="flex flex-col gap-2">
          <span className={sectionLabelClass()}>Variables</span>
          <div
            ref={variablesRef}
            {...variablesProps}
            className="max-w-full overflow-x-auto rounded-[8px] border border-[var(--line)]"
          >
            <table className="w-full min-w-max border-collapse text-[13.5px]">
              <caption className="sr-only">The variables of this formula</caption>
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
                    data-focused={focused === index ? "true" : undefined}
                    className={cn("hover:bg-[var(--wash)]/60", focused === index && ACCENT_CLASS[variableAccent(index)].soft)}
                  >
                    <th
                      scope="row"
                      className="border-t border-[var(--rule)] px-3 py-2 text-left align-top font-mono font-semibold"
                      style={{ color: finColor(variableAccent(index), "ink") }}
                    >
                      {variable.symbol}
                    </th>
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
                      {exampleText(variable)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {workedExample ? (
        <div
          data-worked-example=""
          className={cn("flex flex-col gap-2 rounded-[10px] border px-3.5 py-3", ACCENT_CLASS.growth.soft)}
        >
          <span className={cn(sectionLabelClass(), ACCENT_CLASS.growth.text)}>Worked example: plug in the numbers</span>
          <MarkdownAnswer text={workedExample} />
        </div>
      ) : null}

      <SourceChunkChips ids={sourceChunkIds} />
    </WidgetCard>
  );
}
