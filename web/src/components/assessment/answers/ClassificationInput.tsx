"use client";

import { useId } from "react";
import { ANSWER_COPY } from "@/copy/assessment";
import { FIELD_CLASS, SavedNote, objectField, type AnswerInputProps } from "./shared";

/** Put each example in a group. Saves the whole mapping on every change. */
export function ClassificationInput({ item, answer, saving, savedAt, onSaveDraft }: AnswerInputProps) {
  const id = useId();
  const mapping = objectField(answer, "mapping");

  const choose = (row: string, group: string) => {
    void onSaveDraft((current) => ({ mapping: { ...objectField(current, "mapping"), [row]: group } }));
  };

  return (
    <div className="space-y-3">
      {item.prompt_items.map((row, index) => {
        const labelId = `${id}-row-${index}`;
        const current = mapping[row];
        return (
          <div
            key={row}
            className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-4"
          >
            <span id={labelId} data-course-content className="text-[16px] font-medium text-[var(--ink)]">
              {row}
            </span>
            <select
              aria-labelledby={labelId}
              data-course-content
              value={typeof current === "string" ? current : ""}
              aria-busy={saving || undefined}
              onChange={(event) => choose(row, event.target.value)}
              className={`${FIELD_CLASS} sm:w-auto`}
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
      <SavedNote savedAt={savedAt} />
    </div>
  );
}
