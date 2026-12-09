import { useId, useState } from "react";
import { RotateCcw, Sparkles } from "lucide-react";
import type { CalculatorInput, ValuationCalculatorProps } from "@/lib/a2ui/schemas";
import { evaluateOutput } from "@/lib/finance/calculators";
import { formatNumber } from "@/lib/finance/format";
import {
  buttonClass,
  Chip,
  cn,
  KatexFormula,
  sectionLabelClass,
  SourceChunkChips,
  WidgetCard,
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
  sourceChunkIds,
  onAction,
}: Props) {
  const idBase = useId();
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

  const outputValues = outputs.map((output) => ({
    output,
    value: evaluateOutput(preset, output.formulaKey, values),
  }));

  const ask = () => {
    const liveInputs = Object.fromEntries(inputs.map((input) => [input.key, values[input.key] ?? input.value]));
    const liveOutputs = Object.fromEntries(outputValues.map(({ output, value }) => [output.key, value]));
    onAction?.("ask_scenario_followup", {
      preset,
      title,
      inputs: liveInputs,
      outputs: liveOutputs,
    });
  };

  return (
    <WidgetCard name="ValuationCalculator" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="accent" className="font-medium uppercase tracking-wide">
            {preset.replace(/_/g, " ")}
          </Chip>
        </div>
        <h3 className="break-words font-serif text-xl leading-snug text-foreground">{title}</h3>
        {subtitle ? <p className="text-sm text-muted-foreground">{subtitle}</p> : null}
      </div>

      <KatexFormula latex={formulaLatex} displayMode />

      <div className="grid gap-3 sm:grid-cols-2">
        {inputs.map((input) => {
          const value = values[input.key] ?? input.value;
          const rangeId = `${idBase}-${input.key}-range`;
          const descriptionId = `${idBase}-${input.key}-desc`;
          return (
            <div
              key={input.key}
              className="flex min-w-0 flex-col gap-2 rounded-md border border-border bg-background p-3"
            >
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor={rangeId} className="text-sm font-medium text-foreground">
                  {input.label}
                </label>
                <span className="text-xs text-muted-foreground">{input.unit}</span>
              </div>
              <p id={descriptionId} className="text-xs leading-relaxed text-muted-foreground">
                {input.description}
              </p>
              <div className="flex items-center gap-3">
                <input
                  id={rangeId}
                  type="range"
                  min={input.min}
                  max={input.max}
                  step={input.step}
                  value={value}
                  aria-describedby={descriptionId}
                  onChange={(event) => {
                    const raw = event.target.value;
                    const next = Number(raw);
                    if (raw !== "" && Number.isFinite(next)) setValue(input.key, next);
                  }}
                  className="h-2 min-w-0 flex-1 accent-accent"
                />
                <input
                  type="number"
                  aria-label={`${input.label} value`}
                  min={input.min}
                  max={input.max}
                  step={input.step}
                  value={drafts[input.key] ?? String(value)}
                  onChange={(event) => typeValue(input.key, event.target.value)}
                  onBlur={() => finishTyping(input.key)}
                  className="w-24 rounded-md border border-border bg-surface px-2 py-1 text-right font-mono text-sm tabular-nums text-foreground"
                />
              </div>
            </div>
          );
        })}
      </div>

      <div aria-live="polite" className="grid gap-3 sm:grid-cols-2">
        {outputValues.map(({ output, value }) => (
          <div
            key={output.key}
            data-testid={`output-${output.key}`}
            className={cn(
              "flex min-w-0 flex-col gap-1 rounded-md border p-3",
              output.highlight ? "border-accent bg-highlight/30" : "border-border bg-background",
            )}
          >
            <span className={sectionLabelClass()}>{output.label}</span>
            {value === null ? (
              <p className="text-sm text-negative">not defined for these inputs</p>
            ) : (
              <p className="font-mono text-2xl tabular-nums text-foreground">
                {formatNumber(value)}
                {output.unit ? <span className="ml-1 text-sm text-muted-foreground">{output.unit}</span> : null}
              </p>
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass("secondary")} onClick={reset}>
          <RotateCcw aria-hidden className="size-3.5" />
          Reset to Course Values
        </button>
        <button type="button" className={buttonClass("primary")} onClick={ask}>
          <Sparkles aria-hidden className="size-3.5" />
          Ask Agent About This Scenario
        </button>
      </div>

      {assumptionsNote ? (
        <div className="flex flex-col gap-1 border-t border-border pt-3">
          <span className={sectionLabelClass()}>Assumptions</span>
          <p className="text-sm leading-relaxed text-muted-foreground">{assumptionsNote}</p>
        </div>
      ) : null}

      <SourceChunkChips ids={sourceChunkIds} />
    </WidgetCard>
  );
}
