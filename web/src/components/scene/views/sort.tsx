"use client";

// A hands-on picture: one card at a time, tap where it belongs, and every placement explains itself.

import { useEffect, useId, useRef, useState } from "react";
import type { SortView } from "@/generated/lesson-steps";
import { toneClass, total, type ViewProps } from "../kit";
import { linesOf, longestWord, together } from "../measure";

const [NAME, BUTTON, GAP] = [17, 44, 9];
/** Width of this picture on the narrowest phone. */
const NARROW = 278;

/** Four places stand two by two; two or three stand side by side. */
const columnsOf = (view: SortView, w: number): number => (view.buckets.length === 4 && w < 720 ? 2 : view.buckets.length);

/** Type size of the places' names: smaller only where the longest word needs it. */
const nameSize = (view: SortView, column: number): number => Math.min(column > 150 ? 16 : 15, (column - 16) / Math.max(...view.buckets.map((b) => longestWord(b.label, 1, 660))));

/** Text sizes for one width, and the height that fits the longest card with its reason, so nothing jumps while sorting. */
function cardLayout(view: SortView, w: number): { wide: boolean; card: number; why: number; area: number } {
  const wide = w / columnsOf(view, w) > 150;
  const [card, why] = w > 440 ? [20, 15.5] : [18, 14.5];
  const inner = Math.min(w, 440);
  const tall = view.cards.map((c) => NAME + 3 * GAP + BUTTON + linesOf(c.text, inner - (wide ? 52 : 40), card, 640) * card * 1.24 + (wide ? 34 : 26) + linesOf(c.why, inner, why, 480) * why * 1.36);
  return { wide, card, why, area: Math.ceil(Math.max(...tall)) };
}

/** Height one place needs for its name and hint, before any card is in it. */
const placeHeight = (b: SortView["buckets"][number], w: number, size: number): number =>
  22 + linesOf(b.label, w - 16, size, 660) * size * 1.18 + (b.hint ? 3 + linesOf(b.hint, w - 16, 12.5, 400) * 15.4 : 0);

/** Heights of the rows once every card is in, at one type size: side by side, or listed one place below the other. */
function filled(view: SortView, w: number, columns: number, size: number): number[] {
  const listed = columns === 1;
  const inner = (w - 12 * (columns - 1)) / columns - (listed ? 28 : 46);
  const needs = view.buckets.map((b) => {
    const mine = view.cards.filter((c) => c.bucket === b.id);
    if (mine.some((c) => longestWord(c.text, size, 480) > inner)) return Infinity;
    return (listed ? 38 : placeHeight(b, inner + 24, 16) + 14) + total(mine.map((c) => linesOf(c.text, inner, size, 480) * size * 1.24 + (listed ? 4 : 20)));
  });
  return Array.from({ length: Math.ceil(needs.length / columns) }, (_, k) => Math.max(...needs.slice(k * columns, (k + 1) * columns)));
}

/** Height this picture needs on a phone: the card and then the places, or all the places full. */
export function sortHeight(view: SortView): number {
  const columns = columnsOf(view, NARROW);
  const rows = Math.ceil(view.buckets.length / columns);
  const column = (NARROW - 8 * (columns - 1)) / columns;
  const place = Math.max(76, ...view.buckets.map((b) => placeHeight(b, column, nameSize(view, column)) + 18));
  const full = total(filled(view, NARROW, 1, 14)) + 12 * (view.buckets.length - 1);
  return Math.ceil(Math.max(330, cardLayout(view, NARROW).area + 12 + place * rows + 8 * (rows - 1), full));
}

/** The biggest type at which every card can be read at the end, side by side if there is room for that, else listed. */
function finished(view: SortView, w: number, h: number, wide: boolean): { columns: number; size: number; heights: number[] } {
  const side = columnsOf(view, w);
  const sizes = [17, 16, 15, 14, 13, 12.5];
  const tries = [...(wide ? sizes.slice(0, 5).map((size) => ({ columns: side, size })) : []), ...sizes.map((size) => ({ columns: 1, size }))].map((t) => ({ ...t, heights: filled(view, w, t.columns, t.size) }));
  const spare = (t: (typeof tries)[number]) => h - total(t.heights) - 12 * (t.heights.length - 1);
  const found = tries.find((t) => spare(t) >= 0) ?? tries[tries.length - 1];
  // A little air each, but no place much taller than what is in it.
  return { ...found, heights: found.heights.map((x) => x + Math.min(x * 0.2, Math.max(0, spare(found)) / found.heights.length)) };
}

export function SortPic({ view, r, w, h }: ViewProps<SortView>) {
  const [placed, setPlaced] = useState(0);
  const [tried, setTried] = useState<string | null>(null);
  const whyId = useId();
  const nextRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLElement>(null);
  const placesRef = useRef<HTMLDivElement>(null);
  const card = view.cards[placed];
  const right = tried !== null && card !== undefined && tried === card.bucket;
  const { wide, card: size, why, area } = cardLayout(view, w);
  const next = () => { setPlaced((n) => n + 1); setTried(null); };
  useEffect(() => {
    if (right) nextRef.current?.focus({ preventScroll: true });
    else if (placed > 0) (card ? cardRef.current : placesRef.current)?.focus({ preventScroll: true });
  }, [right, placed, card]);
  const done = finished(view, w, h, wide);
  const columns = card ? columnsOf(view, w) : done.columns;
  const listed = columns === 1;
  const rows = Math.ceil(view.buckets.length / columns);
  // While cards are still being placed, the placed ones stay readable where there is room; otherwise each is a dot.
  const room = (h - area - 12 * rows) / rows;
  const inner = (w - 12 * (columns - 1)) / columns - 46;
  const chips = !card || (wide && view.buckets.every((b) => placeHeight(b, inner + 24, 16) + 12 + total(view.cards.filter((c) => c.bucket === b.id).map((c) => linesOf(c.text, inner, 13, 480) * 16.1 + 20)) < room));
  return (
    <div className="sc-sort">
      {card ? (
        <div className="sc-sort-card" aria-live="polite" style={{ height: Math.min(area, h - 88 * rows), gap: GAP }}>
          <small>{placed + 1} of {view.cards.length}</small>
          <b ref={cardRef} tabIndex={-1} key={placed} className={tried === null ? "" : right ? "t-green" : "t-amber"} data-tried={tried !== null} style={{ padding: wide ? "17px 26px" : "13px 20px", fontSize: size }}>{together(r.text(card.text))}</b>
          {right ? (
            <>
              <span id={whyId} style={{ fontSize: why }}>{together(r.text(card.why))}</span>
              <button ref={nextRef} type="button" className="sc-next" aria-describedby={whyId} onClick={next}>{placed + 1 < view.cards.length ? "Next card" : "See them all"}</button>
            </>
          ) : <span data-soft={tried === null}>{tried === null ? "Where does this go?" : "Not there. Have another look."}</span>}
        </div>
      ) : null}
      <div
        ref={placesRef}
        role={card ? undefined : "region"}
        aria-label={card ? undefined : "All cards sorted"}
        tabIndex={card ? undefined : -1}
        className="sc-places"
        style={{ gap: wide ? 12 : 8, gridTemplateColumns: `repeat(${columns}, minmax(0,1fr))`, gridTemplateRows: card ? `repeat(${rows}, minmax(0,1fr))` : done.heights.map((x) => `${x}px`).join(" "), fontSize: card ? 13 : done.size }}
      >
        {view.buckets.map((b) => {
          const mine = view.cards.slice(0, placed + (right ? 1 : 0)).filter((c) => c.bucket === b.id);
          return (
            <button key={b.id} type="button" disabled={!card || right} onClick={() => setTried(b.id)} className={toneClass(b.tone)} data-listed={listed} data-wide={wide}>
              <b style={{ fontSize: listed ? undefined : nameSize(view, (w - (wide ? 12 : 8) * (columns - 1)) / columns) }}>{b.label}</b>
              {b.hint && !listed ? <small>{r.text(b.hint)}</small> : null}
              {mine.length && chips ? (
                <span className="sc-chips">{mine.map((c) => <span key={c.text}>{together(r.text(c.text))}</span>)}</span>
              ) : mine.length ? (
                <span className="sc-tally" aria-label={`${mine.length} placed`}>{mine.map((c) => <i key={c.text} />)}</span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
