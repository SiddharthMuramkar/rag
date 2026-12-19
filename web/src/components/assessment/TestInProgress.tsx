"use client";

// Question-by-question short test card: progress pills, active question tile,
// quiet save status, Previous / Next / Finish bar, and discard confirmation.

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight, Loader2, Trash2 } from "lucide-react";
import type { AssessmentAttemptView } from "@/generated/api";
import { ErrorBanner } from "@/components/workspace/ErrorBanner";
import { ANSWER_COPY, TEST_COPY, questionOf } from "@/copy/assessment";
import { QuestionCard } from "./QuestionCard";
import { QuestionNav } from "./QuestionNav";
import type { AnswerUpdate } from "./answers/shared";

export interface TestInProgressProps {
  attempt: AssessmentAttemptView;
  saving: boolean;
  submitting: boolean;
  discarding?: boolean;
  actionError: string | null;
  onSaveDraft: (itemId: string, answer: AnswerUpdate, workShown?: string) => Promise<void>;
  onFinish: () => Promise<void>;
  onDiscard: () => Promise<boolean>;
}

const CARD_ACCENT = { "--fin-card-accent": "var(--fin-growth)" } as CSSProperties;

export function TestInProgress({
  attempt,
  saving,
  submitting,
  discarding = false,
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
  const interleaved = attempt.items.map((entry) => entry.is_interleaved_review);
  const answeredCount = answered.filter(Boolean).length;
  const progressPct = total > 0 ? Math.round((answeredCount / total) * 100) : 0;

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
    <div className="space-y-4">
      <div
        className="fin-widget-card flex min-w-0 flex-col gap-5 p-4 sm:p-6"
        style={CARD_ACCENT}
      >
        <div className="space-y-3.5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-0.5">
              <p className="font-display text-[16px] font-semibold tracking-[-0.01em] text-[var(--ink)]">
                {questionOf(index + 1, total)}
              </p>
              <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">
                {TEST_COPY.calmLine}
              </p>
            </div>
            <span className="fin-pill-glass shrink-0 border-[var(--glass-border)] px-2.5 py-1 font-mono text-[11.5px] font-medium tabular-nums text-[var(--muted)]">
              {answeredCount} of {total} {TEST_COPY.answered}
            </span>
          </div>

          <div aria-hidden="true" className="lg-glass-progress-track h-1.5 w-full">
            <div
              className="lg-glass-progress-fill h-full"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <QuestionNav
            total={total}
            current={index}
            answered={answered}
            interleaved={interleaved}
            onSelect={setIndex}
          />

          {attempt.has_repeated_items ? (
            <p
              data-testid="repeat-items-notice"
              className="rounded-[12px] border border-[var(--glass-border)] bg-[var(--paper-soft)] px-3.5 py-2.5 text-[13.5px] leading-relaxed text-[var(--ink-2)]"
            >
              {TEST_COPY.repeatNotice}
            </p>
          ) : null}
        </div>

        <hr className="lg-glass-divider" />

        {item ? (
          <QuestionCard
            key={item.item_id}
            item={item}
            questionNumber={index + 1}
            draft={attempt.draft_answers[item.item_id]}
            saving={saving}
            disabled={submitting}
            onSaveDraft={onSaveDraft}
          />
        ) : null}

        {actionError ? <ErrorBanner message={actionError} /> : null}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={index === 0}
              onClick={() => setIndex(index - 1)}
              className="lg-btn-glass inline-flex h-10 items-center justify-center gap-1.5 px-4 text-[14px] font-medium disabled:cursor-not-allowed disabled:opacity-45"
            >
              <ChevronLeft aria-hidden="true" className="size-4 shrink-0" />
              {TEST_COPY.previous}
            </button>
            {index < total - 1 ? (
              <button
                type="button"
                onClick={() => setIndex(index + 1)}
                className="lg-btn-glass inline-flex h-10 items-center justify-center gap-1.5 px-4 text-[14px] font-medium"
              >
                {TEST_COPY.next}
                <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {saving && !submitting ? (
              <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--muted)]">
                <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
                {ANSWER_COPY.saving}
              </span>
            ) : null}
            <button
              type="button"
              disabled={submitting}
              onClick={() => void onFinish()}
              className="lg-btn-primary inline-flex h-10 items-center justify-center gap-2 px-5 text-[14px] font-medium disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting && !discarding ? (
                <Loader2 aria-hidden="true" className="size-4 shrink-0 animate-spin" />
              ) : null}
              {submitting && !discarding ? TEST_COPY.finishing : TEST_COPY.finish}
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <p className="text-[13.5px] leading-relaxed text-[var(--muted)]">
          {TEST_COPY.savesAsYouGo}
        </p>
        {confirmDiscard ? null : (
          <button
            ref={discardTriggerRef}
            type="button"
            disabled={submitting}
            onClick={() => toggleConfirmDiscard(true)}
            className="lg-btn-ghost inline-flex h-9 items-center gap-1.5 px-2.5 text-[13px] text-[var(--muted)] hover:text-[var(--ink)]"
          >
            <Trash2 aria-hidden="true" className="size-3.5 shrink-0" />
            {TEST_COPY.discard}
          </button>
        )}
      </div>

      {confirmDiscard ? (
        <div className="lg-glass-card flex flex-col gap-3 rounded-[16px] border-fin-risk-border bg-fin-risk-bg p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[14px] leading-relaxed text-[var(--ink)]">
            {TEST_COPY.discardWarning}
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              ref={discardConfirmRef}
              type="button"
              disabled={submitting}
              onClick={() => void discard()}
              className="lg-btn-glass inline-flex h-9 items-center justify-center border-fin-risk-border px-4 text-[13.5px] font-medium text-fin-risk-ink disabled:cursor-not-allowed disabled:opacity-50"
            >
              {TEST_COPY.discardConfirm}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => toggleConfirmDiscard(false)}
              className="lg-btn-glass inline-flex h-9 items-center justify-center px-4 text-[13.5px] font-medium"
            >
              {TEST_COPY.discardCancel}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
