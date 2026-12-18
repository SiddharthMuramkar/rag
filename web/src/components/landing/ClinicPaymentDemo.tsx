"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { computeStatementScenario } from "@/lib/finance/calculators";

const CLINIC = {
  openingCash: 100_000,
  cashSales: 10_000,
  invoice: 20_000,
  operatingExpenses: 12_000,
  equipment: 15_000,
};

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

export function ClinicPaymentDemo() {
  const [paid, setPaid] = useState(false);
  const result = computeStatementScenario({
    beginningCash: CLINIC.openingCash,
    beginningEquity: CLINIC.openingCash,
    revenue: CLINIC.cashSales + CLINIC.invoice,
    sga: CLINIC.operatingExpenses,
    creditSalesUncollected: paid ? 0 : CLINIC.invoice,
    capex: CLINIC.equipment,
    cogs: 0,
    depreciation: 0,
    interestExpense: 0,
    taxRate: 0,
    beginningPpe: 0,
    beginningDebt: 0,
    inventoryIncrease: 0,
    upfrontGiftCardsCash: 0,
    dividends: 0,
  });

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
      <div className="space-y-3 text-[15px] leading-relaxed text-[var(--ink-2)]">
        <p>
          Your clinic opens the month with {dollars.format(CLINIC.openingCash)} in the bank. It
          collects {dollars.format(CLINIC.cashSales)} from some customers and bills another{" "}
          {dollars.format(CLINIC.invoice)} for work already done.
        </p>
        <p>
          It pays {dollars.format(CLINIC.operatingExpenses)} in running costs and spends{" "}
          {dollars.format(CLINIC.equipment)} on equipment. Try moving the invoice payment to see
          which numbers change.
        </p>
      </div>

      <div className="space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4 sm:p-5">
        <fieldset>
          <legend className="mb-2 font-semibold">When does the customer pay?</legend>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["Next month", false],
                ["This month", true],
              ] as const
            ).map(([label, value]) => (
              <label
                key={label}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors",
                  paid === value
                    ? "border-[var(--blue)] bg-[var(--blue-wash)] font-medium text-[var(--ink)]"
                    : "border-[var(--line)] text-[var(--ink-2)] hover:border-[var(--line-strong)]",
                )}
              >
                <input
                  type="radio"
                  name="clinic-payment"
                  checked={paid === value}
                  onChange={() => setPaid(value)}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        <div role="status" aria-atomic="true">
          <dl className="grid grid-cols-2 gap-3 border-y border-[var(--line)] py-3">
            <div>
              <dt className="text-sm text-[var(--ink-3)]">Profit this month</dt>
              <dd className="font-display text-xl font-semibold tabular-nums">
                {dollars.format(result.netIncome)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-[var(--ink-3)]">Bank cash at month end</dt>
              <dd className="font-display text-xl font-semibold tabular-nums">
                {dollars.format(result.endCash)}
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-sm leading-relaxed text-[var(--ink-2)]">
            {paid
              ? "The invoice has been paid. The clinic has the money in the bank, and profit stays the same."
              : "The clinic earned the revenue when it did the work. It still has money to collect."}
          </p>
        </div>
      </div>
    </div>
  );
}
