"use client";

// Shared primitives for the short-test answer inputs: glass field styles,
// option letters, save row, and live-region saved note.

import { Check } from "lucide-react";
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
  /** True while submit/discard is in flight; edits are blocked so saves are never dropped. */
  disabled?: boolean;
  onSaveDraft: (nextAnswer: AnswerUpdate, nextWorkShown?: string) => Promise<void>;
}

export const FIELD_LABEL_CLASS = "block text-[13.5px] font-medium text-[var(--ink-2)]";
export const FIELD_CLASS =
  "lg-glass-input w-full px-3.5 py-2.5 text-[15px] text-[var(--ink)] placeholder:text-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]";
export const SECONDARY_BUTTON_CLASS =
  "lg-btn-glass h-10 gap-1.5 px-4 text-[13.5px] font-medium text-[var(--ink)]";

/** Mono chip letter (A-Z, then 1-based digits) for option and classification rows. */
export function optionLetter(index: number): string {
  return index >= 0 && index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
}

export function SavedNote({ savedAt }: { savedAt: string | null }) {
  return (
    <p
      role="status"
      aria-live="polite"
      className={
        savedAt
          ? "inline-flex items-center gap-1.5 text-[13px] font-medium text-fin-cash-ink"
          : "sr-only"
      }
    >
      {savedAt ? (
        <>
          <Check aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={2.5} />
          <span>{ANSWER_COPY.saved}</span>
        </>
      ) : null}
    </p>
  );
}

export function SaveRow({
  saving,
  savedAt,
  disabled = false,
  onSave,
}: {
  saving: boolean;
  savedAt: string | null;
  disabled?: boolean;
  onSave: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
      <button
        type="button"
        disabled={saving || disabled}
        onClick={onSave}
        className={SECONDARY_BUTTON_CLASS}
      >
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
