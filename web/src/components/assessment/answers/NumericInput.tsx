"use client";

import { useId, useState } from "react";
import { ANSWER_COPY, unitPlaceholder } from "@/copy/assessment";
import { cn } from "@/lib/cn";
import {
  FIELD_CLASS,
  FIELD_LABEL_CLASS,
  SaveRow,
  stringField,
  type AnswerInputProps,
} from "./shared";

/** A number and its unit, with optional working. Saves on blur or "Save answer". */
export function NumericInput({
  item,
  answer,
  workShown,
  saving,
  savedAt,
  disabled = false,
  onSaveDraft,
}: AnswerInputProps) {
  const id = useId();
  const [value, setValue] = useState(() => stringField(answer, "value"));
  const [unit, setUnit] = useState(() => stringField(answer, "unit"));
  const [work, setWork] = useState(workShown);

  const commit = () => {
    if (disabled) return;
    void onSaveDraft({ value: value.trim(), unit: unit.trim() }, work);
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_210px]">
        <div className="space-y-1.5">
          <label htmlFor={`${id}-value`} className={FIELD_LABEL_CLASS}>
            {ANSWER_COPY.numberLabel}
          </label>
          <input
            id={`${id}-value`}
            type="text"
            inputMode="decimal"
            value={value}
            disabled={disabled}
            onChange={(event) => setValue(event.target.value)}
            onBlur={commit}
            placeholder={ANSWER_COPY.numberPlaceholder}
            className={cn(FIELD_CLASS, "font-mono text-[15.5px] font-medium tabular-nums")}
          />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={`${id}-unit`} className={FIELD_LABEL_CLASS}>
              {ANSWER_COPY.unitLabel}
            </label>
            {item.unit ? (
              <span
                aria-hidden="true"
                className="fin-pill-glass px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--muted)]"
              >
                {item.unit}
              </span>
            ) : null}
          </div>
          <input
            id={`${id}-unit`}
            type="text"
            value={unit}
            disabled={disabled}
            onChange={(event) => setUnit(event.target.value)}
            onBlur={commit}
            placeholder={unitPlaceholder(item.unit)}
            className={FIELD_CLASS}
          />
        </div>
      </div>
      {item.accepts_work ? (
        <div className="space-y-1.5">
          <label htmlFor={`${id}-work`} className={FIELD_LABEL_CLASS}>
            {ANSWER_COPY.workLabel}
          </label>
          <textarea
            id={`${id}-work`}
            rows={3}
            value={work}
            disabled={disabled}
            onChange={(event) => setWork(event.target.value)}
            onBlur={commit}
            placeholder={ANSWER_COPY.workPlaceholder}
            className={cn(FIELD_CLASS, "min-h-[88px] resize-y leading-relaxed")}
          />
        </div>
      ) : null}
      <SaveRow saving={saving} savedAt={savedAt} disabled={disabled} onSave={commit} />
    </div>
  );
}
