"use client";

// One question with instant replies. A wrong pick explains itself and leaves the rest open.

import { Check, CornerDownRight } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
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

const aloud = ({ correct, reply }: StepChoice): string => {
  const verdict = correct ? PLAYER.right : PLAYER.notQuite;
  return reply.startsWith(verdict) ? spokenText(reply) : `${verdict} ${spokenText(reply)}`;
};

export function Question({ question, answer, onAnswer, onSay }: QuestionProps) {
  const [tried, setTried] = useState<readonly number[]>(answer ? [answer.choice] : []);
  const solved = answer?.correct ?? false;
  const box = useRef<HTMLElement>(null);
  const count = useRef(tried.length);
  useEffect(() => {
    // A reply that opens below the fold is a reply nobody reads.
    if (tried.length > count.current) bringIntoView(box.current, "nearest");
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
    <section ref={box} tabIndex={-1} className="pl-q outline-none" aria-label={PLAYER.question} onKeyDown={onKey}>
      <h3>{question.prompt}</h3>
      <div className="pl-choices">
        {question.choices.map((c, i) => {
          const picked = answer?.choice === i;
          const state = picked ? (c.correct ? "right" : "wrong") : solved || tried.includes(i) ? "past" : "open";
          return (
            <button key={c.text} type="button" className="pl-choice" data-state={state} aria-disabled={solved} aria-pressed={picked} onClick={() => pick(i)}>
              <b>{c.text}{picked ? c.correct ? <Check size={19} aria-label="Right" /> : <CornerDownRight size={18} aria-label="Not quite" /> : null}</b>
              {picked ? <span className="pl-reply" style={{ display: "block" }}><Rich text={c.reply} /></span> : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}
