"use client";

// Who gives what to whom: cards with arrows between them, each arrow long enough to see and its label beside it.

import type { FlowView } from "@/generated/lesson-steps";
import type { SceneReader } from "@/lib/scene/state";
import { useReach } from "../domain";
import { SceneIcon } from "../icons";
import { box, clamp, Pill, toneClass, type ViewProps } from "../kit";
import { linesOf, longestWord } from "../measure";
import { around, besideLine, best, hides, keepIn, middle, nearest, pillWidth, type Box, type Point } from "../place";

type Arrow = FlowView["arrows"][number];

/** Pixels of an arrow, its head not counted, that must still show for labels to sit on the arrows and not beside them. */
const SHOWN = 60;

function places(n: number, narrow: boolean, linksEnds: boolean): Point[] {
  if (n === 2) return [[0.17, 0.5], [0.83, 0.5]];
  if (n === 3) return linksEnds || narrow ? [[0.17, 0.78], [0.5, 0.17], [0.83, 0.78]] : [[0.13, 0.5], [0.5, 0.5], [0.87, 0.5]];
  if (n === 4) return [[0.17, 0.2], [0.83, 0.2], [0.17, 0.8], [0.83, 0.8]];
  return [[0.5, 0.5], [0.16, 0.18], [0.84, 0.18], [0.16, 0.82], [0.84, 0.82]];
}

/** The curve of an arrow from one card to another. `bend` lifts it off the straight line: up when positive, down when negative. */
function curveOf(from: Box, to: Box, bend: number) {
  const [a, b] = [middle(from), middle(to)];
  const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const [ux, uy] = [(b.x - a.x) / long, (b.y - a.y) / long];
  let [nx, ny] = [uy * bend, -ux * bend];
  if (ux < 0 || (ux === 0 && uy > 0)) [nx, ny] = [-nx, -ny];
  /** Where the arrow is `gap` pixels clear of a card, going away from the card's middle: forwards (1) or backwards (-1). */
  const leave = (card: Box, gap: number, way: number): Point => {
    const { x, y } = middle(card);
    let at: Point = [x, y];
    for (let far = 0; far < 600; far += 2) {
      at = [x + nx / 2 + way * ux * far, y + ny / 2 + way * uy * far];
      const edge = nearest(card, at);
      if (Math.hypot(at[0] - edge[0], at[1] - edge[1]) >= gap) break;
    }
    return at;
  };
  const [[sx, sy], [ex, ey]] = [leave(from, 7, 1), leave(to, 12, -1)];
  const [mx, my] = [(sx + ex) / 2 + nx, (sy + ey) / 2 + ny];
  const points = Array.from({ length: 33 }, (_, k): Point => { const t = k / 32; return [(1 - t) ** 2 * sx + 2 * t * (1 - t) * mx + t * t * ex, (1 - t) ** 2 * sy + 2 * t * (1 - t) * my + t * t * ey]; });
  return { d: `M${sx} ${sy}Q${mx} ${my} ${ex} ${ey}`, tip: `translate(${ex} ${ey}) rotate(${Math.atan2(ey - my, ex - mx) * (180 / Math.PI)})`, points, top: [[sx + nx / 2, sy + ny / 2], [ex + nx / 2, ey + ny / 2]] as const };
}

export function FlowPic({ view, r, w, h }: ViewProps<FlowView>) {
  const index = new Map(view.nodes.map((n, i) => [n.id, i]));
  const at = (id: string) => index.get(id) ?? 0;
  const nameOf = (id: string) => view.nodes[at(id)].label;
  const isOn = (a: Arrow, s: SceneReader) => a.on == null || s.num(a.on) !== 0;
  const seen = useReach(r, (s) => [view.arrows.filter((a) => isOn(a, s))]);
  const nw = clamp(w * 0.27, 92, 148);
  // Three in a row only when what passes between them can be read in the gaps; otherwise the middle one moves up.
  const roomy = w * 0.37 - nw > Math.max(...view.arrows.map((a) => pillWidth(r.text(a.label)))) + 34;
  const spots = places(view.nodes.length, !roomy, view.arrows.some((a) => Math.abs(at(a.start) - at(a.end)) === 2));
  // Cards standing in one row grow taller when the picture has the height, so no empty band is left above and below them.
  const grow = w >= 480 && spots.every((s) => s[1] === 0.5) ? clamp((h - 240) * 0.6, 0, 64) : 0;
  const cards = view.nodes.map((n, i): Box => {
    const tall = 64 + grow + linesOf(n.label, nw - 12, 13.5, 600) * 16 + (n.big ? 22 : 0);
    return around(clamp(spots[i][0] * w, nw / 2 + 2, w - nw / 2 - 2), clamp(spots[i][1] * h, tall / 2 + 1, h - tall / 2 - 1), nw, tall);
  });
  const wrap = Math.max(76, w - 2 * nw - 12);
  const every = view.arrows.map((a) => {
    // Arrows seen together between the same two cards part ways: the first one listed goes over the top, the next one below.
    const mates = view.arrows.filter((b) => [b.start, b.end].sort().join() === [a.start, a.end].sort().join() && (a === b || seen.some((set) => set.includes(a) && set.includes(b))));
    const lift = mates.length - 1 - 2 * mates.indexOf(a);
    const text = r.text(a.label);
    const one = pillWidth(text) - 4;
    const curve = curveOf(cards[at(a.start)], cards[at(a.end)], lift * Math.min(34, h * 0.13));
    const over = around(...curve.points[16], one, 25);
    const shown = curve.points.slice(1).reduce((sum, [x, y], k) => (x > over.x && x < over.x + one && y > over.y && y < over.y + 25 ? sum : sum + Math.hypot(x - curve.points[k][0], y - curve.points[k][1])), -14);
    // In one line if that fits between the cards. In a tight corner two short lines can find room where one long one can't.
    const folded = Math.max(longestWord(text, 13, 620) + 22, Math.min(wrap, one * 0.62));
    const sizes = [...(one > wrap ? [] : [[one, 25]]), ...[wrap, folded].filter((most) => most < one).map((most) => [most, linesOf(text, most - 21, 13, 620) * 15.6 + 9])];
    const beside = sizes.flatMap(([pw, ph]) => besideLine(pw, ph, ...curve.top, [0.5, 0.42, 0.58, 0.32, 0.68], lift > 0 ? [-1] : lift < 0 ? [1] : [-1, 1], 6));
    return { a, text, ...curve, over, shown, beside };
  });
  const onTop = every.every((x) => x.shown >= SHOWN);
  const arrows = every.filter((x) => isOn(x.a, r));
  // Labels settle in three rounds, each making way for where the others were in the round before.
  const labels: Box[] = [];
  for (let round = 0; round < 3; round += 1) arrows.forEach((x, i) => {
    // A label beside its arrow keeps off that one too.
    const near = { area: { x: 0, y: 0, w, h }, taken: [...cards, ...labels.filter((_, k) => k !== i)], lines: arrows.filter((_, k) => k !== i || !onTop).map((o) => o.points) };
    labels[i] = best((onTop ? [x.over, ...x.beside] : x.beside).map((b) => keepIn(b, near.area)), (b) => hides(b, near) * 3);
  });
  return (
    <>
      <svg className="sc-svg" aria-hidden="true">
        {arrows.map(({ a, d, tip }, i) => (
          <g key={i} className={toneClass(a.tone)}>
            <path className="sc-line" d={d} strokeOpacity=".5" strokeWidth="3" />
            <path d="M-9 -6L2 0L-9 6Z" fill="var(--t)" stroke="var(--t)" strokeWidth="2" strokeLinejoin="round" transform={tip} />
            {[0, 1].map((k) => <circle key={k} r="4.5" fill="var(--t)" style={{ offsetPath: `path("${d}")`, animation: `sc-travel 2.4s linear ${k * 1.2 + i * 0.3}s 2 both` }} />)}
          </g>
        ))}
      </svg>
      {view.nodes.map((n, i) => (
        <div key={n.id} className={`sc-card sc-node ${toneClass(n.tone)}`} style={box(cards[i].x, cards[i].y, cards[i].w, cards[i].h)}>
          <span className="sc-icon"><SceneIcon name={n.icon} size={22 + Math.round(grow / 4)} /></span>
          <b>{n.label}</b>
          {n.big ? <div className="sc-value">{r.text(n.big)}</div> : null}
        </div>
      ))}
      {arrows.map(({ a, text }, i) => <Pill key={i} {...middle(labels[i])} w={w} tone={a.tone} wrapAt={labels[i].h > 26 ? labels[i].w : undefined} heard={`, from ${nameOf(a.start)} to ${nameOf(a.end)}`}>{text}</Pill>)}
    </>
  );
}
