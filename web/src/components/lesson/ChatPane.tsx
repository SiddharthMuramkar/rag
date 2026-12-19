"use client";

// Right pane: the Tutor conversation. Collapses earlier completed turns neatly inside a
// disclosure ("Earlier in this lesson") so the active step stays prominent with an
// editorial step header, Messages-style learner bubbles, MarkdownAnswer tutor replies,
// inline CheckCard / Optional Practice card, ErrorBanner, and ReadinessCard.

import { ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ErrorBanner } from "@/components/workspace/ErrorBanner";
import { MarkdownAnswer } from "@/components/widgets/MarkdownAnswer";
import type { LessonState, LessonTurnEntry } from "@/generated/api";
import type { PracticeQuestion } from "@/generated/domain";
import { CHECK, LADDER, LESSON_PAGE } from "@/copy/lesson";
import { CheckCard } from "./CheckCard";
import {
  activeRungNumber,
  isOnFinalRung,
  isV2Ladder,
  parseRungFromBeatId,
  rungBeatId,
  sortedRungs,
} from "./ladderControls";
import { ReadinessCard, shouldShowReadiness } from "./ReadinessCard";
import { TutorMessage, type StepHeaderMeta } from "./TutorMessage";
import type { PendingTurn } from "./useLessonSession";

export interface ChatPaneProps {
  state: LessonState;
  pendingTurn?: PendingTurn | null;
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
  /** True when the left-hand visual stage currently displays an interactive visual. */
  hasVisual?: boolean;
  /** v2_ladder: true once the learner clicked "Skip practice". */
  practiceSkipped?: boolean;
  /** v2_ladder: skip optional wrap-up practice without penalty. */
  onSkipPractice?: () => void;
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;
}

function OptionalPracticeCard({
  question,
  disabled,
  onAnswer,
  onSkip,
}: {
  question: PracticeQuestion;
  disabled: boolean;
  onAnswer: (answer: string, choice?: string | null) => void;
  onSkip?: () => void;
}) {
  const [draft, setDraft] = useState("");
  const choices = question.choices ?? [];

  return (
    <section
      data-testid="optional-practice-card"
      aria-label={LADDER.optionalPracticeHeading}
      className="lg-glass-card space-y-3 rounded-[20px] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15.5px] font-semibold tracking-[-0.01em] text-[var(--ink)]">
          {LADDER.optionalPracticeHeading}
        </h2>
        {onSkip ? (
          <button
            type="button"
            data-testid="skip-practice-button"
            disabled={disabled}
            onClick={onSkip}
            className="lg-btn-ghost h-8 rounded-full px-3 text-[12.5px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)] disabled:opacity-50"
          >
            {LADDER.skipPractice}
          </button>
        ) : null}
      </div>

      <p data-course-content="" className="text-[14.5px] leading-[1.6] text-[var(--ink)]">
        {question.prompt}
      </p>

      {choices.length > 0 ? (
        <div className="flex flex-col gap-2">
          {choices.map((choice) => (
            <button
              key={choice}
              type="button"
              disabled={disabled}
              onClick={() => onAnswer(choice, choice)}
              data-course-content=""
              className="lg-btn-glass min-h-[40px] justify-start rounded-[14px] px-3.5 py-2 text-left text-[13.5px] font-medium text-[var(--ink)] disabled:opacity-50"
            >
              {choice}
            </button>
          ))}
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const text = draft.trim();
            if (!text || disabled) return;
            setDraft("");
            onAnswer(text, null);
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            value={draft}
            disabled={disabled}
            onChange={(event) => setDraft(event.target.value)}
            aria-label={CHECK.freeTextLabel}
            placeholder={CHECK.openPlaceholder}
            className="min-h-[40px] min-w-[200px] flex-1 rounded-full border border-[var(--line)] bg-[var(--paper)] px-3.5 text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)] focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
          />
          <button
            type="submit"
            disabled={disabled || !draft.trim()}
            className="lg-btn-primary min-h-[40px] rounded-full px-4 text-[13.5px] font-semibold disabled:opacity-50"
          >
            {CHECK.submit}
          </button>
        </form>
      )}
    </section>
  );
}

export function ChatPane({
  state,
  pendingTurn = null,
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
  hasVisual = false,
  practiceSkipped = false,
  onSkipPractice,
}: ChatPaneProps) {
  const paneRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const turnCount = state.turns.length;
  const latest = turnCount > 0 ? state.turns[turnCount - 1] : undefined;
  const currentBeatCompleted =
    !state.active_remediation &&
    state.progress.completed_beat_ids.includes(state.progress.current_beat_id);
  const hideCheckWhilePending = pendingTurn?.userAction === "answer_check";
  const check =
    state.session_completed || currentBeatCompleted || hideCheckWhilePending
      ? null
      : (latest?.tutor_turn.check ?? null);
  const v2 = isV2Ladder(state);
  const optionalPractice =
    v2 &&
    isOnFinalRung(state) &&
    !practiceSkipped &&
    !state.session_completed &&
    !check &&
    state.lesson.optional_practice.length > 0
      ? state.lesson.optional_practice[0] ?? null
      : null;
  const readinessVisible = shouldShowReadiness(state);
  const busy = submitting || completing || startingTest;
  const pendingLearnerText =
    pendingTurn &&
    (pendingTurn.userAction === "message" || pendingTurn.userAction === "answer_check") &&
    pendingTurn.userMessage.trim()
      ? pendingTurn.userMessage.trim()
      : null;
  const streamingCount = pendingTurn?.streamingParagraphs.length ?? 0;

  const beatMetaMap = useMemo(() => {
    const map = new Map<string, { index: number; total: number; title: string }>();
    if (isV2Ladder(state)) {
      const ordered = sortedRungs(state.lesson.rungs);
      ordered.forEach((item, idx) => {
        const entry = { index: idx + 1, total: ordered.length, title: item.title };
        map.set(rungBeatId(item.rung), entry);
        map.set(String(item.rung), entry);
      });
      return map;
    }
    const ordered = [...state.lesson.beats].sort((a, b) => a.order - b.order);
    ordered.forEach((beat, idx) => {
      map.set(beat.beat_id, { index: idx + 1, total: ordered.length, title: beat.title });
    });
    return map;
  }, [state]);

  // Collapse turns from earlier steps into a calm disclosure while keeping the active step's
  // turns directly visible on stage.
  const { earlierTurns, activeTurns } = useMemo<{
    earlierTurns: readonly LessonTurnEntry[];
    activeTurns: readonly LessonTurnEntry[];
  }>(() => {
    if (state.turns.length === 0) {
      return { earlierTurns: [], activeTurns: [] };
    }
    const anchorBeatId = state.turns[state.turns.length - 1]?.beat_id;
    let activeStart = state.turns.length - 1;
    while (activeStart > 0 && state.turns[activeStart - 1]?.beat_id === anchorBeatId) {
      activeStart -= 1;
    }
    return {
      earlierTurns: state.turns.slice(0, activeStart),
      activeTurns: state.turns.slice(activeStart),
    };
  }, [state.turns]);

  function stepMetaFor(
    list: readonly LessonTurnEntry[],
    idx: number,
    isCurrentGroup: boolean,
  ): StepHeaderMeta | null {
    const entry = list[idx];
    if (!entry) return null;
    if (idx > 0 && list[idx - 1]?.beat_id === entry.beat_id) return null;
    if (v2) {
      const parsedRung = parseRungFromBeatId(entry.beat_id);
      const fallbackKey = parsedRung
        ? rungBeatId(parsedRung)
        : isCurrentGroup
          ? rungBeatId(activeRungNumber(state))
          : "";
      const info = beatMetaMap.get(entry.beat_id) ?? beatMetaMap.get(fallbackKey);
      if (!info) return null;
      return {
        index: info.index,
        total: info.total,
        title: info.title,
        isCurrent: isCurrentGroup && info.index === activeRungNumber(state),
        hasVisual,
      };
    }
    const info = beatMetaMap.get(entry.beat_id);
    if (!info) return null;
    return {
      index: info.index,
      total: info.total,
      title: info.title,
      isCurrent: isCurrentGroup && entry.beat_id === state.progress.current_beat_id,
      hasVisual,
    };
  }

  // Bring the newest reply, check card, error banner, or readiness card clear of the floating footer.
  useEffect(() => {
    if (turnCount === 0 && !pendingTurn && !actionError && !readinessVisible) return;
    const behavior = prefersReducedMotion() ? "auto" : "smooth";
    const pane = paneRef.current;
    const end = endRef.current;
    if (pane && pane.scrollHeight > pane.clientHeight) {
      const paneBottom = pane.getBoundingClientRect().bottom;
      const endBottom = end?.getBoundingClientRect().bottom ?? paneBottom;
      if (
        turnCount > 1 ||
        Boolean(pendingTurn) ||
        Boolean(actionError) ||
        readinessVisible ||
        endBottom > paneBottom - 160
      ) {
        pane.scrollTo?.({ top: pane.scrollHeight, behavior });
      }
      return;
    }
    end?.scrollIntoView?.({ block: "nearest", behavior });
  }, [turnCount, pendingTurn, streamingCount, actionError, readinessVisible]);

  return (
    <div
      ref={paneRef}
      data-testid="chat-pane"
      className="studio-scroll flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 pb-8 pt-5 sm:px-6 lg:px-7 lg:pb-[236px] lg:pt-6"
    >
      {state.session.summary ? (
        <p data-course-content="" className="text-[14px] leading-[1.6] text-[var(--muted)]">
          {state.session.summary}
        </p>
      ) : null}

      {earlierTurns.length > 0 ? (
        <details className="group rounded-[14px] border border-[var(--rule)] bg-[var(--raised)]/60">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-[12.5px] font-medium text-[var(--muted)] transition-colors hover:text-[var(--ink)] [&::-webkit-details-marker]:hidden">
            <span className="inline-flex items-center gap-1.5">
              <ChevronRight
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0 transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none"
              />
              <span>Earlier in this lesson</span>
            </span>
            <span className="tabular-nums text-[11.5px] text-[var(--faint)]">
              {earlierTurns.length} {earlierTurns.length === 1 ? "exchange" : "exchanges"}
            </span>
          </summary>
          <div className="space-y-6 border-t border-[var(--rule)] px-3.5 pb-4 pt-4">
            {earlierTurns.map((entry, idx) => (
              <TutorMessage
                key={entry.turn_id}
                entry={entry}
                onOpenConcept={onOpenConcept}
                stepMeta={stepMetaFor(earlierTurns, idx, false)}
              />
            ))}
          </div>
        </details>
      ) : null}

      {activeTurns.map((entry, idx) => (
        <TutorMessage
          key={entry.turn_id}
          entry={entry}
          onOpenConcept={onOpenConcept}
          stepMeta={stepMetaFor(activeTurns, idx, true)}
        />
      ))}

      {pendingTurn ? (
        <div data-testid="pending-turn" className="space-y-4">
          {pendingLearnerText ? (
            <div className="flex justify-end">
              <p
                data-testid="learner-message"
                data-course-content=""
                className="max-w-[85%] whitespace-pre-wrap rounded-[18px] rounded-br-[6px] bg-[var(--ink)] px-4 py-2.5 text-[14.5px] leading-[1.55] text-[var(--paper)] shadow-[var(--glass-shadow-sm)]"
              >
                {pendingLearnerText}
              </p>
            </div>
          ) : null}
          {pendingTurn.streamingParagraphs.length > 0 ? (
            <article data-testid="streaming-tutor-message" aria-live="polite" className="space-y-3.5">
              {pendingTurn.streamingParagraphs.map((paragraph, idx) => (
                <div key={`${pendingTurn.clientTurnId}-p-${idx}`} data-course-content="">
                  <MarkdownAnswer
                    text={paragraph.text}
                    className="text-[15.5px] leading-[1.68] text-[var(--ink)]"
                  />
                </div>
              ))}
            </article>
          ) : (
            <div
              aria-hidden="true"
              data-testid="tutor-thinking"
              className="inline-flex items-center gap-2 text-[13.5px] text-[var(--muted)]"
            >
              <span
                aria-hidden="true"
                className="h-2 w-2 animate-pulse rounded-full bg-[var(--blue)] motion-reduce:animate-none"
              />
              <span>{pendingTurn.statusText ?? "Thinking…"}</span>
            </div>
          )}
        </div>
      ) : null}

      {check ? (
        <CheckCard key={latest?.turn_id} turnId={latest?.turn_id} check={check} disabled={busy} onAnswer={onAnswerCheck} />
      ) : null}

      {optionalPractice ? (
        <OptionalPracticeCard
          key={optionalPractice.practice_id}
          question={optionalPractice}
          disabled={busy}
          onAnswer={onAnswerCheck}
          onSkip={onSkipPractice}
        />
      ) : null}

      {actionError ? (
        <div className="space-y-1.5">
          <ErrorBanner
            title="Could not send your message"
            message={actionError}
            onRetry={busy ? undefined : onRetryAction}
            retryLabel={LESSON_PAGE.tryAgain}
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onDismissError}
              className="lg-btn-ghost h-7 px-2.5 text-[12px] font-medium"
            >
              {LESSON_PAGE.dismiss}
            </button>
          </div>
        </div>
      ) : null}

      {readinessVisible ? (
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
