"use client";

// Pictures made of cards and paper: options side by side, and a receipt that adds up.

import type { CardsView, ReceiptView } from "@/generated/lesson-steps";
import type { SceneReader } from "@/lib/scene/state";
import { useReach } from "../domain";
import { SceneIcon } from "../icons";
import { clamp, Rich, toneClass, total, useGlide, type ViewProps } from "../kit";
import { linesOf, longestWord, textWidth } from "../measure";

const plain = (text: string) => text.replaceAll("**", "");
const GAP = 12;

interface Layout { columns: number; lying: boolean; size: number; big: number; height: number }
interface Said { icon: number; title: string; big: string; lines: string[] }

/** What every card says at one position of the controls. */
const said = (view: CardsView, s: SceneReader): Said[] =>
  view.cards.map((c) => ({ icon: c.icon ? 1 : 0, title: s.text(c.title), big: c.big ? s.text(c.big) : "", lines: (c.lines ?? []).map((l) => plain(s.text(l))) }));

/** Height the tallest of these cards needs at one type size. A lying card is a row: icon, words, number. */
function needOf(cards: readonly Said[], wide: number, lying: boolean, size: number): { need: number; big: number } {
  const inner = wide - size * (lying ? 1.9 : 1.6);
  const digits = Math.max(...cards.map((c) => textWidth(c.big, 1, 660)));
  const big = lying ? size * 1.5 : Math.min(size * 2.05, inner / (digits || 1));
  const needs = cards.map((c) => {
    const room = lying ? inner - c.icon * size * 3.2 - (c.big ? textWidth(c.big, big, 660) + size * 0.8 : 0) : inner;
    if (longestWord(c.title, size, 640) > room || c.lines.some((l) => longestWord(l, size * 0.9, 500) > room)) return Infinity;
    const words = linesOf(c.title, room, size, 640) * size * 1.2 + total(c.lines.map((l) => linesOf(l, room, size * 0.9, 480) * size * 1.17 + size * 0.2));
    return lying ? Math.max(c.icon * size * 2.4, words) + size * 1.1 : words + c.icon * size * 3.65 + (c.big ? big * 1.1 + size * 0.55 : 0) + size * 1.9;
  });
  return { need: Math.max(...needs), big };
}

/** The largest type at which every card fits. */
function layCards(n: number, cards: readonly Said[], w: number, h: number, columns: number, lying: boolean): Layout | null {
  const rows = Math.ceil(n / columns);
  const room = (h - GAP * (rows - 1)) / rows;
  for (const size of [20, 19, 18, 17, 16, 15, 14, 13]) {
    const { need, big } = needOf(cards, (w - GAP * (columns - 1)) / columns, lying, size);
    // A card with a little air looks calm; one of twice the height it needs looks empty.
    if (need <= room) return { columns, lying, size, big, height: Math.min(room, need * 1.45) };
  }
  return null;
}

/** Height the cards need on a phone to keep their words at a comfortable size. */
export function cardsHeight(view: CardsView, states: readonly SceneReader[], w: number): number {
  const n = view.cards.length;
  const cards = states.flatMap((s) => said(view, s));
  const side = n === 2 ? needOf(cards, (w - GAP) / 2, false, 15).need : Infinity;
  return Math.ceil(clamp(Math.min(side, n * needOf(cards, w, true, 15).need + GAP * (n - 1)), n * 86, 480));
}

export function CardsPic({ view, r, w, h }: ViewProps<CardsView>) {
  const n = view.cards.length;
  const cards = useReach(r, (s) => said(view, s));
  // Two stand side by side, four stand two by two where there is room, and everything else lies in rows.
  const standing = n === 2 || (n === 4 && w > 440) ? layCards(n, cards, w, h, 2, false) : null;
  const { columns, lying, size, big, height } = (standing && standing.size >= 15 ? standing : (layCards(n, cards, w, h, 1, true) ?? standing)) ?? { columns: 1, lying: true, size: 13, big: 18, height: (h - GAP * (n - 1)) / n };
  return (
    <div className="sc-cards" data-lying={lying} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0,1fr))`, gridAutoRows: height, fontSize: size }}>
      {view.cards.map((c, i) => {
        const wins = c.win != null && r.num(c.win) !== 0;
        const dull = !wins && view.cards.some((o) => o.win != null && r.num(o.win) !== 0);
        return (
          <div key={i} className={`sc-card ${toneClass(c.tone)}`} data-wins={wins} data-dull={dull}>
            {c.icon ? <span className="sc-icon"><SceneIcon name={c.icon} size={size * (lying ? 1.33 : 1.73)} /></span> : null}
            <div>
              <b>{r.text(c.title)}</b>
              {!lying && c.big ? <div className="sc-value" style={{ fontSize: big }}>{r.text(c.big)}</div> : null}
              {(c.lines ?? []).map((l, k) => <p key={k}><Rich text={r.text(l)} /></p>)}
            </div>
            {lying && c.big ? <div className="sc-value" style={{ fontSize: big }}>{r.text(c.big)}</div> : null}
          </div>
        );
      })}
    </div>
  );
}

/** Height of a receipt besides its lines: the heading, and the paper above and below. */
const PAPER = 62;

/** Type size, number format and line heights for a receipt. Long names wrap and a proper name can take its own line, so lines share the height by what they need. */
export function layReceipt(view: ReceiptView, r: SceneReader, w: number, h: number) {
  const roomy = w > 540 && h > 340;
  const width = Math.min(w, roomy ? 540 : 440);
  const inner = width - 44;
  const rows = view.lines.map((l) => ({ label: r.text(l.label), term: l.term ? textWidth(l.term, 12.5, 480) + 8 : 0, value: r.num(l.value) * (l.role === "minus" ? -1 : 1), sum: l.role === "total", weight: l.role === "total" ? 720 : l.role === "sub" ? 640 : 480 }));
  const amount = (l: (typeof rows)[number], fmt: string, size: number) => textWidth(r.write(l.value, fmt), size, l.weight) + 13;
  const name = (l: (typeof rows)[number], size: number) => textWidth(l.label, size, l.weight);
  // Spell amounts out if there is room, shorten them if not.
  const long = view.fmt ?? "$";
  const fmt = /^\$(big|m|b)$/.test(long) && rows.some((l) => name(l, 16) + l.term + amount(l, long, 16) > inner) ? `${long}s` : long;
  const fits = [roomy ? 18.5 : 16, 16, 15, 14, 13].map((size) => {
    const lines = rows.map((l) => {
      const big = l.sum ? size + 1.5 : size;
      const room = inner - amount(l, fmt, big);
      const below = l.term > 0 && name(l, big) + l.term > room;
      return { below, need: linesOf(l.label, room, big, l.weight) * big * 1.17 + (below ? 16 : 0) + (l.sum ? 14 : 9) };
    });
    return { size, lines, tall: total(lines.map((l) => l.need)) };
  });
  const best = fits.find((f) => f.tall <= h - PAPER) ?? fits[fits.length - 1];
  return { ...best, fmt, width, roomy };
}

export function ReceiptPic({ view, r, w, h }: ViewProps<ReceiptView>) {
  const v = useGlide(view.lines.map((l) => r.num(l.value)));
  const { size, lines, tall, fmt, width, roomy } = layReceipt(view, r, w, h);
  const spare = clamp((h - PAPER - tall) / lines.length, 0, roomy ? 24 : 16);
  // Green means money in, so a total that only adds up costs or parts stays plain.
  const gain = view.lines.some((l) => l.role === "minus");
  const nothing = r.write(0, fmt);
  return (
    <div className="sc-paper" style={{ left: (w - width) / 2, top: Math.max(0, (h - PAPER - tall - spare * lines.length) / 2.4), width, maxHeight: h }}>
      <div className="sc-paper-head">{r.text(view.heading)}</div>
      {view.lines.map((l, i) => {
        const sum = l.role === "total";
        const amount = r.write(l.role === "minus" ? Math.abs(v[i]) : v[i], fmt);
        // Nothing taken off is just nothing: no minus sign, and no red.
        const off = amount !== nothing && (l.role === "minus" || v[i] < 0);
        return (
          <div key={i} className="sc-paper-line" data-role={l.role} style={{ height: lines[i].need + spare, fontSize: sum ? size + 1.5 : size }}>
            <span>
              {r.text(l.label)}
              {l.term ? <small data-below={lines[i].below}>{l.term}</small> : null}
            </span>
            <span data-off={off} data-gain={sum && gain && !off}>{l.role === "minus" && off ? `−${amount}` : amount}</span>
          </div>
        );
      })}
    </div>
  );
}
