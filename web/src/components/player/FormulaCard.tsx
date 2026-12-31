"use client";

// Compact earned formula reveal card rendered between step opening prose and the step question.
// Zero lucide-react, zero @/lib/cn, and zero KaTeX imports.

import { useId, useMemo, useState } from "react";
import type { StageLayer } from "@/components/lesson/VisualStageBar";
import { PLAYER } from "@/copy/player";
import type { Scene, StepFormula } from "@/generated/lesson-steps";
import { evaluateFormula } from "@/lib/scene/expr";
import { readScene, type Positions } from "@/lib/scene/state";
import { formatValue } from "@/lib/scene/text";

export interface FormulaCardProps {
  formula: StepFormula;
  /** Always the Lesson Widget's scene & positions (never a Breakdown Widget's). */
  scene: Scene;
  positions: Positions;
  stageLayer: StageLayer;
  /** True once the learner has answered the step's question. */
  answered: boolean;
  /** True when the formula was already earned on a prior visit. */
  alreadyInVault?: boolean;
}

function ChevronDownIcon({ open }: { open: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={[
        "h-3.5 w-3.5 shrink-0 transition-transform duration-150 motion-reduce:transition-none",
        open ? "rotate-180" : "",
      ].join(" ")}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function FormulaCard({
  formula,
  scene,
  positions,
  stageLayer,
  answered,
  alreadyInVault = false,
}: FormulaCardProps) {
  const [manualReveal, setManualReveal] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const drawerId = useId();

  const sync = formula.calc_binding.step_sync;
  const liveValue = useMemo(() => {
    if (!sync) return null;
    try {
      const reader = readScene(scene, positions);
      const val = evaluateFormula(sync.expr, reader.scope);
      return formatValue(val, sync.fmt);
    } catch {
      return null;
    }
  }, [scene, positions, sync]);

  const revealed =
    formula.reveal_mode !== "collapsed_until_answered" || answered || manualReveal;

  if (!revealed) {
    return (
      <div data-testid="formula-collapsed" className="mt-4">
        <button
          type="button"
          data-testid="formula-reveal-button"
          onClick={() => setManualReveal(true)}
          className="lg-glass-pill inline-flex min-h-[44px] cursor-pointer items-center gap-2 px-4 py-2 text-[13.5px] font-medium text-[var(--blue-deep)] transition-colors hover:[background:var(--glass-bg-hover)] hover:text-[var(--ink)] forced-colors:border forced-colors:border-[ButtonText] motion-reduce:transition-none"
        >
          <span>{PLAYER.seeFormula}</span>
        </button>
      </div>
    );
  }

  const onBreakdown = stageLayer === "breakdown";
  const vaultStatus = alreadyInVault ? PLAYER.inVault : PLAYER.addedToVault;

  return (
    <section
      data-testid="formula-card"
      aria-label={formula.plain_name}
      className="mt-4 rounded-[14px] border border-[var(--rule)] bg-[var(--fill-soft)] px-3.5 py-2.5 forced-colors:border-[CanvasText]"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <h3
            data-course-content=""
            className="text-[13px] font-semibold tracking-[-0.01em] text-[var(--ink)]"
          >
            {formula.plain_name}
          </h3>
          <code
            data-testid="formula-expression"
            data-course-content=""
            className="font-mono text-[13px] font-medium tabular-nums text-[var(--ink)]"
          >
            {formula.expression_display}
          </code>
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          {liveValue !== null && sync ? (
            <span
              data-testid="formula-live-sync"
              data-muted={onBreakdown ? "true" : "false"}
              className={[
                "inline-flex items-center rounded-full border px-2 py-0.5 text-[12px] font-medium tabular-nums",
                onBreakdown
                  ? "border-[var(--rule)] bg-[var(--paper)]/70 text-[var(--muted)]"
                  : "border-[var(--fin-equity-border)] bg-[var(--fin-equity-bg)] text-[var(--fin-equity-ink)]",
              ].join(" ")}
            >
              {onBreakdown ? PLAYER.formulaLessonWidgetPrefix : sync.label}: {liveValue}
            </span>
          ) : null}
          <span
            data-testid="formula-vault-status"
            className="text-[11.5px] font-medium text-[var(--muted)]"
          >
            {vaultStatus}
          </span>
        </div>
      </div>

      <p
        data-course-content=""
        className="mt-1 text-[13.5px] leading-[1.45] text-[var(--ink-2)]"
      >
        {formula.plain_intuition}
      </p>

      <button
        type="button"
        data-testid="formula-details-toggle"
        aria-expanded={detailsOpen}
        aria-controls={drawerId}
        onClick={() => setDetailsOpen((prev) => !prev)}
        className="-mx-1.5 mt-0.5 inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[8px] px-1.5 text-[12.5px] font-medium text-[var(--blue-deep)] transition-colors hover:text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] motion-reduce:transition-none"
      >
        <span>{PLAYER.formulaDetails}</span>
        <ChevronDownIcon open={detailsOpen} />
      </button>

      {detailsOpen ? (
        <div
          id={drawerId}
          data-testid="formula-details-drawer"
          className="mt-1 space-y-2.5 border-t border-[var(--rule)] pt-2.5 text-[13px] leading-[1.5] text-[var(--ink-2)]"
        >
          {formula.secondary_display ? (
            <p
              data-course-content=""
              className="font-mono text-[12.5px] tabular-nums text-[var(--muted)]"
            >
              {formula.secondary_display}
            </p>
          ) : null}

          {formula.variables.length > 0 ? (
            <dl className="grid gap-1.5" data-course-content="">
              {formula.variables.map((v) => (
                <div key={v.symbol} className="flex flex-wrap items-baseline gap-x-2">
                  <dt className="font-mono text-[12.5px] font-semibold text-[var(--ink)]">
                    {v.symbol}
                    {v.unit_hint ? (
                      <span className="ml-1 font-sans text-[11.5px] font-normal text-[var(--muted)]">
                        ({v.unit_hint})
                      </span>
                    ) : null}
                  </dt>
                  <dd className="text-[var(--ink-2)]">{v.meaning}</dd>
                </div>
              ))}
            </dl>
          ) : null}

          <div className="space-y-1.5 border-t border-[var(--rule)]/70 pt-2">
            <p>
              <strong className="font-semibold text-[var(--ink)]">
                {PLAYER.formulaWhenToUse}:{" "}
              </strong>
              <span data-course-content="">{formula.when_to_use}</span>
            </p>
            <p>
              <strong className="font-semibold text-[var(--fin-debt-ink)]">
                {PLAYER.formulaCommonTrap}:{" "}
              </strong>
              <span data-course-content="">{formula.common_trap}</span>
            </p>
          </div>
        </div>
      ) : null}
    </section>
  );
}
