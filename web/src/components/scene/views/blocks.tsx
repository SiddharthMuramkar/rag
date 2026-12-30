"use client";

// Money on the move: a bridge from one amount to another, and a line of amounts over time.

import type { BridgeView, TimelineView } from "@/generated/lesson-steps";
import { finite } from "@/lib/scene/expr";
import type { SceneReader } from "@/lib/scene/state";
import { fitFormat } from "@/lib/scene/text";
import { useDomain, useReach } from "../domain";
import { box, clamp, Label, toneClass, total, useGlide, type ViewProps } from "../kit";
import { textWidth } from "../measure";

/** Room for the amounts beside lying bars. More only where an amount is wider than "−$428,000". */
const SIDE = 86;

export function BridgePic({ view, r, w, h }: ViewProps<BridgeView>) {
  const levelsOf = (s: SceneReader) => view.moves.reduce<number[]>((acc, m) => [...acc, acc[acc.length - 1] + s.num(m.value)], [s.num(view.start.value)]);
  const levels = levelsOf(r);
  const moves = view.moves.map((m) => r.num(m.value));
  const n = moves.length + 2;
  const { lo, hi } = useDomain(levelsOf, levels);
  // When every level sits high above zero the walk would be hard to see, so the baseline is raised above zero (.sc-fade keeps flat solid bars).
  // Without any walk at all there is still a strip to show, or everything would collapse onto one line.
  const floor = Math.min(...levels, lo < 0 ? lo : Infinity);
  const base = floor > hi * 0.55 ? floor - Math.max(hi - floor, hi * 0.08) * 0.7 : Math.min(0, lo);
  const cut = base > 0;
  const v = useGlide([...levels, base, hi]);
  const [gb, gh] = [v[levels.length], v[levels.length + 1]];
  const slot = w / n;
  const signed = (fmt: string) => (fmt.startsWith("+") ? fmt : `+${fmt}`);
  /** Every amount in the picture: where it starts, the moves, and where it ends. */
  const amountsOf = (at: readonly number[], fmt: string) => [r.write(at[0], fmt), ...at.slice(1).map((x, i) => r.write(x - at[i], signed(fmt))), r.write(at[n - 2], fmt)];
  // The widest of them at any position of the controls, so the bars keep their places while the learner drags.
  const ever = useReach(r, (s) => [levelsOf(s)]);
  const widest = (fmt: string) => Math.max(...ever.flatMap((at) => amountsOf(at, fmt)).map((said) => textWidth(said, 1, 660)));
  const standing = fitFormat([...levels, ...moves], view.fmt, slot + 6, 18, r.write);
  const lying = slot < 82 || widest(standing) * 13 > slot + 6;
  const fmt = lying ? fitFormat([...levels, ...moves], view.fmt, SIDE - 8, 14.5, r.write) : standing;
  const plus = signed(fmt);
  // The first and last bars stand on zero, unless zero is too far down to be in the picture.
  const ground = Math.max(gb, 0);
  const nothing = r.write(0, plus);
  const cols = [
    { label: r.text(view.start.label), from: ground, to: v[0], tone: "t-blue", said: r.write(v[0], fmt), whole: true },
    // A move of nothing has no color of its own: it is neither a gain nor a loss.
    ...view.moves.map((m, i) => ({ label: r.text(m.label), from: v[i], to: v[i + 1], tone: r.write(moves[i], plus) === nothing ? "t-slate" : toneClass(m.tone ?? "auto", moves[i]), said: r.write(v[i + 1] - v[i], plus), whole: false })),
    { label: r.text(view.end_label), from: ground, to: v[n - 2], tone: levels[n - 2] < 0 ? "t-red" : "t-blue", said: r.write(v[n - 2], fmt), whole: true },
  ];
  const span = gh - gb || 1;
  if (lying) {
    const row = h / n;
    const side = Math.max(SIDE, widest(fmt) * 14.5 + 5);
    // Names take 37% of the width and amounts keep their room. The bars share what is left, in CSS, so they fit any phone before anything is measured.
    const at = (x: number) => (x - gb) / span;
    const left = (x: number) => `calc(${37 + at(x) * 63}% - ${at(x) * side}px)`;
    const zero = gb < 0 ? <div key="zero" className="sc-rule" style={{ left: left(0), top: 0, width: 1.5, height: h }} /> : null;
    return [zero, ...cols.map((c, i) => {
      const [a, z] = [Math.min(c.from, c.to), Math.max(c.from, c.to)];
      const long = at(z) - at(a);
      return (
        <div key={i} className={c.tone}>
          <div className="sc-side sc-first" data-whole={c.whole} style={box(0, row * i, w * 0.37 - 8, row)}>{c.label}</div>
          <div className={`sc-block ${c.whole && cut ? "sc-fade" : ""}`} style={{ left: left(a), width: `max(3px, ${long * 63}% - ${long * side}px)`, top: row * (i + 0.16), height: row * 0.68, borderRadius: 7 }} />
          <div className="sc-value" style={{ right: 0, top: row * (i + 0.5) - 8, fontSize: 14.5 }}>{c.said}</div>
        </div>
      );
    })];
  }
  const bw = Math.min(108, slot * 0.76);
  const plot = h - 46 - 30 - (gb < 0 ? 22 : 0);
  const yOf = (x: number) => 30 + ((gh - x) / span) * plot;
  // Amounts take smaller type rather than touch one beside them at the same height, or run far out of their column.
  const wide = amountsOf(levels, fmt).map((said, i) => textWidth(said, cols[i].whole ? 18 : 16, 660));
  const heads = [levels[0], ...moves.map((_, i) => Math.max(levels[i], levels[i + 1])), levels[n - 2]].map((x) => (x / (hi - base || 1)) * plot);
  const squeeze = Math.max(1, ...wide.map((x) => x / (slot + 15)), ...wide.slice(1).map((x, i) => (Math.abs(heads[i] - heads[i + 1]) < 20 ? (wide[i] + x) / 2 / (slot - 4) : 0)));
  return (
    <>
      {gb < 0 ? <div className="sc-rule" style={box(0, yOf(0), w, 1.5)} /> : null}
      {cols.map((c, i) => {
        const cx = slot * (i + 0.5);
        const [a, z] = [yOf(Math.max(c.from, c.to)), yOf(Math.min(c.from, c.to))];
        const inside = !c.whole && z - a > 34 && textWidth(c.said, 16, 660) < bw - 8;
        return (
          <div key={i} className={c.tone}>
            <div className={`sc-block ${c.whole && cut ? "sc-fade" : ""}`} style={box(cx - bw / 2, a, bw, Math.max(3, z - a))} />
            {i < n - 1 ? <div className="sc-dash sc-thin" style={{ left: cx + bw / 2, width: slot - bw, top: yOf(c.to) - 1 }} /> : null}
            <Label x={cx} y={h - 36} w={slot - 4} className={`sc-label ${c.whole ? "sc-group" : "sc-name"}`} style={{ fontSize: 13 }}>{c.label}</Label>
            <Label x={cx} y={inside ? (a + z) / 2 - 9 : c.whole && c.to < 0 ? z + 5 : a - 23} w={slot + 14} className={`sc-value ${inside ? "sc-inside" : ""}`} style={{ fontSize: (c.whole ? 18 : 16) / squeeze }}>{c.said}</Label>
          </div>
        );
      })}
    </>
  );
}

export function TimelinePic({ view, r, w, h }: ViewProps<TimelineView>) {
  const first = view.first ?? 1;
  const discount = (x: number, rRate: number, k: number): number =>
    1 + rRate <= 0 ? 0 : finite(x / (1 + rRate) ** k);
  const list = (s: SceneReader) => {
    const n = clamp(Math.round(s.num(view.count)), first, 60);
    return s.along(view.value, "i", Array.from({ length: n - first + 1 }, (_, k) => k + first));
  };
  const pair = (s: SceneReader) => {
    const f = list(s);
    const rt = view.rate ? s.num(view.rate) : null;
    const td = f.map((x, k) => (rt === null ? x : discount(x, rt, k + first)));
    return { full: f, rate: rt, today: td };
  };
  const { full, rate, today } = pair(r);
  const { lo, hi } = useDomain((s) => { const p = pair(s); return [...p.full, ...p.today]; }, [...full, ...today]);
  const v = useGlide([...full, ...today, lo, hi, total(today)]);
  const n = full.length;
  const [glo, ghi, sum] = v.slice(2 * n);
  const head = view.total_label ? 76 : 26;
  const plot = h - head - (glo < 0 ? 50 : 30);
  const yOf = (x: number) => head + ((ghi - x) / (ghi - glo || 1)) * plot;
  const slot = w / n;
  const bw = Math.min(64, slot * 0.7);
  const every = Math.max(1, Math.ceil(n / Math.max(3, Math.floor(w / 58))));
  const spanValues = [...full, ...today, lo, hi];
  const fmt = fitFormat(spanValues, view.fmt, slot + 8, 14.5, r.write);
  // Two or three bars all get their amounts, in smaller type if need be.
  const size = n > 3 ? 14.5 : clamp((slot - 5) / Math.max(...spanValues.map((x) => textWidth(r.write(x, fmt), 1, 660))), 11.5, 14.5);
  const unit = r.text(view.unit);
  const named = (k: number) => (k + first === 0 ? "Today" : k === 0 || n <= 6 ? `${unit} ${k + first}` : String(k + first));
  // Every bar gets its amount when there is room. Otherwise the tallest gets one first, then the last and the first if theirs still fit.
  const wide = (k: number) => textWidth(r.write(today[k], fmt), size, 660) + 8;
  const tallest = today.reduce((best, x, k) => (Math.abs(x) > Math.abs(today[best]) ? k : best), 0);
  const all = today.every((_, k) => wide(k) - 4 <= slot);
  const said = all ? full.map((_, k) => k) : [tallest, n - 1, 0].reduce<number[]>((kept, k) => (kept.every((o) => o !== k && Math.abs(middle(o) - middle(k)) > (wide(o) + wide(k)) / 2) ? [...kept, k] : kept), []);
  /** Middle of an amount, kept inside the picture. */
  function middle(k: number) { return clamp(slot * (k + 0.5), wide(k) / 2 - 4, w - wide(k) / 2 + 4); }
  /** Where an amount goes to clear these bars: over the tallest of them, or under the deepest. */
  const clear = (k: number, bars: readonly number[]) => {
    const ends = (j: number) => (rate === null ? [yOf(v[n + j]), yOf(0)] : [yOf(v[j]), yOf(v[n + j]), yOf(0)]);
    return v[n + k] < 0 ? Math.max(...bars.flatMap(ends)) + 4 : Math.min(...bars.flatMap(ends)) - 21;
  };
  // An amount wider than its bar must also clear the bars beside it. One pushed far from its own bar by them would seem to be theirs, so it is left out.
  const amounts = said.flatMap((k) => {
    const y = clear(k, full.map((_, j) => j).filter((j) => j === k || Math.abs(slot * (j + 0.5) - middle(k)) < (wide(k) + bw) / 2));
    return k === tallest || Math.abs(y - clear(k, [k])) < 26 ? [{ k, y }] : [];
  });
  return (
    <>
      {view.total_label ? (
        <div className={`sc-total ${sum < 0 ? "t-red" : "t-blue"}`}>
          {r.text(view.total_label)}
          <div className="sc-value">{r.write(sum, view.fmt)}</div>
        </div>
      ) : null}
      <div className="sc-rule" style={box(0, yOf(0), w, 1.5)} />
      {full.map((_, k) => {
        const cx = slot * (k + 0.5);
        const amount = amounts.find((a) => a.k === k);
        const seg = (x: number) => ({ ...box(cx - bw / 2, yOf(Math.max(x, 0)), bw, Math.max(2, Math.abs(yOf(0) - yOf(x)))), borderRadius: Math.min(10, bw / 3.2) });
        return (
          <div key={k} className={toneClass(view.tone ?? "auto", full[k])}>
            {rate !== null ? <div className="sc-ghost" style={seg(v[k])} /> : null}
            <div className="sc-block" style={seg(v[n + k])} />
            {k % every === 0 ? <Label x={clamp(cx, textWidth(named(k), 13, 400) / 2 - 6, w - textWidth(named(k), 13, 400) / 2 + 6)} y={h - 20} w={84}>{named(k)}</Label> : amount ? <span className="sr-only">{named(k)}</span> : null}
            {amount ? <Label x={middle(k)} y={amount.y} w={Math.max(slot + 12, wide(k))} className="sc-value" style={{ fontSize: size }}>{r.write(v[n + k], fmt)}</Label> : null}
          </div>
        );
      })}
    </>
  );
}
