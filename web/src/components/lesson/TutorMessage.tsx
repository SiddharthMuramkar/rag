"use client";

// One exchange in the conversation: optional editorial step header, the learner's
// own words as a Messages-style dark bubble, and the tutor's reply rendered with
// MarkdownAnswer (GFM + KaTeX math) plus clickable concept pills opening ConceptSheet.

import { MarkdownAnswer } from "@/components/widgets/MarkdownAnswer";
import type { LessonTurnEntry } from "@/generated/api";

export interface StepHeaderMeta {
  index: number;
  total: number;
  title: string;
  isCurrent: boolean;
  hasVisual: boolean;
}

export interface TutorMessageProps {
  entry: LessonTurnEntry;
  onOpenConcept: (conceptId: string) => void;
  /** Optional editorial header shown on the first turn of each lesson step. */
  stepMeta?: StepHeaderMeta | null;
}

/** Turn a course idea id into words for its chip ("concept.free_cash_flow" -> "free cash flow"). */
export function conceptChipLabel(conceptId: string): string {
  return conceptId.replace(/^concept\./, "").replaceAll("_", " ");
}

/** Learner bubbles show only for words the learner really typed or chose. */
export function learnerText(entry: LessonTurnEntry): string | null {
  if (entry.user_action !== "message" && entry.user_action !== "answer_check") return null;
  const text = entry.user_message?.trim();
  return text ? text : null;
}

export function TutorMessage({ entry, onOpenConcept, stepMeta = null }: TutorMessageProps) {
  const learner = learnerText(entry);
  const paragraphs = entry.tutor_turn.say;

  return (
    <div className="space-y-4">
      {stepMeta ? (
        <div className="flex flex-col gap-1 border-b border-[var(--rule)] pb-3">
          <div className="flex items-center gap-2 text-[12px] font-medium text-[var(--muted)]">
            <span className="tabular-nums">
              Step {stepMeta.index} of {stepMeta.total}
            </span>
            {stepMeta.isCurrent && stepMeta.hasVisual ? (
              <span className="inline-flex items-center gap-1.5 text-[var(--blue)]">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--blue)]" />
                <span>On stage</span>
              </span>
            ) : null}
          </div>
          <h2
            data-course-content=""
            className="font-display text-[20px] font-semibold leading-[1.28] tracking-[-0.02em] text-[var(--ink)]"
          >
            {stepMeta.title}
          </h2>
        </div>
      ) : null}

      {learner ? (
        <div className="flex justify-end">
          <p
            data-testid="learner-message"
            data-course-content=""
            className="max-w-[85%] whitespace-pre-wrap rounded-[18px] rounded-br-[6px] bg-[var(--ink)] px-4 py-2.5 text-[14.5px] leading-[1.55] text-[var(--paper)] shadow-[var(--glass-shadow-sm)]"
          >
            {learner}
          </p>
        </div>
      ) : null}

      {paragraphs.length > 0 ? (
        <article data-testid="tutor-message" className="space-y-3.5">
          {paragraphs.map((paragraph, index) => {
            const terms = Array.from(new Set(paragraph.terms));
            return (
              <div key={`${entry.turn_id}-${index}`} className="space-y-2">
                <div data-course-content="">
                  <MarkdownAnswer
                    text={paragraph.text}
                    className="text-[15.5px] leading-[1.68] text-[var(--ink)]"
                  />
                </div>
                {terms.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {terms.map((conceptId) => (
                      <button
                        key={conceptId}
                        type="button"
                        onClick={() => onOpenConcept(conceptId)}
                        data-testid="term-chip"
                        data-course-content=""
                        className="lg-glass-pill min-h-[28px] cursor-pointer px-3 py-0.5 text-[12.5px] font-medium text-[var(--blue)] transition-colors hover:text-[var(--ink)] motion-reduce:transition-none"
                      >
                        {conceptChipLabel(conceptId)}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </article>
      ) : null}
    </div>
  );
}
