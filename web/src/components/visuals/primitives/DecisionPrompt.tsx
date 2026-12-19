"use client";

import { useId, useRef, type KeyboardEvent } from "react";
import type { DecisionPrompt as DecisionPromptSpec } from "@/generated/visuals";
import { humanizePathLabel } from "@/lib/abbrev";
import { PlainText } from "../PlainText";
import {
  formatVisualValue,
  parseJsonPointer,
  resolveAnnotation,
  resolveComputed,
  resolveInput,
} from "../pointer";
import type { PrimitiveRenderContext } from "../types";

export interface DecisionPromptProps {
  component: DecisionPromptSpec;
  ctx: PrimitiveRenderContext;
}

function resolveEvidenceLabel(
  ctx: PrimitiveRenderContext,
  computedPath: string,
): string {
  const tokens = parseJsonPointer(computedPath);
  const leaf = tokens && tokens.length > 0 ? tokens[tokens.length - 1] : "";
  if (leaf) {
    const override = resolveAnnotation(ctx.dataModel, {
      "@path": `/annotations/labels/${leaf}`,
    });
    if (typeof override === "string" && override.trim().length > 0) {
      return override.trim();
    }
  }
  return humanizePathLabel(computedPath);
}

export function DecisionPrompt({ component, ctx }: DecisionPromptProps) {
  const falsifierId = useId();
  const promptId = useId();
  const radioRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const rawVerdict = resolveInput(ctx.dataModel, component.verdict_binding);
  const selectedVerdict = typeof rawVerdict === "string" ? rawVerdict : "";
  const activeRadioIdx = Math.max(0, component.verdict_options.indexOf(selectedVerdict));

  const rawFalsifier = resolveInput(ctx.dataModel, component.falsifier_binding);
  const falsifierText = typeof rawFalsifier === "string" ? rawFalsifier : "";

  const canCommit =
    ctx.interactive &&
    selectedVerdict.trim().length > 0 &&
    falsifierText.trim().length > 0;

  const handleRadioKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!ctx.interactive || component.verdict_options.length === 0) return;
    let nextIdx: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIdx = (index + 1) % component.verdict_options.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIdx = (index - 1 + component.verdict_options.length) % component.verdict_options.length;
    } else if (event.key === "Home") {
      nextIdx = 0;
    } else if (event.key === "End") {
      nextIdx = component.verdict_options.length - 1;
    }
    if (nextIdx === null) return;
    event.preventDefault();
    const nextOption = component.verdict_options[nextIdx];
    if (nextOption !== undefined) {
      ctx.onInputChange(component.verdict_binding["@path"], nextOption);
      radioRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <section
      aria-labelledby={promptId}
      className="min-w-0 rounded-[14px] border border-[var(--fin-equity-border)] bg-[var(--pane)] p-4 space-y-4"
    >
      <div className="space-y-1">
        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--fin-equity-ink)]">
          Decision check
        </p>
        <h4
          id={promptId}
          data-course-content="true"
          className="break-words text-[15px] font-semibold leading-[1.45] text-[var(--ink)]"
        >
          <PlainText text={component.prompt} />
        </h4>
      </div>

      <div className="space-y-1.5">
        <p className="text-[11.5px] font-medium text-[var(--muted)]">
          Computed evidence
        </p>
        <div className="flex flex-wrap gap-2">
          {component.evidence_paths.map((binding) => {
            const path = binding["@path"];
            const label = resolveEvidenceLabel(ctx, path);
            const rawVal = resolveComputed(ctx.dataModel, binding);
            const formatted = formatVisualValue(rawVal);

            return (
              <div
                key={path}
                className="inline-flex max-w-full flex-wrap items-baseline gap-2 rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] px-3 py-1.5"
              >
                <span
                  data-course-content="true"
                  className="break-words text-[12px] text-[var(--ink-2)]"
                >
                  <PlainText text={label} />
                </span>
                <span className="break-all text-[14px] font-semibold tabular-nums text-[var(--ink)]">
                  {formatted}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-[12px] font-medium text-[var(--ink)]">
          Choose your verdict
        </p>
        <div
          role="radiogroup"
          aria-label="Verdict options"
          className="flex flex-wrap gap-2"
        >
          {component.verdict_options.map((option, idx) => {
            const checked = selectedVerdict === option;
            return (
              <button
                key={option}
                ref={(el) => {
                  radioRefs.current[idx] = el;
                }}
                type="button"
                role="radio"
                aria-checked={checked}
                tabIndex={idx === activeRadioIdx ? 0 : -1}
                disabled={!ctx.interactive}
                onClick={() => {
                  if (!ctx.interactive) return;
                  ctx.onInputChange(component.verdict_binding["@path"], option);
                }}
                onKeyDown={(event) => handleRadioKeyDown(event, idx)}
                className="inline-flex min-h-[34px] max-w-full break-words items-center rounded-[10px] border px-3.5 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fin-equity)] disabled:cursor-not-allowed disabled:opacity-55"
                style={{
                  backgroundColor: checked
                    ? "var(--btn-primary-solid)"
                    : "var(--paper)",
                  borderColor: checked
                    ? "var(--btn-primary-solid)"
                    : "var(--line-strong)",
                  color: checked ? "#ffffff" : "var(--ink)",
                }}
              >
                <span data-course-content="true">
                  <PlainText text={option} interactive={false} />
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor={falsifierId}
          className="block text-[12px] font-medium text-[var(--ink)]"
        >
          What evidence would change your mind?
        </label>
        <textarea
          id={falsifierId}
          rows={2}
          disabled={!ctx.interactive}
          value={falsifierText}
          onChange={(e) => {
            if (!ctx.interactive) return;
            ctx.onInputChange(
              component.falsifier_binding["@path"],
              e.target.value,
            );
          }}
          placeholder="Name one concrete fact or number that would overturn this call."
          className="w-full rounded-[10px] border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-2 text-[13.5px] leading-[1.5] text-[var(--ink)] placeholder:text-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fin-equity)] disabled:cursor-not-allowed disabled:opacity-60"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        {ctx.interactive && !canCommit ? (
          <p className="text-[12px] text-[var(--muted)]">
            Select a verdict and explain what would overturn it to continue.
          </p>
        ) : (
          <span />
        )}
        <button
          type="button"
          disabled={!canCommit}
          onClick={() => {
            if (!canCommit) return;
            ctx.onEmitAction(component.id, component.action_name);
          }}
          className="inline-flex min-h-[36px] items-center justify-center rounded-[10px] px-4 py-2 text-[13.5px] font-semibold transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fin-equity)] disabled:cursor-not-allowed disabled:opacity-45"
          style={{
            backgroundColor: "var(--btn-primary-solid)",
            color: "#ffffff",
          }}
        >
          Commit decision
        </button>
      </div>
    </section>
  );
}
