"use client";

import { useState, type KeyboardEvent } from "react";

const MAX_QUESTION_LENGTH = 2000;

/** Question input. Enter sends, Shift+Enter adds a line. Blank input is never sent. */
export function Composer({ onSend }: { onSend: (question: string) => void }) {
  const [draft, setDraft] = useState("");
  const trimmed = draft.trim();

  function submit() {
    if (!trimmed) return;
    onSend(trimmed);
    setDraft("");
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  }

  return (
    <form
      aria-label="Ask a question"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="sticky bottom-0 z-10 mt-8 flex items-end gap-2 border-t border-border bg-background/95 pb-4 pt-3 backdrop-blur"
    >
      <label htmlFor="question-input" className="sr-only">
        Ask the course
      </label>
      <textarea
        id="question-input"
        name="question"
        rows={2}
        maxLength={MAX_QUESTION_LENGTH}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder="Ask about the course material…"
        className="min-h-[3rem] min-w-0 flex-1 resize-y rounded-md border border-border bg-surface px-3 py-2 text-base leading-relaxed text-foreground placeholder:text-muted-foreground sm:text-sm"
      />
      <button
        type="submit"
        disabled={trimmed.length === 0}
        className="inline-flex h-10 shrink-0 items-center rounded-md bg-accent px-4 text-sm font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
      >
        Send
      </button>
    </form>
  );
}
