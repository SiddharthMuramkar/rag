import { WORKBOOK_SHA256, WORKBOOK_URL } from "@/lib/finance/guidedValuation";

const WORKBOOK_ROWS = [
  [
    ["Revenue and operating profit", "Input sheet B11–B12"],
    ["Debt, excess cash and tax rate", "Input sheet B15, B18 and B23–B24"],
    ["One-time expenses", "Normalize operating profit first, then use Input sheet B12."],
  ],
  [
    ["Revenue growth and profit margin", "Input sheet B26–B29"],
    ["Money reinvested", "Input sheet B31–B32 and Valuation output row 8. The workbook estimates it using sales to capital."],
    ["Revenue, operating profit and tax forecast", "Valuation output rows 2–7"],
    ["Cash available to lenders and owners", "Valuation output row 9"],
  ],
  [
    ["Risk-free rate", "Input sheet B34 and Cost of capital worksheet B24"],
    ["Beta and equity risk premium", "Cost of capital worksheet B22 and B26–B27"],
    ["Borrowing costs and credit ratings", "Cost of capital worksheet B33–B38 and Synthetic rating"],
    ["Financing weights and discount rate", "Cost of capital worksheet rows 60–62 and Input sheet B35"],
  ],
  [
    ["Lasting growth", "Input sheet B68"],
    ["Discounted forecast and value beyond it", "Valuation output rows 12–21"],
    ["Operating value, debt and cash", "Valuation output rows 24–27"],
    ["Owner value", "Valuation output row 29"],
  ],
] as const;

export function WorkbookGuide({ step }: { step: number }) {
  const rows = WORKBOOK_ROWS[step] ?? WORKBOOK_ROWS[0];

  return (
    <details className="mt-5 border-t border-[var(--line)] pt-3 text-sm text-[var(--ink-2)]">
      <summary className="cursor-pointer font-medium text-[var(--blue)]">
        Find this in Damodaran’s workbook
      </summary>
      <dl className="my-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {rows.map(([label, location]) => (
          <div key={label}>
            <dt className="font-medium text-[var(--ink)]">{label}</dt>
            <dd>{location}</dd>
          </div>
        ))}
      </dl>
      <p>
        The clinic uses three forecast years and one discount rate. The workbook forecasts ten years,
        estimates reinvestment from sales growth, and can change the discount rate over time.
        Use a consistent currency and scale across the sheet. Enter rates in percentage format.
      </p>
      <p className="mt-2">
        <a
          href={WORKBOOK_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2"
        >
          Open the original workbook
        </a>
        {" or "}
        <a
          href="https://pages.stern.nyu.edu/~adamodar/pdfiles/eqnotes/dcfval.pdf"
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2"
        >
          read the valuation notes
        </a>
        .
      </p>
      <small className="mt-2 block break-all text-[var(--ink-3)]">Workbook SHA-256 {WORKBOOK_SHA256}</small>
    </details>
  );
}
