"use client";

import type { AssessmentItemView, DraftAnswerView } from "@/generated/api";
import { MarkdownAnswer } from "@/components/widgets/MarkdownAnswer";
import { TEST_COPY } from "@/copy/assessment";
import { AssessmentItemInput } from "./AssessmentItemInput";
import type { AnswerUpdate } from "./answers/shared";

export interface QuestionCardProps {
  item: AssessmentItemView;
  questionNumber?: number;
  draft: DraftAnswerView | undefined;
  saving: boolean;
  disabled?: boolean;
  onSaveDraft: (itemId: string, answer: AnswerUpdate, workShown?: string) => Promise<void>;
}

/** One test question inside a PR #57 glass tile: index badge, course prompt, and answer input. */
export function QuestionCard({
  item,
  questionNumber,
  draft,
  saving,
  disabled = false,
  onSaveDraft,
}: QuestionCardProps) {
  const showMetaRow = questionNumber !== undefined || item.is_interleaved_review || item.is_repeated;

  return (
    <section
      data-testid="test-question"
      aria-labelledby={`question-${item.item_id}`}
      className="fin-metric-tile flex min-w-0 flex-col gap-5 p-4 sm:p-6"
    >
      {showMetaRow ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {questionNumber !== undefined ? (
              <span
                aria-hidden="true"
                className="fin-pill-glass border-fin-growth-border bg-fin-growth-bg px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-[0.04em] text-fin-growth-ink tabular-nums"
              >
                Q{questionNumber}
              </span>
            ) : null}
            {item.is_interleaved_review ? (
              <span className="fin-pill-glass border-fin-debt-border bg-fin-debt-bg px-2.5 py-0.5 text-[11.5px] font-medium text-fin-debt-ink">
                {TEST_COPY.fromEarlierLesson}
              </span>
            ) : null}
            {item.is_repeated ? (
              <span className="fin-pill-glass border-[var(--glass-border)] px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--muted)]">
                {TEST_COPY.seenBefore}
              </span>
            ) : null}
          </div>
          {item.is_interleaved_review ? (
            <p className="text-[13px] leading-relaxed text-[var(--muted)]">{TEST_COPY.earlierLessonNote}</p>
          ) : null}
        </div>
      ) : null}

      <div id={`question-${item.item_id}`} data-course-content="" className="min-w-0">
        <MarkdownAnswer
          text={item.prompt}
          size="md"
          className="font-display text-[18px] font-semibold leading-[1.48] tracking-[-0.015em] text-[var(--ink)] sm:text-[19.5px] [&_table]:font-sans [&_table]:font-normal"
        />
      </div>

      <div className="min-w-0">
        <AssessmentItemInput
          key={item.item_id}
          item={item}
          answer={draft?.answer ?? {}}
          workShown={draft?.work_shown ?? ""}
          saving={saving}
          savedAt={draft?.answered_at ?? null}
          disabled={disabled}
          onSaveDraft={(answer, workShown) => onSaveDraft(item.item_id, answer, workShown)}
        />
      </div>
    </section>
  );
}
