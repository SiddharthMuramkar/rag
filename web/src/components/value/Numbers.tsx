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
  const shared = {
    words: QUESTIONS_COPY,
    b,
    change,
    writing,
    own: mine,
    said: waiting ? null : said,
    open,
    onOpen: (next: QuestionId | null) => { setOpen(next); setBegun(true); },
  };
  return (
    <section className="numbers mt-4! space-y-2.5" aria-labelledby={id}>
      {known.length > 0 ? (
        <div className="lg-glass-card px-3.5 py-3.5 sm:px-4 sm:py-3.5">
          <h3 id={id} className="font-display text-base! leading-snug! font-semibold! tracking-tight! text-[var(--ink)] sm:text-lg!">
            {mine ? VALUE.numbers.mine : VALUE.numbers.clinic}
          </h3>
          {waiting ? null : (
            <p className="mt-1 text-sm leading-relaxed text-[var(--ink-3)]">{VALUE.numbersText}</p>
          )}
          <Lines questions={known} {...shared} />
        </div>
      ) : (
        <h3 id={id} className="sr-only">
          {mine ? VALUE.numbers.mine : VALUE.numbers.clinic}
        </h3>
      )}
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
        <details className="group lg-glass-card mt-2.5! overflow-hidden border-t-0!">
          <summary className="flex! min-h-[46px]! w-full cursor-pointer list-none items-center justify-between gap-3 rounded-none! px-4! py-2! text-left text-sm! font-medium! text-[var(--blue-deep)] transition-colors hover:bg-[var(--fill-soft)] sm:px-5! [&::-webkit-details-marker]:hidden">
            <span>{mine && step === 0 ? VALUE.finerOwn : VALUE.finer[step]}</span>
            <Plus
              className="size-4 shrink-0 text-[var(--ink-3)] transition-transform duration-200 group-open:rotate-45"
              aria-hidden="true"
            />
          </summary>
          <div className="border-t border-[var(--glass-divider-color)] px-3.5 pb-4 pt-1 sm:px-5">
            <Lines questions={folded} {...shared} />
          </div>
        </details>
      )}
    </section>
  );
}
