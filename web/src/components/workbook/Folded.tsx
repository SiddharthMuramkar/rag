"use client";

// What only some people want to see, folded away: every one of the ten years, and where it all is in the spreadsheet.

import { Plus } from "lucide-react";
import { useId } from "react";
import { signed } from "@/components/value/money";
import { SPREADSHEET as S, TEN_YEARS as T } from "@/copy/workbook";
import type { ProjectionYear } from "@/lib/finance/fcffValuator";
import type { Worked } from "./pictures";
import { rowsOf, yearName } from "./saved";
import { share } from "./writing";

const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const amount = (n: number): string => signed(whole.format(n || 0));
const RATES = new Set<keyof ProjectionYear>(["revenueGrowth", "operatingMargin", "taxRate", "costOfCapital", "roic"]);
const COLUMNS = Object.keys(T.columns) as Array<keyof typeof T.columns>;

export function TenYears({ output }: Pick<Worked, "output">) {
  const id = useId();
  return (
    <details className="sums">
      <summary>{T.title}<Plus size={18} aria-hidden="true" /></summary>
      <div className="sums-frame" role="region" aria-labelledby={id} tabIndex={0}>
        <table className="ten">
          <caption id={id}>{T.caption}</caption>
          <thead><tr><th scope="col">{T.year}</th>{COLUMNS.map((key) => <th key={key} scope="col">{T.columns[key]}</th>)}</tr></thead>
          <tbody>{rowsOf({ output }).map((y) => <tr key={y.year} data-total={y.year > 10}><th scope="row">{yearName(y)}</th>{COLUMNS.map((key) => <td key={key}>{(RATES.has(key) ? share : amount)(y[key])}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </details>
  );
}

export function InSpreadsheet() {
  return (
    <details className="sums">
      <summary>{S.title}<Plus size={18} aria-hidden="true" /></summary>
      <p>{S.text}</p>
      <table className="places">
        <thead><tr><th scope="col">{S.what}</th><th scope="col">{S.where}</th></tr></thead>
        <tbody>{S.places.map(([what, where]) => <tr key={what}><th scope="row">{what}</th><td>{where}</td></tr>)}</tbody>
      </table>
      <p>{[S.sheet, S.notes].map(({ href, label }) => <a key={href} href={href} target="_blank" rel="noopener noreferrer">{label}</a>)}</p>
    </details>
  );
}
