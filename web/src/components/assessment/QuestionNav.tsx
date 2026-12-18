"use client";

import { Check } from "lucide-react";
import { TEST_COPY, questionNavLabel } from "@/copy/assessment";
import { cn } from "@/lib/cn";

export interface QuestionNavProps {
  total: number;
  current: number;
  answered: readonly boolean[];
  onSelect: (index: number) => void;
}

/** Numbered Liquid Glass pills, one per question. Tinted emerald once answered. */
export function QuestionNav({ total, current, answered, onSelect }: QuestionNavProps) {
  return (
    <nav aria-label={TEST_COPY.questionsLabel}>
      <ol className="flex flex-wrap items-center gap-2">
        {Array.from({ length: total }, (_, index) => {
          const isCurrent = index === current;
          const isAnswered = answered[index] ?? false;
          return (
            <li key={index}>
              <button
                type="button"
                aria-label={questionNavLabel(index + 1, isAnswered)}
                aria-current={isCurrent ? "step" : undefined}
                data-state={isCurrent ? "current" : isAnswered ? "answered" : "open"}
                onClick={() => onSelect(index)}
                className={cn(
                  "fin-pill-glass inline-flex h-9 min-w-9 cursor-pointer items-center justify-center gap-1 border px-2.5 font-mono text-[12.5px] font-semibold tabular-nums transition-all duration-[140ms]",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]",
                  isCurrent && isAnswered
                    ? "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink ring-2 ring-[var(--blue)]/45"
                    : isCurrent
                      ? "border-[var(--blue)] bg-fin-equity-bg text-fin-equity-ink ring-2 ring-[var(--blue)]/30"
                      : isAnswered
                        ? "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink hover:brightness-[0.98]"
                        : "border-[var(--glass-border)] text-[var(--muted)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]",
                )}
              >
                {isAnswered ? <Check aria-hidden="true" className="size-3 shrink-0" /> : null}
                <span>{index + 1}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
