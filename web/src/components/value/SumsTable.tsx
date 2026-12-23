"use client";

// Every step of the sums, folded away until someone wants to check them.

import { Plus } from "lucide-react";
import { useId } from "react";
import { SUMS, VALUE } from "@/copy/value";
import type { Shown } from "./pictures";
import { addedUp, rangeLines, yearLines } from "./sums";

export function SumsTable(shown: Shown) {
  const id = useId();
  const { result, money } = shown;
  return (
    <details className="sums">
      <summary>{SUMS.title}<Plus size={18} aria-hidden="true" /></summary>
      {/* Big numbers on a small phone may not fit, so the table moves inside its own frame and the page stays still. */}
      <div className="sums-frame" role="region" aria-labelledby={id} tabIndex={0}>
        <table>
          <caption id={id}>{SUMS.heading}</caption>
          <thead><tr><td />{result.years.map((_, n) => <th key={n} scope="col">{VALUE.year(n + 1)}</th>)}</tr></thead>
          <tbody>{yearLines(result).map((l) => <tr key={l.label} data-total={l.total}><th scope="row">{l.label}</th>{l.amounts.map((a, n) => <td key={n}>{money.exact(a)}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <table>
        <caption>{SUMS.added}</caption>
        <tbody>{addedUp(shown).map((l) => <tr key={l.label} data-total={l.total}><th scope="row">{l.label}</th><td>{money.exact(l.amounts[0])}</td></tr>)}</tbody>
      </table>
      <table>
        <caption>{SUMS.range}</caption>
        <tbody>{rangeLines(shown).map(([label, worth]) => <tr key={label}><th scope="row">{label}</th><td>{worth}</td></tr>)}</tbody>
      </table>
    </details>
  );
}
