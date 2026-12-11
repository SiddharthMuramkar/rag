"use client";

import { ArrowUp } from "lucide-react";
import { useId, useState, type KeyboardEvent } from "react";
import { cn } from "./cn";

const MAX_QUESTION_LENGTH = 2000;

/** The single "I don't understand" button label used beneath the tutor's latest message. */
export const STILL_CONFUSED_LABEL = "I don't understand — show a simpler visual";

type Props = {
  onSend: (question: string) => void;
  /** Optional concise context pill shown ONLY when explicitly requested (e.g., active filters in Open Q&A). */
  scopeSummary?: string | null;
  initialDraft?: string | null;
  busy?: boolean;
  /** Contextual input placeholder ("Ask a question about this step…" vs "Ask any finance question…"). */
  placeholder?: string;
  /**
   * Why a question cannot be sent right now (a locked lesson, a lesson still opening).
   */
  sendBlocked?: string | null;
  className?: string;
};

/**
 * Floating Apple Liquid Glass composer capsule anchored at the bottom of the chat pane.
 * Enter sends, Shift+Enter adds a newline.
 */
export function Composer({
  onSend,
  scopeSummary = null,
  initialDraft,
  busy = false,
  placeholder = "Ask a question about this step…",
  sendBlocked = null,
  className,
}: Props) {
  const [draft, setDraft] = useState(initialDraft ?? "");
  const trimmed = draft.trim();
  const blocked = sendBlocked !== null;
  const blockedId = useId();
  const inputId = useId();

  function submit() {
    if (!trimmed || blocked) return;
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
      className={cn(
        "lg-glass rounded-[20px] p-2 pl-4 transition-[box-shadow] duration-200 focus-within:ring-2 focus-within:ring-[var(--ink)]/25",
        className,
      )}
    >
      {scopeSummary || blocked ? (
        <div className="mb-1.5 flex items-center justify-between gap-2 pr-1 text-[11.5px] text-[var(--muted)]">
          {scopeSummary ? <span className="truncate font-medium">{scopeSummary}</span> : <span />}
          {blocked ? (
            <span id={blockedId} className="shrink-0 font-medium">
              {sendBlocked}
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="flex items-end gap-2">
        <label htmlFor={inputId} className="sr-only">
          Ask a question
        </label>
        <textarea
          id={inputId}
          name="question"
          rows={1}
          maxLength={MAX_QUESTION_LENGTH}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          aria-describedby={blocked ? blockedId : undefined}
          placeholder={busy ? "Tutor is replying…" : placeholder}
          className="min-h-[38px] max-h-32 min-w-0 flex-1 resize-none bg-transparent py-2 text-[16px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus-visible:outline-none sm:text-[14px]"
        />
        <button
          type="submit"
          aria-label="Send"
          disabled={trimmed.length === 0 || blocked}
          className="inline-flex h-[36px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[var(--fill)] px-3.5 text-[13px] font-medium text-[var(--on-fill)] transition-[background-color,color,transform] duration-150 hover:bg-[var(--fill-hover)] active:scale-[0.96] active:bg-[var(--fill-active)] disabled:cursor-not-allowed disabled:bg-[var(--track)] disabled:text-[var(--muted)] disabled:hover:bg-[var(--track)] disabled:active:scale-100 motion-reduce:transition-none motion-reduce:active:scale-100"
        >
          <span>Send</span>
          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}
