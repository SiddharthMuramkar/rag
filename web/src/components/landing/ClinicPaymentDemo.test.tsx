import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { assertNoJargon } from "@/test/assertNoJargon";
import { ClinicPaymentDemo } from "./ClinicPaymentDemo";

describe("ClinicPaymentDemo", () => {
  it("starts with Next month selected, shows accrual profit vs bank cash, and has zero jargon", () => {
    const { container } = render(<ClinicPaymentDemo />);
    assertNoJargon(container);

    const nextMonthRadio = screen.getByRole("radio", { name: "Next month" });
    const thisMonthRadio = screen.getByRole("radio", { name: "This month" });
    expect(nextMonthRadio).toBeChecked();
    expect(thisMonthRadio).not.toBeChecked();

    const status = screen.getByRole("status");
    expect(within(status).getByText("Profit this month")).toBeInTheDocument();
    expect(within(status).getByText("$18,000")).toBeInTheDocument();
    expect(within(status).getByText("Bank cash at month end")).toBeInTheDocument();
    expect(within(status).getByText("$83,000")).toBeInTheDocument();
    expect(within(status).getByText("Customer owes you")).toBeInTheDocument();
    expect(within(status).getByText("$20,000")).toBeInTheDocument();
    expect(within(status).getByText("Equipment bought")).toBeInTheDocument();
    expect(within(status).getByText("$15,000")).toBeInTheDocument();
    expect(
      within(status).getByText(
        "The clinic earned the revenue when it did the work. It still has money to collect.",
      ),
    ).toBeInTheDocument();
  });

  it("updates bank cash while keeping accrual profit unchanged when toggled between This month and Next month", () => {
    const { container } = render(<ClinicPaymentDemo />);

    const nextMonthRadio = screen.getByRole("radio", { name: "Next month" });
    const thisMonthRadio = screen.getByRole("radio", { name: "This month" });
    const status = screen.getByRole("status");

    fireEvent.click(thisMonthRadio);
    expect(thisMonthRadio).toBeChecked();
    expect(nextMonthRadio).not.toBeChecked();
    expect(within(status).getByText("$18,000")).toBeInTheDocument();
    expect(within(status).getByText("$103,000")).toBeInTheDocument();
    expect(within(status).getByText("$0")).toBeInTheDocument();
    expect(within(status).getByText("$15,000")).toBeInTheDocument();
    expect(
      within(status).getByText(
        "The invoice has been paid. The clinic has the money in the bank, and profit stays the same.",
      ),
    ).toBeInTheDocument();
    assertNoJargon(container);

    fireEvent.click(nextMonthRadio);
    expect(nextMonthRadio).toBeChecked();
    expect(within(status).getByText("$18,000")).toBeInTheDocument();
    expect(within(status).getByText("$83,000")).toBeInTheDocument();
  });
});
