"use client";

// Unified PR #57 Post-Reply Action Row + floating glass composer:
// - Primary conversational CTA (Continue / Take short test / Finish lesson)
// - StillConfusedButton (Sparkles icon + "I don't understand")
// - Contextual follow-up prompt chips clicking directly into onSend(...)

import { ArrowRight, Check, GraduationCap, Sparkles } from "lucide-react";
import type { LessonState } from "@/generated/api";
import { ACTIONS, COMPOSER, READINESS } from "@/copy/lesson";
import { Composer } from "./Composer";
import { shouldShowReadiness } from "./ReadinessCard";

export const FOLLOW_UP_CHIPS = [
  "Tell me more",
  "Walk me through a numeric example",
  "Give me an everyday analogy",
] as const;

export interface LessonActionsProps {
  state: LessonState;
  submitting: boolean;
  disabled: boolean;
  onConfused: () => void;
  onContinue: () => void;
  onSend: (text: string) => void | Promise<void>;
  /** Optional callbacks so the primary CTA can start the short test or finish an exercise-only lesson. */
  onStartTest?: () => void;
  onComplete?: () => void;
  startingTest?: boolean;
  completing?: boolean;
}

/** True when the server marks the current step ready to advance to the next step (B1). */
export function canContinue(state: LessonState): boolean {
  return Boolean(state.can_continue);
}

export function StillConfusedButton({
  disabled,
  onClick,
}: {
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-testid="still-confused-btn"
      disabled={disabled}
      onClick={onClick}
      className="lg-btn-glass h-9 shrink-0 gap-1.5 rounded-full px-3.5 text-[13px] font-medium text-[var(--ink)] disabled:opacity-50"
    >
      <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--blue)]" aria-hidden="true" />
      <span>{ACTIONS.confused}</span>
    </button>
  );
}

export function LessonActions({
  state,
  submitting,
  disabled,
  onConfused,
  onContinue,
  onSend,
  onStartTest,
  onComplete,
  startingTest = false,
  completing = false,
}: LessonActionsProps) {
  const showContinue = canContinue(state);
  const blocked = submitting || disabled;

  const orderedBeats = [...state.lesson.beats].sort((a, b) => a.order - b.order);
  const currentBeatIndex = orderedBeats.findIndex(
    (beat) => beat.beat_id === state.progress.current_beat_id,
  );
  const onLastStep = orderedBeats.length > 0 && currentBeatIndex === orderedBeats.length - 1;

  const readinessShown = shouldShowReadiness(state);

  const showStartTest =
    !showContinue &&
    !readinessShown &&
    state.has_test &&
    state.ready_for_assessment &&
    !state.session_completed &&
    Boolean(onStartTest);

  const showFinishLesson =
    !showContinue &&
    !readinessShown &&
    !state.has_test &&
    !state.session_completed &&
    onLastStep &&
    Boolean(onComplete);

  const latest = state.turns.length > 0 ? state.turns[state.turns.length - 1] : undefined;
  const currentBeatCompleted =
    !state.active_remediation &&
    state.progress.completed_beat_ids.includes(state.progress.current_beat_id);
  const hasOpenCheck = !state.session_completed && !currentBeatCompleted && Boolean(latest?.tutor_turn.check);
  const showFollowUpChips = !state.session_completed && !hasOpenCheck;
  const showConfused = !state.session_completed;

  return (
    <div data-testid="lesson-actions" className="space-y-2">
      <div className="flex flex-wrap items-center justify-end gap-1.5 px-1">
        {showFollowUpChips
          ? FOLLOW_UP_CHIPS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={blocked}
                onClick={() => void onSend(prompt)}
                className="lg-btn-glass inline-flex h-8 max-w-full cursor-pointer items-center rounded-full px-3 text-[12px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)] disabled:opacity-50"
              >
                <span className="truncate">{prompt}</span>
              </button>
            ))
          : null}

        {showConfused ? <StillConfusedButton disabled={blocked} onClick={onConfused} /> : null}

        {showContinue ? (
          <button
            type="button"
            disabled={blocked}
            onClick={onContinue}
            data-testid="continue-button"
            className="lg-btn-primary h-9 shrink-0 gap-1.5 rounded-full px-4 text-[13.5px] font-semibold disabled:opacity-50"
          >
            <span>{ACTIONS.continue}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </button>
        ) : showStartTest ? (
          <button
            type="button"
            disabled={blocked}
            onClick={onStartTest}
            data-testid="actions-start-test"
            className="lg-btn-primary h-9 shrink-0 gap-1.5 rounded-full px-4 text-[13.5px] font-semibold disabled:opacity-50"
          >
            <GraduationCap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{startingTest ? READINESS.openingTest : READINESS.takeTest}</span>
          </button>
        ) : showFinishLesson ? (
          <button
            type="button"
            disabled={blocked}
            onClick={onComplete}
            data-testid="actions-finish-lesson"
            className="lg-btn-primary h-9 shrink-0 gap-1.5 rounded-full px-4 text-[13.5px] font-semibold disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
            <span>{completing ? READINESS.finishing : READINESS.finishLesson}</span>
          </button>
        ) : null}
      </div>

      <Composer
        onSend={onSend}
        busy={submitting}
        disabled={disabled}
        placeholder={hasOpenCheck ? COMPOSER.placeholderWithCheck : COMPOSER.placeholder}
      />
    </div>
  );
}
