"use client";

// A share's worth when two guesses are off at the same time.

import { useId, useMemo, useState, type CSSProperties } from "react";
import { TWO_AT_ONCE as T } from "@/copy/workbook";
import { computeSensitivityGrid, type SensitivityPair } from "@/lib/finance/fcffValuator";
import type { Worked } from "./pictures";
import { likeEachOther, share } from "./writing";

const PAIRS = Object.keys(T.pairs) as SensitivityPair[];
const MIDDLE = 2;

export function TwoAtOnce({ company, output, writing }: Worked) {
  const id = useId();
  const [pair, setPair] = useState<SensitivityPair>("wacc_margin");
  const { rowValues, colValues, cells } = useMemo(() => computeSensitivityGrid(company, output, pair), [company, output, pair]);
  const write = likeEachOther(cells[MIDDLE][MIDDLE] ?? 0);
  const worths = cells.flat().filter((w) => w !== null);
  const [least, most] = [Math.min(...worths), Math.max(...worths)];
  /** The more it's worth, the deeper the color. */
  const depth = (worth: number | null) => ({ "--depth": `${worth === null || most === least ? 0 : Math.round(((worth - least) / (most - least)) * 34)}%` }) as CSSProperties;
  return (
    <section className="two" aria-labelledby={id}>
      <h2 id={id}>{T.title}</h2>
      <p>{T.text(writing.named ?? "$")}</p>
      <fieldset className="who">
        <legend className="sr-only">{T.pick}</legend>
        {PAIRS.map((p) => <label key={p}><input type="radio" name="two" className="sr-only" checked={pair === p} onChange={() => setPair(p)} />{T.pairs[p]}</label>)}
      </fieldset>
      <table>
        <caption className="sr-only">{`${T.rows[pair]}, ${T.columns}`}</caption>
        <thead>
          <tr><td /><th scope="colgroup" colSpan={colValues.length}>{T.columns}</th></tr>
          <tr><th scope="col">{T.rows[pair]}</th>{colValues.map((v, n) => <th key={n} scope="col" data-middle={n === MIDDLE}>{share(v)}</th>)}</tr>
        </thead>
        <tbody>
          {cells.map((row, r) => (
            <tr key={r}>
              <th scope="row" data-middle={r === MIDDLE}>{share(rowValues[r])}</th>
              {row.map((worth, c) => <td key={c} style={depth(worth)} data-middle={r === MIDDLE && c === MIDDLE}>{worth === null ? T.none : write(worth)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
