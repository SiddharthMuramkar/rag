"use client";

// A share's worth when two guesses are off at the same time.

import { useId, useMemo, useState } from "react";
import { TWO_AT_ONCE as T } from "@/copy/workbook";
import { cn } from "@/lib/cn";
import { computeSensitivityGrid, type SensitivityPair } from "@/lib/finance/fcffValuator";
import type { Worked } from "./pictures";
import { likeEachOther, share } from "./writing";

const PAIRS = Object.keys(T.pairs) as SensitivityPair[];
const MIDDLE = 2;

type DivergingTone = { tone: "up" | "down" | "base"; strength: number };

/**
 * Where a cell sits against the middle (base) case: emerald above it, coral below it,
 * with strength from 0 at the base to 1 at the grid's extreme on that side.
 */
function divergingTone(value: number, base: number, min: number, max: number): DivergingTone {
  if (value > base && max > base) {
    return { tone: "up", strength: Math.min(1, (value - base) / (max - base)) };
  }
  if (value < base && min < base) {
    return { tone: "down", strength: Math.min(1, (base - value) / (base - min)) };
  }
  return { tone: "base", strength: 0 };
}

/**
 * Cell tint: semantic finance color mixed into paper, capped at 42% so --ink holds >= 6:1 contrast
 * in both light and dark themes.
 */
function heatColor({ tone, strength }: DivergingTone): string {
  if (tone === "base" || strength <= 0) return "var(--glass-tile-active-bg)";
  const color = tone === "up" ? "var(--fin-cash)" : "var(--fin-risk)";
  const pct = Math.round(10 + strength * 32);
  return `color-mix(in srgb, ${color} ${pct}%, var(--paper))`;
}

function signedDelta(ratio: number): string {
  return `${ratio >= 0 ? "+" : "−"}${share(Math.abs(ratio))}`;
}

export function TwoAtOnce({ company, output, writing }: Worked) {
  const id = useId();
  const [pair, setPair] = useState<SensitivityPair>("wacc_margin");
  const [selected, setSelected] = useState<{ row: number; col: number }>({
    row: MIDDLE,
    col: MIDDLE,
  });

  const { rowValues, colValues, cells } = useMemo(
    () => computeSensitivityGrid(company, output, pair),
    [company, output, pair],
  );

  const baseVal = cells[MIDDLE][MIDDLE] ?? 0;
  const write = likeEachOther(baseVal);
  const worths = cells.flat().filter((w): w is number => w !== null);
  const least = worths.length > 0 ? Math.min(...worths) : 0;
  const most = worths.length > 0 ? Math.max(...worths) : 0;

  const pickedVal = cells[selected.row]?.[selected.col] ?? null;
  const deltaVsBase =
    pickedVal !== null && Math.abs(baseVal) > 1e-6
      ? (pickedVal - baseVal) / Math.abs(baseVal)
      : null;

  const currency = writing.named ?? "$";
  const withCurrency = (worth: number): string => {
    const gap = currency.length > 1 ? " " : "";
    return `${worth < 0 ? "−" : ""}${currency}${gap}${write(Math.abs(worth))}`;
  };

  return (
    <section aria-labelledby={id} className="lg-glass-card p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id={id}
            className="font-display !text-lg !font-semibold !leading-snug !tracking-[-0.02em] text-[var(--ink)] sm:!text-xl"
          >
            {T.title}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-[var(--ink-3)]">{T.text(currency)}</p>
        </div>

        <fieldset className="lg-glass-segment inline-flex min-w-0 max-w-full flex-wrap items-center gap-1 rounded-2xl p-1 sm:rounded-full">
          <legend className="sr-only">{T.pick}</legend>
          {PAIRS.map((p) => (
            <label
              key={p}
              className={cn(
                "inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full px-3.5 py-2 text-xs font-medium transition-all select-none sm:px-4 sm:text-[13px]",
                "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--blue)]",
                pair === p
                  ? "lg-glass-segment-active font-semibold text-[var(--ink)]"
                  : "text-[var(--ink-3)] hover:text-[var(--ink)]",
              )}
            >
              <input
                type="radio"
                name="two"
                className="sr-only"
                checked={pair === p}
                onChange={() => {
                  setPair(p);
                  setSelected({ row: MIDDLE, col: MIDDLE });
                }}
              />
              {T.pairs[p]}
            </label>
          ))}
        </fieldset>
      </div>

      <div
        className="overflow-x-auto pb-1"
        role="group"
        aria-label={`${T.rows[pair]}, ${T.columns}`}
        tabIndex={0}
      >
        <table className="w-full min-w-[440px] max-w-[720px] border-separate border-spacing-1.5 font-mono text-xs tabular-nums">
          <caption className="sr-only">{`${T.rows[pair]}, ${T.columns}`}</caption>
          <thead>
            <tr>
              <td className="p-0" />
              <th
                scope="colgroup"
                colSpan={colValues.length}
                className="pb-1 text-center font-sans text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-3)]"
              >
                {T.columns}
              </th>
            </tr>
            <tr>
              <th
                scope="col"
                className="px-2 py-1.5 text-left font-sans text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-3)]"
              >
                {T.rows[pair]}
              </th>
              {colValues.map((v, n) => (
                <th
                  key={n}
                  scope="col"
                  data-middle={n === MIDDLE}
                  className={cn(
                    "px-2 py-1.5 text-center text-xs tabular-nums",
                    n === MIDDLE ? "font-semibold text-[var(--ink)]" : "font-medium text-[var(--ink-3)]",
                  )}
                >
                  {share(v)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cells.map((row, r) => (
              <tr key={r}>
                <th
                  scope="row"
                  data-middle={r === MIDDLE}
                  className={cn(
                    "whitespace-nowrap px-2 py-1.5 text-left text-xs tabular-nums",
                    r === MIDDLE ? "font-semibold text-[var(--ink)]" : "font-medium text-[var(--ink-3)]",
                  )}
                >
                  {share(rowValues[r])}
                </th>
                {row.map((worth, c) => {
                  const isBase = r === MIDDLE && c === MIDDLE;
                  const isPicked = r === selected.row && c === selected.col;
                  const tone = worth !== null ? divergingTone(worth, baseVal, least, most) : null;
                  const labelValue = worth === null ? T.none : withCurrency(worth);
                  const ariaLabel = `${labelValue}, ${T.rows[pair]} ${share(rowValues[r])}, ${T.columns} ${share(colValues[c])}`;

                  return (
                    <td key={c} data-middle={isBase} className="p-0">
                      <button
                        type="button"
                        aria-pressed={isPicked}
                        aria-label={ariaLabel}
                        onClick={() => setSelected({ row: r, col: c })}
                        style={{
                          backgroundColor: tone === null ? "var(--fill-soft)" : heatColor(tone),
                        }}
                        className={cn(
                          "flex min-h-[46px] min-w-[54px] w-full cursor-pointer items-center justify-center rounded-xl border border-[var(--glass-border)] px-2 py-2 text-center font-medium tabular-nums transition-transform duration-150 hover:scale-[1.02] active:scale-[0.98]",
                          worth === null
                            ? "text-[11px] leading-tight text-[var(--ink-3)]"
                            : "text-[13px] text-[var(--ink)]",
                          isBase && "ring-ink/55 font-semibold ring-1 ring-inset",
                          isPicked && "shadow-sm ring-2 ring-inset ring-[var(--blue)]",
                        )}
                      >
                        {worth === null ? T.none : write(worth)}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Selected scenario readout */}
      <div
        aria-live="polite"
        className="lg-glass-tile mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-2.5 text-xs"
      >
        <span className="text-[var(--ink-2)]">
          {T.rows[pair]}{" "}
          <strong className="font-mono font-semibold tabular-nums text-[var(--ink)]">
            {share(rowValues[selected.row])}
          </strong>
          {" · "}
          {T.columns}{" "}
          <strong className="font-mono font-semibold tabular-nums text-[var(--ink)]">
            {share(colValues[selected.col])}
          </strong>
        </span>
        <span className="font-mono text-sm font-semibold tabular-nums text-[var(--ink)]">
          {pickedVal === null ? T.none : withCurrency(pickedVal)}
          {deltaVsBase !== null && !(selected.row === MIDDLE && selected.col === MIDDLE) ? (
            <span
              className={cn(
                "ml-2 text-xs font-medium",
                deltaVsBase >= 0 ? "text-[var(--fin-cash-ink)]" : "text-[var(--fin-risk-ink)]",
              )}
            >
              ({signedDelta(deltaVsBase)})
            </span>
          ) : null}
        </span>
      </div>
    </section>
  );
}
