"use client";

// Docked Liquid Glass action pills + floating glass composer.
// Ask, get it simpler, see an example, or carry on. Carrying on is never blocked.
// After the last step only asking is left.

import { useEffect, useRef, type FormEvent, type KeyboardEvent } from "react";
import { PLAYER } from "@/copy/player";
import type { StepNumber } from "@/generated/lesson-steps";
import { useDraft } from "@/lib/useDraft";
import type { Conversation } from "./useAsking";

const LIMIT = 2000;
const MAX_TEXTAREA_HEIGHT_PX = 128;

export interface AskBarProps {
  room: Pick<Conversation, "asking" | "ask"> & { unsaved: boolean };
  /** The step on screen. The end of a lesson belongs to the last one. */
  step: StepNumber;
  /** They've answered the question. */
  ready: boolean;
  /** Null when there's nowhere to go on to. It gets this row, to see what is still below it. */
  onNext: ((actions: Element) => void) | null;
  /** True on lesson steps (omitted on Real-World Labs). Renders the "Break this down" pill. */
  allowBreakdown?: boolean;
}

function ArrowUpIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.35"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m5 12 7-7 7 7" />
      <path d="M12 19V5" />
    </svg>
  );
}

function ArrowRightIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

export function AskBar({ room, step, ready, onNext, allowBreakdown = false }: AskBarProps) {
  const [text, setText] = useDraft();
  const row = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { asking } = room;
  // Buttons that wait for a reply keep the focus, so nobody using a keyboard loses their place.
  const busy = asking !== null && !asking.parked;
  const empty = text.trim() === "";
  const canSend = !empty && !busy;

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    if (text && el.scrollHeight > 0) {
      el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT_PX)}px`;
    } else {
      el.style.height = "";
    }
  }, [text]);

  const send = (e?: FormEvent | KeyboardEvent) => {
    e?.preventDefault();
    if (!empty && !busy && room.ask("ask", text.trim())) setText("");
  };

  const onEnter = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey) return;
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    send(e);
  };

  const quick = (
    kind: "simpler" | "example" | "breakdown",
    long: string,
    short: string,
    displayClass = "inline-flex",
    testId?: string,
  ) => (
    <button
      type="button"
      data-testid={testId}
      aria-disabled={busy}
      aria-label={long}
      onClick={() => {
        if (!busy) room.ask(kind);
      }}
      className={[
        "lg-btn-ghost relative min-h-[30px] max-w-full shrink-0 items-center justify-center rounded-full px-2.5 text-[13px] font-medium whitespace-nowrap text-[var(--muted)] aria-[disabled=false]:hover:text-[var(--ink)] max-[340px]:px-2 max-[340px]:text-[12px] after:absolute after:-inset-y-[9px] after:inset-x-0 after:content-[''] motion-reduce:transition-none",
        displayClass,
      ].join(" ")}
    >
      {long === short ? (
        <span>{long}</span>
      ) : (
        <>
          <span className="hidden sm:inline" aria-hidden="true">
            {long}
          </span>
          <span className="sm:hidden" aria-hidden="true">
            {short}
          </span>
        </>
      )}
    </button>
  );

  return (
    <div
      ref={row}
      data-testid="lesson-actions"
      className="pl-bar grid grid-cols-1 gap-2"
    >
      {onNext ? (
        <div className="pl-row relative z-[1] flex flex-wrap items-center justify-end gap-x-1.5 gap-y-4 px-0.5 max-[340px]:gap-x-1">
          {quick("simpler", PLAYER.simpler, PLAYER.simplerShort)}
          {allowBreakdown
            ? quick("breakdown", PLAYER.breakDown, PLAYER.breakDown, "inline-flex", "breakdown-action-button")
            : null}
          {quick("example", PLAYER.example, PLAYER.exampleShort, "hidden sm:inline-flex")}
          <button
            type="button"
            data-testid="continue-button"
            data-ready={ready}
            onClick={() => onNext(row.current!)}
            className={[
              ready ? "lg-btn-primary" : "lg-btn-glass text-[var(--blue-deep)]",
              "relative inline-flex min-h-[30px] shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-semibold whitespace-nowrap max-[340px]:px-2.5 max-[340px]:text-[12px] after:absolute after:-inset-y-[9px] after:inset-x-0 after:content-[''] motion-reduce:transition-none",
            ].join(" ")}
          >
            <span>{PLAYER.next}</span>
            <ArrowRightIcon />
          </button>
        </div>
      ) : null}

      <form
        aria-busy={busy || undefined}
        onSubmit={send}
        className="lg-glass flex items-end gap-2 rounded-[22px] p-1 pl-3.5 transition-[box-shadow,transform] duration-200 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-transparent focus-within:shadow-[0_0_0_1px_var(--blue),0_0_0_4px_color-mix(in_srgb,var(--blue)_16%,transparent),var(--glass-shadow-md)] forced-colors:border forced-colors:border-[ButtonText] forced-colors:focus-within:outline-[Highlight] motion-reduce:transition-none"
      >
        <textarea
          ref={textareaRef}
          name="question"
          rows={1}
          value={text}
          maxLength={LIMIT}
          placeholder={PLAYER.ask}
          aria-label={PLAYER.ask}
          style={{ unicodeBidi: "plaintext" }}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onEnter}
          className="studio-scroll max-h-32 min-h-[44px] min-w-0 flex-1 resize-none border-0 bg-transparent py-2.5 text-[16px] leading-[1.45] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-2 focus:outline-transparent sm:text-[14px]"
        />
        <button
          type="submit"
          aria-label={PLAYER.send}
          aria-disabled={!canSend}
          className={[
            "relative mb-[2px] inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full p-0 transition-[background,box-shadow,transform,opacity] duration-150 after:absolute after:-inset-[8px] after:content-[''] motion-reduce:transition-none",
            canSend
              ? "lg-btn-primary active:scale-[0.95] forced-colors:border forced-colors:border-[Highlight]"
              : "cursor-not-allowed bg-[var(--fill-soft)] text-[var(--muted)] opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] forced-colors:border forced-colors:border-[ButtonText]",
          ].join(" ")}
        >
          <ArrowUpIcon />
        </button>
      </form>

      {/* On its own step the conversation shows this. */}
      {asking && asking.step !== step ? (
        <p className="pl-aside text-center text-[13px] text-[var(--muted)]" role="status">
          {asking.parked ? PLAYER.parkedOn(asking.step) : PLAYER.answeringOn(asking.step)}
        </p>
      ) : null}
      {room.unsaved ? (
        <p className="pl-unsaved text-center text-[13px] text-[var(--muted)]" role="status">
          {PLAYER.notSaved}
        </p>
      ) : null}
    </div>
  );
}
