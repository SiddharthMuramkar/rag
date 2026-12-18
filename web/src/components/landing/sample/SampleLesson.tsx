"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { ArrowRight, BookOpen, CheckCircle2, Circle, RotateCcw } from "lucide-react";
import TimeValueLine, { type TimeValueLineLocalState } from "@widgets/TimeValueLine";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { COURSE_TOTALS } from "@/generated/courseOutline";
import { cn } from "@/lib/cn";
import { computeTvmSnapshot } from "@/lib/financeMath";
import {
  SAMPLE_LESSON_INTRO,
  SAMPLE_LESSON_SOURCE,
  SAMPLE_PREDICTION_CHOICES,
  SAMPLE_PREDICTION_QUESTION,
  SAMPLE_PRESETS,
  SAMPLE_TAKEAWAY,
  SAMPLE_TARGET_RATE_PCT,
  SAMPLE_TVM_PROPS,
  buildSampleTutorNote,
  evaluateSamplePrediction,
  formatRateCompact,
  type SamplePredictionChoiceId,
} from "./tvmSampleModel";

const SIGN_IN_HREF = "/login?returnTo=%2Flearn";

const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]";

export function SampleLesson() {
  const { user } = useDiversifiedAuth();

  const [discountRatePct, setDiscountRatePct] = useState<number>(
    SAMPLE_TVM_PROPS.discount_rate_pct,
  );
  const [horizonYears, setHorizonYears] = useState<number>(SAMPLE_TVM_PROPS.horizon_years);
  const [annualCashFlow, setAnnualCashFlow] = useState<number>(SAMPLE_TVM_PROPS.annual_cash_flow);
  const [syncedRate, setSyncedRate] = useState<number | undefined>(undefined);
  const [syncedHorizon, setSyncedHorizon] = useState<number | undefined>(undefined);
  const [syncedCashFlow, setSyncedCashFlow] = useState<number | undefined>(undefined);
  const [syncToken, setSyncToken] = useState<number>(0);
  const [resetToken, setResetToken] = useState<number>(0);
  const [selectedChoice, setSelectedChoice] = useState<SamplePredictionChoiceId | null>(null);
  const [simpler, setSimpler] = useState<boolean>(false);
  const [hasInteracted, setHasInteracted] = useState<boolean>(false);
  const resetBtnRef = useRef<HTMLButtonElement | null>(null);
  const firstChoiceRef = useRef<HTMLButtonElement | null>(null);

  const currentSnapshot = useMemo(
    () =>
      computeTvmSnapshot({
        annual_cash_flow: annualCashFlow,
        discount_rate_pct: discountRatePct,
        horizon_years: horizonYears,
      }).snapshot,
    [annualCashFlow, discountRatePct, horizonYears],
  );

  const evaluation = useMemo(
    () =>
      selectedChoice
        ? evaluateSamplePrediction(selectedChoice, currentSnapshot, {
            horizonYears,
            annualCashFlow,
          })
        : null,
    [selectedChoice, currentSnapshot, horizonYears, annualCashFlow],
  );

  const tutorNote = useMemo(
    () => buildSampleTutorNote({ discountRatePct, horizonYears, annualCashFlow }, simpler),
    [discountRatePct, horizonYears, annualCashFlow, simpler],
  );

  const isDirty =
    hasInteracted ||
    selectedChoice !== null ||
    simpler ||
    Math.abs(discountRatePct - SAMPLE_TVM_PROPS.discount_rate_pct) > 0.001 ||
    horizonYears !== SAMPLE_TVM_PROPS.horizon_years ||
    annualCashFlow !== SAMPLE_TVM_PROPS.annual_cash_flow;

  const handleSelectChoice = (choiceId: SamplePredictionChoiceId) => {
    setSelectedChoice(choiceId);
    setHasInteracted(true);
  };

  const handlePresetSelect = (rate: number) => {
    setDiscountRatePct(rate);
    setSyncedRate(rate);
    setSyncedHorizon(undefined);
    setSyncedCashFlow(undefined);
    setSyncToken((prev) => prev + 1);
    setHasInteracted(true);
  };

  /** Restore all baseline example inputs ($120,000/yr, 10 years) at the 15% comparison rate. */
  const handleShowTargetExample = () => {
    setDiscountRatePct(SAMPLE_TARGET_RATE_PCT);
    setHorizonYears(SAMPLE_TVM_PROPS.horizon_years);
    setAnnualCashFlow(SAMPLE_TVM_PROPS.annual_cash_flow);
    setSyncedRate(SAMPLE_TARGET_RATE_PCT);
    setSyncedHorizon(SAMPLE_TVM_PROPS.horizon_years);
    setSyncedCashFlow(SAMPLE_TVM_PROPS.annual_cash_flow);
    setSyncToken((prev) => prev + 1);
    setHasInteracted(true);
  };

  const handleWidgetChange = (next: TimeValueLineLocalState) => {
    setDiscountRatePct(next.discountRatePct);
    setHorizonYears(next.horizonYears);
    setAnnualCashFlow(next.annualCashFlow);
    setSyncedRate(undefined);
    setSyncedHorizon(undefined);
    setSyncedCashFlow(undefined);
    setHasInteracted(true);
  };

  const handleReset = () => {
    const moveFocusAfterReset = document.activeElement === resetBtnRef.current;
    setDiscountRatePct(SAMPLE_TVM_PROPS.discount_rate_pct);
    setHorizonYears(SAMPLE_TVM_PROPS.horizon_years);
    setAnnualCashFlow(SAMPLE_TVM_PROPS.annual_cash_flow);
    setSyncedRate(undefined);
    setSyncedHorizon(undefined);
    setSyncedCashFlow(undefined);
    setResetToken((prev) => prev + 1);
    setSelectedChoice(null);
    setSimpler(false);
    setHasInteracted(false);
    if (moveFocusAfterReset) {
      firstChoiceRef.current?.focus();
    }
  };

  return (
    <div
      data-testid="interactive-sample"
      className="rounded-[20px] border border-[var(--rule)] bg-[var(--paper)] shadow-[var(--glass-shadow-md)] [overflow-anchor:none]"
    >
      {/* Top quiet lesson bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-t-[20px] border-b border-[var(--rule)] bg-[var(--pane)] px-4 py-2.5 sm:px-6">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--paper)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--ink-2)]">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-[var(--fin-cash)]"
            />
            Interactive sample
          </span>
          <p
            data-course-content=""
            className="text-[13px] font-medium leading-[1.4] text-[var(--ink-2)]"
          >
            {SAMPLE_LESSON_SOURCE}
          </p>
        </div>

        <button
          ref={resetBtnRef}
          type="button"
          onClick={handleReset}
          disabled={!isDirty}
          className={cn(
            "inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--paper)] px-3.5 text-[13px] font-medium text-[var(--ink)] transition-colors hover:border-[var(--line-strong)] hover:bg-[var(--wash)] disabled:cursor-default disabled:opacity-45 motion-reduce:transition-none",
            FOCUS_RING,
          )}
        >
          <RotateCcw className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>Reset</span>
        </button>
      </div>

      {/* Two-pane lesson body: mobile stacks Controls -> Live Chart -> Tutor & CTAs; desktop keeps two panes */}
      <div className="grid lg:grid-cols-12 lg:grid-rows-[auto_1fr]">
        {/* Left pane top: Reading, Predict, Rate presets */}
        <div
          data-sample-controls=""
          className="min-w-0 space-y-5 p-4 sm:p-6 lg:col-span-5 lg:col-start-1 lg:row-start-1 lg:border-r lg:border-[var(--rule)] lg:pb-5"
        >
          <p
            data-course-content=""
            className="text-[15px] leading-[1.65] text-[var(--ink-2)]"
          >
            {SAMPLE_LESSON_INTRO}
          </p>

          {/* Step 1: Predict */}
          <div>
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
                  Step 1 · Predict
                </span>
              </div>

              <p
                data-course-content=""
                className="text-[15px] font-medium leading-[1.55] text-[var(--ink)]"
              >
                {SAMPLE_PREDICTION_QUESTION}
              </p>

              <div className="space-y-2" role="group" aria-label="Prediction choices">
                {SAMPLE_PREDICTION_CHOICES.map((choice, idx) => {
                  const isSelected = selectedChoice === choice.id;
                  return (
                    <button
                      key={choice.id}
                      ref={idx === 0 ? firstChoiceRef : undefined}
                      type="button"
                      data-choice-id={choice.id}
                      aria-pressed={isSelected}
                      onClick={() => handleSelectChoice(choice.id)}
                      className={cn(
                        "flex min-h-[44px] w-full cursor-pointer items-start gap-2.5 rounded-[12px] border px-3.5 py-2.5 text-left text-[14px] leading-[1.45] transition-colors motion-reduce:transition-none",
                        FOCUS_RING,
                        isSelected && choice.correct
                          ? "border-[var(--fin-cash)] bg-[var(--fin-cash-bg)] text-[var(--ink)]"
                          : isSelected
                            ? "border-[var(--fin-debt)] bg-[var(--fin-debt-bg)] text-[var(--ink)]"
                            : "border-[var(--line)] bg-[var(--pane)] text-[var(--ink)] hover:border-[var(--line-strong)] hover:bg-[var(--wash)]",
                      )}
                    >
                      <span className="mt-0.5 shrink-0" aria-hidden="true">
                        {isSelected ? (
                          <CheckCircle2
                            className={cn(
                              "h-4 w-4",
                              choice.correct
                                ? "text-[var(--fin-cash-ink)]"
                                : "text-[var(--fin-debt-ink)]",
                            )}
                            strokeWidth={2}
                          />
                        ) : (
                          <Circle className="h-4 w-4 text-[var(--muted)]" strokeWidth={1.75} />
                        )}
                      </span>
                      <span data-course-content="" className="min-w-0 flex-1">
                        {choice.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div role="status" aria-live="polite" aria-atomic="true">
              {evaluation ? (
                <div
                  data-testid="prediction-feedback"
                  className={cn(
                    "mt-3 space-y-2.5 rounded-[14px] border p-3.5 text-[14px] leading-[1.55]",
                    evaluation.correct
                      ? "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)]"
                      : "border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)]",
                  )}
                >
                  <p
                    data-course-content=""
                    className={cn(
                      "font-semibold",
                      evaluation.correct
                        ? "text-[var(--fin-cash-ink)]"
                        : "text-[var(--fin-debt-ink)]",
                    )}
                  >
                    {evaluation.headline}
                  </p>
                  <p data-course-content="" className="text-[var(--ink)]">
                    {evaluation.explanation}
                  </p>
                  <button
                    type="button"
                    aria-pressed={evaluation.isViewingTargetRate}
                    onClick={handleShowTargetExample}
                    className={cn(
                      "inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-medium text-[var(--ink)] transition-colors motion-reduce:transition-none",
                      FOCUS_RING,
                      evaluation.isViewingTargetRate
                        ? "border-[var(--line)] bg-[var(--paper)]"
                        : "border-[var(--line-strong)] bg-[var(--paper)] hover:bg-[var(--wash)]",
                    )}
                  >
                    {evaluation.isViewingTargetRate ? (
                      <>
                        <CheckCircle2
                          className={cn(
                            "h-4 w-4 shrink-0",
                            evaluation.correct
                              ? "text-[var(--fin-cash-ink)]"
                              : "text-[var(--fin-debt-ink)]",
                          )}
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                        <span>Showing 15% on the chart</span>
                      </>
                    ) : (
                      <>
                        <span>Test 15% on the chart</span>
                        <ArrowRight
                          className="h-3.5 w-3.5 shrink-0"
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                      </>
                    )}
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          {/* Step 2: Rate presets */}
          <div className="space-y-2.5 border-t border-[var(--rule)] pt-4">
            <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
              Step 2 · Try a discount rate
            </span>
            <div
              role="group"
              aria-label="Discount rate presets"
              className="flex flex-wrap gap-2"
            >
              {SAMPLE_PRESETS.map((rate) => {
                const isActive = Math.abs(discountRatePct - rate) < 0.001;
                return (
                  <button
                    key={rate}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => handlePresetSelect(rate)}
                    className={cn(
                      "inline-flex min-h-[44px] min-w-[52px] cursor-pointer items-center justify-center rounded-full border px-3.5 font-mono text-[13.5px] font-medium tabular-nums transition-colors motion-reduce:transition-none",
                      FOCUS_RING,
                      isActive
                        ? "border-[var(--fill)] bg-[var(--fill)] text-[var(--on-fill)]"
                        : "border-[var(--line)] bg-[var(--pane)] text-[var(--ink)] hover:border-[var(--line-strong)] hover:bg-[var(--wash)]",
                    )}
                  >
                    {formatRateCompact(rate)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right pane: Real interactive TimeValueLine (zero network, unclipped); sits directly under presets on mobile */}
        <div
          data-course-content=""
          className="public-sample-visual w-full min-w-0 border-t border-[var(--rule)] bg-[var(--pane)] p-3 sm:p-5 lg:col-span-7 lg:col-start-6 lg:row-start-1 lg:row-span-2 lg:rounded-br-[20px] lg:border-t-0 lg:p-6"
        >
          <TimeValueLine
            props={SAMPLE_TVM_PROPS}
            interactive
            reportEvents={false}
            externalDiscountRatePct={syncedRate}
            externalHorizonYears={syncedHorizon}
            externalAnnualCashFlow={syncedCashFlow}
            externalSyncToken={syncToken}
            resetToken={resetToken}
            onLocalChange={handleWidgetChange}
          />
        </div>

        {/* Left pane bottom: Sample tutor, Takeaway, and auth-aware continuation CTAs */}
        <div
          data-sample-continuation=""
          className="min-w-0 space-y-5 rounded-b-[20px] border-t border-[var(--rule)] p-4 sm:p-6 lg:col-span-5 lg:col-start-1 lg:row-start-2 lg:rounded-br-none lg:border-r lg:border-t-0 lg:pt-0"
        >
          {/* Sample tutor note (explicitly built-in, deterministic, non-AI) */}
          <div className="space-y-2.5 rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen
                  className="h-4 w-4 shrink-0 text-[var(--muted)]"
                  strokeWidth={1.85}
                  aria-hidden="true"
                />
                <div className="leading-tight">
                  <span className="block text-[13px] font-semibold text-[var(--ink)]">
                    Sample tutor
                  </span>
                  <span className="block text-[11.5px] text-[var(--muted)]">
                    Built-in sample note
                  </span>
                </div>
              </div>

              <button
                type="button"
                aria-pressed={simpler}
                onClick={() => setSimpler((prev) => !prev)}
                className={cn(
                  "inline-flex min-h-[44px] cursor-pointer items-center rounded-full border px-3.5 text-[13px] font-medium transition-colors motion-reduce:transition-none",
                  FOCUS_RING,
                  simpler
                    ? "border-[var(--blue)] bg-[var(--blue-wash)] text-[var(--blue-deep)]"
                    : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]",
                )}
              >
                Put more simply
              </button>
            </div>

            <div
              data-testid="sample-tutor-note"
              data-course-content=""
              aria-live="polite"
              aria-atomic="true"
              className="space-y-1 text-[14px] leading-[1.6]"
            >
              <p className="font-semibold text-[var(--ink)]">{tutorNote.heading}</p>
              <p className="text-[var(--ink-2)]">{tutorNote.body}</p>
            </div>
          </div>

          {/* Takeaway callout revealed after checking or experimenting */}
          {hasInteracted ? (
            <div
              data-testid="sample-takeaway"
              className="space-y-2 rounded-[14px] border border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] p-4"
            >
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--fin-cash-ink)]">
                Takeaway
              </p>
              <p
                data-course-content=""
                className="text-[14px] leading-[1.6] text-[var(--ink)]"
              >
                {SAMPLE_TAKEAWAY}
              </p>
            </div>
          ) : null}

          {/* Auth-aware continuation CTAs */}
          <div className="flex flex-wrap items-center gap-2.5 border-t border-[var(--rule)] pt-4">
            {user ? (
              <Link
                href="/learn"
                className={cn(
                  "lg-btn-ink inline-flex min-h-[44px] max-w-full items-center justify-center gap-2 rounded-full px-5 py-2 text-center text-[14px] font-medium",
                  FOCUS_RING,
                )}
              >
                <span>Continue learning</span>
                <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
              </Link>
            ) : (
              /* Native <a>: a Next.js Link prefetch must never start sign-in early. */
              <a
                href={SIGN_IN_HREF}
                className={cn(
                  "lg-btn-ink inline-flex min-h-[44px] max-w-full items-center justify-center gap-2 rounded-full px-5 py-2 text-center text-[14px] font-medium",
                  FOCUS_RING,
                )}
              >
                <span>Sign in to start Class 1</span>
                <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
              </a>
            )}
            <Link
              href="/lessons"
              className={cn(
                "lg-btn-glass inline-flex min-h-[44px] max-w-full items-center justify-center rounded-full px-4 py-2 text-center text-[14px] font-medium text-[var(--ink)]",
                FOCUS_RING,
              )}
            >
              Browse all {COURSE_TOTALS.lessons} lessons
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
