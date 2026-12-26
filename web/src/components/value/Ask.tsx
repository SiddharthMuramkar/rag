"use client";

// One question: what it asks, what it means, an example, and somewhere to answer.

import { ArrowRight, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Rich } from "@/components/scene/kit";
import { VALUE, type QuestionWords } from "@/copy/value";
import { cn } from "@/lib/cn";
import type { Question, Writing } from "./asking";
import { NumberIn } from "./NumberIn";

/** Somewhere to put the cursor. A finger on a rate wants Less and More, not a keyboard over half the screen. */
function begin<B>(form: HTMLFormElement, question: Question<B>): void {
  const finger = window.matchMedia("(pointer: coarse)").matches;
  const start = finger && !question.blanks?.some((b) => !b.by) ? form.querySelector<HTMLElement>("h4") : form.querySelector<HTMLElement>("input, select");
  start?.focus({ preventScroll: true });
  const narrow = window.matchMedia("(max-width: 899px)").matches;
  form.scrollIntoView({ block: narrow ? "start" : "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

export interface AskProps<B> {
  question: Question<B>;
  words: QuestionWords;
  b: B;
  change: (edit: (now: B) => B) => void;
  writing: Writing;
  /** This is a business of their own, not the clinic. */
  own?: boolean;
  /** "Question 2 of 7" the first time through. */
  count?: string;
  /** What the picture says now, for a phone, where the picture may be out of sight. */
  said?: string | null;
  /** Leaves the page where it is when the question was here from the start. */
  quiet?: boolean;
  onDone: () => void;
}

export function Ask<B>({ question, words, b, change, writing, own = false, count, said, quiet = false, onDone }: AskProps<B>) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const started = useRef(false);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (!started.current && !quiet && form.current) begin(form.current, question);
    started.current = true;
  }, [question, quiet]);

  const { list, picks, tick, text } = question;
  const named = { "aria-labelledby": `${id}q`, "aria-describedby": `${id}a` };
  const example = (own ? question.tip?.(b) : null) ?? words.clinic;
  return (
    <form
      ref={form}
      className="ask pl-in m-0! block! w-full border-0! p-0!"
      aria-labelledby={`${id}q`}
      onSubmit={(e) => { e.preventDefault(); onDone(); }}
    >
      <div className="lg-glass-card flex w-full flex-col items-start gap-3.5 px-3.5 py-4 sm:gap-4 sm:p-5">
        {count ? (
          <p className="inline-flex items-center rounded-full border border-[var(--glass-border)] bg-[var(--fill-soft)] px-2.5 py-0.5 font-mono text-[11px] font-medium tabular-nums tracking-[0.02em] text-[var(--ink-3)]">
            {count}
          </p>
        ) : null}
        <h4
          id={`${id}q`}
          tabIndex={-1}
          className="font-display text-lg! leading-snug! font-semibold! tracking-tight! text-[var(--ink)] outline-none sm:text-xl!"
        >
          {words.ask}
        </h4>
        <p id={`${id}a`} className="w-full text-sm leading-relaxed text-[var(--ink-2)]">
          {words.what}
          {words.call ? ` ${VALUE.called(words.call)}` : null}
          {example ? (
            <span className="mt-2.5 block rounded-xl border border-[var(--glass-divider-color)] bg-[var(--fill-soft)] px-3 py-2 text-xs leading-relaxed text-[var(--ink-2)]">
              {example}
            </span>
          ) : null}
        </p>

        {tick?.opens ? <Tick b={b} tick={tick} change={change} /> : null}
        {text ? (
          <input
            type="text"
            className="lg-glass-input h-12 min-h-[48px] w-full max-w-[360px] rounded-xl px-3.5 text-base font-medium text-[var(--ink)] outline-none placeholder:text-[var(--ink-3)]/70 focus-visible:outline-none"
            {...named}
            autoComplete="off"
            value={text.get(b)}
            onChange={(e) => { const typed = e.currentTarget.value; change((now) => text.set(now, typed)); }}
          />
        ) : null}
        {list ? (
          <span
            className={cn(
              "lg-glass-input relative flex h-12 min-h-[48px] w-full max-w-[360px] items-center rounded-xl",
              missing && "border-[var(--fin-risk)] ring-2 ring-[var(--fin-risk)]/20",
            )}
          >
            <select
              {...named}
              aria-describedby={missing ? `${id}m ${id}a` : `${id}a`}
              required={list.first !== undefined}
              value={list.get(b)}
              onChange={(e) => { const chosen = e.currentTarget.value; setMissing(false); change((now) => list.set(now, chosen)); }}
              onInvalid={(e) => { e.preventDefault(); setMissing(true); e.currentTarget.focus(); }}
              className="h-full! min-h-[46px]! w-full! cursor-pointer appearance-none rounded-xl! border-0! bg-transparent! pl-3.5! pr-10! text-base! font-medium! text-ellipsis text-[var(--ink)] shadow-none! outline-none! focus-visible:outline-none!"
            >
              {list.options.some((o) => o.value === list.get(b)) ? null : (
                <option value={list.get(b)} disabled={list.first !== undefined} className="bg-[var(--paper)] text-[var(--ink)]">
                  {list.first ?? list.get(b)}
                </option>
              )}
              {list.options.map((o) => (
                <option key={o.value} value={o.value} className="bg-[var(--paper)] text-[var(--ink)]">
                  {o.label}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3.5 size-4 shrink-0 text-[var(--ink-3)]" aria-hidden="true" />
          </span>
        ) : null}
        {missing ? (
          <p id={`${id}m`} className="text-sm font-medium leading-snug text-[var(--fin-risk-ink)]" role="alert">
            {VALUE.chooseOne}
          </p>
        ) : null}
        {tick?.opens && !tick.get(b) ? null : question.blanks?.map((blank) => (
          <NumberIn
            key={blank.id}
            blank={blank}
            value={blank.get(b)}
            onChange={(value) => change((now) => blank.set(now, value))}
            writing={writing}
            question={`${id}q`}
            about={`${id}a`}
            fresh={count !== undefined}
          />
        ))}
        {picks ? (
          <div className="flex flex-wrap gap-2" role="group" aria-labelledby={`${id}q`}>
            {picks.options.map(({ label, value }) => {
              const selected = picks.get(b) === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={selected}
                  className={cn(
                    selected ? "lg-btn-primary" : "lg-btn-glass",
                    "min-h-[44px] px-4 text-sm font-medium",
                  )}
                  onClick={() => change((now) => picks.set(now, value))}
                >
                  {label}
                </button>
              );
            })}
          </div>
        ) : null}
        {tick && !tick.opens ? <Tick b={b} tick={tick} change={change} /> : null}

        {said ? (
          <p
            className="block w-full rounded-xl border border-[var(--glass-divider-color)] bg-[var(--fill-soft)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--ink-2)] min-[900px]:hidden [&_strong]:font-semibold [&_strong]:text-[var(--ink)]"
            aria-hidden="true"
          >
            <Rich text={said} />
          </p>
        ) : null}
        <button
          type="submit"
          data-ready="true"
          className="lg-btn-primary mt-1 min-h-[46px] w-full gap-2 px-5 text-sm font-medium sm:w-auto"
        >
          {count ? (
            <>
              <span>{VALUE.next}</span>
              <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
            </>
          ) : (
            VALUE.done
          )}
        </button>
      </div>
    </form>
  );
}

function Tick<B>({ b, tick, change }: Pick<AskProps<B>, "b" | "change"> & { tick: NonNullable<Question<B>["tick"]> }) {
  return (
    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl px-1 text-sm font-medium text-[var(--ink)]">
      <input
        type="checkbox"
        className="size-5 shrink-0 cursor-pointer rounded border border-[var(--glass-input-border)] accent-[var(--blue)]"
        checked={tick.get(b)}
        onChange={(e) => { const on = e.currentTarget.checked; change((now) => tick.set(now, on)); }}
      />
      <span>{tick.label}</span>
    </label>
  );
}
