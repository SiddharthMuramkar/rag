"use client";

import { useId, useState } from "react";
import { WidgetFrame } from "@/components/widgets/WidgetFrame";
import type { ClinicInvoiceSnapshot, WidgetComponentProps } from "@/generated/widgets";
import { cn } from "@/lib/cn";
import { computeStatementScenario } from "@/lib/finance/calculators";

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

function computeClinicSnapshot(
  props: WidgetComponentProps<"ClinicInvoice">["props"],
  paid: boolean,
): ClinicInvoiceSnapshot {
  const result = computeStatementScenario({
    beginningCash: props.opening_cash,
    beginningEquity: props.opening_cash,
    revenue: props.cash_sales + props.billed_invoice,
    sga: props.operating_expenses,
    creditSalesUncollected: paid ? 0 : props.billed_invoice,
    capex: props.equipment_purchase,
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

  const customerOwes = paid ? 0 : props.billed_invoice;
  const equipmentBought = props.equipment_purchase;
  const totalAssets = Number((result.endCash + customerOwes + equipmentBought).toFixed(2));
  const ownerEquity = Number((props.opening_cash + result.netIncome).toFixed(2));

  return {
    paid,
    profit: Number(result.netIncome.toFixed(2)),
    ending_cash: Number(result.endCash.toFixed(2)),
    customer_owes: Number(customerOwes.toFixed(2)),
    equipment_bought: Number(equipmentBought.toFixed(2)),
    total_assets: totalAssets,
    owner_equity: ownerEquity,
  };
}

export default function ClinicInvoice({
  props,
  interactive,
  reportEvents,
  onWidgetEvent,
}: WidgetComponentProps<"ClinicInvoice">) {
  const [paid, setPaid] = useState<boolean>(props.initial_paid);
  const groupName = useId();
  const snapshot = computeClinicSnapshot(props, paid);

  const handleToggle = (nextPaid: boolean) => {
    if (!interactive || nextPaid === paid) return;
    const prevPaid = paid;
    setPaid(nextPaid);
    if (reportEvents && onWidgetEvent) {
      onWidgetEvent({
        control: "payment_timing",
        old_value: prevPaid,
        new_value: nextPaid,
        output_snapshot: computeClinicSnapshot(props, nextPaid),
      });
    }
  };

  return (
    <WidgetFrame
      widgetName="ClinicInvoice"
      title={props.title}
      explanation={props.explanation}
      contextBadge={props.business_label}
      accentColor="var(--fin-cash)"
      interactive={interactive}
    >
      <fieldset disabled={!interactive}>
        <legend className="mb-2 text-[14px] font-semibold text-[var(--ink)]">
          When does the customer pay?
        </legend>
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
                !interactive && "cursor-not-allowed opacity-70",
              )}
            >
              <input
                type="radio"
                name={`clinic-payment-${groupName}`}
                checked={paid === value}
                disabled={!interactive}
                onChange={() => handleToggle(value)}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <div role="status" aria-atomic="true" className="space-y-3">
        <dl className="grid grid-cols-1 gap-3 border-y border-[var(--line)] py-3 @sm:grid-cols-2">
          <div className="rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] px-3 py-2.5">
            <dt className="text-[13px] text-[var(--ink-3)]">Profit this month</dt>
            <dd className="font-display text-xl font-semibold tabular-nums text-[var(--ink)]">
              {dollars.format(snapshot.profit)}
            </dd>
            <dd className="mt-0.5 text-[12px] text-[var(--ink-3)]">
              {dollars.format(props.cash_sales + props.billed_invoice)} earned −{" "}
              {dollars.format(props.operating_expenses)} costs
            </dd>
          </div>

          <div className="rounded-[12px] border border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] px-3 py-2.5">
            <dt className="text-[13px] text-[var(--fin-cash-ink)]">Bank cash at month end</dt>
            <dd className="font-display text-xl font-semibold tabular-nums text-[var(--fin-cash-ink)]">
              {dollars.format(snapshot.ending_cash)}
            </dd>
            <dd className="mt-0.5 text-[12px] text-[var(--fin-cash-ink)] opacity-85">
              Started at {dollars.format(props.opening_cash)}
            </dd>
          </div>

          <div className="rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] px-3 py-2.5">
            <dt className="text-[13px] text-[var(--ink-3)]">Customer owes you</dt>
            <dd className="font-display text-xl font-semibold tabular-nums text-[var(--ink)]">
              {dollars.format(snapshot.customer_owes)}
            </dd>
            <dd className="mt-0.5 text-[12px] text-[var(--ink-3)]">
              {paid ? "Invoice collected in cash" : "Unpaid bill waiting for next month"}
            </dd>
          </div>

          <div className="rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] px-3 py-2.5">
            <dt className="text-[13px] text-[var(--ink-3)]">Equipment bought</dt>
            <dd className="font-display text-xl font-semibold tabular-nums text-[var(--ink)]">
              {dollars.format(snapshot.equipment_bought)}
            </dd>
            <dd className="mt-0.5 text-[12px] text-[var(--ink-3)]">
              Cash turned into clinic gear you still own
            </dd>
          </div>
        </dl>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] px-3.5 py-2.5 text-[13px] text-[var(--ink-2)]">
          <span>
            Everything the clinic owns:{" "}
            <strong className="font-semibold tabular-nums text-[var(--ink)]">
              {dollars.format(snapshot.total_assets)}
            </strong>{" "}
            <span className="text-[var(--ink-3)]">
              ({dollars.format(snapshot.ending_cash)} bank + {dollars.format(snapshot.customer_owes)}{" "}
              owed + {dollars.format(snapshot.equipment_bought)} gear)
            </span>
          </span>
          <span>
            Owner&apos;s stake:{" "}
            <strong className="font-semibold tabular-nums text-[var(--ink)]">
              {dollars.format(snapshot.owner_equity)}
            </strong>
          </span>
        </div>

        <p className="text-sm leading-relaxed text-[var(--ink-2)]">
          {paid
            ? "The invoice has been paid. The clinic has the money in the bank, and profit stays the same."
            : "The clinic earned the revenue when it did the work. It still has money to collect."}
        </p>
      </div>
    </WidgetFrame>
  );
}
