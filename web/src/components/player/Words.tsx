"use client";

// Paragraphs whose finance words can be tapped for a one-line Liquid Glass meaning popover.

import Link from "next/link";
import { Fragment, useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { PLAYER } from "@/copy/player";
import { lessonHref } from "@/lib/links";
import { findWords, loadWords, type TaughtWord } from "@/lib/words";

const EDGE = 12;
const WIDTH = 300;

const WORD_STYLE = {
  "--pl-blue": "var(--blue)",
  "--pl-link": "var(--blue-deep)",
} as CSSProperties;

const POPOVER_STYLE = {
  background: "var(--glass-bg-elevated)",
  boxShadow: "var(--glass-inner-glow), var(--glass-shadow-lg)",
  "--pl-link": "var(--blue-deep)",
} as CSSProperties;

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
      <button
        ref={button}
        type="button"
        className="pl-word inline cursor-pointer rounded-[4px] font-inherit text-inherit underline decoration-dotted decoration-[1.5px] decoration-[color-mix(in_srgb,var(--blue)_70%,transparent)] underline-offset-[4px] transition-colors duration-150 hover:bg-[color-mix(in_srgb,var(--blue)_10%,transparent)] hover:text-[var(--blue-deep)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] motion-reduce:transition-none"
        style={WORD_STYLE}
        popoverTarget={id}
      >
        {text}
      </button>
      <span
        ref={card}
        id={id}
        popover="auto"
        className="pl-meaning lg-glass-popover fixed inset-auto m-0 w-[min(300px,calc(100vw-24px))] overflow-hidden rounded-[16px] border-0 p-4 text-[var(--ink)] [&:popover-open]:grid [&:popover-open]:gap-1.5"
        style={POPOVER_STYLE}
        onToggle={(e) => {
          if (e.newState === "open") place();
        }}
      >
        <strong
          data-course-content=""
          className="block font-display text-[17px] font-semibold leading-[1.28] tracking-[-0.02em] text-[var(--ink)] first-letter:uppercase"
        >
          {word.term}
        </strong>
        <span
          data-course-content=""
          className="block text-[14.5px] font-normal leading-[1.55] text-[var(--ink)]"
        >
          {word.say}
        </span>
        <span className="mt-1.5 block border-t pt-1 lg-glass-divider">
          <Link
            href={`${lessonHref(`session.${word.slug}`)}?step=${word.step}`}
            className="inline-flex items-center gap-1.5 pt-1.5 pb-0.5 text-[14px] font-medium text-[var(--blue-deep)] underline decoration-[color-mix(in_srgb,var(--blue)_45%,transparent)] underline-offset-[3px] transition-colors hover:text-[var(--blue)] hover:decoration-[var(--blue)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] motion-reduce:transition-none"
          >
            <span>{PLAYER.seeWord}</span>
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              className="h-3.5 w-3.5 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3.5 8h9M8.5 4l4 4-4 4" />
            </svg>
          </Link>
        </span>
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
