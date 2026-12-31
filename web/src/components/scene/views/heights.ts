// How tall some drawings have to be on a phone. The page needs this before the drawing itself has loaded.

import type { CardsView, CurveView, ReceiptView } from "@/generated/lesson-steps";
import type { SceneReader } from "@/lib/scene/state";
import { clamp, total } from "../kit";
import { linesOf, longestWord, textWidth } from "../measure";

export const plain = (text: string) => text.replaceAll("**", "");
export const GAP = 12;

export interface Said { icon: number; title: string; big: string; lines: string[]; hasWin: boolean }

/** What every card says at one position of the controls. */
export const said = (view: CardsView, s: SceneReader): Said[] =>
  view.cards.map((c) => ({
    icon: c.icon ? 1 : 0,
    title: s.text(c.title),
    big: c.big ? s.text(c.big) : "",
    lines: (c.lines ?? []).map((l) => plain(s.text(l))),
    hasWin: c.win != null,
  }));

/** Height the tallest of these cards needs at one type size. A lying card is a row: icon, words, number. */
export function needOf(cards: readonly Said[], wide: number, lying: boolean, size: number): { need: number; big: number } {
  const inner = wide - size * (lying ? 1.9 : 1.6);
  const digits = Math.max(...cards.map((c) => textWidth(c.big, 1, 660)));
  const big = lying ? size * 1.5 : Math.min(size * 2.05, inner / (digits || 1));
  const needs = cards.map((c) => {
    const room = lying ? inner - c.icon * size * 3.2 - (c.big ? textWidth(c.big, big, 660) + size * 0.8 : 0) : inner;
    const titleRoom = room - (c.hasWin ? 19 : 0);
    if (longestWord(c.title, size, 640) > titleRoom || c.lines.some((l) => longestWord(l, size * 0.9, 500) > room)) return Infinity;
    const words = linesOf(c.title, titleRoom, size, 640) * size * 1.2 + total(c.lines.map((l) => linesOf(l, room, size * 0.9, 480) * size * 1.17 + size * 0.2));
    return lying ? Math.max(c.icon * size * 2.4, words) + size * 1.1 : words + c.icon * size * 3.65 + (c.big ? big * 1.1 + size * 0.55 : 0) + size * 1.9;
  });
  return { need: Math.max(...needs), big };
}

/** Height the cards need on a phone to keep their words at a comfortable size. */
export function cardsHeight(view: CardsView, states: readonly SceneReader[], w: number): number {
  const n = view.cards.length;
  const cards = states.flatMap((s) => said(view, s));
  const side = n === 2 ? needOf(cards, (w - GAP) / 2, false, 15).need : Infinity;
  return Math.ceil(clamp(Math.min(side, n * needOf(cards, w, true, 15).need + GAP * (n - 1)), n * 86, 480));
}

/** Height of a receipt besides its lines: the heading, and the paper above and below. */
export const PAPER = 62;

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

/** How far up the plot the dots are, from 0 to 1. Their labels need room above them there. */
export const dotHeights = (view: CurveView, r: SceneReader): number[] => {
  const [lo, hi] = [r.num(view.y.lo), r.num(view.y.hi)];
  return (view.dots ?? []).map((d) => (r.num(view.lines[d.line ?? 0].y, { x: r.num(d.x) }) - lo) / (hi - lo || 1));
};
