"use client";

import { useId, useState } from "react";
import { ANSWER_COPY } from "@/copy/assessment";
import {
  FIELD_CLASS,
  FIELD_LABEL_CLASS,
  SaveRow,
  stringField,
  type AnswerInputProps,
} from "./shared";

/** Read the extract, then explain in your own words. Saves on blur or "Save answer". */
export function InterpretationInput({ item, answer, saving, savedAt, onSaveDraft }: AnswerInputProps) {
  const id = useId();
  const [text, setText] = useState(() => stringField(answer, "text"));
  const commit = () => {
    void onSaveDraft({ text });
  };

  return (
    <div className="space-y-4">
      {item.artifact_excerpt ? (
        <blockquote
          data-course-content
          className="whitespace-pre-wrap rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-4 text-[15px] leading-[1.6] text-[var(--ink)]"
        >
          {item.artifact_excerpt}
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
          onChange={(event) => setText(event.target.value)}
          onBlur={commit}
          placeholder={item.artifact_excerpt ? ANSWER_COPY.explainPlaceholder : undefined}
          className={FIELD_CLASS}
        />
      </div>
      <SaveRow saving={saving} savedAt={savedAt} onSave={commit} />
    </div>
  );
}
