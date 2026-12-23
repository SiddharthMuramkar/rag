"use client";

// Four of the guesses next to real companies in the same industry, and four things worth checking.

import { useId, type CSSProperties } from "react";
import { decimal } from "@/components/value/money";
import { COMPARED as C } from "@/copy/workbook";
import type { QuartileComparison } from "@/lib/finance/fcffValuator";
import type { Worked } from "./pictures";
import { share } from "./writing";

const write = (id: QuartileComparison["id"]): ((n: number) => string) => (id === "salesToCapital" ? decimal : share);
const placed = { below_q1: C.below, q1_to_median: C.inside, median_to_q3: C.inside, above_q3: C.above };

/** Where the middle half and this company sit on a line a little wider than that half. */
function spots({ companyValue, quartiles: [low, , high] }: QuartileComparison): CSSProperties {
  const room = Math.max(high - low, 0.001) * 0.75;
  const at = (n: number): string => `${Math.min(Math.max(((n - low + room) / (high - low + 2 * room)) * 100, 1), 99)}%`;
  return { "--from": at(low), "--to": at(high), "--at": at(companyValue) } as CSSProperties;
}

export function Compared({ output }: Worked) {
  const id = useId();
  const { diagnostics: d, industry } = output;
  const checks = [
    { ...C.back, said: share(d.reinvestmentDragPct) },
    { ...C.earns, said: d.marginalRoic1To10 === null ? C.none : share(d.marginalRoic1To10) },
    { ...C.earnsNow, said: share(output.baseRoic) },
    { ...C.wanted, said: share(d.compoundedWacc10Yr) },
  ];
  return (
    <section className="compared" aria-labelledby={id}>
      <h2 id={id}>{C.title}</h2>
      <p>{C.text(industry.global.firms.toLocaleString("en-US"), industry.name)}</p>
      <ul>
        {d.comparisons.map((c) => (
          <li key={c.id}>
            <h3>{C.names[c.id]}</h3>
            <b><span>{C.yours}</span> {write(c.id)(c.companyValue)}</b>
            <i aria-hidden="true" style={spots(c)} />
            <p>{C.half(write(c.id)(c.quartiles[0]), write(c.id)(c.quartiles[2]))} {placed[c.band]}</p>
          </li>
        ))}
      </ul>
      <h3>{C.checks}</h3>
      <dl>{checks.map((c) => <div key={c.label}><dt>{c.label}<span>{c.text}</span></dt><dd>{c.said}</dd></div>)}</dl>
    </section>
  );
}
