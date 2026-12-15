import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import HowItWorksPage, { metadata } from "@/app/how-it-works/page";

describe("HowItWorksPage", () => {
  it("follows one clinic from a beginner exercise to the valuation workbench", () => {
    expect(metadata.title).toBe("How It Works — Learn Finance by Doing · Diversified");
    render(<HowItWorksPage />);

    const main = within(screen.getByRole("main"));
    expect(main.getByRole("heading", { level: 1, name: /Your clinic made a profit.*Where did the cash go/i })).toBeVisible();
    expect(main.getByRole("link", { name: "Start Accounting" })).toHaveAttribute(
      "href", "/learn/accounting?lesson=acc-01-financial-statements-overview",
    );
    expect(main.getByRole("link", { name: "Browse courses" })).toHaveAttribute("href", "/curriculum");
    expect(main.getByRole("heading", { name: "Get help where you get stuck" })).toBeVisible();
    expect(main.getByText(/Does getting paid count as another sale/i)).toBeVisible();
    expect(main.getByRole("link", { name: "Open the valuation workbench" })).toHaveAttribute("href", "/learn/beta");
    expect(main.queryByText(/Course Grounding|25.minute|Buy Nvidia|\bA2UI\b|Pydantic AI/i)).toBeNull();
  });

  it("changes bank cash while profit stays the same when the invoice is paid", () => {
    render(<HowItWorksPage />);

    const demo = within(screen.getByRole("region", { name: "Try the invoice" }));
    const output = demo.getByRole("status");
    expect(demo.getByRole("radio", { name: "Next month" })).toBeChecked();
    expect(output).toHaveTextContent("$18,000");
    expect(output).toHaveTextContent("$83,000");

    fireEvent.click(demo.getByRole("radio", { name: "This month" }));
    expect(output).toHaveTextContent("$18,000");
    expect(output).toHaveTextContent("$103,000");
    expect(output).toHaveTextContent("profit stays the same");
  });
});
