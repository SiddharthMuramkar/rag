"use client";

// One question: what it asks, what it means, an example, and somewhere to answer.

import { ArrowRight, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Rich } from "@/components/scene/kit";
import { VALUE, type QuestionWords } from "@/copy/value";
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
    <form ref={form} className="ask pl-in" aria-labelledby={`${id}q`} onSubmit={(e) => { e.preventDefault(); onDone(); }}>
      {count ? <p className="pl-eyebrow">{count}</p> : null}
      <h4 id={`${id}q`} tabIndex={-1}>{words.ask}</h4>
      <p id={`${id}a`}>{words.what}{words.call ? ` ${VALUE.called(words.call)}` : null}{example ? <span>{example}</span> : null}</p>

      {tick?.opens ? <Tick b={b} tick={tick} change={change} /> : null}
      {text ? <input type="text" className="ask-text" {...named} autoComplete="off" value={text.get(b)} onChange={(e) => { const typed = e.currentTarget.value; change((now) => text.set(now, typed)); }} /> : null}
      {list ? (
        <span className="ask-list">
          <select
            {...named}
            aria-describedby={missing ? `${id}m ${id}a` : `${id}a`}
            required={list.first !== undefined}
            value={list.get(b)}
            onChange={(e) => { const chosen = e.currentTarget.value; setMissing(false); change((now) => list.set(now, chosen)); }}
            onInvalid={(e) => { e.preventDefault(); setMissing(true); e.currentTarget.focus(); }}
          >
            {list.options.some((o) => o.value === list.get(b)) ? null : <option value={list.get(b)} disabled={list.first !== undefined}>{list.first ?? list.get(b)}</option>}
            {list.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <ChevronDown size={18} aria-hidden="true" />
        </span>
      ) : null}
      {missing ? <p id={`${id}m`} className="blank-wrong" role="alert">{VALUE.chooseOne}</p> : null}
      {tick?.opens && !tick.get(b) ? null : question.blanks?.map((blank) => (
        <NumberIn key={blank.id} blank={blank} value={blank.get(b)} onChange={(value) => change((now) => blank.set(now, value))} writing={writing} question={`${id}q`} about={`${id}a`} fresh={count !== undefined} />
      ))}
      {picks ? (
        <div className="ask-picks" role="group" aria-labelledby={`${id}q`}>
          {picks.options.map(({ label, value }) => <button key={value} type="button" aria-pressed={picks.get(b) === value} onClick={() => change((now) => picks.set(now, value))}>{label}</button>)}
        </div>
      ) : null}
      {tick && !tick.opens ? <Tick b={b} tick={tick} change={change} /> : null}

      {said ? <p className="ask-said" aria-hidden="true"><Rich text={said} /></p> : null}
      <button type="submit" className="pl-go" data-ready="true">{count ? <>{VALUE.next}<ArrowRight size={18} aria-hidden="true" /></> : VALUE.done}</button>
    </form>
  );
}

function Tick<B>({ b, tick, change }: Pick<AskProps<B>, "b" | "change"> & { tick: NonNullable<Question<B>["tick"]> }) {
  return <label className="ask-again"><input type="checkbox" checked={tick.get(b)} onChange={(e) => { const on = e.currentTarget.checked; change((now) => tick.set(now, on)); }} />{tick.label}</label>;
}
