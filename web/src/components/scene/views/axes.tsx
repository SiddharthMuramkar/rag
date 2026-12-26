"use client";

// What every picture with axes shares: where a value lands on screen, and the numbers along the edges.

import type { Axis } from "@/generated/lesson-steps";
import type { SceneReader } from "@/lib/scene/state";
import { clamp, finest, Label, ticks } from "../kit";
import { linesOf, textWidth } from "../measure";
import { pieces, type Box, type Point } from "../place";

export interface Frame {
  x0: number; x1: number; y0: number; y1: number;
  xlo: number; xhi: number; ylo: number; yhi: number;
  px: (x: number) => number;
  py: (y: number) => number;
  /** Pixels between the edge of the plot and its numbers. */
  gap: number;
}

export function frame(w: number, h: number, xr: Point, yr: Point, left: number, top = 14, bottom = 42, gap = 11): Frame {
  const [x0, x1, y0, y1] = [left, w - 14, h - bottom, top];
  const [xlo, xhi] = xr[1] > xr[0] ? xr : [xr[0], xr[0] + 1];
  const [ylo, yhi] = yr[1] > yr[0] ? yr : [yr[0], yr[0] + 1];
  return {
    x0, x1, y0, y1, xlo, xhi, ylo, yhi, gap,
    px: (x) => x0 + ((x - xlo) / (xhi - xlo)) * (x1 - x0),
    py: (y) => y0 + ((y - ylo) / (yhi - ylo)) * (y1 - y0),
  };
}

/** Round numbers get short labels on an axis: $20K rather than $20,000. */
const tickText = (v: number, { fmt = "n" }: Axis, r: SceneReader): string => r.write(v, fmt === "$big" || (fmt === "$" && Math.abs(v) >= 10000) ? "$bigs" : fmt);

export const upTicks = (lo: number, hi: number, axis: Axis, h: number) => ticks(lo, hi, h < 230 ? 3 : 4, finest(axis.fmt ?? "n"));

/** The numbers along the bottom and where they stand: all of them, or every second or third one where they would touch. */
export function acrossTicks(f: Frame, axis: Axis, w: number, r: SceneReader): Array<{ said: string; x: number }> {
  const all = ticks(f.xlo, f.xhi, w < 420 ? 4 : 5, finest(axis.fmt ?? "n")).map((t) => {
    const said = tickText(t, axis, r);
    const half = textWidth(said, 13, 400) / 2;
    // The first and the last one may stick out a little, but not as far as the edge of the card.
    return { said, half, x: clamp(f.px(t), Math.max(f.x0 + 8, half - 10), Math.min(f.x1 - 8, w + 10 - half)) };
  });
  const each = (k: number) => all.filter((_, i) => i % k === 0);
  const every = [1, 2, 3].find((k) => each(k).every((n, i, kept) => i === 0 || n.x - n.half > kept[i - 1].x + kept[i - 1].half + 2));
  return each(every ?? 4);
}

export const range = (axis: Axis, r: SceneReader): Point => [r.num(axis.lo), r.num(axis.hi)];

/** Room under a chart for its numbers and its name, which takes a second line when the chart is narrow. */
export const footOf = (axis: Axis, width: number, gap = 11): number => 31 + gap + 16 * (linesOf(axis.label, width * 0.97, 13, 400) - 1);

/** Widths of the numbers left of a chart. The chart keeps room for the widest it ever shows. */
export const tickWidths = (axis: Axis, r: SceneReader, h: number): number[] => upTicks(...range(axis, r), axis, h).map((t) => textWidth(tickText(t, axis, r), 13, 400));

/** The lines across the plot stop short of any `names` that stand in it. */
export function Axes({ f, r, x, y, w, h, names = [] }: { f: Frame; r: SceneReader; x: Axis; y?: Axis; w: number; h: number; names?: readonly Box[] }) {
  return (
    <>
      {/* A translated page leaves the numbers alone. React's types don't know that an SVG takes `translate` as well. */}
      <svg className="sc-svg" aria-hidden="true" {...{ translate: "no" }}>
        {y ? upTicks(f.ylo, f.yhi, y, h).map((t) => (
          <g key={t}>
            {pieces(f.x0, f.x1, f.py(t), names).map(([a, b]) => <line key={a} x1={a} x2={b} y1={f.py(t)} y2={f.py(t)} stroke="var(--sc-line)" />)}
            <text className="sc-tick" x={f.x0 - f.gap} y={f.py(t) + 4} textAnchor="end">{tickText(t, y, r)}</text>
          </g>
        )) : null}
        <line x1={f.x0} x2={f.x1} y1={f.y0} y2={f.y0} stroke="var(--sc-faint)" strokeOpacity=".55" strokeWidth="1.5" />
        {acrossTicks(f, x, w, r).map((n) => <text key={n.x} className="sc-tick" x={n.x} y={f.y0 + 6 + f.gap} textAnchor="middle">{n.said}</text>)}
      </svg>
      <Label x={(f.x0 + f.x1) / 2} y={f.y0 + 13 + f.gap} w={f.x1 - f.x0}>{x.label}</Label>
    </>
  );
}

export const path = (pts: readonly Point[]): string => pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
