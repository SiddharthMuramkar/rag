"use client";

// Pictures of how one thing goes with another: curves and scatters.

import { useId, useRef, type PointerEvent } from "react";
import type { CurveView, ScatterView } from "@/generated/lesson-steps";
import type { SceneReader } from "@/lib/scene/state";
import { useReach } from "../domain";
import { box, clamp, Label, Pill, toneClass, useGlide, type ViewProps } from "../kit";
import { linesOf, longestWord, rowsOf, textWidth } from "../measure";
import { around, best, follow, hides, LEAD, middle, nearest, pieces, PILL, placeAlong, placeLabels, steps, trace, type Around, type Box, type Point } from "../place";
import { dotHeights } from "./heights";
import { acrossTicks, Axes, footOf, frame, path, range, tickWidths, upTicks, type Frame } from "./axes";

/** Points per line: close enough that a narrow peak stays round and a jump looks upright. */
const SAMPLES = 160;

/** How a line is drawn, so that nobody has to tell two of them apart by color. A swatch in the legend looks the same, see views.css. */
const STROKES = { solid: undefined, dashes: "12 10", mixed: "15 9 1 9", dots: "2 7" } as const;
type Stroke = keyof typeof STROKES;

/** Each line's own stroke. The solid one is the filled line, else yours, else the first. What a lesson draws dashed gets the dots. */
export function strokesOf(lines: CurveView["lines"]): Stroke[] {
  const rank = (k: number) => (lines[k].dashed ? 3 : lines[k].fill ? 0 : lines[k].tone === "blue" ? 1 : 2);
  const out: Stroke[] = [];
  for (const k of [...lines.keys()].sort((a, b) => rank(a) - rank(b))) {
    const wanted: Stroke[] = lines[k].dashed ? ["dots", "mixed", "dashes"] : ["solid", "dashes", "mixed", "dots"];
    out[k] = wanted.find((s) => !out.includes(s)) ?? wanted[0];
  }
  return out;
}

/** A thin line from a dot to its label, when the nearest free spot for the label was some way off. */
function Leader({ now, x, y, wide }: { now: Point; x: number; y: number; wide: number }) {
  const [x2, y2] = nearest(around(x, y, wide - 4, PILL - 2), now);
  const long = Math.hypot(x2 - now[0], y2 - now[1]);
  const start = 14 / long;
  return long > LEAD ? <line x1={now[0] + start * (x2 - now[0])} y1={now[1] + start * (y2 - now[1])} x2={x2} y2={y2} stroke="var(--t)" strokeOpacity=".6" strokeWidth="1.5" /> : null;
}

/** The shaded stretches of a curve and how much room their names take. A name a little wider than its zone may stick out. */
const layZones = (view: CurveView, r: SceneReader, f: Frame) => (view.zones ?? []).map((z) => {
  const [a, b] = [z.lo, z.hi].map((x) => f.px(clamp(r.num(x), f.xlo, f.xhi)));
  const [label, room] = [z.label ?? "", Math.max(b - a + 8, longestWord(z.label ?? "", 13, 600) + 2)];
  return { a, b, label, tone: z.tone, wide: Math.min(room, textWidth(label, 13, 600) + 2), tall: 16.1 * linesOf(label, room, 13, 600) };
}).filter((z) => z.b > z.a);

/** A zone's name stands in the middle of its zone, at the top. If it would hide something there or touch the name beside it, it moves aside, a little down, to the bottom, a little up, or anywhere clear. */
function nameZones(zones: ReturnType<typeof layZones>, f: Frame, near: Around): Box[] {
  return zones.reduce<Box[]>((names, { a, b, wide, tall }) => {
    const [x, aside, low] = [clamp((a + b) / 2, f.x0 + wide / 2, f.x1 - wide / 2), Math.max(0, (b - a - wide) / 2 - 3), f.y0 - f.y1 - tall - 12];
    const spots = [0, 4, 8, 12, 16, low, low - 4, low - 8, -4, ...steps(20, low - 12, 20)].flatMap((down) => [0, -aside, aside].map((dx) => ({ x: x + dx - wide / 2, y: f.y1 + 6 + down, w: wide, h: tall })));
    const taken = [...(near.taken ?? []), ...names.map((n) => ({ ...n, x: n.x - 5, w: n.w + 10 }))];
    return [...names, best(spots, (spot) => hides(spot, { ...near, taken }), 0.04)];
  }, []);
}

export function CurvePic({ view, r, w, h, onSet }: ViewProps<CurveView>) {
  const id = useId();
  const down = useRef(false);
  const [xr, yr] = [range(view.x, r), range(view.y, r)];
  const strokes = strokesOf(view.lines);
  const names = view.lines.map((l, k) => ({ text: r.text(l.label), line: l, stroke: strokes[k] })).filter((n) => view.lines.length > 1 || n.text.toLowerCase() !== view.y.label.toLowerCase());
  const legend = 19 * Math.min(4, rowsOf([textWidth(view.y.label, 13, 400), ...names.map((n) => 23 + textWidth(n.text, 13.5, 580))], 15, w - 4));
  // Dots need room: between the plot's edges and the numbers for themselves, and above the plot for their labels if one ever gets up there.
  const gap = view.dots?.length ? 18 : 11;
  // A dot can climb between the ends of its control, so the top of its line counts too, wherever the dot may go.
  const reach = useReach(r, (s) => (view.dots ?? []).map((d) => s.num(d.x)));
  const [from, to] = [Math.min(...reach), Math.max(...reach)];
  const rise = Math.max(0, ...useReach(r, (s) => dotHeights(view, s)), ...(view.dots ?? []).flatMap((d) => r.along(view.lines[d.line ?? 0].y, "x", [0.2, 0.35, 0.5, 0.65, 0.8].map((k) => from + k * (to - from))).map((y) => (y - yr[0]) / (yr[1] - yr[0] || 1))));
  const headroom = view.dots?.length ? clamp(34 - (1 - Math.min(1, rise)) * (h - legend - 62), 0, 26) : 0;
  const left = gap + 3 + Math.max(0, ...useReach(r, (s) => tickWidths(view.y, s, h), 0, h));
  const f = frame(w, h, xr, yr, left, 14 + legend + headroom, footOf(view.x, w - 14 - left, gap), gap);
  const n = SAMPLES + 1;
  const xs = steps(xr[0], xr[1], SAMPLES);
  const dots = (view.dots ?? []).map((d) => {
    const x = clamp(r.num(d.x), Math.min(...xr), Math.max(...xr));
    const line = view.lines[d.line ?? 0];
    return { x, y: r.num(line.y, { x }), label: r.text(d.label), tone: d.tone ?? line.tone };
  });
  const goal = [...view.lines.flatMap((l) => r.along(l.y, "x", xs)), ...dots.flatMap((d) => [d.x, d.y]), view.line ? r.num(view.line.value) : 0];
  const v = useGlide(goal);
  const cut = (y: number) => f.py(clamp(y, f.ylo, f.yhi));
  const dotAt = (list: readonly number[], k: number): Point => [f.px(list[view.lines.length * n + 2 * k]), cut(list[view.lines.length * n + 2 * k + 1])];
  const pointsOf = (list: readonly number[], k: number) => xs.map((x, i): Point => [f.px(x), cut(list[k * n + i])]);
  const drag = view.drag;
  const move = (e: PointerEvent<HTMLDivElement>, live: boolean) => {
    if (!drag || !down.current) return;
    const at = e.currentTarget.getBoundingClientRect();
    onSet(drag, f.xlo + ((((e.clientX - at.left) / at.width) * w - f.x0) / (f.x1 - f.x0)) * (f.xhi - f.xlo), live);
  };
  const [level, levelNow] = [goal, v].map((list): Point => [f.x0, cut(list[list.length - 1])]);
  const levelName = view.line ? r.text(view.line.label) : "";
  const lines = view.lines.map((_, k) => trace(pointsOf(goal, k)));
  if (view.line) lines.push(trace([level, [f.x1, level[1]]]));
  const taken = dots.map((_, k) => around(...dotAt(goal, k), 22, 22));
  const near = { area: { x: f.x0 - 5, y: legend - 6, w: w - f.x0 + 3, h: f.y0 - legend + 4 }, lines, taken };
  const zones = layZones(view, r, f);
  const named = zones.filter((z) => z.label);
  const zoneNames = nameZones(named, f, near);
  taken.push(...zoneNames);
  /** The shaded stretches a dot isn't in. One on the edge between two is in both. */
  const elsewhere = ([x]: Point) => zones.filter((z) => x < z.a - 3 || x > z.b + 3).map((z): Box => ({ x: z.a, y: 0, w: z.b - z.a, h }));
  // Dot and level names also prefer spots off the faint lines across the plot, without fleeing onto curves or dots.
  const clear = { ...near, words: zoneNames, faint: upTicks(f.ylo, f.yhi, view.y, h).map((t) => trace([[f.x0, f.py(t)], [f.x1, f.py(t)]])) };
  const tags = placeLabels(dots.map(({ label, tone }, k) => ({ label, tone, at: dotAt(goal, k), now: dotAt(v, k), elsewhere: elsewhere(dotAt(goal, k)) })), clear);
  return (
    <div
      className="sc-drag" data-drag={Boolean(drag)}
      onPointerDown={(e) => { if (drag) { down.current = true; e.currentTarget.setPointerCapture(e.pointerId); move(e, true); } }}
      onPointerMove={(e) => move(e, true)}
      onPointerUp={(e) => { move(e, false); down.current = false; }}
      onPointerCancel={() => { down.current = false; }}
    >
      {zones.map((z, i) => <div key={i} className={`sc-zone ${toneClass(z.tone)}`} style={box(z.a, f.y1, z.b - z.a, f.y0 - f.y1)} />)}
      <Axes f={f} r={r} x={view.x} y={view.y} w={w} h={h} names={zoneNames} />
      <svg className="sc-svg" aria-hidden="true">
        {view.lines.map((l, k) => {
          const d = path(pointsOf(v, k));
          return (
            <g key={k} className={toneClass(l.tone)}>
              {l.fill ? (
                <>
                  <linearGradient id={`${id}-${k}`} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0" stopColor="var(--t)" stopOpacity=".34" />
                    <stop offset="1" stopColor="var(--t)" stopOpacity=".02" />
                  </linearGradient>
                  <path d={`${d}L${f.x1} ${cut(0)}L${f.x0} ${cut(0)}Z`} fill={`url(#${id}-${k})`} />
                </>
              ) : null}
              <path className="sc-line" d={d} strokeWidth={l.dashed ? 2.5 : 3.5} strokeDasharray={STROKES[strokes[k]]} />
            </g>
          );
        })}
        {view.line ? <line className="t-violet" x1={f.x0} x2={f.x1} y1={levelNow[1]} y2={levelNow[1]} stroke="var(--t)" strokeWidth="2" strokeDasharray="6 6" /> : null}
        {tags.map((tag, k) => {
          const [x, y] = tag.now;
          return (
            <g key={k} className={toneClass(tag.tone)}>
              {pieces(y, f.y0, x, zoneNames, true).map(([a, b]) => <line key={a} x1={x} x2={x} y1={a} y2={b} stroke="var(--t)" strokeOpacity=".45" strokeWidth="1.5" strokeDasharray="3 5" />)}
              <Leader {...tag} />
              <circle cx={x} cy={y} r="15" fill="var(--t)" fillOpacity=".2" />
              <circle cx={x} cy={y} r="8.5" fill="var(--t)" stroke="var(--sc-card)" strokeWidth="3" />
            </g>
          );
        })}
      </svg>
      {named.map((z, i) => <Label key={i} x={middle(zoneNames[i]).x} y={zoneNames[i].y} w={z.wide + 4} className={`sc-label sc-zone-name ${toneClass(z.tone)}`}>{z.label}</Label>)}
      {view.line ? <Pill {...follow(placeAlong(levelName, level, [f.x1, level[1]], clear), level, levelNow)} w={w} tone="violet">{levelName}</Pill> : null}
      {tags.map(({ x, y, tone, label }, k) => <Pill key={k} x={x} y={y} w={w} tone={tone}>{label}</Pill>)}
      <div className="sc-legend-row">
        <span>{view.y.label}</span>
        {names.map(({ text, line, stroke }, k) => <span key={k} className={toneClass(line.tone)} data-stroke={stroke}><i />{text}</span>)}
      </div>
    </div>
  );
}

export function ScatterPic({ view, r, w, h }: ViewProps<ScatterView>) {
  const clip = useId();
  const left = 18 + Math.max(0, ...useReach(r, (s) => tickWidths(view.y, s, h), 0, h));
  const f = frame(w, h, range(view.x, r), range(view.y, r), left, 18 + 16 * linesOf(view.y.label, w - 4, 13, 400), footOf(view.x, w - 14 - left, 15), 15);
  const spots = (view.spots ?? []).map((s) => ({ x: r.num(s.x), y: r.num(s.y), label: s.label ? r.text(s.label) : null, tone: s.tone }));
  const each = Array.from({ length: view.cloud?.count ?? 0 }, (_, i) => i + 1);
  const [cx, cy] = view.cloud ? [r.along(view.cloud.x, "i", each), r.along(view.cloud.y, "i", each)] : [[], []];
  const cloud = each.map((_, i) => ({ x: cx[i], y: cy[i], label: null, tone: "slate" as const }));
  const all = [...cloud, ...spots];
  const goal = [...all.flatMap((p) => [p.x, p.y]), ...(view.fit ? [r.num(view.fit.slope), r.num(view.fit.base)] : [0, 0])];
  const v = useGlide(goal);
  const pointAt = (list: readonly number[], i: number): Point => [f.px(list[2 * i]), f.py(list[2 * i + 1])];
  const inside = (i: number) => v[2 * i] >= f.xlo && v[2 * i] <= f.xhi && v[2 * i + 1] >= f.ylo && v[2 * i + 1] <= f.yhi;
  const small = all.length > 60 ? 4.5 : 6;
  /** Points along the straight line, only where it is inside the plot. */
  const along = (list: readonly number[]) => {
    const [slope, base] = list.slice(-2);
    return steps(f.xlo, f.xhi, 80).map((x): Point => [f.px(x), f.py(base + slope * x)]).filter(([, y]) => y >= f.y1 - 1 && y <= f.y0 + 1);
  };
  const [aim, line] = view.fit ? [trace(along(goal)), along(v)] : [[], []];
  const taken: Box[] = all.map((p, i) => around(...pointAt(goal, i), p.label ? 20 : small * 2, p.label ? 20 : small * 2));
  const smallDots = all.flatMap((p, i) => (p.label ? [] : [pointAt(goal, i)]));
  // An axis without numbers leaves room for a label right under a low dot.
  const misses = view.fit?.misses ? all.map((_, i) => { const [x, y] = pointAt(goal, i); return trace([[x, y], [x, f.py(goal[goal.length - 1] + goal[goal.length - 2] * goal[2 * i])]]); }) : [];
  const near = { area: { x: f.x0 - 5, y: f.y1 - 14, w: w - f.x0 + 3, h: f.y0 - f.y1 + (acrossTicks(f, view.x, w, r).length ? 12 : 42) }, lines: [aim, ...misses], taken, dots: smallDots };
  const clear = { ...near, faint: upTicks(f.ylo, f.yhi, view.y, h).map((t) => trace([[f.x0, f.py(t)], [f.x1, f.py(t)]])) };
  const tags = placeLabels(all.flatMap((p, i) => (p.label && inside(i) ? [{ label: p.label, tone: p.tone, at: pointAt(goal, i), now: pointAt(v, i) }] : [])), clear);
  const onFit = (x: number) => f.py(v[v.length - 1] + v[v.length - 2] * x);
  const dot = (p: (typeof all)[number], i: number) => inside(i) ? <circle key={i} className={toneClass(p.tone)} cx={f.px(v[2 * i])} cy={f.py(v[2 * i + 1])} r={p.label ? 8 : small} fill="var(--t)" fillOpacity={p.label ? 1 : 0.72} stroke="var(--sc-bg)" strokeWidth="1.5" /> : null;
  const fitName = view.fit?.label && aim.length > 1 && line.length > 1 ? r.text(view.fit.label) : null;
  return (
    <>
      <Axes f={f} r={r} x={view.x} y={view.y} w={w} h={h} />
      <Label x={4} y={-4} w={w - 4} align="left">{view.y.label}</Label>
      <svg className="sc-svg" aria-hidden="true">
        <clipPath id={clip}><rect x={f.x0} y={f.y1} width={f.x1 - f.x0} height={f.y0 - f.y1} /></clipPath>
        {view.fit?.misses ? all.map((_, i) => { const [x, y] = pointAt(v, i); return <line key={`m${i}`} clipPath={`url(#${clip})`} className="t-red" x1={x} x2={x} y1={y} y2={onFit(v[2 * i])} stroke="var(--t)" strokeOpacity=".6" strokeWidth="2" />; }) : null}
        {all.map((p, i) => p.label ? null : dot(p, i))}
        {view.fit ? <line clipPath={`url(#${clip})`} className="sc-line t-blue" x1={f.x0} x2={f.x1} y1={onFit(f.xlo)} y2={onFit(f.xhi)} strokeWidth="3.5" /> : null}
        {tags.map((tag, i) => <g key={i} className={toneClass(tag.tone)}><Leader {...tag} /></g>)}
        {all.map((p, i) => p.label ? dot(p, i) : null)}
      </svg>
      {tags.map(({ x, y, tone, label }, i) => <Pill key={i} x={x} y={y} w={w} tone={tone}>{label}</Pill>)}
      {fitName ? <Pill {...follow(placeAlong(fitName, aim[0], aim[aim.length - 1], clear), aim[0], line[0])} w={w} tone="blue">{fitName}</Pill> : null}
    </>
  );
}
