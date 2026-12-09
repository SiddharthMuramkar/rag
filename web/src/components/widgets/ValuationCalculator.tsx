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

  return (
    <WidgetCard name="ValuationCalculator" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="accent" className="font-medium uppercase tracking-[0.08em]">
            {preset.replace(/_/g, " ")}
          </Chip>
        </div>
        <h3 className="break-words font-display text-[21px] font-semibold leading-snug tracking-[-0.02em] text-[var(--ink)]">
          {title}
        </h3>
        {subtitle ? <p className="text-[14px] text-[var(--muted)]">{subtitle}</p> : null}
      </div>

      <div className="rounded-[8px] border border-[var(--rule)] bg-[var(--wash)] px-3.5 py-2">
        <KatexFormula latex={formulaLatex} displayMode />
      </div>

      <div className="grid grid-cols-1 gap-3 @md:grid-cols-2">
        {inputs.map((input) => {
          const value = values[input.key] ?? input.value;
          const rangeId = `${idBase}-${input.key}-range`;
          const descriptionId = `${idBase}-${input.key}-desc`;
          return (
            <div
              key={input.key}
              className="flex min-w-0 flex-col gap-2 rounded-[8px] border border-[var(--rule)] bg-[var(--wash)]/60 p-3"
            >
              <div className="flex items-baseline justify-between gap-2">
                <label
                  htmlFor={rangeId}
                  className="text-[13.5px] font-medium text-[var(--ink)]"
                >
                  {input.label}
                </label>
                <span className="font-mono text-[11px] text-[var(--muted)]">{input.unit}</span>
              </div>
              <p id={descriptionId} className="text-[12px] leading-relaxed text-[var(--muted)]">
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
                  className="h-1.5 min-w-0 flex-1 cursor-pointer accent-[var(--ink)]"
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
                  className="w-24 rounded-[6px] border border-[var(--line)] bg-[var(--paper)] px-2 py-1 text-right font-mono text-[13px] tabular-nums text-[var(--ink)] focus:border-[var(--ink)]"
                />
              </div>
            </div>
          );
        })}
      </div>

      <div aria-live="polite" className="grid grid-cols-1 gap-3 @md:grid-cols-2">
        {outputValues.map(({ output, value }) => (
          <div
            key={output.key}
            data-testid={`output-${output.key}`}
            className={cn(
              "flex min-w-0 flex-col gap-1 rounded-[8px] border p-3.5",
              output.highlight
                ? "border-[var(--blue)]/45 bg-[var(--blue-wash)]"
                : "border-[var(--rule)] bg-[var(--wash)]",
            )}
          >
            <span className={sectionLabelClass()}>{output.label}</span>
            {value === null ? (
              <p className="text-[13.5px] font-medium text-[var(--danger)]">
                not defined for these inputs
              </p>
            ) : (
              <p className="font-mono text-[26px] font-semibold leading-tight tabular-nums text-[var(--ink)]">
                {formatNumber(value)}
                {output.unit ? (
                  <span className="ml-1 text-[13px] font-normal text-[var(--muted)]">
                    {output.unit}
                  </span>
                ) : null}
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
        <div className="flex flex-col gap-1 border-t border-[var(--rule)] pt-3">
          <span className={sectionLabelClass()}>Assumptions</span>
          <p className="text-[13.5px] leading-relaxed text-[var(--muted)]">{assumptionsNote}</p>
        </div>
      ) : null}

      <SourceChunkChips ids={sourceChunkIds} />
    </WidgetCard>
  );
}
