"use client";

import { useId } from "react";
import { ANSWER_COPY } from "@/copy/assessment";
import { cn } from "@/lib/cn";
import {
  FIELD_CLASS,
  SavedNote,
  objectField,
  optionLetter,
  type AnswerInputProps,
} from "./shared";

/** Put each example in a group. Saves the whole mapping on every change. */
export function ClassificationInput({
  item,
  answer,
  saving,
  savedAt,
  disabled = false,
  onSaveDraft,
}: AnswerInputProps) {
  const id = useId();
  const mapping = objectField(answer, "mapping");

  const choose = (row: string, group: string) => {
    void onSaveDraft((current) => ({ mapping: { ...objectField(current, "mapping"), [row]: group } }));
  };

  return (
    <div className="space-y-2.5">
      {item.prompt_items.map((row, index) => {
        const labelId = `${id}-row-${index}`;
        const current = mapping[row];
        const value = typeof current === "string" ? current : "";
        const chosen = value !== "";
        return (
          <div
            key={row}
            data-option-state={chosen ? "chosen" : "other"}
            className={cn(
              "fin-option-card flex cursor-default flex-wrap items-center justify-between gap-3 px-3.5 py-3",
              chosen && "fin-option-card-selected",
            )}
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span
                aria-hidden="true"
                className={cn(
                  "inline-flex size-6 shrink-0 items-center justify-center rounded-[7px] border font-mono text-[11.5px] font-semibold tabular-nums transition-colors duration-150",
                  chosen
                    ? "border-fin-equity bg-fin-equity text-[var(--on-blue)]"
                    : "border-[var(--line)] bg-[var(--paper)] text-[var(--muted)]",
                )}
              >
                {optionLetter(index)}
              </span>
              <span
                id={labelId}
                data-course-content=""
                className="min-w-0 break-words text-[15px] font-medium leading-snug text-[var(--ink)]"
              >
                {row}
              </span>
            </div>
            <select
              aria-labelledby={labelId}
              data-course-content=""
              value={value}
              disabled={disabled}
              aria-busy={saving || undefined}
              onChange={(event) => {
                if (disabled) return;
                choose(row, event.target.value);
              }}
              className={cn(FIELD_CLASS, "min-h-10 cursor-pointer py-2 text-[14.5px] sm:w-auto sm:min-w-[180px]")}
            >
              <option value="">{ANSWER_COPY.groupPlaceholder}</option>
              {item.categories.map((group) => (
                <option key={group} value={group}>
                  {group}
                </option>
              ))}
            </select>
          </div>
        );
      })}
      <div className="pt-1">
        <SavedNote savedAt={savedAt} />
      </div>
    </div>
  );
}
