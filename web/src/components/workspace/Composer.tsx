"use client";

import { ArrowUp } from "lucide-react";
import { useState, type KeyboardEvent } from "react";

const MAX_QUESTION_LENGTH = 2000;

type Props = {
  onSend: (question: string) => void;
  scopeSummary?: string;
  initialDraft?: string | null;
  busy?: boolean;
};

/** Question dock pinned to the bottom of the Left Pane. Enter sends, Shift+Enter adds newline. */
export function Composer({ onSend, scopeSummary, initialDraft, busy = false }: Props) {
  const [draft, setDraft] = useState(initialDraft ?? "");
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
      className="shrink-0 border-t border-[var(--rule)] bg-[var(--paper)] px-3.5 py-3"
    >
      <div className="mb-1.5 flex items-center justify-between gap-2 font-mono text-[11px] text-[var(--muted)]">
        <span className="truncate">{scopeSummary ?? "Scope: All 13 courses"}</span>
        <span className="hidden shrink-0 @sm:inline">
          {busy ? "Streaming…" : "Enter to send · Shift+Enter newline"}
        </span>
      </div>

      <div className="flex items-end gap-2">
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
          placeholder="Ask about valuation, corporate finance, slides, or request a calculator…"
          className="min-h-[46px] max-h-36 min-w-0 flex-1 resize-y rounded-[8px] border border-[var(--line)] bg-[var(--paper)] px-3 py-2 text-[14px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--faint)] transition-colors duration-[140ms] focus:border-[var(--ink)]"
        />
        <button
          type="submit"
          disabled={trimmed.length === 0}
          className="inline-flex h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-[8px] bg-[var(--fill)] px-3.5 text-[13.5px] font-semibold text-[var(--on-fill)] transition-colors duration-[140ms] hover:bg-[var(--fill-hover)] active:bg-[var(--fill-active)] disabled:cursor-not-allowed disabled:opacity-35"
        >
          <span>Send</span>
          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}
