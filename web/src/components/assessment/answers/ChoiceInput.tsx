"use client";

import { Check } from "lucide-react";
import { MarkdownAnswer } from "@/components/widgets/MarkdownAnswer";
import { ANSWER_COPY } from "@/copy/assessment";
import { cn } from "@/lib/cn";
import { SavedNote, optionLetter, stringField, type AnswerInputProps } from "./shared";

/** One-of-many choice styled with tactile Liquid Glass option cards and mono letter chips. */
export function ChoiceInput({
  item,
  answer,
  saving,
  savedAt,
  disabled = false,
  onSaveDraft,
}: AnswerInputProps) {
  const selected = stringField(answer, "selected_option_id");
  return (
    <fieldset className="min-w-0 space-y-2.5 border-0 p-0">
      <legend className="mb-2 text-[13.5px] font-medium text-[var(--ink-2)]">
        {ANSWER_COPY.choiceLegend}
      </legend>
      <div className="flex flex-col gap-2">
        {item.options.map((option, index) => {
          const checked = selected === option.option_id;
          const letter = optionLetter(index);
          return (
            <label
              key={option.option_id}
              data-option-state={checked ? "chosen" : "other"}
              className={cn(
                "fin-option-card relative flex min-h-11 items-start gap-3 px-3.5 py-3 text-[15px] text-[var(--ink)]",
                "has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--blue)]",
                checked && "fin-option-card-selected",
              )}
            >
              <input
                type="radio"
                name={`choice-${item.item_id}`}
                value={option.option_id}
                checked={checked}
                disabled={disabled}
                aria-checked={checked}
                aria-busy={saving || undefined}
                onChange={() => {
                  if (disabled) return;
                  void onSaveDraft({ selected_option_id: option.option_id });
                }}
                className={cn(
                  "absolute inset-0 z-10 m-0 h-full w-full opacity-0",
                  disabled ? "cursor-not-allowed" : "cursor-pointer",
                )}
              />
              <span
                aria-hidden="true"
                className={cn(
                  "mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-[7px] border font-mono text-[11.5px] font-semibold tabular-nums transition-colors duration-150",
                  checked
                    ? "border-fin-equity bg-fin-equity text-[var(--on-blue)]"
                    : "border-[var(--line)] bg-[var(--paper)] text-[var(--muted)]",
                )}
              >
                {letter}
              </span>
              <span
                data-course-content=""
                className="min-w-0 flex-1 break-words text-[15px] leading-[1.55] text-[var(--ink)]"
              >
                <MarkdownAnswer text={option.label} inline />
              </span>
              {checked ? (
                <Check
                  aria-hidden="true"
                  className="mt-1 size-4 shrink-0 text-fin-equity-ink"
                  strokeWidth={2.25}
                />
              ) : null}
            </label>
          );
        })}
      </div>
      <div className="pt-1">
        <SavedNote savedAt={savedAt} />
      </div>
    </fieldset>
  );
}
