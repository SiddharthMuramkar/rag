"use client";

// One question per screen. Tapping an answer picks it and saves it, and nothing says whether it was right until the end.

import { ArrowRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AssessmentAttemptView } from "@/generated/api";
import { SHORT_TEST as T } from "@/copy/shortTest";
import { useUnhurried } from "@/lib/useUnhurried";
import type { ShortTest } from "./useShortTest";

const ANSWER = "[data-answer]";
/** Keys belong to whoever has the focus: a menu, a link or a text box keeps its own. */
const isElsewhere = (target: EventTarget | null): boolean => target instanceof Element && target.closest(`a, input, textarea, select, [role^="menu"], button:not(${ANSWER})`) !== null;

export function Taking({ room, test }: { room: ShortTest; test: AssessmentAttemptView }) {
  const { at, picks, go, pick, handIn, handing, waiting } = room;
  const [warned, setWarned] = useState(false);
  const unhurried = useUnhurried(at);
  const item = test.items[at];
  const picked = picks[item.item_id];
  const last = at === test.items.length - 1;
  const blank = test.items.flatMap((i, n) => (picks[i.item_id] ? [] : [n + 1]));
  const heading = useRef<HTMLHeadingElement>(null);
  const answers = useRef<HTMLDivElement>(null);
  const shown = useRef(at);

  const move = useCallback((to: number) => {
    setWarned(false);
    go(to);
  }, [go]);

  const onward = useCallback(() => unhurried(() => {
    if (!last) move(at + 1);
    // Nobody hands in a blank without having been told. After that it's their call.
    else if (blank.length && !warned) setWarned(true);
    else if (handing !== "working") void handIn();
  }), [at, blank.length, handIn, handing, last, move, unhurried, warned]);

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
      else if (e.key === "ArrowRight") { if (!last) move(at + 1); }
      else if (e.key === "ArrowLeft") { if (at > 0) move(at - 1); }
      else if (e.key === "ArrowDown") cards[Math.min(focused + 1, cards.length - 1)]?.focus();
      else if (e.key === "ArrowUp") cards[focused < 0 ? cards.length - 1 : Math.max(focused - 1, 0)]?.focus();
      // Enter on an answer picks it, as on any button. On one that's already picked, or anywhere else (including Space on the heading), it moves on.
      else if ((e.key === "Enter" || (e.key === " " && focused < 0)) && (focused < 0 || item.options[focused]?.option_id === picked)) onward();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [at, item, last, move, onward, pick, picked]);

  return (
    <main id="main-content" tabIndex={-1} className="st-main outline-none">
      <section className="st-question pl-in" key={item.item_id} aria-labelledby="st-prompt" data-testid="test-question">
        <p className="pl-eyebrow">{T.question(at + 1, test.items.length)}{item.his_own ? <span>{T.hisOwn}</span> : null}</p>
        <h2 id="st-prompt" ref={heading} tabIndex={-1} className="st-prompt" data-course-content="">{item.prompt}</h2>
        <div className="pl-choices" ref={answers} role="group" aria-labelledby="st-prompt" data-course-content="">
          {item.options.map((option) => {
            const on = option.option_id === picked;
            return (
              <button key={option.option_id} type="button" className="pl-choice st-answer" data-answer="" data-state={on ? "picked" : "open"} aria-pressed={on} onClick={() => pick(item.item_id, option.option_id)}>
                <i aria-hidden="true" />
                <span>{option.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="st-bar">
        <div className="st-row">
          {at > 0 ? <button type="button" className="pl-chip" onClick={() => move(at - 1)}>{T.previous}</button> : null}
          <button type="button" className="pl-go" data-ready={picked !== undefined} aria-busy={handing === "working"} disabled={handing === "working"} onClick={onward}>
            {!last ? <>{T.next}<ArrowRight size={18} aria-hidden="true" /></> : handing === "working" ? T.finishing : handing === "stuck" ? T.tryAgain : T.finish}
          </button>
        </div>
        {handing === "stuck" ? (
          <p className="pl-note" role="alert">{T.noResultYet}</p>
        ) : warned && last && blank.length ? (
          <p className="pl-note" role="alert">{T.stillBlank(blank)} <button type="button" onClick={() => move(blank[0] - 1)}>{T.goTo(blank[0])}</button></p>
        ) : waiting ? (
          <p className="st-waiting" role="status">{navigator.onLine ? T.notSaved : T.offline}</p>
        ) : null}
      </div>
      <p className="st-calm">{T.calm}{at === 0 ? ` ${T.noTutor}` : null}</p>
    </main>
  );
}
