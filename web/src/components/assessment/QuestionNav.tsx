"use client";

import { TEST_COPY, questionNavLabel } from "@/copy/assessment";
import { cn } from "@/lib/cn";

export interface QuestionNavProps {
  total: number;
  current: number;
  answered: readonly boolean[];
  onSelect: (index: number) => void;
}

/** Numbered dots, one per question. Filled when an answer is saved. */
export function QuestionNav({ total, current, answered, onSelect }: QuestionNavProps) {
  return (
    <nav aria-label={TEST_COPY.questionsLabel}>
      <ol className="flex flex-wrap gap-2">
        {Array.from({ length: total }, (_, index) => {
          const isCurrent = index === current;
          const isAnswered = answered[index] ?? false;
          return (
            <li key={index}>
              <button
                type="button"
                aria-label={questionNavLabel(index + 1, isAnswered)}
                aria-current={isCurrent ? "step" : undefined}
                onClick={() => onSelect(index)}
                className={cn(
                  "inline-flex h-11 w-11 items-center justify-center rounded-full border text-[15px] font-medium transition",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]",
                  isCurrent
                    ? "border-[var(--blue)] bg-[var(--blue)] text-[var(--on-blue)]"
                    : isAnswered
                      ? "border-[var(--blue)] bg-[var(--blue)]/10 text-[var(--ink)]"
                      : "border-[var(--rule)] bg-[var(--paper)] text-[var(--muted)]",
                )}
              >
                {index + 1}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
