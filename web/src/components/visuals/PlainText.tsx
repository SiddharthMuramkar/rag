"use client";

import { Fragment, useId, useRef, useState } from "react";
import { expandAbbreviation, tokenizeTextWithAbbrevs } from "@/lib/abbrev";

export interface PlainAbbrevProps {
  term: string;
  expansion?: string;
  className?: string;
  /** Disable focus/click handlers when rendered inside an interactive ancestor such as <button>. */
  interactive?: boolean;
}

type TooltipAlign = "left" | "center" | "right";

const TOOLTIP_ALIGN_CLASS: Readonly<Record<TooltipAlign, string>> = {
  left: "left-0",
  center: "left-1/2 -translate-x-1/2",
  right: "right-0",
};

/**
 * Accessible abbreviation chip ensuring no finance acronym appears unexplained.
 * Hover, keyboard focus, click, or Enter/Space reveals the plain-English expansion;
 * Escape or blur dismisses it.
 */
export function PlainAbbrev({
  term,
  expansion,
  className = "",
  interactive = true,
}: PlainAbbrevProps) {
  const resolved = expansion ?? expandAbbreviation(term) ?? term;
  const [open, setOpen] = useState(false);
  const [align, setAlign] = useState<TooltipAlign>("center");
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const tooltipId = useId();

  const openWithSafeAlign = () => {
    const el = triggerRef.current;
    if (el && typeof window !== "undefined" && window.innerWidth > 0) {
      const rect = el.getBoundingClientRect();
      if (rect.left < 120) setAlign("left");
      else if (window.innerWidth - rect.right < 120) setAlign("right");
      else setAlign("center");
    }
    setOpen(true);
  };

  return (
    <span
      ref={triggerRef}
      className={`relative inline-flex items-baseline ${className}`}
      onMouseEnter={openWithSafeAlign}
      onMouseLeave={() => setOpen(false)}
    >
      <abbr
        tabIndex={interactive ? 0 : undefined}
        aria-label={`${term}: ${resolved}`}
        aria-describedby={open ? tooltipId : undefined}
        onFocus={interactive ? openWithSafeAlign : undefined}
        onBlur={interactive ? () => setOpen(false) : undefined}
        onClick={
          interactive
            ? (event) => {
                event.stopPropagation();
                if (open) setOpen(false);
                else openWithSafeAlign();
              }
            : undefined
        }
        onKeyDown={
          interactive
            ? (event) => {
                if (event.key === "Escape") {
                  setOpen(false);
                } else if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  if (open) setOpen(false);
                  else openWithSafeAlign();
                }
              }
            : undefined
        }
        className="cursor-help whitespace-nowrap border-b border-dotted border-[var(--line-strong)] font-medium text-inherit no-underline focus-visible:rounded focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
      >
        {term}
      </abbr>
      {open ? (
        <span
          id={tooltipId}
          role="tooltip"
          className={`pointer-events-none absolute bottom-full z-30 mb-1.5 w-max max-w-[min(240px,calc(100vw-32px))] rounded-[10px] border border-[var(--line-strong)] bg-[var(--fill)] px-2.5 py-1.5 text-left text-[11.5px] font-normal leading-[1.45] text-[var(--on-fill)] shadow-md ${TOOLTIP_ALIGN_CLASS[align]}`}
        >
          <span className="font-mono font-semibold">{term}:</span> {resolved}
        </span>
      ) : null}
    </span>
  );
}

export interface PlainTextProps {
  text: string;
  /** Pass false when rendering inside <button> or <a> to avoid nested interactive descendants. */
  interactive?: boolean;
}

/** Render arbitrary learner-facing text with automatic plain-English abbreviation expansion. */
export function PlainText({ text, interactive = true }: PlainTextProps) {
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
            interactive={interactive}
          />
        ) : (
          <Fragment key={index}>{segment.text}</Fragment>
        ),
      )}
    </>
  );
}
