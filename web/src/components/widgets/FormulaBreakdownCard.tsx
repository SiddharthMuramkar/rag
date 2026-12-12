import { useState } from "react";
import type { FormulaBreakdownCardProps, FormulaVariable } from "@/lib/a2ui/schemas";
import { formatNumber } from "@/lib/finance/format";
import { triggerHaptic } from "@/lib/ios/haptics";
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
  useNarrowContainer,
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
  onAction,
}: Props) {
  const { ref: containerRef, isNarrow } = useNarrowContainer<HTMLDivElement>(448);
  const [focused, setFocused] = useState<number | null>(null);
  // A tab stop only while the variables table is wider than its pane (it holds no control of its own).
  const {
    ref: variablesRef,
    canScrollLeft,
    canScrollRight,
    focusProps: variablesProps,
  } = useOverflowFocus("Variables table", isNarrow);
  const focusedVariable = focused !== null ? variables[focused] : undefined;
  const interaction = useWidgetInteraction(focusedVariable ? variableReport(title, focusedVariable) : null, onAction);
  const showUnitColumn = variables.some((variable) => variable.unit.trim() !== "");
  const showExampleColumn = variables.some((variable) => exampleText(variable).trim() !== "");

  const toggleVariable = (index: number) => {
    triggerHaptic("selection");
    setFocused((current) => (current === index ? null : index));
  };

  return (
    <WidgetCard
      name="FormulaBreakdownCard"
      accent={GUIDE.accent}
      howToRead={variables.length > 0 ? GUIDE.howToRead : undefined}
      experimentPrompt={variables.length > 0 ? GUIDE.experimentPrompt : undefined}
      heading={<WidgetHeading title={title} accent={GUIDE.accent} />}
    >
      <div ref={containerRef} className="flex min-w-0 flex-col gap-4">
        <div
          data-formula-box=""
          className={cn(
            "min-w-0 rounded-[12px] border px-4 py-3 shadow-xs",
            ACCENT_CLASS.growth.soft,
          )}
        >
          <KatexFormula latex={latex} displayMode fadeColor={finColor("growth", "bg")} />
        </div>

        {plainSummary ? (
          <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">{plainSummary}</p>
        ) : null}

        {variables.length > 0 ? (
          <div className="flex min-w-0 flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={sectionLabelClass()}>Variables</span>
              <div role="group" aria-label="Formula variables" className="flex flex-wrap gap-2">
                {variables.map((variable, index) => {
                  const accent = variableAccent(index);
                  const isFocused = focused === index;
                  return (
                    <button
                      key={`${variable.symbol}-${index}`}
                      type="button"
                      aria-pressed={isFocused}
                      aria-label={`${variable.symbol}: ${variable.name}`}
                      onClick={() => toggleVariable(index)}
                      className={cn(
                        "fin-pill-glass min-h-[44px] min-w-[44px] justify-center border px-3 py-2 font-mono text-[13.5px] font-semibold transition-all duration-[140ms] @md:min-h-8 @md:min-w-8 @md:px-2.5 @md:py-1 @md:text-[12.5px]",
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
            </div>
            {focusedVariable ? (
              <p
                aria-live="polite"
                data-testid="variable-detail"
                className={cn(
                  "rounded-[12px] border px-3.5 py-2.5 text-[13.5px] leading-relaxed text-[var(--ink)]",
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
            {isNarrow ? (
              <div data-testid="variables-cards" className="flex flex-col gap-2">
                {variables.map((variable, index) => {
                  const accent = variableAccent(index);
                  const isFocused = focused === index;
                  const example = exampleText(variable);
                  return (
                    <button
                      key={`card-${variable.symbol}-${index}`}
                      type="button"
                      aria-pressed={isFocused}
                      aria-label={`Inspect ${variable.symbol}, ${variable.name}`}
                      onClick={() => toggleVariable(index)}
                      className={cn(
                        "fin-metric-tile flex min-h-[52px] w-full flex-col gap-1.5 px-3.5 py-2.5 text-left transition-all duration-[140ms]",
                        isFocused && cn(ACCENT_CLASS[accent].soft, "ring-2 ring-offset-1 ring-offset-[var(--paper)]"),
                      )}
                      style={isFocused ? { ["--tw-ring-color" as string]: finColor(accent) } : undefined}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={cn(
                              "fin-pill-glass shrink-0 border px-2 py-0.5 font-mono text-[12px] font-semibold",
                              ACCENT_CLASS[accent].pill,
                            )}
                          >
                            {variable.symbol}
                          </span>
                          <span className="min-w-0 break-words text-[13.5px] font-semibold text-[var(--ink)]">
                            {variable.name}
                          </span>
                        </div>
                        {example ? (
                          <span className="shrink-0 font-mono text-[13px] font-semibold tabular-nums text-[var(--ink)]">
                            {example}
                          </span>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-baseline justify-between gap-2 text-[12.5px] text-[var(--muted)]">
                        <span className="min-w-0 flex-1 break-words leading-snug">{variable.meaning}</span>
                        {variable.unit.trim() ? (
                          <span className="fin-pill-glass shrink-0 border border-[var(--rule)] bg-[var(--wash)] px-1.5 py-0 font-mono text-[11px] font-medium text-[var(--muted)]">
                            {variable.unit}
                          </span>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="relative min-w-0 max-w-full">
                <div
                  ref={variablesRef}
                  {...variablesProps}
                  className="studio-scroll max-w-full overflow-x-auto overscroll-x-contain rounded-[12px] border border-[var(--line)]"
                >
                  <table className="w-full border-collapse text-[13.5px]">
                    <caption className="sr-only">The variables of this formula</caption>
                    <thead>
                      <tr>
                        <th
                          scope="col"
                          className={cn(
                            "sticky left-0 z-10 whitespace-nowrap border-b border-[var(--rule)] bg-[var(--wash)] px-3 py-2 text-left font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]",
                            canScrollLeft && "border-r border-[var(--line)]",
                          )}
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
                        {showUnitColumn ? (
                          <th
                            scope="col"
                            className="whitespace-nowrap border-b border-[var(--rule)] bg-[var(--wash)] px-3 py-2 text-left font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]"
                          >
                            Unit
                          </th>
                        ) : null}
                        {showExampleColumn ? (
                          <th
                            scope="col"
                            className="whitespace-nowrap border-b border-[var(--rule)] bg-[var(--wash)] px-3 py-2 text-right font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]"
                          >
                            Example
                          </th>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody>
                      {variables.map((variable, index) => {
                        const accent = variableAccent(index);
                        const isFocused = focused === index;
                        return (
                          <tr
                            key={`${variable.symbol}-${index}`}
                            data-focused={isFocused ? "true" : undefined}
                            className={cn(
                              "transition-colors duration-[120ms]",
                              isFocused && ACCENT_CLASS[accent].soft,
                            )}
                          >
                            <th
                              scope="row"
                              className={cn(
                                "sticky left-0 z-10 whitespace-nowrap border-t border-[var(--rule)] px-3 py-2 text-left align-top font-mono font-semibold",
                                canScrollLeft && "border-r border-[var(--line)]",
                                isFocused ? ACCENT_CLASS[accent].soft : "bg-[var(--paper)]",
                              )}
                              style={{ color: finColor(accent, "ink") }}
                            >
                              {variable.symbol}
                            </th>
                            <td className="min-w-[100px] break-words border-t border-[var(--rule)] px-3 py-2 align-top font-medium text-[var(--ink)]">
                              {variable.name}
                            </td>
                            <td className="min-w-[140px] break-words border-t border-[var(--rule)] px-3 py-2 align-top text-[var(--muted)]">
                              {variable.meaning}
                            </td>
                            {showUnitColumn ? (
                              <td className="whitespace-nowrap border-t border-[var(--rule)] px-3 py-2 align-top font-mono text-[12px] text-[var(--muted)]">
                                {variable.unit}
                              </td>
                            ) : null}
                            {showExampleColumn ? (
                              <td className="whitespace-nowrap border-t border-[var(--rule)] px-3 py-2 text-right align-top font-mono tabular-nums text-[var(--ink)]">
                                {exampleText(variable)}
                              </td>
                            ) : null}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {canScrollLeft ? (
                  <span
                    aria-hidden
                    data-scroll-fade="left"
                    className="pointer-events-none absolute inset-y-0 left-0 w-8 rounded-l-[12px]"
                    style={{ background: "linear-gradient(to left, transparent, var(--paper))" }}
                  />
                ) : null}
                {canScrollRight ? (
                  <span
                    aria-hidden
                    data-scroll-fade="right"
                    className="pointer-events-none absolute inset-y-0 right-0 w-8 rounded-r-[12px]"
                    style={{ background: "linear-gradient(to right, transparent, var(--paper))" }}
                  />
                ) : null}
              </div>
            )}
          </div>
        ) : null}

        {workedExample ? (
          <div
            data-worked-example=""
            className="fin-metric-tile min-w-0 flex flex-col gap-2 px-3.5 py-3"
          >
            <span className={cn("inline-flex items-center gap-1.5", sectionLabelClass(), ACCENT_CLASS.growth.text)}>
              <span
                aria-hidden
                className="size-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: finColor("growth") }}
              />
              Worked example
            </span>
            <MarkdownAnswer text={workedExample} size="sm" />
          </div>
        ) : null}
      </div>
    </WidgetCard>
  );
}
