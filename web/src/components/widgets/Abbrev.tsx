"use client";

import { Fragment, useId, useState, type ReactNode } from "react";

export const GLOSSARY_EXPANSIONS: Record<string, string> = {
  "10-K": "Annual audited financial report filed by public U.S. companies with the SEC",
  "S-1": "Initial Public Offering registration statement filed with the SEC",
  BRL: "Brazilian Real — local currency of Brazil",
  CAPM: "Capital Asset Pricing Model: Cost of Equity = Risk-Free Rate + Beta × Equity Risk Premium",
  COGS: "Cost of Goods Sold — direct production costs tied to units sold",
  CRP: "Country Risk Premium — extra equity return demanded for investing in a riskier sovereign market",
  CapEx: "Capital Expenditures — cash spent buying or upgrading long-lived assets",
  "D&A": "Depreciation and Amortization — non-cash expense spreading asset cost over time",
  "D/E": "Debt-to-Equity ratio — proportion of debt financing relative to equity financing",
  DCF: "Discounted Cash Flow — intrinsic valuation by discounting expected future cash flows to present value",
  EBIT: "Earnings Before Interest and Taxes (Operating Income)",
  EBITDA: "Earnings Before Interest, Taxes, Depreciation, and Amortization",
  ERP: "Equity Risk Premium — extra return investors demand over a risk-free rate for owning stocks",
  EUR: "Euro — shared currency of the Eurozone",
  EV: "Enterprise Value — market value of equity plus debt minus cash (value of operating assets)",
  "EV/EBITDA": "Enterprise Value divided by EBITDA — whole-firm pricing multiple independent of debt load",
  FCFE: "Free Cash Flow to Equity — residual cash flow left strictly for shareholders after debt service",
  FCFF: "Free Cash Flow to the Firm — cash left for all investors after operating expenses and reinvestment",
  GBP: "British Pound Sterling — local currency of the United Kingdom",
  ICR: "Interest Coverage Ratio — Operating Income (EBIT) divided by Interest Expense",
  INR: "Indian Rupee — local currency of India",
  IRR: "Internal Rate of Return — annualized discount rate at which a project's NPV equals zero",
  JPY: "Japanese Yen — local currency of Japan",
  Kd: "Cost of Debt — interest rate a company pays to borrow new long-term funds",
  Ke: "Cost of Equity — annual return shareholders require for bearing the company's risk",
  MXN: "Mexican Peso — local currency of Mexico",
  NPV: "Net Present Value — present value of expected cash inflows minus initial investment outlay",
  "P/E": "Price-to-Earnings Ratio — share price divided by earnings per share",
  PEG: "Price/Earnings-to-Growth Ratio — P/E ratio divided by expected annual earnings growth rate (%)",
  "PP&E": "Property, Plant, and Equipment — long-lived physical operating assets",
  PV: "Present Value — what future cash flows are worth in today's money",
  "R²": "R-Squared — fraction of a stock's return variance explained by market movements in a regression",
  ROE: "Return on Equity — Net Income divided by Book Value of Equity",
  ROIC: "Return on Invested Capital — after-tax operating income divided by invested operating capital",
  Rf: "Risk-Free Rate — return on a default-free investment over the same horizon and currency",
  SBC: "Stock-Based Compensation — employee pay settled in company shares rather than cash",
  SEC: "U.S. Securities and Exchange Commission — regulator publishing public company filings",
  TRY: "Turkish Lira — local currency of Turkey",
  TV: "Terminal Value — lump-sum value of all cash flows beyond the explicit forecast period",
  USD: "United States Dollars",
  WACC: "Weighted Average Cost of Capital — blended minimum return required by equity and debt investors",
  WC: "Working Capital — operating current assets (receivables, inventory) minus operating current liabilities",
  YTM: "Yield to Maturity — annualized return earned if a bond is bought today and held to maturity",
};

interface AbbrevProps {
  term: string;
  expansion?: string;
  className?: string;
}

/**
 * Accessible abbreviation chip enforcing spec §6.1.5: no unexplained abbreviation on screen, ever.
 * Hover, focus, or click reveals the plain-language expansion.
 */
export function Abbrev({ term, expansion, className = "" }: AbbrevProps) {
  const resolved = expansion ?? GLOSSARY_EXPANSIONS[term] ?? term;
  const [open, setOpen] = useState(false);
  const tooltipId = useId();

  return (
    <span
      className={`relative inline-flex items-baseline ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <abbr
        tabIndex={0}
        aria-label={`${term}: ${resolved}`}
        aria-describedby={open ? tooltipId : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(event) => {
          if (!event.currentTarget.closest("button")) {
            event.stopPropagation();
          }
          setOpen((prev) => !prev);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setOpen(false);
          } else if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setOpen((prev) => !prev);
          }
        }}
        className="cursor-help whitespace-nowrap border-b border-dotted border-[var(--line-strong)] font-medium text-inherit no-underline decoration-dotted focus-visible:rounded focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
      >
        {term}
      </abbr>
      {open ? (
        <span
          id={tooltipId}
          role="tooltip"
          className="pointer-events-none absolute bottom-full left-0 z-30 mb-1.5 w-max max-w-[min(240px,calc(100vw-32px))] rounded-[10px] border border-[var(--line-strong)] bg-[var(--fill)] px-2.5 py-1.5 text-left text-[11.5px] font-normal leading-[1.4] text-[var(--on-fill)] shadow-md sm:left-1/2 sm:-translate-x-1/2"
        >
          <span className="font-mono font-semibold">{term}:</span> {resolved}
        </span>
      ) : null}
    </span>
  );
}

const ABBREV_TOKENS = Object.keys(GLOSSARY_EXPANSIONS).sort((a, b) => b.length - a.length);
const ABBREV_REGEX = new RegExp(
  `(?<![A-Za-z0-9])(${ABBREV_TOKENS.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![A-Za-z0-9])`,
  "g",
);

/** Automatically wrap known finance abbreviations inside dynamic labels with <Abbrev />. */
export function renderTextWithAbbrevs(text: string): ReactNode {
  const parts = text.split(ABBREV_REGEX);
  if (parts.length === 1) {
    return text;
  }
  return parts.map((part, idx) => {
    const expansion = GLOSSARY_EXPANSIONS[part];
    if (expansion) {
      return <Abbrev key={`${part}-${idx}`} term={part} expansion={expansion} />;
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}
