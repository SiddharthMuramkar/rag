"use client";

// Amounts side by side: standing bars while their names fit underneath, lying bars when they don't.

import type { CSSProperties } from "react";
import type { BarsView } from "@/generated/lesson-steps";
import type { SceneReader } from "@/lib/scene/state";
import { fitFormat } from "@/lib/scene/text";
import { useDomain, useReach } from "../domain";
import { box, clamp, Label, Pill, toneClass, total, useGlide, type ViewProps } from "../kit";
import { linesOf, longestWord, textWidth, together } from "../measure";
import { around, best, hides, middle, overlap, PILL, pieces, pillWidth, type Box } from "../place";

// Keep measure.ts parity: globals.css sets word-spacing via --ws on `*` and only resets SVG.
const PICTURE_WS = { "--ws": "normal" } as CSSProperties;

const words = (view: BarsView, s: SceneReader) => view.items.map((b) => ({ name: s.text(b.label), note: b.note ? s.text(b.note) : "" }));
const read = (view: BarsView, s: SceneReader) => view.items.map((b) => s.num(b.value));

/** True when a name or an amount needs more room than its column has. */
export function mustLie(view: BarsView, s: SceneReader, w: number): boolean {
  const slot = w / view.items.length;
  const room = slot - 5;
  const amounts = read(view, s);
  const fmt = fitFormat(amounts, view.fmt, slot, 16, s.write);
  return slot < 66 || amounts.some((x) => textWidth(s.write(x, fmt), 12, 660) > slot) || words(view, s).some(({ name, note }) => {
    const lines = linesOf(name, room);
    return Math.max(longestWord(name), longestWord(note, 12.5, 400)) > room || lines > 3 || (slot < 80 && note !== "" && lines + linesOf(note, room, 12.5, 400) > 3);
  });
}

/** Height lying bars need, so nothing in them is squeezed. */
export const lyingHeight = (view: BarsView): number =>
  view.items.length * (view.items.some((b) => b.note) ? 46 : 34) + (view.groups ?? []).length * 24 + (view.line ? 34 : 0);

function useBars({ view, r, w }: ViewProps<BarsView>) {
  const raw = read(view, r);
  const goal = view.line ? [...raw, r.num(view.line.value)] : raw;
  const { lo, hi } = useDomain((s) => (view.line ? [...read(view, s), s.num(view.line.value)] : read(view, s)), goal);
  const v = useGlide([...goal, lo, hi]);
  const groups = (view.groups ?? []).map((g, k, all) => ({ label: r.text(g.label), from: all.slice(0, k).reduce((a, x) => a + x.count, 0), count: g.count }));
  const [glo, ghi] = [v[v.length - 2], v[v.length - 1]];
  return { raw, goal, all: useReach(r, (s) => read(view, s)), v, glo, ghi, span: ghi - glo || 1, groups, slot: w / raw.length, name: view.line ? r.text(view.line.label) : "" };
}

export function BarsPic(props: ViewProps<BarsView>) {
  return useReach(props.r, (s) => [mustLie(props.view, s, props.w)], props.w).some(Boolean) ? <Lying {...props} /> : <Standing {...props} />;
}

function Lying(props: ViewProps<BarsView>) {
  const { view, r, w, h } = props;
  const { raw, all, v, glo, span, groups, name } = useBars(props);
  const n = raw.length;
  const head = view.line ? 34 : 0;
  const row = Math.min((h - head - groups.length * 24) / n, 52);
  const y0 = head + (h - head - groups.length * 24 - row * n) / 2;
  const yAt = (i: number) => y0 + i * row + groups.filter((g) => g.from <= i).length * 24;
  // Names and amounts take what they need at every position of the controls, and the bars get the rest.
  const wide = Math.max(...useReach(r, (s) => words(view, s).map((t) => Math.max(textWidth(t.name, 13, 400), textWidth(t.note, 11.5, 400)))));
  const x0 = Math.min(w * 0.4, wide + 14);
  const fmt = fitFormat(all, view.fmt, 76, 15, r.write);
  const tail = Math.max(...all.map((x) => textWidth(r.write(x, fmt), 15, 660)));
  const xOf = (value: number) => x0 + ((value - glo) / span) * (w - x0 - tail - 12);
  const at = xOf(v[n]);
  const amounts = raw.map((_, i) => ({ x: Math.max(xOf(0), xOf(v[i])) + 8, y: yAt(i) + row / 2 - 8, w: textWidth(r.write(v[i], fmt), 15, 660), h: 16 }));
  return (
    <>
      {groups.map((g) => <Label key={g.from} x={0} y={yAt(g.from) - 19} w={w} align="left" className="sc-label sc-group">{g.label}</Label>)}
      {words(view, r).map((t, i) => {
        const [x, zero, y] = [xOf(v[i]), xOf(0), yAt(i)];
        return (
          <div key={i} className={toneClass(view.items[i].tone, raw[i])}>
            <div className="sc-side" style={box(0, y, x0 - 10, row)}>
              {together(t.name)}
              {t.note ? <span>{together(t.note)}</span> : null}
            </div>
            <div className="sc-block" style={{ ...box(Math.min(zero, x), y + row * 0.16, Math.max(3, Math.abs(x - zero)), row * 0.68), borderRadius: 8 }} />
            <div className="sc-value" style={{ left: amounts[i].x, top: amounts[i].y, fontSize: 15 }}>{r.write(v[i], fmt)}</div>
          </div>
        );
      })}
      {view.line ? (
        <div className="t-violet">
          {pieces(28, h - 2, at, amounts, true).map(([a, b]) => <div key={a} className="sc-dash sc-upright" style={{ left: at - 1, top: a, height: b - a }} />)}
          <Pill x={at} y={13} w={w} tone="violet">{name}</Pill>
        </div>
      ) : null}
    </>
  );
}

function Standing(props: ViewProps<BarsView>) {
  const { view, r, w, h } = props;
  const { raw, goal, all, v, glo, ghi, span, groups, slot, name } = useBars(props);
  const n = raw.length;
  // Each name takes the lines it needs, with its note right under it.
  const tall = Math.max(...useReach(r, (s) => words(view, s).map((t) => linesOf(t.name, slot - 5) * 16.2 + (t.note ? linesOf(t.note, slot - 5, 12.5, 400) * 15.6 : 0)), w));
  const heads = groups.length ? 9 + 17 * Math.max(...groups.map((g) => linesOf(g.label, slot * g.count - 8, 13.5, 620))) : 0;
  const foot = 12 + tall + heads;
  const plot = h - foot - 30 - (glo < 0 ? 24 : 0);
  const yOf = (x: number) => 30 + ((ghi - x) / span) * plot;
  // The line's name goes between the only two bars, if slimmer ones make that possible.
  const slim = slot - Math.max(...useReach(r, (s) => [view.line ? pillWidth(s.text(view.line.label)) : 0])) - 4;
  const bw = Math.min(104, slot * 0.6, view.line && n === 2 && slim > slot * 0.3 ? slim : Infinity);
  const top = slot > 96 ? 19 : 16;
  const fmt = fitFormat(all, view.fmt, slot, top, r.write);
  const size = clamp((slot - 6) / Math.max(...all.map((x) => textWidth(r.write(x, fmt), 1, 660))), 12, top);
  /** Where every bar and its amount are for a list of values. */
  const drawn = (values: readonly number[]) => ({
    bars: values.slice(0, n).map((x, i): Box => ({ x: slot * (i + 0.5) - bw / 2, y: yOf(Math.max(x, 0)), w: bw, h: Math.max(3, yOf(Math.min(x, 0)) - yOf(Math.max(x, 0))) })),
    amounts: values.slice(0, n).map((x, i): Box => {
      const wide = textWidth(r.write(x, fmt), size, 660);
      return { x: slot * (i + 0.5) - wide / 2, y: x < 0 ? yOf(x) + 6 : yOf(Math.max(x, 0)) - size - 8, w: wide, h: size + 3 };
    }),
  });
  const { bars, amounts } = drawn(v);
  const at = yOf(v[n]);
  /** The line's name: at an end, between two bars, or in the middle of one. Where all of that hides too much, it stands above the bars, on a stem that comes down to the line between two of them. */
  const spot = () => {
    const wide = Math.min(pillWidth(name), w);
    const keep = (x: number) => clamp(x, wide / 2, w - wide / 2);
    // Chosen for where the bars are going, so it doesn't hop about on the way.
    const [there, y] = [drawn(goal), yOf(goal[n])];
    const between = raw.slice(1).map((_, i) => slot * (i + 1));
    const beside = [w, 0, ...between, ...raw.map((_, i) => slot * (i + 0.5))]
      .flatMap((x) => [-17, 17].map((dy) => ({ ...around(keep(x), y + dy, wide, PILL), stem: 0 })));
    const free = (slot - bw) / 2;
    // Right above whatever stands there: over the middle of a gap, or up against one of the bars beside it. The stem tells it from the name of a bar.
    const above = [...between, 0, w].flatMap((x) => [0, free - 4 - wide / 2, wide / 2 + 4 - free].map((dx) => {
      const left = keep(x + dx) - wide / 2;
      const roof = Math.min(y, ...[...there.bars, ...there.amounts].filter((o) => o.x < left + wide && o.x + o.w > left).map((o) => o.y));
      return { x: left, y: roof - PILL - 7, w: wide, h: PILL, stem: clamp(x, free / 2, w - free / 2) };
    }));
    /** The more of a bar a name hides, the worse. Its end has to stay in view, and so do its sides: a name lies clearly across it or clearly inside it. */
    const hidesBar = (b: Box, bar: Box, i: number) => {
      const share = overlap(b, { ...bar, x: bar.x + 3, w: bar.w - 6 }) / (bar.w * bar.h);
      const [left, right, end] = [bar.x - b.x, b.x + b.w - bar.x - bar.w, goal[i] < 0 ? bar.y + bar.h : bar.y];
      const clear = (Math.min(left, right) > 6 || Math.max(left, right) < -3) && (b.y > end + 4 || b.y + b.h < end - 4);
      return share && share * 48 + (clear ? 0 : 24);
    };
    const near = { area: { x: 0, y: -2, w, h: h - foot + 8 }, taken: [...there.amounts, { x: 0, y: h - foot + 8, w, h: foot }] };
    const chosen = best([...beside, ...above], (b) =>
      hides(b, near) * 3 + total(there.bars.map((bar, i) => hidesBar(b, bar, i))) + (b.stem ? 10 + (y - b.y) * 0.06 : 0), 0.05);
    return { ...chosen, y: chosen.y + at - y };
  };
  const named = view.line ? spot() : null;
  return (
    <>
      <div className="sc-rule" style={box(0, yOf(0), w, 1.5)} />
      {words(view, r).map((t, i) => (
        <div key={i} className={toneClass(view.items[i].tone, raw[i])}>
          <div className="sc-block" style={box(bars[i].x, bars[i].y, bars[i].w, bars[i].h)} />
          <Label x={slot * (i + 0.5)} y={h - foot + 10} w={slot - 5} className="sc-label sc-name" style={PICTURE_WS}>
            {together(t.name)}
            {t.note ? <span>{together(t.note)}</span> : null}
          </Label>
          <Label x={slot * (i + 0.5)} y={amounts[i].y} w={slot} className="sc-value" style={{ ...PICTURE_WS, fontSize: size }}>{r.write(v[i], fmt)}</Label>
        </div>
      ))}
      {groups.map((g) => (
        <div key={g.from}>
          <div className="sc-rule" style={{ ...box(slot * g.from + 10, h - heads + 1, slot * g.count - 20, 2), borderRadius: 2 }} />
          <Label x={slot * (g.from + g.count / 2)} y={h - heads + 8} w={slot * g.count - 8} className="sc-label sc-group" style={PICTURE_WS}>{g.label}</Label>
        </div>
      ))}
      {named ? (
        <div className="t-violet">
          {pieces(0, w, at, amounts).map(([a, b]) => <div key={a} className="sc-dash" style={{ left: a, width: b - a, top: at - 1 }} />)}
          {named.stem && at - named.y > PILL + 10 ? <div className="sc-stem" style={box(named.stem - 0.75, named.y + PILL - 1, 1.5, at - named.y - PILL)} /> : null}
          <Pill {...middle(named)} w={w} tone="violet">{name}</Pill>
        </div>
      ) : null}
    </>
  );
}
