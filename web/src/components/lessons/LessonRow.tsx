"use client";

// One line in the lesson list. An open one is a link. A closed one says what comes first and offers to open them all.

import { Check, Lock } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { LESSONS } from "@/copy/lessons";
import { markWords } from "@/lib/findLessons";
import { LessonLink, useOpening } from "./LessonLink";
import type { ListInfo, Mark } from "./listInfo";

export interface LessonRowProps {
  id: string;
  title: string;
  href: string;
  info: ListInfo;
  /** A quiet word at the end of the line. The row they're on says so instead. */
  tag?: string;
  /** A quieter second line: what the professor calls it, or why a search found it. */
  line?: string;
  /** The words that were searched for. */
  words?: readonly string[];
}

function MarkIcon({ mark }: { mark: Mark | null }) {
  if (mark === "done") return <Check size={18} strokeWidth={2.4} role="img" aria-label={LESSONS.done} />;
  if (mark === "closed") return <Lock size={15} strokeWidth={2} role="img" aria-label={LESSONS.notOpen} />;
  return mark === "here" || mark === "open" ? <i data-dot={mark} aria-hidden="true" /> : null;
}

function Marked({ text, words }: { text: string; words: readonly string[] }) {
  return words.length ? markWords(text, words).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : p.text)) : text;
}

function Inside({ title, tag, line, words = [], mark, info }: Omit<LessonRowProps, "id" | "href"> & { mark: Mark | null }) {
  const opening = useOpening();
  const last = opening ? LESSONS.opening : mark === "here" ? info.hereLabel : tag;
  return (
    <>
      <span className="row-mark">{opening ? <i className="lessons-wait" aria-hidden="true" /> : <MarkIcon mark={mark} />}</span>
      <span className="row-text" data-course-content="">
        <Marked text={title} words={words} />
        {line ? <small><Marked text={line} words={words} /></small> : null}
      </span>
      {last ? <em>{last}</em> : null}
    </>
  );
}

export function LessonRow(props: LessonRowProps) {
  const { id, href, info } = props;
  const mark = info.markOf(id);
  const [asking, setAsking] = useState(false);
  const link = useRef<HTMLAnchorElement>(null);
  const opened = useRef(false);
  const why = useId();
  useEffect(() => {
    // They asked from this row, so once it opens, keep them on it.
    if (mark !== "closed" && opened.current) link.current?.focus();
    opened.current = false;
  }, [mark]);

  if (mark !== "closed") return <LessonLink ref={link} href={href} className="row" data-mark={mark ?? "unknown"}><Inside {...props} mark={mark} /></LessonLink>;

  const first = asking ? info.before(id) : null;
  return (
    <>
      <button type="button" className="row" data-mark="closed" aria-expanded={asking} aria-controls={why} onClick={() => setAsking((a) => !a)}><Inside {...props} mark={mark} /></button>
      <div id={why} className="row-why" hidden={!asking}>
        {first ? <p>{LESSONS.opensAfter(first.title)}</p> : null}
        {first?.href ? <LessonLink className="pl-chip" href={first.href}>{LESSONS.goThere}</LessonLink> : null}
        <button type="button" className="pl-chip" disabled={info.openAll.busy} onClick={() => { opened.current = true; info.openAll.toggle(); }}>{info.openAll.busy ? LESSONS.opening : LESSONS.openAll}</button>
        {info.openAll.error ? <p role="alert">{info.openAll.error}</p> : null}
      </div>
    </>
  );
}
