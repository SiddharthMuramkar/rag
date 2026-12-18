"use client";

// The footer under the conversation: "I don't get this", "Continue" (when the
// tutor says this step is understood and another step follows), and the
// floating composer.

import type { LessonState } from "@/generated/api";
import { ACTIONS } from "@/copy/lesson";
import { Composer } from "./Composer";

export interface LessonActionsProps {
  state: LessonState;
  submitting: boolean;
  disabled: boolean;
  onConfused: () => void;
  onContinue: () => void;
  onSend: (text: string) => void | Promise<void>;
}

/** Same rule as before: the tutor marked the step understood, a next step exists, no detour is active. */
export function canContinue(state: LessonState): boolean {
  const latest = state.turns.length > 0 ? state.turns[state.turns.length - 1] : undefined;
  if (!latest?.tutor_turn.advance || state.active_remediation) return false;
  const beats = state.lesson.beats;
  const index = beats.findIndex((beat) => beat.beat_id === state.progress.current_beat_id);
  return index >= 0 && index < beats.length - 1;
}

export function LessonActions({ state, submitting, disabled, onConfused, onContinue, onSend }: LessonActionsProps) {
  const showContinue = canContinue(state);
  const blocked = submitting || disabled;

  return (
    <div data-testid="lesson-actions" className="space-y-2">
      <div className="flex items-center justify-end gap-2 px-1">
        <button
          type="button"
          disabled={blocked}
          onClick={onConfused}
          className="lg-btn-glass min-h-[40px] rounded-full px-4 text-[14px] font-medium text-[var(--ink)] disabled:opacity-50"
        >
          {ACTIONS.confused}
        </button>
        {showContinue ? (
          <button
            type="button"
            disabled={blocked}
            onClick={onContinue}
            data-testid="continue-button"
            className="lg-btn-primary min-h-[40px] rounded-full px-5 text-[14px] font-semibold disabled:opacity-50"
          >
            {ACTIONS.continue}
          </button>
        ) : null}
      </div>
      <Composer onSend={onSend} busy={submitting} disabled={disabled} />
    </div>
  );
}
