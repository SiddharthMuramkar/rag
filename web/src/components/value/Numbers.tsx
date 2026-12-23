"use client";

// The numbers behind a picture. The first time through somebody's own business there's only the next question, with what
// they've said so far above it.

import { Plus } from "lucide-react";
import { useId, useState } from "react";
import { QUESTIONS_COPY, VALUE, type QuestionId } from "@/copy/value";
import { Ask } from "./Ask";
import type { Writing } from "./asking";
import { Lines } from "./Lines";
import { asked, waitingIn } from "./questions";
import type { Business } from "./useBusiness";

export interface NumbersProps {
  step: number;
  mine: boolean;
  business: Business;
  writing: Writing;
  said: string | null;
}

export function Numbers({ step, mine, business, writing, said }: NumbersProps) {
  const id = useId();
  const [open, setOpen] = useState<QuestionId | null>(null);
  const [begun, setBegun] = useState(false);
  const { inputs: b, change } = business;
  const waiting = waitingIn(step, business.answered, b);
  const all = asked(step, mine, b);
  const at = all.findIndex((q) => q.id === waiting);
  const known = waiting ? all.slice(0, at) : all;
  const folded = asked(step, mine, b, true);
  const shared = { words: QUESTIONS_COPY, b, change, writing, own: mine, said: waiting ? null : said, open, onOpen: (next: QuestionId | null) => { setOpen(next); setBegun(true); } };
  return (
    <section className="numbers" aria-labelledby={id}>
      <h3 id={id} className={known.length === 0 ? "sr-only" : undefined}>{mine ? VALUE.numbers.mine : VALUE.numbers.clinic}</h3>
      {waiting ? null : <p>{VALUE.numbersText}</p>}
      {known.length > 0 ? <Lines questions={known} {...shared} /> : null}
      {waiting && open === null ? (
        <Ask
          key={waiting}
          question={all[at]}
          words={QUESTIONS_COPY[waiting]}
          b={b}
          change={change}
          writing={writing}
          own={mine}
          count={VALUE.question(at + 1, all.length)}
          quiet={!begun}
          onDone={() => {
            setBegun(true);
            business.answer(waiting);
          }}
        />
      ) : null}
      {waiting || folded.length === 0 ? null : (
        <details>
          <summary>{mine && step === 0 ? VALUE.finerOwn : VALUE.finer[step]}<Plus size={18} aria-hidden="true" /></summary>
          <Lines questions={folded} {...shared} />
        </details>
      )}
    </section>
  );
}
