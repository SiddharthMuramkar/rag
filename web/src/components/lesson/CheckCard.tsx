"use client";

// "Check your understanding": the tutor's question with its choices (in a
// stable order) and a free-text answer box. Answers go back as answer_check.

import { useId, useMemo, useState } from "react";
import { MarkdownAnswer } from "@/components/widgets/MarkdownAnswer";
import type { CheckQuestion } from "@/generated/domain";
import { CHECK } from "@/copy/lesson";
import { cn } from "@/lib/cn";

export interface CheckCardProps {
  check: CheckQuestion;
  turnId?: string;
  disabled: boolean;
  onAnswer: (answer: string, choice?: string | null) => void;
}

/** Rotate choices by a hash of the prompt + turnId so retries shuffle positions cleanly (T1). */
export function deterministicOrder(choices: readonly string[], seed: string): string[] {
  if (choices.length <= 1) return [...choices];
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const offset = hash % choices.length;
  return [...choices.slice(offset), ...choices.slice(0, offset)];
}

export function CheckCard({ check, turnId, disabled, onAnswer }: CheckCardProps) {
  const [freeText, setFreeText] = useState("");
  const headingId = useId();
  const inputId = useId();
  const choices = useMemo(
    () => (check.choices ? deterministicOrder(check.choices, `${check.prompt}:${turnId ?? ""}`) : []),
    [check.choices, check.prompt, turnId],
  );
  const trimmed = freeText.trim();
  const placeholder = choices.length === 0 ? CHECK.openPlaceholder : CHECK.freeTextPlaceholder;

  return (
    <section
      aria-labelledby={headingId}
      data-testid="check-card"
      className="lg-glass-card space-y-3.5 rounded-[20px] p-4 sm:p-5"
    >
      <h2 id={headingId} className="text-[13px] font-semibold text-[var(--blue)]">
        {CHECK.heading}
      </h2>
      <div data-course-content="">
        <MarkdownAnswer
          text={check.prompt}
          className="text-[16px] font-medium leading-[1.5] text-[var(--ink)]"
        />
      </div>

      {choices.length > 0 ? (
        <div className="space-y-2">
          {choices.map((choice) => (
            <button
              key={choice}
              type="button"
              disabled={disabled}
              onClick={() => onAnswer(choice, choice)}
              data-course-content=""
              className={cn(
                "fin-option-card block min-h-[44px] w-full px-4 py-2.5 text-left text-[15px] leading-[1.45]",
                "enabled:hover:border-[var(--blue)] enabled:hover:text-[var(--blue)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] disabled:opacity-60 motion-reduce:transition-none",
              )}
            >
              <MarkdownAnswer text={choice} inline />
            </button>
          ))}
        </div>
      ) : null}

      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!trimmed || disabled) return;
          onAnswer(trimmed, null);
          setFreeText("");
        }}
      >
        <label htmlFor={inputId} className="sr-only">
          {CHECK.freeTextLabel}
        </label>
        <input
          id={inputId}
          type="text"
          value={freeText}
          disabled={disabled}
          onChange={(event) => setFreeText(event.target.value)}
          placeholder={placeholder}
          className="lg-glass-input min-h-[44px] min-w-0 flex-1 rounded-[12px] px-3.5 text-[15px] text-[var(--ink)] placeholder:text-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
        />
        <button
          type="submit"
          disabled={disabled || !trimmed}
          className="lg-btn-primary min-h-[44px] shrink-0 rounded-[12px] px-4 text-[14px] font-semibold disabled:opacity-45"
        >
          {CHECK.submit}
        </button>
      </form>
    </section>
  );
}
