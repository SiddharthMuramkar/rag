"use client";

// Pictures with a direction: a scale with zones, and a fork in the road.

import type { GaugeView, TreeView } from "@/generated/lesson-steps";
import { fitFormat } from "@/lib/scene/text";
import { useReach } from "../domain";
import { box, clamp, Label, Pill, toneClass, total, useGlide, type ViewProps } from "../kit";
import { linesOf, textWidth } from "../measure";
import { rowsFor } from "../place";

export function GaugePic({ view, r, w, h }: ViewProps<GaugeView>) {
  const [lo, hi] = [r.num(view.lo), r.num(view.hi)];
  const value = r.num(view.value);
  const v = useGlide([value, ...view.zones.flatMap((z) => [r.num(z.lo), r.num(z.hi)])]);
  const px = (x: number) => 10 + clamp((x - lo) / (hi - lo || 1), 0, 1) * (w - 20);
  const active = view.zones.find((z) => value >= r.num(z.lo) && value <= r.num(z.hi)) ?? view.zones[value > hi ? view.zones.length - 1 : 0];
  /** A label under the scale, kept inside the picture. */
  const under = (text: string, x: number, size: number, most = Infinity) => { const wide = Math.min(most, textWidth(text, size, 660)) + 6; return { text, x: clamp(x, wide / 2, w - wide / 2), wide }; };
  // Names that would touch the one before them drop a line, and so do the marks below.
  const names = view.zones.map((z, i) => under(z.label, (px(v[1 + 2 * i]) + px(v[2 + 2 * i])) / 2, 13));
  const marks = (view.marks ?? []).map((m) => ({ at: px(r.num(m.value)), ...under(r.text(m.label), px(r.num(m.value)), 12.5, 112) }));
  const [nameRow, markRow] = [names, marks].map((list) => rowsFor(list.map((n) => [n.x - n.wide / 2, n.x + n.wide / 2])));
  const tall = 15.5 * Math.max(0, ...marks.map((m) => linesOf(m.text, 112, 12.5, 400))) + 4;
  const below = 27 + 17 * (Math.max(...nameRow) + 1);
  const y = Math.max(104, Math.min(h * 0.56, h - below - tall * (Math.max(-1, ...markRow) + 1)));
  const wide = Math.max(...useReach(r, (s) => [textWidth(s.write(s.num(view.value), view.fmt), 1, 660)]));
  return (
    <div className={toneClass(active.tone)}>
      <div className="sc-reading" style={{ top: Math.max(0, y - 122) }}>
        <span>{r.text(view.label)}</span>
        <div className="sc-value" style={{ fontSize: Math.min(42, w / wide) }}>{r.write(v[0], view.fmt)}</div>
      </div>
      {view.zones.map((z, i) => {
        const [a, b] = [px(v[1 + 2 * i]), px(v[2 + 2 * i])];
        return (
          <div key={i} className={`sc-stretch ${toneClass(z.tone)}`} data-on={z === active}>
            <i style={{ ...box(a + 1.5, y, b - a - 3, 18) }} />
            <Label x={names[i].x} y={y + 27 + 17 * nameRow[i]} w={names[i].wide + 8}>{z.label}</Label>
          </div>
        );
      })}
      <svg className="sc-svg" aria-hidden="true"><path className="sc-pointer" d={`M${px(v[0])} ${y + 1}l-10 -15a4 4 0 0 1 3.4 -6h13.2a4 4 0 0 1 3.4 6Z`} fill="var(--ink)" /></svg>
      {marks.map((m, i) => (
        <div key={i}>
          <div className="sc-rule sc-tick-mark" style={box(m.at - 1, y - 5, 2, 28)} />
          <Label x={m.x} y={y + below + tall * markRow[i]} w={m.wide} style={{ fontSize: 12.5 }}>{m.text}</Label>
        </div>
      ))}
    </div>
  );
}

export function TreePic({ view, r, w, h }: ViewProps<TreeView>) {
  const rows = view.branches.flatMap((b, bi) =>
    b.twigs?.length ? b.twigs.map((t) => ({ bi, label: t.label, chance: r.num(t.chance), value: r.num(t.value), tone: t.tone, twig: true })) : [{ bi, label: b.label, chance: b.chance ? r.num(b.chance) : 1, value: b.value ? r.num(b.value) : 0, tone: b.tone, twig: false }],
  );
  const nested = rows.some((x) => x.twig);
  const v = useGlide(rows.flatMap((x) => [x.chance, x.value]));
  const y = (i: number) => (h / rows.length) * (i + 0.5);
  const branchY = view.branches.map((_, bi) => { const own = rows.flatMap((x, i) => (x.bi === bi ? [y(i)] : [])); return total(own) / own.length; });
  const worth = view.branches.map((_, bi) => total(rows.map((x, i) => (x.bi === bi ? (x.twig ? v[2 * i] : 1) * v[2 * i + 1] : 0))));
  const root = view.branches.every((b) => b.chance != null) ? total(view.branches.map((b, bi) => r.num(b.chance!) * worth[bi])) : null;
  const rootW = clamp(w * 0.25, 88, 138);
  const branchW = nested ? 86 : 146;
  const [fmt, small] = [fitFormat([...worth, root ?? 0], view.fmt, Math.min(rootW, branchW) - 14, 17, r.write), fitFormat(rows.map((x) => x.value), view.fmt, 82, 15, r.write)];
  const [ox, oy] = [rootW + 4, h / 2];
  const midX = nested ? w * 0.5 : w - 148;
  const link = (x1: number, y1: number, x2: number, y2: number) => `M${x1} ${y1}C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}`;
  const leaf = (label: string, amount: string | null, left: number, top: number, width: number, size: number) => (
    <div className="sc-card sc-leaf" style={{ left, top, width }}>
      <b>{label}</b>
      {amount === null ? null : <div className="sc-value" style={{ fontSize: Math.min(size, (width - 14) / textWidth(amount, 1, 660)) }}>{amount}</div>}
    </div>
  );
  return (
    <>
      <svg className="sc-svg" aria-hidden="true">
        {view.branches.map((b, bi) => <path key={bi} className={`sc-line ${toneClass(b.tone)}`} d={link(ox, oy, midX, branchY[bi])} strokeWidth={b.chance ? 2 + r.num(b.chance) * 9 : 3} strokeOpacity=".5" />)}
        {rows.map((x, i) => x.twig ? <path key={i} className={`sc-line ${toneClass(x.tone)}`} d={link(midX + 86, branchY[x.bi], w - 92, y(i))} strokeWidth={2 + v[2 * i] * 8} strokeOpacity=".5" /> : null)}
      </svg>
      <div className="t-blue">{leaf(r.text(view.root), root === null ? null : r.write(root, fmt), 0, oy, rootW, 21)}</div>
      {view.branches.map((b, bi) => (
        <div key={bi} className={toneClass(b.tone)}>
          {leaf(r.text(b.label), r.write(worth[bi], fmt), midX, branchY[bi], branchW, 17)}
          {b.chance ? <Pill x={(ox + midX) / 2} y={(oy + branchY[bi]) / 2} w={w} tone={b.tone}>{r.write(r.num(b.chance), "%")}</Pill> : null}
        </div>
      ))}
      {rows.map((x, i) => x.twig ? (
        <div key={`r${i}`} className={toneClass(x.tone)}>
          {leaf(r.text(x.label), r.write(v[2 * i + 1], small), w - 92, y(i), 92, 15)}
          <Pill x={(midX + 86 + w - 92) / 2} y={(branchY[x.bi] + y(i)) / 2} w={w} tone={x.tone}>{r.write(v[2 * i], "%")}</Pill>
        </div>
      ) : null)}
    </>
  );
}
