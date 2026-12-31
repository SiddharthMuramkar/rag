"use client";

// Pictures of what could happen and how often: hills, dots and the two-way map.

import { useId } from "react";
import type { DotsView, HillView, MapView } from "@/generated/lesson-steps";
import { npdf } from "@/lib/scene/functions";
import type { SceneReader } from "@/lib/scene/state";
import { useDomain, useReach } from "../domain";
import { box, clamp, Label, Pill, toneClass, total, useGlide, type ViewProps } from "../kit";
import { linesOf, textWidth } from "../measure";
import { around, best, overlap, PILL, pillWidth, placeLabels, steps, trace, type Box, type Point } from "../place";
import { Axes, footOf, frame, path, range } from "./axes";

/** Line patterns when two or more hills share one chart, so color is never the only difference. */
const HILL_STROKES = [undefined, "12 10", "15 9 1 9", "2 7"] as const;

export function HillPic({ view, r, w, h }: ViewProps<HillView>) {
  const id = useId();
  const xr = range(view.axis, r);
  const shape = (s: SceneReader) => view.hills.map((b) => [s.num(b.mean), Math.max(1e-9, s.num(b.sd))] as const);
  const hills = shape(r);
  const { hi } = useDomain((s) => shape(s).map(([, sd]) => 0.4 / sd), hills.map(([, sd]) => 0.4 / sd));
  const v = useGlide([...hills.flat(), hi]);
  const f = frame(w, h, xr, [0, (v[v.length - 1] || 1) * 1.04], 10, (view.marks ?? []).length ? 36 : 16, footOf(view.axis, w - 24));
  const xs = steps(xr[0], xr[1], 160);
  const height = (k: number, x: number) => npdf((x - v[2 * k]) / v[2 * k + 1]) / v[2 * k + 1];
  const shade = view.shade;
  const [a, b] = shade ? [clamp(r.num(shade.lo), xr[0], xr[1]), clamp(r.num(shade.hi), xr[0], xr[1])] : [0, 0];
  const inner = b > a ? steps(a, b, 60) : [];
  const marks = (view.marks ?? []).map((m) => ({ text: r.text(m.label), x: f.px(clamp(r.num(m.value), xr[0], xr[1])) }));
  // Each hill is named at its top. Two hills close together push their names apart.
  const taken: Box[] = marks.map((m) => around(m.x, 13, pillWidth(m.text), PILL));
  const tags = placeLabels(view.hills.flatMap((hill, k) => {
    const at: Point = [f.px(clamp(v[2 * k], xr[0], xr[1])), Math.max(f.y1 + 26, f.py(height(k, v[2 * k])) + 14)];
    return hill.label ? [{ label: r.text(hill.label), tone: hill.tone, at, now: at }] : [];
  }), { area: { x: 2, y: f.y1 - 4, w: w - 4, h: f.y0 - f.y1 - 26 }, taken });
  return (
    <>
      <Axes f={f} r={r} x={view.axis} w={w} h={h} />
      <svg className="sc-svg" aria-hidden="true">
        {view.hills.map((hill, k) => {
          const d = path(xs.map((x): Point => [f.px(x), f.py(height(k, x))]));
          return (
            <g key={k} className={toneClass(hill.tone)}>
              <linearGradient id={`${id}-${k}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--t)" stopOpacity=".34" /><stop offset="1" stopColor="var(--t)" stopOpacity=".04" /></linearGradient>
              <path d={`${d}L${f.x1} ${f.y0}L${f.x0} ${f.y0}Z`} fill={`url(#${id}-${k})`} />
              <path className="sc-line" d={d} strokeWidth="3.5" strokeDasharray={HILL_STROKES[k % HILL_STROKES.length]} />
            </g>
          );
        })}
        {shade && inner.length ? <path className={toneClass(shade.tone)} d={`${path(inner.map((x): Point => [f.px(x), f.py(height(0, x))]))}L${f.px(b)} ${f.y0}L${f.px(a)} ${f.y0}Z`} fill="var(--t)" fillOpacity=".72" /> : null}
        {marks.map(({ x }, k) => <line key={k} className="sc-mark" x1={x} x2={x} y1={f.y1 - 8} y2={f.y0} />)}
      </svg>
      {marks.map((m, k) => <Pill key={k} x={m.x} y={13} w={w}>{m.text}</Pill>)}
      {tags.map(({ x, y, tone, label }, k) => <Pill key={`h${k}`} x={x} y={y} w={w} tone={tone}>{label}</Pill>)}
      {shade?.label && inner.length ? <Pill x={f.px((a + b) / 2)} y={f.y0 - 16} w={w} tone={shade.tone}>{shade.label}</Pill> : null}
    </>
  );
}

export function DotsPic({ view, r, w, h }: ViewProps<DotsView>) {
  const xr = range(view.axis, r);
  // The two names on top take the lines they need, and the dots stay below them.
  const names = 17.4 * Math.max(...useReach(r, (s) => [view.low_label, view.high_label].map((t) => linesOf(s.text(t), w * 0.48 - 16, 14.5, 640)), w));
  const f = frame(w, h, xr, [0, 1], 10, names + 16, footOf(view.axis, w - 24));
  const split = r.num(view.split);
  const values = r.along(view.value, "i", Array.from({ length: view.count }, (_, i) => i + 1));
  const room = f.y0 - f.y1;
  const cut = f.px(clamp(split, f.xlo, f.xhi));
  let size = Math.min(30, Math.sqrt(((f.x1 - f.x0) * room * 0.6) / view.count));
  let place: Point[] = [];
  for (let tries = 0; tries < 30; tries += 1) {
    const stacks = new Map<number, number>();
    const order = values.map((x, i) => [x, i] as const).sort((p, q) => p[0] - q[0]);
    place = [];
    for (const [x, i] of order) {
      // Columns are measured from the dividing line, so no column ever mixes the two colours.
      const col = Math.floor((f.px(clamp(x, f.xlo, f.xhi)) - cut) / size);
      const level = stacks.get(col) ?? 0;
      stacks.set(col, level + 1);
      place[i] = [cut + (col + 0.5) * size, f.y0 - size * (level + 0.5) - 2];
    }
    if (Math.max(...stacks.values()) * size + 2 <= room) break;
    size *= 0.9;
  }
  const v = useGlide([...place.flat(), cut]);
  return (
    <>
      <Axes f={f} r={r} x={view.axis} w={w} h={h} />
      <svg className="sc-svg" aria-hidden="true">
        <line className="sc-mark" x1={v[v.length - 1]} x2={v[v.length - 1]} y1={f.y1 - 6} y2={f.y0} />
        {values.map((x, i) => {
          const low = x < split;
          const strokeW = low ? Math.min(2.2, size * 0.36) : 0;
          const rDot = low ? Math.max(1.2, size * 0.43 - strokeW / 2) : size * 0.43;
          return (
            <circle
              key={i}
              className={toneClass(low ? view.low_tone : view.high_tone)}
              data-side={low ? "low" : "high"}
              cx={v[2 * i]}
              cy={v[2 * i + 1]}
              r={rDot}
              fill={low ? "color-mix(in oklab, var(--t) 22%, transparent)" : "var(--t)"}
              stroke={low ? "var(--t)" : "none"}
              strokeWidth={strokeW}
              style={{ transition: "fill .25s, stroke .25s" }}
            />
          );
        })}
      </svg>
      <div className="sc-ends">
        <span className={toneClass(view.low_tone)}>
          <svg className="sc-end-swatch" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <circle cx="5" cy="5" r="3.6" data-side="low" fill="color-mix(in oklab, var(--t) 22%, transparent)" stroke="var(--t)" strokeWidth="2.2" />
          </svg>
          <span>{r.text(view.low_label)}</span>
        </span>
        <span className={toneClass(view.high_tone)}>
          <svg className="sc-end-swatch" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <circle cx="5" cy="5" r="4.5" data-side="high" fill="var(--t)" />
          </svg>
          <span>{r.text(view.high_label)}</span>
        </span>
      </div>
    </>
  );
}

export function MapPic({ view, r, w, h }: ViewProps<MapView>) {
  // The upright words share one line when they fit; otherwise the ends move to a line of their own.
  const twoLines = textWidth(`${view.y.label} →`, 13, 580) + textWidth(view.y.low + view.y.high, 13, 400) + 28 > h - 50;
  const [x0, x1, y1, y0] = [twoLines ? 44 : 30, w - 6, 6, h - 44];
  const goal = view.points.flatMap((p) => [x0 + clamp(r.num(p.x), 0.03, 0.97) * (x1 - x0), y0 - clamp(r.num(p.y), 0.05, 0.95) * (y0 - y1)]);
  const v = useGlide(goal);
  const dots = view.points.map((_, i) => around(goal[2 * i], goal[2 * i + 1], 22, 22));
  const [half, tall] = [(x1 - x0) / 2 - 2, (y0 - y1) / 2 - 2];
  // A square's name sits in its outer corner, or in another corner of the same square when a dot is there.
  const squares = [0, 1, 2, 3].map((q) => {
    const at = box(q % 2 ? x1 - half : x0, q > 1 ? y0 - tall : y1, half, tall);
    const text = view.corners?.[q] ?? "";
    const [wide, high] = [Math.min(half - 22, textWidth(text, 13, 600) + 1), linesOf(text, half - 20, 13, 600) * 15.6];
    const corners = [[q % 2, q > 1], [1 - (q % 2), q > 1], [q % 2, q < 2], [1 - (q % 2), q < 2]] as const;
    const name = best(corners.map(([right, low]) => ({ x: at.left + (right ? half - 11 - wide : 11), y: at.top + (low ? tall - 9 - high : 9), w: wide, h: high })), (b) => total(dots.map((d) => overlap(b, d))));
    return { at, text, name };
  });
  // Names stay a little inside the squares' outer edges and off the gap between the squares.
  const [midX, midY] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const dividers = [trace([[midX, y1], [midX, y0]]), trace([[x0, midY], [x1, midY]])];
  const near = { area: { x: x0 + 6, y: y1 + 4, w: x1 - x0 - 12, h: y0 - y1 - 8 }, lines: dividers, taken: [...dots, ...squares.filter((s) => s.text).map((s) => ({ ...s.name, y: s.name.y - 2, h: s.name.h + 4 }))] };
  const spots = [goal, v].map((list) => view.points.map((_, i): Point => [list[2 * i], list[2 * i + 1]]));
  /** The squares a dot isn't in. One on a line between them is in the square where its middle is. */
  const elsewhere = ([x, y]: Point) => squares.filter((_, q) => q !== (y > (y0 + y1) / 2 ? 2 : 0) + (x > (x0 + x1) / 2 ? 1 : 0)).map(({ at }): Box => ({ x: at.left, y: at.top, w: at.width, h: at.height }));
  const tags = placeLabels(view.points.map((p, i) => ({ label: r.text(p.label), tone: p.tone, at: spots[0][i], now: spots[1][i], elsewhere: elsewhere(spots[0][i]) })), near, 8);
  return (
    <>
      {squares.map((s, q) => (
        <div key={q}>
          <div className="sc-square" style={s.at} />
          <Label x={s.name.x + s.name.w / 2} y={s.name.y} w={s.name.w + 2} className="sc-label sc-corner" style={{ textAlign: q % 2 ? "right" : "left" }}>{s.text}</Label>
        </div>
      ))}
      <Label x={x0} y={h - 38} w={(x1 - x0) / 2} align="left">{view.x.low}</Label>
      <Label x={x1} y={h - 38} w={(x1 - x0) / 2} align="right">{view.x.high}</Label>
      <Label x={(x0 + x1) / 2} y={h - 20} w={x1 - x0} className="sc-label sc-name">{view.x.label} →</Label>
      <div className="sc-up" data-lines={twoLines ? 2 : 1} style={{ top: y0, width: y0 - y1 }}><span>{view.y.low}</span><b>{view.y.label} →</b><span>{view.y.high}</span></div>
      {tags.map(({ x, y, now, tone, label }, i) => (
        <div key={i} className={toneClass(tone)}>
          <div className="sc-block" style={{ ...box(now[0] - 9, now[1] - 9, 18, 18), borderRadius: 99 }} />
          <Pill x={x} y={y} w={w} tone={tone}>{label}</Pill>
        </div>
      ))}
    </>
  );
}
