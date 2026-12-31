"use client";

// Stacks of named blocks, exactly to scale: what something is made of, or two sides that must balance.

import type { TowersView } from "@/generated/lesson-steps";
import type { SceneReader } from "@/lib/scene/state";
import { fitFormat } from "@/lib/scene/text";
import { useDomain, useReach } from "../domain";
import { box, Label, toneClass, total, useGlide, type ViewProps } from "../kit";
import { linesOf, longestWord, textWidth } from "../measure";

/** Type sizes for a block's name and amount, side by side in a low block and one above the other in a tall one. A size of 0 leaves that word out. */
interface Words { row: boolean; name: number; amount: number }

function fitWords(name: string, amount: string, w: number, h: number): Words {
  const room = w - 14;
  const [long, wide] = [textWidth(name, 1, 570), textWidth(amount, 1, 690)];
  const beside = Math.min(12.5, (h - 3) * 0.72, (room - 6) / (long + wide * 1.08));
  if (h < 34 && beside >= 10.8) return { row: true, name: beside, amount: beside * 1.08 };
  // Blocks grow with their amount, and so do the words in them.
  const [small, big] = h < 34 ? [11, 12] : h < 46 ? [11.5, 13.5] : h < 62 ? [12.5, 15.5] : [13.5, 18];
  const alone = Math.min(big, room / wide, h < 34 ? (h - 3) * 0.72 : big);
  if (alone < 11) return { row: true, name: 0, amount: 0 };
  const over = Math.min(small, room / long);
  if (h >= 31 && over >= 11) return { row: false, name: over, amount: alone };
  const wrapped = h < 62 ? 11.5 : 13;
  return { row: false, name: h >= 48 && linesOf(name, room, wrapped, 570) === 2 ? wrapped : 0, amount: Math.min(alone, h >= 48 ? 15.5 : big) };
}

/** Lines a name in the key takes beside its little square, with the amount on a line of its own if both don't fit. A word too wide to stand beside the square drops below it. */
const keyLines = (name: string, amount: string, w: number): number =>
  textWidth(`${name} ${amount}`, 12.5, 600) <= w ? 1 : linesOf(name, w, 12.5, 400) + (longestWord(name, 12.5, 400) > w ? 1 : 0) + (amount ? 1 : 0);

export function TowersPic({ view, r, w, h }: ViewProps<TowersView>) {
  const read = (s: SceneReader) => view.towers.map((t) => t.parts.map((p) => Math.max(0, s.num(p.value))));
  const sizes = read(r);
  const totals = sizes.map(total);
  const { hi } = useDomain((s) => read(s).map(total), totals);
  const flat = useGlide([...sizes.flat(), hi]);
  const count = view.towers.length;
  const slot = w / count;
  // A balance keeps 40 pixels between its two towers for the equals sign.
  const tw = Math.min(count === 1 ? 260 : 216, view.balance ? (w - 40) / 2 : w < 420 ? slot - 12 : slot * (count === 2 ? 0.74 : 0.86));
  const side = Math.min(slot / 2, (w - 40 - tw) / 2);
  const cx = (t: number) => (view.balance ? (t ? w - side : side) : slot * (t + 0.5));
  const head = view.show_total ? 32 : 6;
  const ever = useReach(r, (s) => read(s).map(total));
  const fmt = fitFormat(ever, view.fmt, tw - 10, 18, r.write);
  const totalSize = Math.min(19, slot / Math.max(...ever.map((x) => textWidth(r.write(x, fmt), 1, 660))));
  /** Whatever can't be read inside its block goes in the key under its tower. */
  const outside = (s: SceneReader, t: number, plot: number) => view.towers[t].parts.flatMap((p, i) => {
    const [value, name] = [Math.max(0, s.num(p.value)), s.text(p.label)];
    const amount = r.write(value, fmt);
    const fit = fitWords(name, amount, tw, (value / hi) * plot);
    return value > 0 && !fit.name ? [{ name, amount: fit.amount ? "" : amount, tone: p.tone, pattern: i % 4 }] : [];
  });
  const names = 18 + 17 * Math.max(...view.towers.map((t) => linesOf(r.text(t.label), slot - 6, 14, 620)));
  /** Room the key needs at one position when it has at least `key`. With less room for the towers more of them needs the key, so ask a few times. */
  const keyOf = (s: SceneReader, key: number) => [0, 1, 2, 3].reduce((most) => Math.max(most, ...view.towers.map((_, t) => 17 * total(outside(s, t, h - head - names - most).map((x) => keyLines(x.name, x.amount, slot - 24))))), key);
  // It keeps the most room it ever needs, so nothing jumps.
  const key = keyOf(r, Math.max(...useReach(r, (s) => [keyOf(s, 0)], w, h)));
  const foot = names + key;
  const plot = h - head - foot;
  const top = flat[flat.length - 1] || 1;
  return (
    <>
      {view.towers.map((tower, t) => {
        const from = total(sizes.slice(0, t).map((s) => s.length));
        const now = flat.slice(from, from + tower.parts.length);
        const px = now.map((x) => (x / top) * plot);
        const y = h - foot - total(px);
        return (
          // Read out in this order: whose tower it is, what it comes to, then its parts.
          <div key={t}>
            <Label x={cx(t)} y={h - foot + 10} w={slot - 6} className="sc-label sc-group">{r.text(tower.label)}</Label>
            {view.show_total ? <Label x={cx(t)} y={y - 27} w={slot} className="sc-value sc-plain" style={{ fontSize: totalSize }}>{r.write(total(now), fmt)}</Label> : null}
            {tower.parts.map((p, i) => {
              if (!(px[i] > 0)) return null;
              const [name, amount] = [r.text(p.label), r.write(now[i], fmt)];
              const fit = fitWords(name, amount, tw, px[i]);
              // A sliver stays visible by using up the gap around it. Nothing else moves for it.
              const thick = Math.max(3, px[i] - 3);
              return (
                <div key={i} className={`sc-block sc-part ${toneClass(p.tone)}`} data-row={fit.row} data-pattern={i % 4} style={{ ...box(cx(t) - tw / 2, y + total(px.slice(0, i)) + (px[i] - thick) / 2, tw, thick), borderRadius: Math.min(11, thick / 2.4) }}>
                  {fit.name ? <span style={{ fontSize: fit.name }}>{name}</span> : null}
                  {fit.amount ? <b style={{ fontSize: fit.amount }}>{amount}</b> : null}
                </div>
              );
            })}
            <div className="sc-key" style={{ left: cx(t) - slot / 2 + 3, width: slot - 6, top: h - key }}>
              {outside(r, t, plot).map((x, idx) => <div key={`${x.name}-${idx}`} className={toneClass(x.tone)}><span><i data-pattern={x.pattern} />{x.name}</span> <b>{x.amount}</b></div>)}
            </div>
          </div>
        );
      })}
      {view.balance && Math.abs(totals[0] - totals[1]) <= Math.max(1e-9, totals[0] * 0.001) ? <div className="sc-equals" style={{ left: w / 2, top: h - foot - ((totals[0] / hi) * plot) / 2 }}>=</div> : null}
    </>
  );
}
