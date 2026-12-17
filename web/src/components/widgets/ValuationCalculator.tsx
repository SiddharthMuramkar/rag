import { useId, useState } from "react";
import { RotateCcw, Sparkles } from "lucide-react";
import type { CalculatorInput, CalculatorOutput, ValuationCalculatorProps } from "@/lib/a2ui/schemas";
import { evaluateOutput } from "@/lib/finance/calculators";
import { formatNumber } from "@/lib/finance/format";
import {
  useLessonWidget,
  useWidgetInteraction,
  WidgetInteractionBar,
  type InteractionReport,
} from "@/components/studio/WidgetInteractionBar";
import { ChartSlider, relativeChange } from "./charts";
import { PRESET_GUIDES } from "./guides";
import {
  ACCENT_CLASS,
  buttonClass,
  cn,
  DeltaBadge,
  finColor,
  KatexFormula,
  MetricTile,
  sectionLabelClass,
  WidgetCard,
  WidgetHeading,
  type FinAccent,
  type WidgetActionHandler,
} from "./shared";

type Props = ValuationCalculatorProps & { onAction?: WidgetActionHandler };

/**
 * values: committed numbers. drafts: the raw text typed into a number box, kept while the user
 * types (for example "-" or an empty box) and dropped on blur or when the slider moves.
 */
type ValueState = {
  basis: string;
  values: Record<string, number>;
  drafts: Record<string, string>;
};

/** Identifies the course values the props carry. A new basis starts from the new props. */
function basisOf(inputs: readonly CalculatorInput[]): string {
  return inputs.map((input) => `${input.key}=${input.value}`).join("|");
}

function courseValues(inputs: readonly CalculatorInput[]): Record<string, number> {
  return Object.fromEntries(inputs.map((input) => [input.key, input.value]));
}

function freshState(inputs: readonly CalculatorInput[], basis: string): ValueState {
  return { basis, values: courseValues(inputs), drafts: {} };
}

/** Outputs where a fall is good news: costs and the WACC. */
export function lowerIsBetter(output: Pick<CalculatorOutput, "key" | "formulaKey">): boolean {
  return /wacc|cost/i.test(`${output.key} ${output.formulaKey}`);
}

/**
 * The change of an output against the course value: percentage points for a percent output, a relative
 * change in percent otherwise (absolute when the course value is zero). Null without both values.
 */
export function outputDelta(
  unit: string,
  value: number | null,
  base: number | null,
): { delta: number; unit: string } | null {
  if (value === null || base === null) return null;
  if (unit.trim() === "%") return { delta: value - base, unit: " pts" };
  const relative = relativeChange(value, base);
  if (relative !== null) return { delta: relative, unit: "%" };
  return { delta: value - base, unit: unit ? ` ${unit}` : "" };
}

/** Parses a number box's text. Null unless it is a finite number (empty, "-", "1e" are not). */
function parseDraft(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function ValuationCalculator({
  preset,
  title,
  subtitle,
  formulaLatex,
  inputs,
  outputs,
  assumptionsNote,
  onAction,
}: Props) {
  const idBase = useId();
  const lesson = useLessonWidget();
  const basis = basisOf(inputs);
  const [state, setState] = useState<ValueState>(() => freshState(inputs, basis));
  // Props with new course values start a fresh state. Derived during render, no effect needed.
  const current: ValueState = state.basis === basis ? state : freshState(inputs, basis);
  const values = current.values;
  const drafts = current.drafts;

  // Slider and reset: commit the value and drop any typed draft for that box.
  const setValue = (key: string, next: number) => {
    setState((previous) => {
      const base = previous.basis === basis ? previous : freshState(inputs, basis);
      const nextDrafts = { ...base.drafts };
      delete nextDrafts[key];
      return { basis, values: { ...base.values, [key]: next }, drafts: nextDrafts };
    });
  };

  // Number box: keep the typed text as the draft. Commit only while it parses to a finite number,
  // so a "-" or an empty box does not reset the committed value.
  const typeValue = (key: string, raw: string) => {
    setState((previous) => {
      const base = previous.basis === basis ? previous : freshState(inputs, basis);
      const parsed = parseDraft(raw);
      return {
        basis,
        values: parsed === null ? base.values : { ...base.values, [key]: parsed },
        drafts: { ...base.drafts, [key]: raw },
      };
    });
  };

  // Blur: drop the draft, so the box shows the committed value again.
  const finishTyping = (key: string) => {
    setState((previous) => {
      if (previous.drafts[key] === undefined) return previous;
      const nextDrafts = { ...previous.drafts };
      delete nextDrafts[key];
      return { ...previous, drafts: nextDrafts };
    });
  };

  const reset = () => {
    setState(freshState(inputs, basis));
  };

  const guide = PRESET_GUIDES[preset];
  const accent: FinAccent = guide.accent;
  const baseValues = courseValues(inputs);
  const outputValues = outputs.map((output) => ({
    output,
    value: evaluateOutput(preset, output.formulaKey, values),
    base: evaluateOutput(preset, output.formulaKey, baseValues),
  }));
  const changedInputs = inputs.filter(
    (input) => (values[input.key] ?? input.value) !== input.value,
  );
  const report: InteractionReport | null =
    changedInputs.length > 0
      ? {
          widget: "ValuationCalculator",
          interactionType: "slider_change",
          summary: calculatorSummary(changedInputs, values, outputValues),
          inputs: Object.fromEntries(
            inputs.map((input) => [input.key, values[input.key] ?? input.value]),
          ),
          outputs: Object.fromEntries(outputValues.map(({ output, value }) => [output.key, value])),
          baselineOutputs: Object.fromEntries(
            outputValues.map(({ output, base }) => [output.key, base]),
          ),
        }
      : null;
  const interaction = useWidgetInteraction(report, onAction);

  const ask = () => {
    const liveInputs = Object.fromEntries(
      inputs.map((input) => [input.key, values[input.key] ?? input.value]),
    );
    const liveOutputs = Object.fromEntries(
      outputValues.map(({ output, value }) => [output.key, value]),
    );
    onAction?.("ask_scenario_followup", {
      preset,
      title,
      inputs: liveInputs,
      outputs: liveOutputs,
    });
  };

  const trimmedFormula = formulaLatex.trim();
  const isDirty = changedInputs.length > 0;

  const dockSecondaryAction = (
    <>
      <button
        type="button"
        disabled={!isDirty}
        className={buttonClass("secondary", "h-8 py-1 text-[12.5px]")}
        onClick={reset}
      >
        <RotateCcw aria-hidden className="size-3.5" />
        Reset to Course Values
      </button>
      {lesson === null ? (
        <button
          type="button"
          className={buttonClass("primary", "h-8 py-1 text-[12.5px]")}
          onClick={ask}
        >
          <Sparkles aria-hidden className="size-3.5" />
          Ask Tutor about this scenario
        </button>
      ) : null}
    </>
  );

  return (
    <WidgetCard
      name="ValuationCalculator"
      accent={accent}
      howToRead={guide.howToRead}
      experimentPrompt={guide.experimentPrompt}
      heading={<WidgetHeading title={title} subtitle={subtitle} accent={accent} />}
    >
      {trimmedFormula ? (
        <div
          className={cn("min-w-0 rounded-[12px] border px-3.5 py-2.5", ACCENT_CLASS[accent].soft)}
        >
          <KatexFormula latex={trimmedFormula} displayMode fadeColor={finColor(accent, "bg")} />
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 @lg:grid-cols-2">
        {inputs.map((input) => {
          const value = values[input.key] ?? input.value;
          const rangeId = `${idBase}-${input.key}-range`;
          const descriptionId = `${idBase}-${input.key}-desc`;
          return (
            <ChartSlider
              key={input.key}
              id={rangeId}
              label={input.label}
              value={value}
              min={input.min}
              max={input.max}
              step={input.step}
              unit={input.unit}
              accent={accent}
              baselineValue={input.value}
              valueText={[formatNumber(value), input.unit].filter(Boolean).join(" ")}
              description={input.description}
              descriptionId={descriptionId}
              onChange={(next) => setValue(input.key, next)}
              trailing={
                <div className="lg-glass-input inline-flex shrink-0 items-center gap-1 px-2 py-0.5">
                  <input
                    type="number"
                    aria-label={`${input.label} value`}
                    min={input.min}
                    max={input.max}
                    step={input.step}
                    value={drafts[input.key] ?? String(value)}
                    onChange={(event) => typeValue(input.key, event.target.value)}
                    onBlur={() => finishTyping(input.key)}
                    className="w-16 bg-transparent text-right font-mono text-[12.5px] font-semibold tabular-nums text-[var(--ink)] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  {input.unit ? (
                    <span className="font-mono text-[11px] font-medium text-[var(--muted)]">
                      {input.unit}
                    </span>
                  ) : null}
                </div>
              }
            />
          );
        })}
      </div>

      <div aria-live="polite" className="grid grid-cols-1 gap-3 @md:grid-cols-2">
        {outputValues.map(({ output, value, base }) => {
          const kpiAccent: FinAccent | undefined = output.highlight ? accent : undefined;
          const change = outputDelta(output.unit, value, base);
          return (
            <MetricTile
              key={output.key}
              label={output.label}
              accent={kpiAccent}
              containerTestId={`output-${output.key}`}
              size={output.highlight ? "lg" : "md"}
            >
              {value === null ? (
                <span className="text-[13.5px] font-medium text-fin-risk-ink">
                  not defined for these inputs
                </span>
              ) : (
                <span>
                  {formatNumber(value)}
                  {output.unit ? (
                    <span className="ml-1 text-[13px] font-normal text-[var(--muted)]">
                      {output.unit}
                    </span>
                  ) : null}
                </span>
              )}
              {change ? (
                <DeltaBadge
                  delta={change.delta}
                  unit={change.unit}
                  label="vs. course values"
                  lowerIsBetter={lowerIsBetter(output)}
                />
              ) : null}
            </MetricTile>
          );
        })}
      </div>

      <WidgetInteractionBar
        interaction={interaction}
        accent={accent}
        secondaryAction={dockSecondaryAction}
      />

      {assumptionsNote ? (
        <div className="flex flex-col gap-1 border-t border-[var(--rule)] pt-3">
          <span className={sectionLabelClass()}>Assumptions</span>
          <p className="text-[13.5px] leading-relaxed text-[var(--muted)]">{assumptionsNote}</p>
        </div>
      ) : null}
    </WidgetCard>
  );
}

function calculatorSummary(
  changed: readonly CalculatorInput[],
  values: Record<string, number>,
  outputValues: readonly { output: CalculatorOutput; value: number | null; base: number | null }[],
): string {
  const moves = changed
    .slice(0, 3)
    .map((input) => `${input.label} to ${formatNumber(values[input.key] ?? input.value)}${input.unit}`);
  const more = changed.length > 3 ? ` and ${changed.length - 3} more` : "";
  const lead = outputValues.find(({ output }) => output.highlight) ?? outputValues[0];
  if (!lead) return `You set ${moves.join(", ")}${more}.`;
  const { output, value, base } = lead;
  const unit = output.unit.trim() === "%" ? "%" : output.unit ? ` ${output.unit}` : "";
  let result: string;
  if (value === null) {
    result = `${output.label} is not defined for these inputs`;
  } else if (base === null || Math.abs(value - base) < 1e-9) {
    result = `${output.label} stays at ${formatNumber(value)}${unit}`;
  } else {
    result = `${output.label} ${value < base ? "fell" : "rose"} to ${formatNumber(value)}${unit} (from ${formatNumber(base)}${unit})`;
  }
  return `You set ${moves.join(", ")}${more} → ${result}.`;
}
