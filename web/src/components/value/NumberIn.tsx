"use client";

// One box to type a number in. It leaves what's typed alone while someone is typing and tidies it up afterwards. The
// sums follow after a short pause, so the picture doesn't jump at every key.

import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { VALUE } from "@/copy/value";
import type { Blank, Writing } from "./asking";
import { inBox, nudged, readNumber } from "./money";

const PAUSE = 450;

/** What's wrong with a number, or null. The sums keep the last good one. */
function wrongWith<B>({ unit, min, max, needed }: Blank<B>, value: number | null, writing: Writing): string | null {
  if (value === null) return VALUE.notNumber;
  if (needed && value <= 0) return VALUE.needsSales;
  if (value < min) return VALUE.tooLow(writing[unit].said(min));
  if (value > max) return max > 1e6 ? VALUE.problems.tooBig : VALUE.tooHigh(writing[unit].said(max));
  return null;
}

export interface NumberInProps<B> {
  blank: Blank<B>;
  value: number;
  onChange: (value: number) => void;
  writing: Writing;
  /** The id of the question, and of the lines that explain it. */
  question: string;
  about: string;
  /** Nobody has answered yet, so a zero isn't their answer. */
  fresh: boolean;
}

export function NumberIn<B>({ blank, value, onChange, writing, question, about, fresh }: NumberInProps<B>) {
  const id = useId();
  const box = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState<string | null>(fresh && value === 0 ? "" : null);
  const [told, setTold] = useState(false);
  const { unit, by, label } = blank;
  const { before, after, digits, typed: write = (n: number) => inBox(n, digits) } = writing[unit];
  const read = typed === null ? value : readNumber(typed, unit);
  const wrong = wrongWith(blank, read, writing);
  const settle = () => { if (read !== null && wrong === null && read !== value) onChange(read); };

  useEffect(() => box.current?.setCustomValidity(wrong ?? ""), [wrong]);
  const settleNow = useEffectEvent(settle);
  useEffect(() => {
    if (typed === null) return;
    const soon = window.setTimeout(() => settleNow(), PAUSE);
    return () => window.clearTimeout(soon);
  }, [typed]);
  // Next can come before the pause is over, and a phone may leave the cursor in the box when a button is tapped.
  useEffect(() => {
    const form = box.current?.form;
    const onSubmit = () => settleNow();
    form?.addEventListener("submit", onSubmit);
    return () => form?.removeEventListener("submit", onSubmit);
  }, []);

  const press = (up: boolean) => {
    setTyped(null);
    setTold(false);
    onChange(Math.min(Math.max(nudged(wrong === null && read !== null ? read : value, by!, up), blank.min), blank.max));
  };
  const presser = (up: boolean) => (
    <button type="button" className="pl-chip" aria-label={label ? `${up ? VALUE.more : VALUE.less}, ${label}` : undefined} onClick={() => press(up)}>{up ? VALUE.more : VALUE.less}</button>
  );
  return (
    <div className="blank">
      {label ? <span id={`${id}l`} className="blank-label">{label}</span> : null}
      <div className="blank-row">
        {by ? presser(false) : null}
        <span className="blank-box" data-pressed={by !== undefined}>
          {before ? <i aria-hidden="true">{before}</i> : null}
          <input
            ref={box}
            type="text"
            // An iPhone's number pad has no minus sign, so an amount that can go below zero gets the whole keyboard.
            inputMode={blank.min < 0 && !by ? "text" : "decimal"}
            enterKeyHint="next"
            autoComplete="off"
            aria-labelledby={label ? `${question} ${id}l` : question}
            aria-describedby={told && wrong ? `${id}w ${about}` : about}
            aria-invalid={told && wrong !== null}
            placeholder="0"
            value={typed ?? write(value)}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => { setTold(false); setTyped(e.currentTarget.value); }}
            onBlur={() => {
              settle();
              if (wrong === null && !(fresh && typed === "")) setTyped(null);
              setTold(typed !== null && typed !== "");
            }}
            // Next was pressed with something wrong. We say what, in our own words, where the number is.
            onInvalid={(e) => {
              e.preventDefault();
              setTold(true);
              if (e.currentTarget.form?.querySelector(":invalid") === e.currentTarget) e.currentTarget.focus();
            }}
          />
          {after ? <i aria-hidden="true">{after}</i> : null}
        </span>
        {by ? presser(true) : null}
      </div>
      {told && wrong ? <p id={`${id}w`} className="blank-wrong" role="alert">{wrong}</p> : null}
    </div>
  );
}
