"use client";

// A crowd with some of its people, coins or shops coloured in.

import type { PeopleView } from "@/generated/lesson-steps";
import { useReach } from "../domain";
import { clamp, toneClass, useGlide, type ViewProps } from "../kit";
import { rowsOf, textWidth } from "../measure";

const PERSON = "M12 2.6a4.6 4.6 0 1 1 0 9.2 4.6 4.6 0 0 1 0-9.2ZM3.4 21.4c.3-5 3.7-7.9 8.6-7.9s8.3 2.9 8.6 7.9Z";
const SHOP = "M2.4 3h19.2v5.2a2.4 2.4 0 0 1-4.8 0 2.4 2.4 0 0 1-4.8 0 2.4 2.4 0 0 1-4.8 0 2.4 2.4 0 0 1-4.8 0ZM4 12.6h16V21.4h-3.6v-6h-4.8v6H4Zm1.9 2.8v3.2h3.6v-3.2Z";

function figureShape(icon: PeopleView["icon"], group: number) {
  const variant = group >= 0 ? group % 3 : 0;
  if (icon === "coin") {
    return (
      <>
        <circle cx="12" cy="12" r={variant === 1 ? 9.5 : 10.5} />
        {variant !== 1 ? (
          <circle
            cx="12"
            cy="12"
            r={variant === 2 ? 5.6 : 6.6}
            fill="none"
            stroke="var(--sc-bg)"
            strokeOpacity={variant === 2 ? "1" : ".55"}
            strokeWidth={variant === 2 ? "2.6" : "1.8"}
          />
        ) : null}
      </>
    );
  }
  if (icon === "dot") {
    return (
      <>
        <circle cx="12" cy="12" r={variant === 1 ? 9 : 10} />
        {variant === 2 ? <circle cx="12" cy="12" r="5" fill="none" stroke="var(--sc-bg)" strokeWidth="2.4" /> : null}
      </>
    );
  }
  return (
    <>
      <path d={icon === "shop" ? SHOP : PERSON} />
      {variant === 2 ? (
        <circle
          cx="12"
          cy={icon === "shop" ? 16.5 : 17.8}
          r="2.4"
          fill="none"
          stroke="var(--sc-bg)"
          strokeWidth="1.9"
        />
      ) : null}
    </>
  );
}

export function PeoplePic({ view, r, w, h }: ViewProps<PeopleView>) {
  const total = view.total ?? 100;
  const counts = view.groups.map((g) => clamp(Math.round(r.num(g.count)), 0, total));
  const shown = useGlide(counts);
  // The counts may wrap, so the crowd always starts below however many rows they take at any position of the controls.
  const named = useReach(r, (s) => [view.groups.map((g) => [textWidth(s.write(Math.round(s.num(g.count)), "n"), 32, 660) + 29, textWidth(s.text(g.label), 14, 400)])]);
  const rowsFor = (most: number) => Math.max(...named.map((row) => rowsOf(row.map(([count, name]) => count + Math.min(most, name)), 22, w)));
  // A long name takes a second line when that lets it share a row; with a row to itself it has all the width.
  const widest = rowsFor(148) < view.groups.length ? 148 : w - 80;
  const legend = 12 + rowsFor(widest) * 39;
  const room = h - legend - 4;
  // The biggest figures that fit. Among near ties: rows that are all full, then whatever fills the picture best.
  const columns = Array.from({ length: Math.min(total, 25) - 4 }, (_, k) => k + 5);
  const full = columns.filter((c) => total % c === 0);
  const fits = (total < 40 || full.length === 0 ? columns : full).map((cols) => {
    const rows = Math.ceil(total / cols);
    const size = Math.min(w / cols, room / rows, 64);
    // Rows and columns spread out a little.
    return { cols, rows, size, dx: Math.min(w / cols, size * 1.2), dy: Math.min(room / rows, size * 1.2) };
  });
  const most = Math.max(...fits.map((x) => x.size));
  const worth = (x: (typeof fits)[number]) => (total % x.cols === 0 ? 1e9 : 0) + x.cols * x.dx * x.rows * x.dy;
  const { cols, rows, size, dx, dy } = fits.filter((x) => x.size >= most * 0.96).sort((a, b) => worth(b) - worth(a))[0];
  const [x0, y0] = [(w - cols * dx) / 2 + (dx - size) / 2, legend + (room - rows * dy) / 2 + (dy - size) / 2];
  const edges = shown.reduce<number[]>((acc, c) => [...acc, (acc[acc.length - 1] ?? 0) + c], []);
  return (
    <>
      <div className="sc-counts">
        {view.groups.map((g, i) => (
          <div key={i} className={toneClass(g.tone)}>
            <svg className="sc-count-swatch" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
              <g className="sc-swatch-figure" data-group={String(i % 3)}>{figureShape(view.icon, i)}</g>
            </svg>
            <span className="sc-value">{r.write(Math.round(shown[i]), "n")}</span>
            <span style={{ maxWidth: widest }}>{r.text(g.label)}</span>
          </div>
        ))}
      </div>
      <svg className="sc-svg" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => {
          const group = edges.findIndex((e) => i < Math.round(e));
          return (
            <g
              key={i}
              className={`sc-figure ${group < 0 ? "t-slate" : toneClass(view.groups[group].tone)}`}
              data-group={group >= 0 ? String(group % 3) : undefined}
              transform={`translate(${x0 + (i % cols) * dx + size * 0.09} ${y0 + Math.floor(i / cols) * dy + size * 0.09}) scale(${(size * 0.82) / 24})`}
              fillOpacity={group < 0 ? 0.24 : 1}
            >
              {figureShape(view.icon, group)}
            </g>
          );
        })}
      </svg>
    </>
  );
}
