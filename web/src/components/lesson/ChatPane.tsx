"use client";

// Left pane: the conversation. Lesson summary, every tutor reply (with the
// learner's own words), the check on the latest reply, any plain error with
// "Try again", and the end-of-lesson card when it applies.

import { useEffect, useRef } from "react";
import type { LessonState } from "@/generated/api";
import { LESSON_PAGE } from "@/copy/lesson";
import { CheckCard } from "./CheckCard";
import { ReadinessCard, shouldShowReadiness } from "./ReadinessCard";
import { TutorMessage } from "./TutorMessage";

export interface ChatPaneProps {
  state: LessonState;
  submitting: boolean;
  completing: boolean;
  startingTest: boolean;
  actionError: string | null;
  onRetryAction: () => void;
  onDismissError: () => void;
  onOpenConcept: (conceptId: string) => void;
  onAnswerCheck: (answer: string, choice?: string | null) => void;
  onStartTest: () => void;
  onComplete: () => void;
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;
}

export function ChatPane({
  state,
  submitting,
  completing,
  startingTest,
  actionError,
  onRetryAction,
  onDismissError,
  onOpenConcept,
  onAnswerCheck,
  onStartTest,
  onComplete,
}: ChatPaneProps) {
  const paneRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const turnCount = state.turns.length;
  const latest = turnCount > 0 ? state.turns[turnCount - 1] : undefined;
  const check = latest?.tutor_turn.check ?? null;
  const busy = submitting || completing || startingTest;

  // Bring the newest reply and check card clear of the floating footer.
  useEffect(() => {
    if (turnCount === 0) return;
    const behavior = prefersReducedMotion() ? "auto" : "smooth";
    const pane = paneRef.current;
    const end = endRef.current;
    if (pane && pane.scrollHeight > pane.clientHeight) {
      const paneBottom = pane.getBoundingClientRect().bottom;
      const endBottom = end?.getBoundingClientRect().bottom ?? paneBottom;
      if (turnCount > 1 || endBottom > paneBottom - 160) {
        pane.scrollTo?.({ top: pane.scrollHeight, behavior });
      }
      return;
    }
    end?.scrollIntoView?.({ block: "nearest", behavior });
  }, [turnCount]);

  return (
    <div
      ref={paneRef}
      data-testid="chat-pane"
      className="flex flex-col gap-6 px-4 pb-6 pt-5 sm:px-6 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-8 lg:pb-[220px] lg:pt-7"
    >
      {state.session.summary ? (
        <p data-course-content className="text-[14.5px] leading-[1.6] text-[var(--ink-2)]">
          {state.session.summary}
        </p>
      ) : null}

      {state.turns.map((entry) => (
        <TutorMessage key={entry.turn_id} entry={entry} onOpenConcept={onOpenConcept} />
      ))}

      {check ? <CheckCard key={latest?.turn_id} check={check} disabled={busy} onAnswer={onAnswerCheck} /> : null}

      {actionError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-4 py-3 text-[14.5px] text-[var(--fin-risk-ink)]"
        >
          <span>{actionError}</span>
          <span className="flex items-center gap-2">
            <button type="button" onClick={onDismissError} className="lg-btn-ghost h-9 px-3 text-[13px] font-medium">
              {LESSON_PAGE.dismiss}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onRetryAction}
              className="lg-btn-glass h-9 px-4 text-[13px] font-medium disabled:opacity-50"
            >
              {LESSON_PAGE.tryAgain}
            </button>
          </span>
        </div>
      ) : null}

      {shouldShowReadiness(state) ? (
        <ReadinessCard
          state={state}
          busy={busy}
          completing={completing}
          startingTest={startingTest}
          onStartTest={onStartTest}
          onComplete={onComplete}
        />
      ) : null}

      <div ref={endRef} aria-hidden="true" />
    </div>
  );
}
