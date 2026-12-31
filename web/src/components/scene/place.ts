// Finds clear spots for labels: near what they name, off the lines and dots, off other labels and inside the picture.

import { textWidth } from "./measure";

export interface Box { x: number; y: number; w: number; h: number }
export type Point = readonly [number, number];
/** What a label has to stay clear of. `lines` are drawn lines as points a few pixels apart, see `trace`. `faint` are soft guide lines preferred clear when room allows. `words` are transparent text boxes (e.g. zone names) that a leader line must not cross. `dots` are small scatter-point centers counted per covered dot. */
export interface Around { area: Box; lines?: ReadonlyArray<readonly Point[]>; faint?: ReadonlyArray<readonly Point[]>; taken?: readonly Box[]; words?: readonly Box[]; dots?: readonly Point[] }
/** What a label names. `elsewhere` are the parts of the picture that its dot isn't in: standing there, the label would say something wrong. */
export interface Named { label: string; at: Point; now: Point; elsewhere?: readonly Box[] }

/** Height of a pill, and its width with a little air on both sides. */
export const PILL = 26;
export const pillWidth = (text: string): number => textWidth(text, 13, 620) + 24;

export const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

export const around = (x: number, y: number, w: number, h: number): Box => ({ x: x - w / 2, y: y - h / 2, w, h });
export const clamp = (x: number, lo: number, hi: number): number => Math.min(Math.max(x, lo), hi);
export const middle = (b: Box): { x: number; y: number } => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

/** A box moved just far enough to be inside another one. */
export const keepIn = (b: Box, area: Box): Box => ({ ...b, x: clamp(b.x, area.x, area.x + area.w - b.w), y: clamp(b.y, area.y, area.y + area.h - b.h) });

/** The point of a box that is closest to another point. */
export const nearest = (b: Box, [x, y]: Point): Point => [clamp(x, b.x, b.x + b.w), clamp(y, b.y, b.y + b.h)];

/** Even steps from `from` to `to`. */
export const steps = (from: number, to: number, count: number): number[] => Array.from({ length: count + 1 }, (_, k) => from + ((to - from) * k) / count);

/** A line as points about 4 pixels apart, so that its steep stretches count as much as its flat ones. */
export function trace(line: readonly Point[]): Point[] {
  const out = line.slice(0, 1);
  line.forEach(([x, y], i) => {
    const [px, py] = out[out.length - 1];
    const parts = Math.ceil(Math.hypot(x - px, y - py) / 4);
    if (parts > 1 || i === line.length - 1) out.push(...steps(0, 1, parts || 1).slice(1).map((k): Point => [px + k * (x - px), py + k * (y - py)]));
  });
  return out;
}

/** Pixels of a line that a box would cover. */
const covered = (b: Box, line: readonly Point[]): number =>
  line.reduce((sum, [x, y], i) => {
    const [px, py] = line[Math.max(0, i - 1)];
    const [mx, my] = [(x + px) / 2, (y + py) / 2];
    return mx > b.x - 4 && mx < b.x + b.w + 4 && my > b.y - 4 && my < b.y + b.h + 4 ? sum + Math.hypot(x - px, y - py) : sum;
  }, 0);

/** How bad a spot is: leaving the picture counts most, then hiding words and dots, then hiding lines, then faint guides. */
export const hides = (b: Box, { area, lines = [], faint = [], taken = [], dots = [] }: Around): number =>
  (Math.max(0, area.x - b.x) + Math.max(0, b.x + b.w - area.x - area.w) + Math.max(0, area.y - b.y) + Math.max(0, b.y + b.h - area.y - area.h)) * 3 +
  taken.reduce((sum, t) => sum + overlap(b, t), 0) * 0.1 +
  dots.reduce((sum, [x, y]) => sum + (x > b.x - 2 && x < b.x + b.w + 2 && y > b.y - 2 && y < b.y + b.h + 2 ? 12 : 0), 0) +
  lines.reduce((sum, l) => sum + covered(b, l), 0) * 0.5 +
  faint.reduce((sum, l) => sum + covered(b, l), 0) * 0.03;

/** The best of the spots on offer. The earlier ones are nicer, so a later one has to be better by `step` for each place it is further down. */
export function best<B extends Box>(spots: readonly B[], cost: (b: B) => number, step = 0.5): B {
  const costs = spots.map((b, order) => cost(b) + order * step);
  return spots[costs.indexOf(Math.min(...costs))];
}

/** A label further than this from the middle of its dot is joined to it by a thin line. */
export const LEAD = 34;

/** The best spot for `text` beside a dot of radius `r`: above, then below, then to the sides. If each of those hides something or stands elsewhere, the nearest spot all around that does so least. */
export function placeLabel(text: string, x: number, y: number, near: Around, r = 11, elsewhere: readonly Box[] = []): Box {
  const { area, taken = [] } = near;
  const w = Math.min(pillWidth(text), area.w);
  const at = (dx: number, dy: number) => keepIn(around(x + dx, y + dy, w, PILL), area);
  /** From the dot to the closest point of a label. */
  const gap = (b: Box): Point => { const [nx, ny] = nearest(b, [x, y]); return [nx - x, ny - y]; };
  /** From the dot to where the thin leader line attaches (matching Leader's inset box). */
  const lead = (b: Box): Point => {
    const [nx, ny] = nearest({ x: b.x + 2, y: b.y + 1, w: Math.max(0, b.w - 4), h: Math.max(0, b.h - 2) }, [x, y]);
    return [nx - x, ny - y];
  };
  /** Transparent labels and taken boxes that the thin line to a label would run through. */
  const hits = (boxes: readonly Box[], [dx, dy]: Point, long: number) =>
    boxes.filter((t) => steps(14 / long, 1, 10).some((k) => overlap(t, around(x + k * dx, y + k * dy, 2, 2)) > 0)).length;
  const crossed = (b: Box) => {
    const vec = lead(b);
    const long = Math.hypot(...vec);
    return long <= LEAD ? 0 : hits(taken, vec, long) * 5 + hits(near.words ?? [], vec, long) * 40;
  };
  const lost = (b: Box) => elsewhere.reduce((sum, part) => sum + overlap(b, part), 0) / (b.w * b.h);
  const cost = (b: Box) => hides(b, near) + overlap(b, around(x, y, 2 * r, 2 * r)) + crossed(b) + lost(b) * 12;
  const [up, side, shift] = [r + 21, w / 2 + r + 11, w / 2 - r];
  const nice: readonly Point[] = [[0, -up], [0, up], [-shift, -up], [shift, -up], [-shift, up], [shift, up], [-side, -18], [side, -18], [-side, 18], [side, 18], [-side, 0], [side, 0]];
  let found = best(nice.map(([dx, dy]) => at(dx, dy)), cost);
  let least = cost(found);
  if (least < 1) return found;
  for (const dx of steps(-side - 70, side + 70, 24)) for (const dy of steps(-88, 88, 22)) {
    const b = at(dx, dy);
    const far = 0.1 * Math.hypot(...gap(b));
    // Most spots are out of the running for being too far away already.
    const worth = far < least ? far + cost(b) : Infinity;
    if (worth < least) [found, least] = [b, worth];
  }
  return found;
}

/** Moves a label along with the thing it names, while that glides to `at` and is still at `now`. */
export const follow = (b: Box, at: Point, now: Point) => middle({ ...b, x: b.x + now[0] - at[0], y: b.y + now[1] - at[1] });

/** Labels for several dots, each clear of the ones before it: the middle of every label and how wide it is. */
export const placeLabels = <D extends Named>(dots: readonly D[], near: Around & { taken: Box[] }, r?: number) =>
  dots.map((d) => {
    const spot = placeLabel(d.label, ...d.at, near, r, d.elsewhere);
    near.taken.push(spot);
    return { ...d, wide: spot.w, ...follow(spot, d.at, d.now) };
  });

/** Spots beside a straight line, `gap` pixels clear of it: above it (-1), below it (1), or left and right when it stands upright. */
export function besideLine(w: number, h: number, [x1, y1]: Point, [x2, y2]: Point, shares: readonly number[], sides: readonly number[] = [-1, 1], gap = 3): Box[] {
  const long = Math.hypot(x2 - x1, y2 - y1) || 1;
  let [nx, ny] = [(y1 - y2) / long, (x2 - x1) / long];
  if (ny < 0 || (ny === 0 && nx < 0)) [nx, ny] = [-nx, -ny];
  const off = (Math.abs(nx) * w + Math.abs(ny) * h) / 2 + gap;
  return shares.flatMap((s) => sides.map((side) => around(x1 + s * (x2 - x1) + side * nx * off, y1 + s * (y2 - y1) + side * ny * off, w, h)));
}

/** The best spot for the name of a line that runs across the picture: against its right end if that is clear, else further left, else a little away from it. */
export function placeAlong(text: string, from: Point, to: Point, near: Around): Box {
  const w = Math.min(pillWidth(text), near.area.w);
  const edge = Math.min(0.5, w / 2 / Math.max(1, Math.abs(to[0] - from[0])));
  return best([5, 11, 18, 26, 34].flatMap((gap) => besideLine(w, PILL, from, to, steps(1 - edge, edge, 24), [-1, 1], gap)), (b) => hides(b, near), 0.02);
}

/** The stretches of a flat line at height `at`, from `a` to `b`, that are left when it stops short of all the words it would cross. Or of an upright line. */
export function pieces(a: number, b: number, at: number, words: readonly Box[], upright = false): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const lying = upright ? words.map((o) => ({ x: o.y, y: o.x, w: o.h, h: o.w })) : words;
  let from = a;
  for (const o of lying.filter(({ y, h }) => at > y - 3 && at < y + h + 3).sort((p, q) => p.x - q.x)) {
    if (o.x - 5 > from) out.push([from, Math.min(o.x - 5, b)]);
    from = Math.max(from, o.x + o.w + 5);
  }
  if (b > from) out.push([from, b]);
  return out.filter(([p, q]) => q - p > 4);
}

/** Rows for names along a scale: each takes the first row where it doesn't touch a name already there. */
export function rowsFor(spans: ReadonlyArray<readonly [number, number]>): number[] {
  const rows: Array<Array<readonly [number, number]>> = [];
  return spans.map((s) => {
    let k = 0;
    while (rows[k]?.some((o) => s[0] < o[1] && o[0] < s[1])) k += 1;
    (rows[k] ??= []).push(s);
    return k;
  });
}
