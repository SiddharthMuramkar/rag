"use client";

import { useId, useState } from "react";
import { MarkdownAnswer } from "@/components/widgets/MarkdownAnswer";
import { ANSWER_COPY } from "@/copy/assessment";
import { cn } from "@/lib/cn";
import {
  FIELD_CLASS,
  FIELD_LABEL_CLASS,
  SaveRow,
  stringField,
  type AnswerInputProps,
} from "./shared";

/** Read the extract, then explain in your own words. Saves on blur or "Save answer". */
export function InterpretationInput({
  item,
  answer,
  saving,
  savedAt,
  disabled = false,
  onSaveDraft,
}: AnswerInputProps) {
  const id = useId();
  const [text, setText] = useState(() => stringField(answer, "text"));
  const commit = () => {
    if (disabled) return;
    void onSaveDraft({ text });
  };

  return (
    <div className="space-y-4">
      {item.artifact_excerpt ? (
        <blockquote
          data-course-content=""
          className="lg-glass-tile rounded-[12px] border-l-2 border-l-fin-growth p-4 text-[14.5px] leading-[1.6] text-[var(--ink)]"
        >
          <MarkdownAnswer text={item.artifact_excerpt} size="sm" className="text-[var(--ink)]" />
        </blockquote>
      ) : null}
      <div className="space-y-1.5">
        <label htmlFor={`${id}-text`} className={FIELD_LABEL_CLASS}>
          {ANSWER_COPY.explainLabel}
        </label>
        <textarea
          id={`${id}-text`}
          rows={5}
          value={text}
          disabled={disabled}
          onChange={(event) => setText(event.target.value)}
          onBlur={commit}
          placeholder={item.artifact_excerpt ? ANSWER_COPY.explainPlaceholder : undefined}
          className={cn(FIELD_CLASS, "min-h-[132px] resize-y leading-relaxed")}
        />
      </div>
      <SaveRow saving={saving} savedAt={savedAt} disabled={disabled} onSave={commit} />
    </div>
  );
}
