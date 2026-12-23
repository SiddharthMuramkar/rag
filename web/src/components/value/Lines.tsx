"use client";

// Answers, one line each. Pressing a line asks its question again, right where it is.

import { useEffect, useRef } from "react";
import { VALUE, type QuestionWords } from "@/copy/value";
import { Ask, type AskProps } from "./Ask";
import { answerTo, type Question } from "./asking";

export interface LinesProps<B, Id extends string> extends Pick<AskProps<B>, "b" | "change" | "writing" | "own" | "said"> {
  questions: ReadonlyArray<Question<B, Id>>;
  words: Readonly<Record<Id, QuestionWords>>;
  /** The one that's open. Only ever one on a page. */
  open: Id | null;
  onOpen: (id: Id | null) => void;
}

export function Lines<B, Id extends string>({ questions, words, open, onOpen, b, ...rest }: LinesProps<B, Id>) {
  const lines = useRef(new Map<Id, HTMLButtonElement>());
  const closed = useRef<Id | null>(null);
  // Back to the line they pressed, unless they've gone somewhere else by then.
  useEffect(() => {
    if (open !== null || closed.current === null) return;
    if (document.activeElement === document.body) lines.current.get(closed.current)?.focus();
    closed.current = null;
  }, [open]);
  const close = (id: Id) => {
    closed.current = id;
    onOpen(null);
  };
  return (
    <ul>
      {questions.filter((q) => q.shown?.(b) ?? true).map((q) => (
        <li key={q.id}>
          {open === q.id ? (
            <Ask question={q} words={words[q.id]} b={b} {...rest} onDone={() => close(q.id)} />
          ) : (
            <button type="button" className="line" ref={(el) => { if (el) lines.current.set(q.id, el); else lines.current.delete(q.id); }} onClick={() => onOpen(q.id)}>
              <span>{words[q.id].short}</span> <b>{answerTo(q, b, rest.writing, VALUE.then)}</b>
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
