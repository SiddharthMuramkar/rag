"use client";

// One question per screen in a Liquid Glass card: numbered question pills, progress groove,
// tactile keycap choice cards, and Previous / Next / Finish bar. Answers save as you tap, and
// nothing says whether a choice is right until the test is handed in.

import { Check, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ANSWER_COPY, TEST_COPY } from "@/copy/glass/assessment";
import { SHORT_TEST as T } from "@/copy/shortTest";
import type { AssessmentAttemptView } from "@/generated/api";
import { cn } from "@/lib/cn";
import { useUnhurried } from "@/lib/useUnhurried";
import type { ShortTest } from "./useShortTest";

const ANSWER = "[data-answer]";
const LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;
/** Keys belong to whoever has the focus: a menu, a link or a text box keeps its own. */
const isElsewhere = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest(`a, input, textarea, select, [role^="menu"], button:not(${ANSWER})`) !== null;

export function Taking({ room, test }: { room: ShortTest; test: AssessmentAttemptView }) {
  const { at, picks, go, pick, handIn, handing, waiting } = room;
  const [warned, setWarned] = useState(false);
  const unhurried = useUnhurried(at);
  const total = test.items.length;
  const item = test.items[at];
  const picked = picks[item.item_id];
  const last = at === total - 1;
  const answeredCount = test.items.filter((entry) => entry.item_id in picks).length;
  const progressPct = total > 0 ? Math.round((answeredCount / total) * 100) : 0;
  const blank = test.items.flatMap((entry, n) => (picks[entry.item_id] ? [] : [n + 1]));
  const heading = useRef<HTMLHeadingElement>(null);
  const answers = useRef<HTMLDivElement>(null);
  const shown = useRef(at);

  const move = useCallback(
    (to: number) => {
      setWarned(false);
      go(to);
    },
    [go],
  );

  const onward = useCallback(
    () =>
      unhurried(() => {
        if (!last) move(at + 1);
        // Nobody hands in a blank without having been told. After that it's their call.
        else if (blank.length && !warned) setWarned(true);
        else if (handing !== "working") void handIn();
      }),
    [at, blank.length, handIn, handing, last, move, unhurried, warned],
  );

  useEffect(() => {
    if (shown.current === at) return;
    shown.current = at;
    window.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, [at]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey || isElsewhere(e.target)) return;
      const cards = [...(answers.current?.querySelectorAll<HTMLElement>(ANSWER) ?? [])];
      const focused = cards.indexOf(document.activeElement as HTMLElement);
      const option = item.options[Number(e.key) - 1];
      if (option) pick(item.item_id, option.option_id);
      else if (e.key === "ArrowRight") {
        if (!last) move(at + 1);
      } else if (e.key === "ArrowLeft") {
        if (at > 0) move(at - 1);
      } else if (e.key === "ArrowDown") {
        cards[Math.min(focused + 1, cards.length - 1)]?.focus();
      } else if (e.key === "ArrowUp") {
        cards[focused < 0 ? cards.length - 1 : Math.max(focused - 1, 0)]?.focus();
      } else if (
        // Enter on an answer picks it, as on any button. On one that's already picked, or anywhere else (including Space on the heading), it moves on.
        (e.key === "Enter" || (e.key === " " && focused < 0)) &&
        (focused < 0 || item.options[focused]?.option_id === picked)
      ) {
        onward();
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [at, item, last, move, onward, pick, picked]);

  const primaryIsReady = last || picked !== undefined;

  return (
    <main id="main-content" tabIndex={-1} className="st-main outline-none">
      <div className="space-y-4">
        <div className="lg-glass-card st-shell flex min-w-0 flex-col gap-5 p-4 sm:p-6">
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-0.5">
                <p className="font-display text-[16px] font-semibold tracking-[-0.01em] text-[var(--ink)]">
                  {T.question(at + 1, total)}
                </p>
                <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">{TEST_COPY.calmLine}</p>
              </div>
              <span className="fin-pill-glass shrink-0 border-[var(--glass-border)] px-2.5 py-1 font-mono text-[11.5px] font-medium tabular-nums text-[var(--muted)]">
                {answeredCount} of {total} {TEST_COPY.answered}
              </span>
            </div>

            <div aria-hidden="true" className="lg-glass-progress-track h-1.5 w-full">
              <div className="lg-glass-progress-fill h-full" style={{ width: `${progressPct}%` }} />
            </div>

            <nav className="st-dots" aria-label={T.dots}>
              <ol className="flex flex-wrap items-center gap-3">
                {test.items.map((entry, n) => {
                  const isCurrent = n === at;
                  const isAnswered = entry.item_id in picks;
                  return (
                    <li key={entry.item_id}>
                      <button
                        type="button"
                        aria-label={T.dot(n + 1, isAnswered)}
                        aria-current={isCurrent ? "step" : undefined}
                        data-done={isAnswered}
                        data-state={isCurrent ? "current" : isAnswered ? "answered" : "open"}
                        onClick={() => move(n)}
                        className={cn(
                          "fin-pill-glass st-pill inline-flex h-9 min-w-9 cursor-pointer items-center justify-center gap-1 border px-2.5 font-mono text-[12.5px] font-semibold tabular-nums transition-all duration-[140ms]",
                          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]",
                          isCurrent && isAnswered
                            ? "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink ring-2 ring-[var(--blue)]/45"
                            : isCurrent
                              ? "border-[var(--blue)] bg-fin-equity-bg text-fin-equity-ink ring-2 ring-[var(--blue)]/30"
                              : isAnswered
                                ? "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink hover:brightness-[0.98]"
                                : "border-[var(--glass-border)] text-[var(--muted)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]",
                        )}
                      >
                        {isAnswered ? <Check aria-hidden="true" className="size-3 shrink-0" /> : null}
                        <span>{n + 1}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </nav>
          </div>

          <hr className="lg-glass-divider" />

          <section
            key={item.item_id}
            aria-labelledby="st-prompt"
            data-testid="test-question"
            className="fin-metric-tile pl-in flex min-w-0 flex-col gap-5 p-4 sm:p-6"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span
                aria-hidden="true"
                className="fin-pill-glass border-fin-growth-border bg-fin-growth-bg px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-[0.04em] text-fin-growth-ink tabular-nums"
              >
                Q{at + 1}
              </span>
              {item.his_own ? (
                <span className="fin-pill-glass border-fin-debt-border bg-fin-debt-bg px-2.5 py-0.5 text-[11.5px] font-medium text-fin-debt-ink">
                  {T.hisOwn}
                </span>
              ) : null}
            </div>

            <h2
              id="st-prompt"
              ref={heading}
              tabIndex={-1}
              data-course-content=""
              className="font-display text-[18px] font-semibold leading-[1.48] tracking-[-0.015em] text-[var(--ink)] outline-none sm:text-[19.5px]"
            >
              {item.prompt}
            </h2>

            <div className="min-w-0 space-y-2.5">
              <p className="text-[13.5px] font-medium text-[var(--ink-2)]">{ANSWER_COPY.choiceLegend}</p>
              <div
                className="flex flex-col gap-2"
                ref={answers}
                role="group"
                aria-labelledby="st-prompt"
                data-course-content=""
              >
                {item.options.map((option, index) => {
                  const on = option.option_id === picked;
                  const letter = LETTERS[index] ?? String(index + 1);
                  return (
                    <button
                      key={option.option_id}
                      type="button"
                      data-answer=""
                      data-state={on ? "picked" : "open"}
                      data-option-state={on ? "chosen" : "other"}
                      aria-pressed={on}
                      onClick={() => pick(item.item_id, option.option_id)}
                      className={cn(
                        "fin-option-card st-option relative flex min-h-11 w-full items-start gap-3 px-3.5 py-3 text-left text-[15px] text-[var(--ink)]",
                        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]",
                        on && "fin-option-card-selected",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-[7px] border font-mono text-[11.5px] font-semibold tabular-nums transition-colors duration-150",
                          on
                            ? "border-fin-equity bg-fin-equity text-[var(--on-blue)]"
                            : "border-[var(--line)] bg-[var(--paper)] text-[var(--muted)]",
                        )}
                      >
                        {letter}
                      </span>
                      <span className="min-w-0 flex-1 break-words text-[15px] leading-[1.55] text-[var(--ink)]">
                        {option.label}
                      </span>
                      {on ? (
                        <Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-fin-equity-ink" strokeWidth={2.25} />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        <div className="st-bar">
          <div className="st-row">
            {at > 0 ? (
              <button
                type="button"
                onClick={() => move(at - 1)}
                className="lg-btn-glass inline-flex min-h-[44px] items-center justify-center gap-1.5 px-4 text-[14px] font-medium"
              >
                <ChevronLeft aria-hidden="true" className="size-4 shrink-0" />
                {T.previous}
              </button>
            ) : null}
            <button
              type="button"
              data-ready={picked !== undefined}
              aria-busy={handing === "working"}
              disabled={handing === "working"}
              onClick={onward}
              className={cn(
                "st-primary-action inline-flex min-h-[44px] items-center justify-center gap-1.5 px-5 text-[14px] font-medium",
                primaryIsReady ? "lg-btn-primary" : "lg-btn-glass",
              )}
            >
              {!last ? (
                <>
                  {T.next}
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
                </>
              ) : handing === "working" ? (
                <>
                  <Loader2 aria-hidden="true" className="size-4 shrink-0 animate-spin" />
                  {T.finishing}
                </>
              ) : handing === "stuck" ? (
                T.tryAgain
              ) : (
                T.finish
              )}
            </button>
          </div>
          {handing === "stuck" ? (
            <p className="st-alert st-alert-warn" role="alert">
              {T.noResultYet}
            </p>
          ) : warned && last && blank.length ? (
            <p className="st-alert st-alert-warn" role="alert">
              {T.stillBlank(blank)}{" "}
              <button type="button" className="st-alert-link" onClick={() => move(blank[0] - 1)}>
                {T.goTo(blank[0])}
              </button>
            </p>
          ) : waiting ? (
            <p className="st-waiting" role="status">
              {navigator.onLine ? T.notSaved : T.offline}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <p className="text-[13.5px] leading-relaxed text-[var(--muted)]">{T.calm}</p>
        </div>
      </div>
    </main>
  );
}
