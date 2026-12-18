"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { z } from "zod";
import { lessonHref } from "@/lib/curriculum/courseCatalog";
import {
  buildValuationSummary,
  CLINIC_VALUATION_INPUTS,
  evaluateGuidedValuation,
  guideNumber,
  OWN_VALUATION_INPUTS,
  type ForecastAssumptions,
  type GuidedValuation,
  type GuidedValuationInputs,
} from "@/lib/finance/guidedValuation";
import { NumberField } from "./NumberField";
import { ValuationTutorHelp } from "./ValuationTutorHelp";
import { WorkbookGuide } from "./WorkbookGuide";
import { downloadValuationFile } from "./formatters";

const STEPS = ["Read the accounts", "Forecast the cash", "Decide how risky it is", "Estimate a value"];
const WACC_LESSON_HREF = lessonHref("session.4_13_hurdle_rates_weights_and_wacc");
const FIELD_GRID = "grid grid-cols-1 gap-3 sm:grid-cols-2";
const MONEY_FIELDS = [
  ["depreciation", "Depreciation and amortization"],
  ["equipmentSpending", "Equipment spending"],
  ["workingCapitalIncrease", "Increase in money tied up in operations"],
] as const;
const RISK_FIELDS = [
  ["riskFreeRate", "Risk-free rate", "%"],
  ["marketPremium", "Market equity premium", "%"],
  ["countryPremium", "Extra country risk premium", "%"],
  ["beta", "Equity risk exposure (beta)", undefined],
  ["debtSpread", "Extra borrowing cost (spread)", "%"],
  ["debtWeight", "Target share funded with debt", "%"],
] as const;
const COMPARE_FIELDS = [
  ["stableGrowth", "Annual growth after Year 3", "%"],
  ["sensitivity", "Test a change in WACC (percentage points)", undefined],
  ["excessCash", "Excess cash", undefined],
  ["debt", "Debt to subtract", undefined],
] as const;

const number = z.number().finite();
const forecastSchema = z.object({
  growth: number,
  margin: number,
  depreciation: number,
  equipmentSpending: number,
  workingCapitalIncrease: number,
});
const inputSchema = z.object({
  currency: z.string().max(3).regex(/^[A-Z]*$/),
  revenue: number,
  operatingExpenses: number,
  unusualExpense: number,
  includeUnusualExpense: z.boolean(),
  depreciation: number,
  equipmentSpending: number,
  workingCapitalIncrease: number,
  taxRate: number,
  laterYears: z.tuple([forecastSchema, forecastSchema]),
  riskFreeRate: number,
  marketPremium: number,
  countryPremium: number,
  beta: number,
  debtSpread: number,
  debtWeight: number,
  stableGrowth: number,
  excessCash: number,
  debt: number,
  sensitivity: number,
});

function loadBusinessDraft(key: string): GuidedValuationInputs {
  if (typeof window === "undefined") return OWN_VALUATION_INPUTS;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) {
      const restored = inputSchema.safeParse(JSON.parse(raw));
      if (restored.success) return restored.data;
    }
  } catch {
    // Local storage can be absent or unavailable.
  }
  return OWN_VALUATION_INPUTS;
}

function percent(value: number | null): string {
  return value === null ? "—" : `${guideNumber(value)}%`;
}

function signedGuideNumber(value: number): string {
  if (!Number.isFinite(value)) return "—";
  if (value > 0) return `+${guideNumber(value)}`;
  if (value < 0) return `−${guideNumber(Math.abs(value))}`;
  return guideNumber(0);
}

function CashForecast({ result }: { result: GuidedValuation }) {
  const rows = [
    ["Revenue", "revenue"],
    ["Profit before interest, tax, depreciation and amortization (EBITDA)", "ebitda"],
    ["Operating profit (EBIT)", "ebit"],
    ["Less tax on operating profit", "taxes"],
    ["Add back depreciation and amortization", "depreciation"],
    ["Less spending on equipment", "equipmentSpending"],
    ["Less increase in money tied up in operations", "workingCapitalIncrease"],
    ["Cash available to lenders and owners (FCFF)", "fcff"],
  ] as const;

  return (
    <table className="w-full table-fixed border-collapse text-left text-sm">
      <caption className="pb-3 text-left font-medium">Follow the cash from each year</caption>
      <thead className="border-b border-[var(--line)]">
        <tr>
          <th scope="col" className="w-2/5 py-2 font-medium">Amounts in thousands</th>
          {result.years.map((_, i) => (
            <th key={i} scope="col" className="p-1 text-right font-medium">Year {i + 1}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, key]) => (
          <tr key={key} className="border-b border-[var(--line)] last:font-semibold">
            <th scope="row" className="py-2 pr-1 font-medium">{label}</th>
            {result.years.map((year, i) => (
              <td key={i} className="break-words px-1 py-2 text-right tabular-nums">{guideNumber(year[key])}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ValuationResults({
  result,
  inputs,
  usingOwn,
}: {
  result: GuidedValuation;
  inputs: GuidedValuationInputs;
  usingOwn: boolean;
}) {
  const baseTimeline = result.base.timeline;
  const denom = inputs.currency.trim() || "your currency";
  const higherRateValue = result.scenarios[0].operatingValue;
  const lowerRateValue = result.scenarios[2].operatingValue;
  const difference = higherRateValue !== null && result.base.operatingValue !== null
    ? higherRateValue - result.base.operatingValue
    : null;
  const lowerDifference = lowerRateValue !== null && result.base.operatingValue !== null
    ? lowerRateValue - result.base.operatingValue
    : null;
  const stepUnit = inputs.sensitivity === 1 ? "pt" : "pts";
  return (
    <div className="space-y-4">
      {result.issue && <p role="alert" className="font-medium">{result.issue}</p>}
      <table className="w-full table-fixed border-collapse text-left text-sm">
        <caption className="pb-2 text-left font-medium">What changes when the discount rate changes?</caption>
        <thead className="border-b border-[var(--line)]">
          <tr>
            <th scope="col" className="px-1 py-2">Case</th>
            <th scope="col" className="px-1 py-2 text-right">WACC</th>
            <th scope="col" className="px-1 py-2 text-right">Operating value</th>
            <th scope="col" className="px-1 py-2 text-right">Owner value</th>
          </tr>
        </thead>
        <tbody>
          {result.scenarios.map(({ label, discountRate, operatingValue, ownerValue }) => (
            <tr key={label} className="border-b border-[var(--line)]">
              <th scope="row" className="p-1 py-2 font-medium">{label}</th>
              <td className="break-words p-1 text-right tabular-nums">{percent(discountRate)}</td>
              <td className="break-words p-1 text-right tabular-nums">{guideNumber(operatingValue)}</td>
              <td className="break-words p-1 text-right tabular-nums">{guideNumber(ownerValue)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {baseTimeline && (
        <>
          <dl className="grid grid-cols-1 gap-3 rounded-xl bg-[var(--fill-soft)] p-4 text-sm sm:grid-cols-2">
            <div>
              <dt>Years 1–3 in today’s money</dt>
              <dd className="font-semibold">{guideNumber(baseTimeline.pvOfCashFlows)}</dd>
            </div>
            <div>
              <dt>Later cash in today’s money</dt>
              <dd className="font-semibold">{guideNumber(baseTimeline.pvOfTerminalValue)}</dd>
            </div>
            <div>
              <dt>Share of value from later cash</dt>
              <dd className="font-semibold">{percent(baseTimeline.terminalShare)}</dd>
            </div>
            <div>
              <dt>Owner value</dt>
              <dd className="font-semibold">
                {guideNumber(result.base.operatingValue)} + {guideNumber(inputs.excessCash)} − {guideNumber(inputs.debt)}
                {" = "}{guideNumber(result.base.ownerValue)}
              </dd>
            </div>
          </dl>
          <div
            data-testid="guided-sensitivity-insight"
            className="space-y-1.5 rounded-xl border border-[var(--line)] bg-[var(--fill-soft)]/50 p-3.5 text-sm text-[var(--ink-2)]"
          >
            <p className="font-medium text-[var(--ink)]">
              Predict what happens if investors demand a higher return
            </p>
            <p className="tabular-nums">
              {difference === null
                ? "A higher rate reduces what a positive future payment is worth today."
                : `Holding cash and growth fixed, raising WACC by ${guideNumber(inputs.sensitivity)} ${stepUnit} changes operating value by ${signedGuideNumber(difference)} thousand ${denom}${
                  lowerDifference !== null
                    ? ` (lowering WACC by ${guideNumber(inputs.sensitivity)} ${stepUnit} changes operating value by ${signedGuideNumber(lowerDifference)} thousand ${denom})`
                    : ""
                }.`}
              {" "}Which assumption would you verify first if most value comes from cash after Year 3?
            </p>
            <p className="text-xs text-[var(--ink-3)]">
              Sources: {usingOwn
                ? "your entered operating, cash, and discount-rate assumptions."
                : "simplified fictional clinic teaching assumptions (switch to Full workbook model for Damodaran January 2026 country and industry benchmarks)."}
            </p>
          </div>
        </>
      )}
      {result.scenarios.some((scenario) => scenario.operatingValue === null) && !result.issue && (
        <p className="text-sm text-[var(--ink-2)]">
          A blank valuation means that case cannot support the lasting growth assumption.
        </p>
      )}
    </div>
  );
}

export function GuidedValuator({ userId }: { userId: string }) {
  const storageKey = `diversified:guided-valuation:v1:${userId}`;
  const [example, setExample] = useState(CLINIC_VALUATION_INPUTS);
  const [own, setOwn] = useState(() => loadBusinessDraft(storageKey));
  const [usingOwn, setUsingOwn] = useState(false);
  const [step, setStep] = useState(0);
  const [showTutor, setShowTutor] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const inputs = usingOwn ? own : example;
  const setInputs = usingOwn ? setOwn : setExample;
  const result = evaluateGuidedValuation(inputs);
  const patch = (value: Partial<GuidedValuationInputs>) => setInputs((prev) => ({ ...prev, ...value }));
  const stepTo = (next: number) => {
    setStep(next);
    heading.current?.focus();
  };

  useEffect(() => {
    if (!usingOwn) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(own));
    } catch {
      // The workspace stays usable when the browser blocks draft storage.
    }
  }, [own, storageKey, usingOwn]);

  function editForecast(index: number, value: Partial<ForecastAssumptions>) {
    setInputs((previous) => {
      const years: GuidedValuationInputs["laterYears"] = [...previous.laterYears];
      years[index] = { ...years[index], ...value };
      return { ...previous, laterYears: years };
    });
  }

  function selectBusiness(ownBusiness: boolean) {
    setUsingOwn(ownBusiness);
    setShowTutor(false);
    stepTo(0);
  }

  const [firstYear] = result.years;
  const denom = inputs.currency.trim() || "your currency";
  const ownerContribution = result.costOfEquity === null ? null : result.costOfEquity * (1 - inputs.debtWeight / 100);
  const lenderContribution = result.afterTaxCostOfDebt === null ? null : result.afterTaxCostOfDebt * inputs.debtWeight / 100;
  const privateSnapshots = {
    "Discount rate assumptions": `WACC ${percent(result.wacc)}. Risk-free rate ${percent(inputs.riskFreeRate)}. Lasting growth ${percent(inputs.stableGrowth)}.`,
    "Annual cash flow estimates": `Years 1–3 cash available to funders in thousands of ${denom}: ${result.years.map((year) => guideNumber(year.fcff)).join(", ")}.`,
    "Operating and owner values": `Values in thousands of ${denom}. ${result.scenarios.map((scenario) => (
      `${scenario.label} operating value ${guideNumber(scenario.operatingValue)}, owner value ${guideNumber(scenario.ownerValue)}.`
    )).join(" ")}`,
  };

  return (
    <div className="mx-auto max-w-[920px] space-y-5">
      <div className="space-y-3">
        <h1 className="font-display text-3xl font-semibold tracking-tight">Value a business</h1>
        <p className="max-w-prose text-[var(--ink-2)]">
          Read the accounts, forecast the cash, and work out a range of values you can explain.
        </p>
        <div role="group" aria-label="Choose a business" className="flex flex-wrap gap-2">
          <button type="button" className="lg-btn-glass px-3 py-2 text-sm" aria-pressed={!usingOwn} onClick={() => selectBusiness(false)}>
            Sample clinic
          </button>
          <button type="button" className="lg-btn-glass px-3 py-2 text-sm" aria-pressed={usingOwn} onClick={() => selectBusiness(true)}>
            My business
          </button>
        </div>
        <p className="text-sm text-[var(--ink-3)]">
          {usingOwn
            ? "Your draft stays on this device. Replace the example rates and growth assumptions with your own."
            : "This fictional clinic builds on the clinic scenario from Accounting Lesson 1, scaled up to full annual estimates."}
        </p>
      </div>

      <ol aria-label="Valuation steps" className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {STEPS.map((title, index) => (
          <li key={title}>
            <button
              type="button"
              aria-current={index === step ? "step" : undefined}
              className={index === step ? "lg-btn-primary h-full w-full px-3 py-2 text-sm" : "lg-btn-glass h-full w-full px-3 py-2 text-sm"}
              onClick={() => stepTo(index)}
            >
              {title}
            </button>
          </li>
        ))}
      </ol>

      <section aria-labelledby="guided-valuation-step" className="lg-glass-card space-y-4 p-4 sm:p-6">
        <h2 ref={heading} tabIndex={-1} id="guided-valuation-step" className="font-display text-xl font-semibold">
          {STEPS[step]}
        </h2>
        <p className="text-sm text-[var(--ink-3)]">Money in thousands of {denom}. Cash arrives at each year end.</p>
        {step === 0 && (
          <>
            <p className="text-sm text-[var(--ink-2)]">
              Start with a year of accounts. Some spending is unusual. Decide whether this expense will recur before carrying it into the forecast.
            </p>
            <div className={FIELD_GRID}>
              {usingOwn && (
                <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--ink-3)]">
                  Currency code
                  <input
                    value={inputs.currency}
                    maxLength={3}
                    onChange={(event) => patch({ currency: event.target.value.toUpperCase().replace(/[^A-Z]/g, "") })}
                    className="lg-glass-input h-8 rounded-lg px-2.5 text-xs font-medium"
                  />
                </label>
              )}
              {([
                ["revenue", "Annual revenue", undefined],
                ["operatingExpenses", "Ordinary operating expenses before depreciation", undefined],
                ["unusualExpense", "One-time expense", undefined],
                ["taxRate", "Tax rate", "%"],
                ...MONEY_FIELDS.map(([key, label]) => [key, label, undefined] as const),
              ] as const).map(([key, label, suffix]) => (
                <NumberField key={key} id={key} label={label} value={inputs[key]} suffix={suffix} onChange={(value) => patch({ [key]: value })} />
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={inputs.includeUnusualExpense}
                onChange={(event) => patch({ includeUnusualExpense: event.target.checked })}
              />
              Carry this expense into Year 1
            </label>
            <p className="rounded-lg bg-[var(--fill-soft)] p-3 text-sm">
              Reported operating profit is <strong>{guideNumber(result.reportedEbit)}</strong>.
              Forecast operating profit starts at <strong>{guideNumber(firstYear.ebit)}</strong>.
              {usingOwn ? " " : " The clinic’s one-time repair appears in the reported figure."}
            </p>
            <div
              data-testid="guided-profit-to-cash-bridge"
              className="rounded-lg border border-[var(--line)] bg-[var(--fill-soft)]/50 p-3 text-sm"
            >
              <p className="font-medium">Why Year 1 cash differs from profit</p>
              <p className="mt-1 tabular-nums text-[var(--ink-2)]">
                Operating profit <strong>{guideNumber(firstYear.ebit)}</strong> − tax{" "}
                <strong>{guideNumber(firstYear.taxes)}</strong> + depreciation{" "}
                <strong>{guideNumber(firstYear.depreciation)}</strong> − equipment spending{" "}
                <strong>{guideNumber(firstYear.equipmentSpending)}</strong> − working capital{" "}
                <strong>{guideNumber(firstYear.workingCapitalIncrease)}</strong> ={" "}
                <strong>{guideNumber(firstYear.fcff)}</strong> cash available to funders.
              </p>
            </div>
          </>
        )}
        {step === 1 && (
          <>
            <p className="text-sm text-[var(--ink-2)]">
              Profit includes depreciation, which spreads the cost of earlier equipment over time.
              Add it back, then subtract actual equipment spending and extra cash tied up in operations.
              This example charges tax in profitable years.
            </p>
            <CashForecast result={result} />
            <div className={FIELD_GRID}>
              {inputs.laterYears.map((year, index) => (
                <fieldset key={index} className="space-y-3 rounded-xl border border-[var(--line)] p-3">
                  <legend className="px-1 text-sm font-medium">Set Year {index + 2} assumptions</legend>
                  {([
                    ["growth", "Annual revenue growth", "%"],
                    ["margin", "Operating profit margin", "%"],
                    ...MONEY_FIELDS.map(([key, label]) => [key, label, undefined] as const),
                  ] as const).map(([key, label, suffix]) => (
                    <NumberField
                      key={key}
                      id={`y${index + 2}-${key}`}
                      label={`Year ${index + 2} ${label.toLowerCase()}`}
                      value={year[key]}
                      suffix={suffix}
                      onChange={(value) => editForecast(index, { [key]: value })}
                    />
                  ))}
                </fieldset>
              ))}
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <p className="text-sm text-[var(--ink-2)]">
              Start with what a benchmark treated as free of default risk in your currency pays. Investors ask for an extra return for owning
              a business. Lenders ask for an extra return for the chance they will be repaid late or lose money.
            </p>
            <div className={FIELD_GRID}>
              {RISK_FIELDS.map(([key, label, suffix]) => (
                <NumberField key={key} id={key} label={label} value={inputs[key]} suffix={suffix} onChange={(value) => patch({ [key]: value })} />
              ))}
            </div>
            <p className="rounded-lg bg-[var(--fill-soft)] p-3 text-sm">
              Owners expect <strong>{percent(result.costOfEquity)}</strong>. Borrowing costs{" "}
              <strong>{percent(result.preTaxCostOfDebt)}</strong> before tax and{" "}
              <strong>{percent(result.afterTaxCostOfDebt)}</strong> after tax.
              At a {percent(100 - inputs.debtWeight)} owner and {percent(inputs.debtWeight)} lender mix,
              owners contribute {guideNumber(ownerContribution)} points and lenders contribute {guideNumber(lenderContribution)}.
              The combined discount rate (WACC) is <strong>{percent(result.wacc)}</strong>.
            </p>
            <details className="text-sm text-[var(--ink-2)]">
              <summary className="cursor-pointer font-medium">What do bonds, ratings and risk premiums mean?</summary>
              <p className="mt-2">
                A bond is a loan investors make in exchange for interest and repayment. A rating such as AAA
                describes a borrower’s ability to repay. In January 2026 Damodaran’s model used an extra 0.40 percentage
                points for large companies with that rating. The equity risk premium is the extra return investors
                look for over the benchmark. Damodaran’s January 2026 estimate for India was 7.08%, including 2.85 percentage points
                for country risk. Beta scales the total equity premium for how sensitive this business is to market risk.
              </p>
              <p className="mt-2">
                <a
                  href="https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/ratings.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  Credit ratings
                </a>
                {" · "}
                <a
                  href="https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/ctryprem.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  Country risk
                </a>
                {" · "}
                <Link href={WACC_LESSON_HREF} className="underline">
                  WACC lesson
                </Link>
              </p>
            </details>
          </>
        )}
        {step === 3 && (
          <>
            <p className="text-sm text-[var(--ink-2)]">
              This is an educational estimate. The range changes the discount rate and keeps the same cash forecast.
              Add excess cash and subtract debt to estimate what belongs to the owners.
            </p>
            <div className={FIELD_GRID}>
              {COMPARE_FIELDS.map(([key, label, suffix]) => (
                <NumberField key={key} id={key} label={label} value={inputs[key]} suffix={suffix} onChange={(value) => patch({ [key]: value })} />
              ))}
            </div>
            <ValuationResults result={result} inputs={inputs} usingOwn={usingOwn} />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="lg-btn-glass px-3 py-2 text-sm"
                onClick={() => downloadValuationFile("valuation-summary.txt", buildValuationSummary(inputs, result), "text/plain;charset=utf-8")}
              >
                Download one-page summary
              </button>
              <button
                type="button"
                className="lg-btn-glass px-3 py-2 text-sm"
                onClick={() => setShowTutor((shown) => !shown)}
                aria-expanded={showTutor}
              >
                Valuation guide
              </button>
            </div>
            {showTutor && (
              <ValuationTutorHelp
                snapshots={privateSnapshots}
                currentWacc={result.wacc}
                stableGrowth={inputs.stableGrowth}
                terminalShare={result.base.timeline?.terminalShare ?? null}
                currency={denom}
                onClose={() => setShowTutor(false)}
              />
            )}
          </>
        )}
        <WorkbookGuide step={step} />
      </section>

      <div className="flex flex-wrap justify-between gap-2">
        {step > 0 && (
          <button type="button" className="lg-btn-glass px-4 py-2 text-sm" onClick={() => stepTo(step - 1)}>Back</button>
        )}
        {step < STEPS.length - 1 && (
          <button type="button" className="lg-btn-primary ml-auto px-4 py-2 text-sm" onClick={() => stepTo(step + 1)}>
            Continue to {STEPS[step + 1].toLowerCase()}
          </button>
        )}
        {step === STEPS.length - 1 && !usingOwn && (
          <button type="button" className="lg-btn-primary ml-auto px-4 py-2 text-sm" onClick={() => selectBusiness(true)}>
            Try with my own numbers
          </button>
        )}
      </div>
    </div>
  );
}
