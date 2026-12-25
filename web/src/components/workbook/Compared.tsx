"use client";

// Four of the guesses next to real companies in the same industry, and four things worth checking.

import { useId } from "react";
import { decimal } from "@/components/value/money";
import { COMPARED as C } from "@/copy/workbook";
import { cn } from "@/lib/cn";
import type { QuartileComparison } from "@/lib/finance/fcffValuator";
import type { Worked } from "./pictures";
import { share } from "./writing";

const write = (id: QuartileComparison["id"]): ((n: number) => string) =>
  id === "salesToCapital" ? decimal : share;

const placed = {
  below_q1: C.below,
  q1_to_median: C.inside,
  median_to_q3: C.inside,
  above_q3: C.above,
} as const;

const isOutside = (band: QuartileComparison["band"]): boolean =>
  band === "below_q1" || band === "above_q3";

/** Where a value sits on a strip extending three-quarters of an interquartile range past Q1 and Q3. */
function markerPercent(value: number, q1: number, q3: number): number {
  const iqr = Math.max(0.001, q3 - q1);
  const low = q1 - iqr * 0.75;
  const high = q3 + iqr * 0.75;
  const ratio = (value - low) / (high - low);
  return Math.max(4, Math.min(96, ratio * 100));
}

export function Compared({ output }: Worked) {
  const id = useId();
  const { diagnostics: d, industry } = output;
  const checks = [
    { ...C.back, said: share(d.reinvestmentDragPct), tone: "neutral" as const },
    {
      ...C.earns,
      said: d.marginalRoic1To10 === null ? C.none : share(d.marginalRoic1To10),
      tone:
        d.marginalRoic1To10 === null
          ? ("muted" as const)
          : d.marginalRoic1To10 >= 0
            ? ("cash" as const)
            : ("risk" as const),
    },
    { ...C.earnsNow, said: share(output.baseRoic), tone: "neutral" as const },
    { ...C.wanted, said: share(d.compoundedWacc10Yr), tone: "neutral" as const },
  ];

  return (
    <section aria-labelledby={id} className="lg-glass-card p-5 sm:p-6">
      <div className="mb-5">
        <h2
          id={id}
          className="font-display !text-lg !font-semibold !leading-snug !tracking-[-0.02em] text-[var(--ink)] sm:!text-xl"
        >
          {C.title}
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-[var(--ink-3)]">
          {C.text(industry.global.firms.toLocaleString("en-US"), industry.name)}
        </p>
      </div>

      {/* Global Quartile Strips (Q1 – Median – Q3) */}
      <ul className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        {d.comparisons.map((c) => {
          const fmt = write(c.id);
          const [q1, median, q3] = c.quartiles;
          const pos = markerPercent(c.companyValue, q1, q3);
          const q1Pos = markerPercent(q1, q1, q3);
          const medPos = markerPercent(median, q1, q3);
          const q3Pos = markerPercent(q3, q1, q3);
          const outside = isOutside(c.band);

          return (
            <li
              key={c.id}
              className="lg-glass-tile flex flex-col justify-between gap-3 rounded-2xl p-4"
            >
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-sm font-semibold leading-snug text-[var(--ink)]">
                  {C.names[c.id]}
                </h3>
                <b className="inline-flex shrink-0 items-baseline gap-1.5 font-mono text-sm font-semibold tabular-nums text-[var(--ink)]">
                  <span className="font-sans text-[11px] font-medium text-[var(--ink-3)]">
                    {C.yours}
                  </span>
                  {fmt(c.companyValue)}
                </b>
              </div>

              <div
                aria-hidden="true"
                className="lg-glass-progress-track relative h-2.5 w-full overflow-visible"
              >
                {/* Interquartile range bar (Q1..Q3) */}
                <div
                  className="absolute top-0 h-full rounded-full bg-[var(--fin-equity)] opacity-30"
                  style={{
                    left: `${q1Pos}%`,
                    width: `${Math.max(4, q3Pos - q1Pos)}%`,
                  }}
                />
                {/* Median tick */}
                <div
                  className="absolute top-0 h-full w-0.5 rounded-full bg-[var(--ink-3)] opacity-75"
                  style={{ left: `${medPos}%` }}
                />
                {/* Company assumption marker */}
                <div
                  className={cn(
                    "absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--paper)] shadow-sm",
                    outside ? "bg-[var(--fin-debt)]" : "bg-[var(--fin-cash)]",
                  )}
                  style={{ left: `${pos}%` }}
                />
              </div>

              <p className="text-xs leading-relaxed text-[var(--ink-2)]">
                <span>{C.half(fmt(q1), fmt(q3))}</span>{" "}
                <span
                  className={cn(
                    "font-medium",
                    outside ? "text-[var(--fin-debt-ink)]" : "text-[var(--fin-cash-ink)]",
                  )}
                >
                  {placed[c.band]}
                </span>
              </p>
            </li>
          );
        })}
      </ul>

      <hr className="lg-glass-divider my-6" />

      {/* Four reinvestment & return health tiles */}
      <div>
        <h3 className="font-display text-sm font-semibold tracking-[-0.01em] text-[var(--ink)]">
          {C.checks}
        </h3>
        <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {checks.map((c) => (
            <div
              key={c.label}
              className="lg-glass-tile flex flex-col justify-between gap-2.5 rounded-xl p-3.5"
            >
              <dt className="text-xs font-medium leading-snug text-[var(--ink-2)]">
                {c.label}
                <span className="mt-1 block text-[11.5px] font-normal leading-snug text-[var(--ink-3)]">
                  {c.text}
                </span>
              </dt>
              <dd
                className={cn(
                  "font-mono text-base font-semibold tabular-nums",
                  c.tone === "cash" && "text-[var(--fin-cash-ink)]",
                  c.tone === "risk" && "text-[var(--fin-risk-ink)]",
                  c.tone === "muted" && "text-[var(--ink-3)]",
                  c.tone === "neutral" && "text-[var(--ink)]",
                )}
              >
                {c.said}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
