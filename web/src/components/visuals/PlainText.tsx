"use client";

import { Fragment, useId, useState } from "react";
import { expandAbbreviation, tokenizeTextWithAbbrevs } from "@/lib/abbrev";

export interface PlainAbbrevProps {
  term: string;
  expansion?: string;
  className?: string;
}

/**
 * Accessible abbreviation chip ensuring no finance acronym appears unexplained.
 * Hover, keyboard focus, click, or Enter/Space reveals the plain-English expansion;
 * Escape or blur dismisses it.
 */
export function PlainAbbrev({ term, expansion, className = "" }: PlainAbbrevProps) {
  const resolved = expansion ?? expandAbbreviation(term) ?? term;
  const [open, setOpen] = useState(false);
  const tooltipId = useId();

  return (
    <span
      className={`relative inline-flex items-baseline ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <abbr
        tabIndex={0}
        aria-label={`${term}: ${resolved}`}
        aria-describedby={open ? tooltipId : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((prev) => !prev);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setOpen(false);
          } else if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setOpen((prev) => !prev);
          }
        }}
        className="cursor-help whitespace-nowrap border-b border-dotted border-[var(--line-strong)] font-medium text-inherit no-underline focus-visible:rounded focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
      >
        {term}
      </abbr>
      {open ? (
        <span
          id={tooltipId}
          role="tooltip"
          className="pointer-events-none absolute bottom-full left-0 z-30 mb-1.5 w-max max-w-[min(260px,calc(100vw-32px))] rounded-[10px] border border-[var(--line-strong)] bg-[var(--fill)] px-2.5 py-1.5 text-left text-[11.5px] font-normal leading-[1.45] text-[var(--on-fill)] shadow-md sm:left-1/2 sm:-translate-x-1/2"
        >
          <span className="font-mono font-semibold">{term}:</span> {resolved}
        </span>
      ) : null}
    </span>
  );
}

export interface PlainTextProps {
  text: string;
}

/** Render arbitrary learner-facing text with automatic plain-English abbreviation expansion. */
export function PlainText({ text }: PlainTextProps) {
  const segments = tokenizeTextWithAbbrevs(text);
  if (segments.length === 0) return null;
  if (segments.length === 1 && segments[0].kind === "text") {
    return <>{segments[0].text}</>;
  }
  return (
    <>
      {segments.map((segment, index) =>
        segment.kind === "abbrev" ? (
          <PlainAbbrev
            key={`${segment.term}-${index}`}
            term={segment.term}
            expansion={segment.expansion}
          />
        ) : (
          <Fragment key={index}>{segment.text}</Fragment>
        ),
      )}
    </>
  );
}
