"use client";

// Floating Liquid Glass composer capsule at the bottom of the chat pane.
// Enter sends, Shift+Enter adds a new line, Enter is ignored while an input
// method is composing, and the circular primary ArrowUp button takes the same path.

import { ArrowUp } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";
import { COMPOSER } from "@/copy/lesson";

const MAX_QUESTION_LENGTH = 2000;
const MAX_TEXTAREA_HEIGHT_PX = 128;

export interface ComposerProps {
  onSend: (text: string) => void | Promise<void>;
  /** True while the tutor is replying; blocks a second send and shows status. */
  busy?: boolean;
  /** True while finishing the lesson or opening a test; blocks send without showing "Thinking…". */
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

export function Composer({
  onSend,
  busy = false,
  disabled = false,
  placeholder = COMPOSER.placeholder,
  className,
}: ComposerProps) {
  const [draft, setDraft] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const sendingRef = useRef(false);
  const inputId = useId();
  const trimmed = draft.trim();
  const blocked = busy || disabled;
  const canSend = trimmed.length > 0 && !blocked;

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    if (el.scrollHeight > 0) {
      el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT_PX)}px`;
    }
  }, [draft]);

  useEffect(() => {
    if (!blocked) sendingRef.current = false;
  }, [blocked]);

  function submit() {
    if (!canSend || sendingRef.current) return;
    sendingRef.current = true;
    setDraft("");
    void Promise.resolve(onSend(trimmed)).finally(() => {
      sendingRef.current = false;
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey) return;
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    submit();
  }

  return (
    <form
      aria-label={COMPOSER.formLabel}
      aria-busy={busy || undefined}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className={cn(
        "lg-glass rounded-[24px] p-2 pl-4 transition-[box-shadow,transform] duration-200 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-transparent focus-within:shadow-[0_0_0_1px_var(--blue),0_0_0_4px_color-mix(in_srgb,var(--blue)_16%,transparent),var(--glass-shadow-md)] forced-colors:focus-within:outline-[Highlight] motion-reduce:transition-none",
        className,
      )}
    >
      <p
        role="status"
        aria-live="polite"
        className={cn(
          "pr-1 text-[12px] font-medium text-[var(--muted)]",
          busy ? "mb-1" : "sr-only",
        )}
      >
        {busy ? COMPOSER.thinking : ""}
      </p>
      <div className="flex items-end gap-2">
        <label htmlFor={inputId} className="sr-only">
          {COMPOSER.inputLabel}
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
          placeholder={placeholder}
          className="studio-scroll max-h-32 min-h-[38px] min-w-0 flex-1 resize-none bg-transparent py-2 text-[16px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-2 focus:outline-transparent sm:text-[14px]"
        />
        <button
          type="submit"
          aria-label={COMPOSER.send}
          disabled={!canSend}
          className={cn(
            "mb-0.5 inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full p-0 transition-transform duration-150 active:scale-[0.95] motion-reduce:transition-none",
            canSend
              ? "lg-btn-primary"
              : "cursor-not-allowed bg-[var(--fill-soft)] text-[var(--muted)] opacity-70",
          )}
        >
          <ArrowUp className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}
