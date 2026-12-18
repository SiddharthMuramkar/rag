import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import BondBuilder from "@widgets/BondBuilder";
import StatementExplorer from "@widgets/StatementExplorer";
import TimeValueLine from "@widgets/TimeValueLine";
import WaccAssembler from "@widgets/WaccAssembler";
import type {
  BondBuilderProps,
  StatementExplorerProps,
  TimeValueLineProps,
  WaccAssemblerProps,
} from "@/generated/widgets";

const STATEMENT_PROPS: StatementExplorerProps = {
  title: "How the Three Financial Statements Connect",
  explanation: "Switch companies and statements, click rows, and follow cross-statement links.",
  initial_company_id: "coca_cola",
  initial_statement_id: "income_statement",
  initial_row_key: "net_income",
  companies: [
    {
      company_id: "coca_cola",
      name: "The Coca-Cola Company",
      ticker: "KO",
      filing_label: "FY2023-FY2024 Form 10-K",
      unit_label: "USD millions",
      currency: "USD",
      statements: [
        {
          id: "income_statement",
          label: "Income Statement",
          periods: ["FY2023", "FY2024"],
          rows: [
            {
              key: "revenue",
              label: "Net Operating Revenues",
              values: [45754, 47061],
              role: "line",
              indent: 0,
              plain_meaning: "Total sales earned during the year.",
              flows_to: [],
            },
            {
              key: "net_income",
              label: "Net Income",
              values: [10714, 10631],
              role: "total",
              indent: 0,
              plain_meaning: "Bottom-line accounting profit after taxes.",
              flows_to: ["cash_flow.net_income_cf", "balance_sheet.retained_earnings"],
            },
          ],
        },
        {
          id: "balance_sheet",
          label: "Balance Sheet",
          periods: ["FY2023", "FY2024"],
          rows: [
            {
              key: "retained_earnings",
              label: "Retained Earnings",
              values: [73782, 76054],
              role: "line",
              indent: 0,
              plain_meaning: "Cumulative profits kept in the business.",
              flows_to: [],
            },
          ],
        },
        {
          id: "cash_flow",
          label: "Cash Flow Statement",
          periods: ["FY2023", "FY2024"],
          rows: [
            {
              key: "net_income_cf",
              label: "Net Income (Operating Cash Start)",
              values: [10714, 10631],
              role: "line",
              indent: 0,
              plain_meaning: "Starting point for converting profit to cash.",
              flows_to: [],
            },
          ],
        },
      ],
    },
    {
      company_id: "netflix",
      name: "Netflix, Inc.",
      ticker: "NFLX",
      filing_label: "FY2019 Form 10-K",
      unit_label: "USD millions",
      currency: "USD",
      statements: [
        {
          id: "income_statement",
          label: "Income Statement",
          periods: ["FY2019"],
          rows: [
            {
              key: "net_income",
              label: "Net Income",
              values: [1867],
              role: "total",
              indent: 0,
              plain_meaning: "Accounting profit despite heavy content cash outlays.",
              flows_to: ["cash_flow.net_income_cf"],
            },
          ],
        },
        {
          id: "balance_sheet",
          label: "Balance Sheet",
          periods: ["FY2019"],
          rows: [
            {
              key: "cash",
              label: "Cash and Cash Equivalents",
              values: [5018],
              role: "line",
              indent: 0,
              plain_meaning: "Liquid cash on hand at year-end.",
              flows_to: [],
            },
          ],
        },
        {
          id: "cash_flow",
          label: "Cash Flow Statement",
          periods: ["FY2019"],
          rows: [
            {
              key: "net_income_cf",
              label: "Net Income (Operating Cash Start)",
              values: [1867],
              role: "line",
              indent: 0,
              plain_meaning: "Starts operating cash reconciliation.",
              flows_to: [],
            },
          ],
        },
      ],
    },
  ],
};

const TVM_PROPS: TimeValueLineProps = {
  title: "Why Future Cash Is Worth Less Today",
  explanation: "Drag discount rate and horizon to see present value move.",
  scenario_label: "Outpatient Clinic Equipment",
  currency_symbol: "$",
  unit_label: "USD",
  annual_cash_flow: 120000,
  discount_rate_pct: 8.5,
  horizon_years: 10,
  min_rate_pct: 0,
  max_rate_pct: 20,
  min_horizon_years: 1,
  max_horizon_years: 15,
};

const BOND_PROPS: BondBuilderProps = {
  title: "How a Bond Prices Its Cash Flows",
  explanation: "Adjust coupon, maturity, and yield to inspect bond prices.",
  issuer_label: "U.S. Treasury 10-Year Note Benchmark",
  currency_symbol: "$",
  face_value: 1000,
  coupon_rate_pct: 4.5,
  maturity_years: 10,
  yield_pct: 4.25,
};

const WACC_PROPS: WaccAssemblerProps = {
  title: "Assembling the Weighted Average Cost of Capital",
  explanation: "Blend equity and after-tax debt into WACC.",
  company_label: "The Coca-Cola Company (KO)",
  risk_free_rate_pct: 4.25,
  beta: 0.65,
  equity_risk_premium_pct: 4.23,
  pre_tax_cost_of_debt_pct: 5.1,
  tax_rate_pct: 25,
  debt_weight_pct: 18,
};

describe("Phase 2 interactive teaching widgets", () => {
  it("StatementExplorer switches companies, jumps across linked statements, and emits typed events", () => {
    const onEvent = vi.fn();
    render(
      <StatementExplorer
        props={STATEMENT_PROPS}
        interactive
        reportEvents
        onWidgetEvent={onEvent}
      />,
    );

    expect(screen.getByText(/Bottom-line accounting profit after taxes/)).toBeInTheDocument();

    // Switch statement tabs and select another row
    fireEvent.click(screen.getByRole("tab", { name: "Income Statement" }));
    fireEvent.click(screen.getByRole("button", { name: /Net Operating Revenues/i }));
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        control: "row_select",
        new_value: "revenue",
      }),
    );

    // Jump from Income Statement Net Income -> Cash Flow Statement
    fireEvent.click(screen.getByRole("button", { name: /Net Income/i }));
    fireEvent.click(screen.getByRole("button", { name: /Cash Flow Statement:.*Jump/i }));
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        control: "follow_link",
        new_value: "cash_flow.net_income_cf",
      }),
    );

    // Switch company to Netflix and verify Netflix consequence warning
    fireEvent.click(screen.getByRole("button", { name: /Netflix, Inc\./i }));
    expect(screen.getByText(/Operating Cash Flow was -\$2,887M/)).toBeInTheDocument();
    expect(onEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        control: "company_select",
        old_value: "coca_cola",
        new_value: "netflix",
      }),
    );
  });

  it("TimeValueLine updates PV across all sliders, zero-rate warning, and Abbrev keyboard interactions", () => {
    const onEvent = vi.fn();
    render(
      <TimeValueLine props={TVM_PROPS} interactive reportEvents onWidgetEvent={onEvent} />,
    );

    // Exercise Abbrev click, Escape, Enter, focus/blur, hover/leave
    const pvAbbrev = screen.getAllByText("PV")[0];
    fireEvent.mouseEnter(pvAbbrev.parentElement as HTMLElement);
    expect(screen.getByRole("tooltip")).toHaveTextContent(/Present Value/);
    fireEvent.keyDown(pvAbbrev, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    fireEvent.keyDown(pvAbbrev, { key: "Enter" });
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    fireEvent.blur(pvAbbrev);
    fireEvent.mouseLeave(pvAbbrev.parentElement as HTMLElement);
    fireEvent.focus(pvAbbrev);
    expect(screen.getByRole("tooltip")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Discount Rate (%)"), { target: { value: "0" } });
    expect(screen.getByText(/identical to a dollar in your hand today/)).toBeInTheDocument();
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        control: "discount_rate_pct",
        old_value: 8.5,
        new_value: 0,
      }),
    );

    fireEvent.change(screen.getByLabelText("Time Horizon (Years)"), { target: { value: "1" } });
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        control: "horizon_years",
        old_value: 10,
        new_value: 1,
      }),
    );

    fireEvent.change(screen.getByLabelText("Annual Expected Cash Flow"), {
      target: { value: "150000" },
    });
    expect(onEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        control: "annual_cash_flow",
        old_value: 120000,
        new_value: 150000,
      }),
    );
  });

  it("TimeValueLine re-syncs repeated external preset after slider drag and resets cleanly with zero events when reportEvents=false", () => {
    const onEvent = vi.fn();
    const onLocal = vi.fn();
    const { rerender } = render(
      <TimeValueLine
        props={TVM_PROPS}
        interactive
        reportEvents={false}
        onWidgetEvent={onEvent}
        onLocalChange={onLocal}
        externalDiscountRatePct={15}
        externalSyncToken={1}
        resetToken={0}
      />,
    );
    expect(screen.getByText("$602,252")).toBeInTheDocument();

    // Drag slider away from 15% to 5%
    fireEvent.change(screen.getByLabelText("Discount Rate (%)"), { target: { value: "5" } });
    expect(screen.getByText("$926,608")).toBeInTheDocument();
    expect(onLocal).toHaveBeenLastCalledWith(
      expect.objectContaining({ discountRatePct: 5, control: "discount_rate_pct" }),
    );

    // Re-select same 15% preset using incremented sync token -> must update back to $602,252
    rerender(
      <TimeValueLine
        props={TVM_PROPS}
        interactive
        reportEvents={false}
        onWidgetEvent={onEvent}
        onLocalChange={onLocal}
        externalDiscountRatePct={15}
        externalSyncToken={2}
        resetToken={0}
      />,
    );
    expect(screen.getByText("$602,252")).toBeInTheDocument();

    // Reset back to initial 8.5% -> $787,362
    rerender(
      <TimeValueLine
        props={TVM_PROPS}
        interactive
        reportEvents={false}
        onWidgetEvent={onEvent}
        onLocalChange={onLocal}
        externalDiscountRatePct={undefined}
        externalSyncToken={2}
        resetToken={1}
      />,
    );
    expect(screen.getByText("$787,362")).toBeInTheDocument();
    expect(onEvent).not.toHaveBeenCalled();
  });

  it("BondBuilder reacts to all four controls across premium, par, and discount states", () => {
    const onEvent = vi.fn();
    render(<BondBuilder props={BOND_PROPS} interactive reportEvents onWidgetEvent={onEvent} />);

    expect(screen.getByText("PREMIUM")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Market Yield (YTM %)"), { target: { value: "4.5" } });
    expect(screen.getByText("PAR")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Market Yield (YTM %)"), { target: { value: "6" } });
    expect(screen.getByText("DISCOUNT")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Face Value"), { target: { value: "2000" } });
    fireEvent.change(screen.getByLabelText("Annual Coupon Rate (%)"), { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText("Years to Maturity"), { target: { value: "20" } });

    expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({ control: "face_value" }));
    expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({ control: "coupon_rate_pct" }));
    expect(onEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        control: "maturity_years",
        old_value: 10,
        new_value: 20,
      }),
    );
  });

  it("WaccAssembler fills in live formula across all six inputs and warns at high debt weight", () => {
    const onEvent = vi.fn();
    render(<WaccAssembler props={WACC_PROPS} interactive reportEvents onWidgetEvent={onEvent} />);

    expect(screen.getByText(/Consequence of getting WACC inputs wrong/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Risk-Free Rate (%)"), { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText("Company Beta"), { target: { value: "1.1" } });
    fireEvent.change(screen.getByLabelText("Equity Risk Premium (%)"), { target: { value: "5.5" } });
    fireEvent.change(screen.getByLabelText("Pre-Tax Cost of Debt (%)"), {
      target: { value: "6.5" },
    });
    fireEvent.change(screen.getByLabelText("Marginal Corporate Tax Rate (%)"), {
      target: { value: "0" },
    });
    fireEvent.change(screen.getByLabelText("Debt Weight (%)"), { target: { value: "65" } });

    expect(screen.getByText(/Warning: High-leverage trap/)).toBeInTheDocument();
    expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({ control: "risk_free_rate_pct" }));
    expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({ control: "beta" }));
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({ control: "equity_risk_premium_pct" }),
    );
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({ control: "pre_tax_cost_of_debt_pct" }),
    );
    expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({ control: "tax_rate_pct" }));
    expect(onEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        control: "debt_weight_pct",
        old_value: 18,
        new_value: 65,
        output_snapshot: expect.objectContaining({ debt_weight_pct: 65, equity_weight_pct: 35 }),
      }),
    );
  });
});
