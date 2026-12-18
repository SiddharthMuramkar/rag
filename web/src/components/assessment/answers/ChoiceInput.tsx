"use client";

import { ANSWER_COPY } from "@/copy/assessment";
import { cn } from "@/lib/cn";
import { SavedNote, stringField, type AnswerInputProps } from "./shared";

/** One-of-many choice. Saves as soon as an option is picked. */
export function ChoiceInput({ item, answer, saving, savedAt, onSaveDraft }: AnswerInputProps) {
  const selected = stringField(answer, "selected_option_id");
  return (
    <fieldset className="space-y-3">
      <legend className="mb-1 text-[14px] font-medium text-[var(--ink-2)]">
        {ANSWER_COPY.choiceLegend}
      </legend>
      {item.options.map((option) => {
        const checked = selected === option.option_id;
        return (
          <label
            key={option.option_id}
            className={cn(
              "flex min-h-11 cursor-pointer items-start gap-3 rounded-[14px] border p-4 transition",
              checked
                ? "border-[var(--blue)] bg-[var(--blue)]/8"
                : "border-[var(--rule)] bg-[var(--paper)] hover:border-[var(--ink-2)]",
            )}
          >
            <input
              type="radio"
              name={`choice-${item.item_id}`}
              value={option.option_id}
              checked={checked}
              aria-busy={saving || undefined}
              onChange={() => void onSaveDraft({ selected_option_id: option.option_id })}
              className="mt-1 h-5 w-5 accent-[var(--blue)]"
            />
            <span data-course-content className="text-[16px] leading-[1.55] text-[var(--ink)]">
              {option.label}
            </span>
          </label>
        );
      })}
      <SavedNote savedAt={savedAt} />
    </fieldset>
  );
}
