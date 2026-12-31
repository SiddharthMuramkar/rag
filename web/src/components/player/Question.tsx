"use client";

// One question with instant replies, styled as a Liquid Glass check card.
// A wrong pick explains itself and leaves the rest open.

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { CHECK } from "@/copy/glass/lesson";
import { PLAYER } from "@/copy/player";
import type { StepAnswer } from "@/generated/classroom";
import type { StepChoice, StepQuestion } from "@/generated/lesson-steps";
import { Rich } from "@/components/scene/kit";
import { spokenText } from "@/lib/spokenText";
import { bringIntoView } from "./useRoomPage";

export interface QuestionProps {
  question: StepQuestion;
  answer: StepAnswer | undefined;
  onAnswer: (choice: number) => void;
  /** Reads the reply out to someone who can't see it appear. */
  onSay: (words: string) => void;
}

const cx = (...parts: Array<string | false | null | undefined>): string => parts.filter(Boolean).join(" ");

const RIGHT_LABEL = PLAYER.right.replace(/\.$/, "");
const WRONG_LABEL = PLAYER.notQuite.replace(/\.$/, "");

const aloud = ({ correct, reply }: StepChoice): string => {
  const verdict = correct ? PLAYER.right : PLAYER.notQuite;
  return reply.startsWith(verdict) ? spokenText(reply) : `${verdict} ${spokenText(reply)}`;
};

function CheckIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      <path d="M3.25 8.5 6.5 11.75 12.75 4.75" />
    </svg>
  );
}

function RetryIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      <path d="M10 7.5 13 10.5 10 13.5" />
      <path d="M3 3.5V8a2.5 2.5 0 0 0 2.5 2.5H13" />
    </svg>
  );
}

export function Question({ question, answer, onAnswer, onSay }: QuestionProps) {
  const [tried, setTried] = useState<readonly number[]>(answer ? [answer.choice] : []);
  const solved = answer?.correct ?? false;
  const box = useRef<HTMLElement>(null);
  const count = useRef(tried.length);
  useEffect(() => {
    // A reply that opens below the fold is a reply nobody reads. On phones (< 900px), align the
    // card cleanly beneath the sticky header so widget controls/Save above never straddle it.
    if (tried.length > count.current) {
      bringIntoView(box.current, window.innerWidth < 900 ? "start" : "nearest");
    }
    count.current = tried.length;
  }, [tried]);
  const pick = (i: number) => {
    if (solved) return;
    setTried((t) => [...t, i]);
    onAnswer(i);
    onSay(aloud(question.choices[i]));
  };
  // 1, 2 and 3 pick an answer, but only from inside the question. Speech software types letters and digits too.
  const onKey = (e: KeyboardEvent) => {
    const i = Number(e.key) - 1;
    if (i in question.choices && !e.metaKey && !e.ctrlKey && !e.altKey) pick(i);
  };
  return (
    <section
      ref={box}
      tabIndex={-1}
      data-testid="check-card"
      className="pl-q mt-5 space-y-3 rounded-[14px] border border-[var(--rule)] bg-[var(--fill-soft)] p-3.5 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] forced-colors:border-[CanvasText] sm:p-4"
      aria-label={PLAYER.question}
      onKeyDown={onKey}
    >
      <p className="text-[12.5px] font-semibold tracking-[-0.005em] text-[var(--blue)]">
        {CHECK.heading}
      </p>
      <h3
        data-course-content=""
        className="text-[15.5px] font-semibold leading-[1.4] tracking-[-0.012em] text-[var(--ink)]"
      >
        {question.prompt}
      </h3>
      <div className="pl-choices space-y-1.5">
        {question.choices.map((c, i) => {
          const picked = answer?.choice === i;
          const state = picked ? (c.correct ? "right" : "wrong") : solved || tried.includes(i) ? "past" : "open";
          return (
            <button
              key={c.text}
              type="button"
              data-state={state}
              aria-disabled={solved}
              aria-pressed={picked}
              onClick={() => pick(i)}
              className={cx(
                "pl-choice fin-option-card block min-h-[44px] w-full px-3.5 py-2.5 text-left text-[14.5px] leading-[1.42] motion-reduce:transition-none",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] focus-visible:ring-4 focus-visible:ring-[var(--blue)]/20",
                state === "open" && "hover:border-[var(--blue)]",
                state === "right" &&
                  "fin-option-card-correct border-fin-cash-border bg-fin-cash-bg hover:border-fin-cash-border hover:bg-fin-cash-bg",
                state === "wrong" &&
                  "fin-option-card-wrong border-fin-risk-border bg-fin-risk-bg hover:border-fin-risk-border hover:bg-fin-risk-bg",
                state === "past" && "opacity-60",
                solved && state === "past" && "hover:border-[var(--line)] hover:bg-[var(--paper)]",
                solved && "cursor-default",
              )}
            >
              <span className="flex flex-wrap items-start gap-x-2.5 gap-y-1.5 font-medium text-[var(--ink)]">
                <span
                  aria-hidden="true"
                  className={cx(
                    "mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-[7px] border font-mono text-[11.5px] font-semibold tabular-nums",
                    state === "right"
                      ? "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink"
                      : state === "wrong"
                        ? "border-fin-risk-border bg-fin-risk-bg text-fin-risk-ink"
                        : "border-[var(--line)] bg-[var(--paper)] text-[var(--muted)]",
                  )}
                >
                  {i + 1}
                </span>
                <span
                  data-course-content=""
                  className={cx(
                    "min-w-0 flex-1 break-words",
                    state === "right" && "text-fin-cash-ink",
                    state === "wrong" && "text-fin-risk-ink",
                  )}
                >
                  {c.text}
                </span>
                {picked ? (
                  <span
                    data-feedback={c.correct ? "right" : "wrong"}
                    className={cx(
                      "fin-pill-glass mt-0.5 inline-flex shrink-0 items-center gap-1 px-2.5 py-0.5 text-[12px] font-semibold leading-[1.3]",
                      c.correct
                        ? "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink"
                        : "border-fin-risk-border bg-fin-risk-bg text-fin-risk-ink",
                    )}
                  >
                    {c.correct ? <CheckIcon /> : <RetryIcon />}
                    <span>{c.correct ? RIGHT_LABEL : WRONG_LABEL}</span>
                  </span>
                ) : null}
              </span>
              {picked ? (
                <span
                  className={cx(
                    "pl-reply mt-2 block border-t pt-2 text-[14px] leading-[1.5] text-[var(--ink-2)]",
                    c.correct ? "border-fin-cash-border/60" : "border-fin-risk-border/60",
                  )}
                  data-course-content=""
                  style={{ display: "block" }}
                >
                  <Rich text={c.reply} />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}
