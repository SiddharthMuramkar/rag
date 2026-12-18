"use client";

// The question-by-question part of a short test: where you are, the calm
// line, the current question, and Previous / Next / Finish. No clocks.

import { useEffect, useRef, useState } from "react";
import type { AssessmentAttemptView } from "@/generated/api";
import { TEST_COPY, questionOf } from "@/copy/assessment";
import { QuestionCard } from "./QuestionCard";
import { QuestionNav } from "./QuestionNav";
import type { AnswerUpdate } from "./answers/shared";

export interface TestInProgressProps {
  attempt: AssessmentAttemptView;
  saving: boolean;
  submitting: boolean;
  actionError: string | null;
  onSaveDraft: (itemId: string, answer: AnswerUpdate, workShown?: string) => Promise<void>;
  onFinish: () => Promise<void>;
  onDiscard: () => Promise<boolean>;
}

const PRIMARY =
  "inline-flex h-12 items-center justify-center rounded-full bg-[var(--ink)] px-6 text-[16px] font-medium text-[var(--paper)] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]";
const SECONDARY =
  "inline-flex h-12 items-center justify-center rounded-full border border-[var(--rule)] bg-[var(--paper)] px-6 text-[16px] font-medium text-[var(--ink)] hover:border-[var(--blue)] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]";
const QUIET =
  "inline-flex min-h-11 items-center rounded-md text-[15px] text-[var(--muted)] underline-offset-4 hover:text-[var(--ink)] hover:underline disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]";

export function TestInProgress({
  attempt,
  saving,
  submitting,
  actionError,
  onSaveDraft,
  onFinish,
  onDiscard,
}: TestInProgressProps) {
  const [index, setIndex] = useState(0);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const discardTriggerRef = useRef<HTMLButtonElement>(null);
  const discardConfirmRef = useRef<HTMLButtonElement>(null);
  const didToggleDiscardRef = useRef(false);
  const total = attempt.items.length;
  const item = attempt.items[index] ?? null;
  const answered = attempt.items.map((entry) => Boolean(attempt.draft_answers[entry.item_id]));

  useEffect(() => {
    if (!didToggleDiscardRef.current) return;
    if (confirmDiscard) {
      discardConfirmRef.current?.focus();
    } else {
      discardTriggerRef.current?.focus();
    }
  }, [confirmDiscard]);

  const toggleConfirmDiscard = (next: boolean) => {
    didToggleDiscardRef.current = true;
    setConfirmDiscard(next);
  };

  const discard = async () => {
    if (await onDiscard()) setConfirmDiscard(false);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <p className="text-[17px] font-medium text-[var(--ink)]">{questionOf(index + 1, total)}</p>
        <p className="text-[16px] text-[var(--ink-2)]">{TEST_COPY.calmLine}</p>
      </div>

      <QuestionNav total={total} current={index} answered={answered} onSelect={setIndex} />

      {item ? (
        <QuestionCard
          key={item.item_id}
          item={item}
          draft={attempt.draft_answers[item.item_id]}
          saving={saving}
          onSaveDraft={onSaveDraft}
        />
      ) : null}

      {actionError ? (
        <p role="alert" className="rounded-[14px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] p-4 text-[15px] text-[var(--fin-risk-ink)]">
          {actionError}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={index === 0} onClick={() => setIndex(index - 1)} className={SECONDARY}>
          {TEST_COPY.previous}
        </button>
        {index < total - 1 ? (
          <button type="button" onClick={() => setIndex(index + 1)} className={SECONDARY}>
            {TEST_COPY.next}
          </button>
        ) : null}
        <button type="button" disabled={saving || submitting} onClick={() => void onFinish()} className={PRIMARY}>
          {submitting ? TEST_COPY.finishing : TEST_COPY.finish}
        </button>
      </div>

      <p className="text-[15px] text-[var(--muted)]">{TEST_COPY.savesAsYouGo}</p>

      {confirmDiscard ? (
        <div className="space-y-3 rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] p-4">
          <p className="text-[15px] text-[var(--ink)]">{TEST_COPY.discardWarning}</p>
          <div className="flex flex-wrap gap-3">
            <button
              ref={discardConfirmRef}
              type="button"
              disabled={submitting}
              onClick={() => void discard()}
              className={SECONDARY}
            >
              {TEST_COPY.discardConfirm}
            </button>
            <button type="button" onClick={() => toggleConfirmDiscard(false)} className={SECONDARY}>
              {TEST_COPY.discardCancel}
            </button>
          </div>
        </div>
      ) : (
        <button ref={discardTriggerRef} type="button" onClick={() => toggleConfirmDiscard(true)} className={QUIET}>
          {TEST_COPY.discard}
        </button>
      )}
    </div>
  );
}
