"use client";

import { ArrowUp } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "./cn";

const MAX_QUESTION_LENGTH = 2000;
const MAX_TEXTAREA_HEIGHT_PX = 128;

/** Accessible label for the single confusion trigger beneath the tutor's latest reply. */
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
 * Floating Apple Liquid Glass composer capsule anchored over the bottom of the chat pane.
 * Auto-grows cleanly up to 128px; Enter sends, Shift+Enter adds a newline.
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
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const trimmed = draft.trim();
  const blocked = sendBlocked !== null;
  const canSend = trimmed.length > 0 && !blocked && !busy;
  const blockedId = useId();
  const inputId = useId();

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    if (el.scrollHeight > 0) {
      el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT_PX)}px`;
    }
  }, [draft]);

  function submit() {
    if (!canSend) return;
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
        "lg-glass rounded-[24px] p-2 pl-4 transition-[box-shadow,transform] duration-200 ease-[var(--ease-spring)] focus-within:shadow-[var(--glass-inner-glow),var(--glass-shadow-md),var(--composer-focus-halo)] motion-reduce:transition-none",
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
          ref={textareaRef}
          id={inputId}
          name="question"
          rows={1}
          maxLength={MAX_QUESTION_LENGTH}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          aria-describedby={blocked ? blockedId : undefined}
          placeholder={busy ? "Tutor is replying…" : placeholder}
          className="min-h-[38px] max-h-32 min-w-0 flex-1 resize-none bg-transparent py-2 text-[16px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--muted)] [field-sizing:content] focus:outline-none focus-visible:outline-none sm:text-[14px]"
        />
        <button
          type="submit"
          aria-label="Send"
          disabled={!canSend}
          className={cn(
            "mb-0.5 h-[34px] w-[34px] shrink-0 rounded-full p-0",
            canSend
              ? "lg-btn-primary"
              : "inline-flex cursor-not-allowed items-center justify-center bg-[var(--track)] text-[var(--muted)] opacity-70 dark:disabled:bg-[var(--track)] dark:disabled:text-[var(--faint)] dark:disabled:opacity-100",
          )}
        >
          <ArrowUp className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}
