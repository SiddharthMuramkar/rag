"use client";

// Paragraphs whose finance words can be tapped for a one-line meaning.

import Link from "next/link";
import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import { PLAYER } from "@/copy/player";
import { lessonHref } from "@/lib/links";
import { findWords, loadWords, type TaughtWord } from "@/lib/words";

const EDGE = 12;
const WIDTH = 300;

function Tappable({ text, word }: { text: string; word: TaughtWord }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLSpanElement>(null);
  const place = () => {
    const at = button.current?.getBoundingClientRect();
    const el = card.current;
    if (!at || !el) return;
    const below = at.bottom + 8;
    const top = below + el.offsetHeight + EDGE > window.innerHeight ? at.top - 8 - el.offsetHeight : below;
    el.style.left = `${Math.min(Math.max(at.left, EDGE), window.innerWidth - Math.min(WIDTH, window.innerWidth - 2 * EDGE) - EDGE)}px`;
    el.style.top = `${Math.max(EDGE, top)}px`;
  };
  return (
    <>
      <button ref={button} type="button" className="pl-word" popoverTarget={id}>{text}</button>
      <span ref={card} id={id} popover="auto" className="pl-meaning" onToggle={(e) => { if (e.newState === "open") place(); }}>
        <strong>{word.term}</strong>
        <span>{word.say}</span>
        <Link href={`${lessonHref(`session.${word.slug}`)}?step=${word.step}`}>{PLAYER.seeWord}</Link>
      </span>
    </>
  );
}

export interface WordsProps {
  paragraphs: readonly string[];
  here?: { slug: string; step: number };
  /** All but the last paragraph, or only the last one. A word can still be tapped once in the whole text. */
  part?: "start" | "end";
}

export function Words({ paragraphs, here, part }: WordsProps) {
  const [words, setWords] = useState<readonly TaughtWord[]>([]);
  useEffect(() => {
    let live = true;
    void loadWords().then((w) => { if (live) setWords(w); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  const [slug, step] = [here?.slug, here?.step];
  const pieces = useMemo(() => findWords(paragraphs, words, slug && step ? { slug, step } : undefined), [paragraphs, words, slug, step]);
  const cut = Math.max(1, pieces.length - 1);
  const lines = part === "start" ? pieces.slice(0, cut) : part === "end" ? pieces.slice(cut) : pieces;
  return lines.map((line, i) => (
    <p key={i}>
      {line.map((p, k) => p.word ? <Tappable key={k} text={p.text} word={p.word} /> : p.bold ? <strong key={k}>{p.text}</strong> : <Fragment key={k}>{p.text}</Fragment>)}
    </p>
  ));
}
