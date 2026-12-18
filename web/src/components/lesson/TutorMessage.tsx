"use client";

// One exchange in the conversation: the learner's own words (only when they
// typed or answered something) and the tutor's reply paragraphs. Term chips
// under a paragraph open the plain-definition sheet. Presentation only.

import type { LessonTurnEntry } from "@/generated/api";

export interface TutorMessageProps {
  entry: LessonTurnEntry;
  onOpenConcept: (conceptId: string) => void;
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

export function TutorMessage({ entry, onOpenConcept }: TutorMessageProps) {
  const learner = learnerText(entry);
  const paragraphs = entry.tutor_turn.say;

  return (
    <div className="space-y-4">
      {learner ? (
        <div className="flex justify-end">
          <p
            data-testid="learner-message"
            data-course-content
            className="max-w-[85%] whitespace-pre-wrap rounded-[20px] rounded-br-[6px] bg-[var(--fill)] px-4 py-2.5 text-[15px] leading-[1.5] text-[var(--on-fill)]"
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
                <p data-course-content className="text-[16px] leading-[1.7] text-[var(--ink)]">
                  {paragraph.text}
                </p>
                {terms.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {terms.map((conceptId) => (
                      <button
                        key={conceptId}
                        type="button"
                        onClick={() => onOpenConcept(conceptId)}
                        data-testid="term-chip"
                        data-course-content
                        className="lg-glass-pill min-h-[28px] px-3 py-0.5 text-[13px] font-medium text-[var(--blue)] transition-colors hover:text-[var(--ink)] motion-reduce:transition-none"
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
