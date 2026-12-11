"use client";

import { ArrowUp, CircleHelp } from "lucide-react";
import { useId, useState, type KeyboardEvent } from "react";

const MAX_QUESTION_LENGTH = 2000;

/** The "I don't understand" button's name, here and under the tutor's latest message (v2 SPEC 9.2). */
export const STILL_CONFUSED_LABEL = "I don't understand — show a simpler visual";

type Props = {
  onSend: (question: string) => void;
  scopeSummary?: string;
  initialDraft?: string | null;
  busy?: boolean;
  /**
   * Inside a lesson with a concept step to be confused about: shows the "I don't understand" button in the bar
   * (off while `busy`), which asks the tutor for a simpler visual without a typed question.
   */
  onStillConfused?: () => void;
  /**
   * Why a question cannot be sent right now (a locked lesson, a lesson still opening). The draft can still be
   * typed; Send and Enter are off, and the reason takes the place of the keyboard hint.
   */
  sendBlocked?: string | null;
};

/** Question dock pinned to the bottom of the Left Pane. Enter sends, Shift+Enter adds newline. */
export function Composer({
  onSend,
  scopeSummary,
  initialDraft,
  busy = false,
  onStillConfused,
  sendBlocked = null,
}: Props) {
  const [draft, setDraft] = useState(initialDraft ?? "");
  const trimmed = draft.trim();
  const blocked = sendBlocked !== null;
  const blockedId = useId();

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
      className="shrink-0 border-t border-[var(--rule)] bg-[var(--pane)] px-3.5 py-3"
    >
      <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-[var(--muted)]">
        <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-[var(--fill-soft)] px-2.5 py-0.5 text-[11px] text-[var(--muted)]">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--rex-vision-blue,#8ab0ff)]"
          />
          <span className="truncate">{scopeSummary ?? "Scope: All 7 courses"}</span>
        </span>
        {blocked ? (
          <span id={blockedId} className="shrink-0">
            {sendBlocked}
          </span>
        ) : (
          <span className="hidden shrink-0 @md:inline">
            {busy ? "Streaming…" : "Enter to send · Shift+Enter newline"}
          </span>
        )}
      </div>

      {onStillConfused ? (
        <div className="mt-2 flex">
          <button
            type="button"
            data-testid="composer-still-confused-btn"
            disabled={busy}
            onClick={onStillConfused}
            className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-fin-structure-border bg-fin-structure-bg px-3 py-1 text-left text-[12.5px] font-medium text-fin-structure-ink transition-colors duration-[140ms] hover:border-fin-structure disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
          >
            <CircleHelp aria-hidden="true" className="size-3.5 shrink-0" />
            <span>{STILL_CONFUSED_LABEL}</span>
          </button>
        </div>
      ) : null}

      <div className="mt-2 flex items-end gap-2 rounded-[14px] border border-[var(--faint)] bg-[var(--paper)] p-1.5 pl-3 shadow-[0_1px_2px_rgba(24,29,22,0.04)] transition-[border-color,box-shadow] duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none focus-within:border-[var(--ink)] focus-within:ring-2 focus-within:ring-[var(--ink)] focus-within:shadow-[0_0_0_5px_color-mix(in_srgb,var(--ink)_12%,transparent)]">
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
          aria-describedby={blocked ? blockedId : undefined}
          placeholder="Ask about valuation, corporate finance, slides, or request a calculator…"
          className="min-h-[42px] max-h-36 min-w-0 flex-1 resize-y bg-transparent py-2 text-[16px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--faint)] focus:outline-none focus-visible:outline-none sm:text-[14px]"
        />
        <button
          type="submit"
          disabled={trimmed.length === 0 || blocked}
          className="inline-flex h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-[var(--fill)] px-4 text-[13.5px] font-medium text-[var(--on-fill)] transition-[background-color,color,scale,transform] duration-200 ease-[var(--ease-spring)] hover:bg-[var(--fill-hover)] active:scale-[0.97] active:bg-[var(--fill-active)] disabled:cursor-not-allowed disabled:bg-[var(--track)] disabled:text-[var(--muted)] disabled:hover:bg-[var(--track)] disabled:active:scale-100 motion-reduce:transition-none motion-reduce:active:scale-100"
        >
          <span>Send</span>
          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}
