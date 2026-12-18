"use client";

// Shared pieces for the answer inputs: field styles, the save row and the
// "Saved" note. Plain copy lives in src/copy/assessment.ts.

import type { AssessmentItemView } from "@/generated/api";
import { ANSWER_COPY } from "@/copy/assessment";

export type AnswerRecord = Record<string, unknown>;
export type AnswerUpdate = AnswerRecord | ((current: AnswerRecord) => AnswerRecord);

export interface AnswerInputProps {
  item: AssessmentItemView;
  answer: AnswerRecord;
  workShown: string;
  saving: boolean;
  savedAt: string | null;
  onSaveDraft: (nextAnswer: AnswerUpdate, nextWorkShown?: string) => Promise<void>;
}

export const FIELD_LABEL_CLASS = "block text-[14px] font-medium text-[var(--ink-2)]";
export const FIELD_CLASS =
  "w-full rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--blue)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]";
export const SECONDARY_BUTTON_CLASS =
  "inline-flex h-11 items-center rounded-full border border-[var(--rule)] bg-[var(--paper)] px-5 text-[15px] font-medium text-[var(--ink)] hover:border-[var(--blue)] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]";

export function SavedNote({ savedAt }: { savedAt: string | null }) {
  return (
    <p
      role="status"
      aria-live="polite"
      className={savedAt ? "text-[14px] text-[var(--muted)]" : "sr-only"}
    >
      {savedAt ? ANSWER_COPY.saved : ""}
    </p>
  );
}

export function SaveRow({
  saving,
  savedAt,
  onSave,
}: {
  saving: boolean;
  savedAt: string | null;
  onSave: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <button type="button" disabled={saving} onClick={onSave} className={SECONDARY_BUTTON_CLASS}>
        {saving ? ANSWER_COPY.saving : ANSWER_COPY.save}
      </button>
      <SavedNote savedAt={savedAt} />
    </div>
  );
}

/** A plain object answer field (e.g. `inputs`, `mapping`), or an empty one. */
export function objectField(answer: AnswerRecord, key: string): AnswerRecord {
  const value = answer[key];
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return { ...(value as AnswerRecord) };
  }
  return {};
}

export function stringField(answer: AnswerRecord, key: string): string {
  const value = answer[key];
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return "";
}
