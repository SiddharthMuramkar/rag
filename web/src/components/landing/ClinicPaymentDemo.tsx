"use client";

import ClinicInvoice from "@widgets/ClinicInvoice";
import type { ClinicInvoiceProps } from "@/generated/widgets";

const CLINIC_PROPS: ClinicInvoiceProps = {
  title: "Your Clinic Made a Profit — Where Did the Cash Go?",
  explanation:
    "Switch when the customer pays the $20,000 bill to watch bank cash and unpaid customer bills move while profit stays at $18,000.",
  business_label: "Neighborhood Clinic · Month 1",
  opening_cash: 100_000,
  cash_sales: 10_000,
  billed_invoice: 20_000,
  operating_expenses: 12_000,
  equipment_purchase: 15_000,
  initial_paid: false,
};

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

export function ClinicPaymentDemo() {
  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
      <div className="space-y-3 text-[15px] leading-relaxed text-[var(--ink-2)]">
        <p>
          Your clinic opens the month with {dollars.format(CLINIC_PROPS.opening_cash)} in the bank.
          It collects {dollars.format(CLINIC_PROPS.cash_sales)} from some customers and bills
          another {dollars.format(CLINIC_PROPS.billed_invoice)} for work already done.
        </p>
        <p>
          It pays {dollars.format(CLINIC_PROPS.operating_expenses)} in running costs and spends{" "}
          {dollars.format(CLINIC_PROPS.equipment_purchase)} on equipment. Try moving the invoice
          payment to see which numbers change and which stay put.
        </p>
      </div>

      <ClinicInvoice props={CLINIC_PROPS} interactive reportEvents={false} />
    </div>
  );
}
