"use client";

import type { AssessmentItemView, DraftAnswerView } from "@/generated/api";
import { TEST_COPY } from "@/copy/assessment";
import { AssessmentItemInput } from "./AssessmentItemInput";
import type { AnswerUpdate } from "./answers/shared";

export interface QuestionCardProps {
  item: AssessmentItemView;
  draft: DraftAnswerView | undefined;
  saving: boolean;
  onSaveDraft: (itemId: string, answer: AnswerUpdate, workShown?: string) => Promise<void>;
}

/** One test question: the prompt (course text) and its answer input. */
export function QuestionCard({ item, draft, saving, onSaveDraft }: QuestionCardProps) {
  return (
    <section
      data-testid="test-question"
      aria-labelledby={`question-${item.item_id}`}
      className="rounded-[20px] border border-[var(--rule)] bg-[var(--pane)] p-5 sm:p-7"
    >
      {item.is_interleaved_review ? (
        <p className="mb-3 inline-flex rounded-full bg-[var(--paper)] px-3 py-1 text-[13px] text-[var(--muted)]">
          {TEST_COPY.fromEarlierLesson}
        </p>
      ) : null}
      <h2
        id={`question-${item.item_id}`}
        data-course-content
        className="whitespace-pre-wrap text-[19px] font-medium leading-[1.5] text-[var(--ink)]"
      >
        {item.prompt}
      </h2>
      <div className="mt-6">
        <AssessmentItemInput
          key={item.item_id}
          item={item}
          answer={draft?.answer ?? {}}
          workShown={draft?.work_shown ?? ""}
          saving={saving}
          savedAt={draft?.answered_at ?? null}
          onSaveDraft={(answer, workShown) => onSaveDraft(item.item_id, answer, workShown)}
        />
      </div>
    </section>
  );
}
