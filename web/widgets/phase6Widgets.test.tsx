import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AccrualVsCash from "@widgets/AccrualVsCash";
import CashFlowWaterfall from "@widgets/CashFlowWaterfall";
import CostOfEquityBuilder from "@widgets/CostOfEquityBuilder";
import CountryRiskMap from "@widgets/CountryRiskMap";
import MultiplesComparator from "@widgets/MultiplesComparator";
import RatioDrilldown from "@widgets/RatioDrilldown";
import RiskFreePicker from "@widgets/RiskFreePicker";
import SensitivityTornado from "@widgets/SensitivityTornado";
import StatementSorter from "@widgets/StatementSorter";
import ValuationModel from "@widgets/ValuationModel";
import type {
  AccrualVsCashProps,
  CashFlowWaterfallProps,
  CostOfEquityBuilderProps,
  CountryRiskMapProps,
  MultiplesComparatorProps,
  RatioDrilldownProps,
  RiskFreePickerProps,
  SensitivityTornadoProps,
  StatementSorterProps,
  ValuationModelProps,
} from "@/generated/widgets";

const STATEMENT_SORTER_PROPS: StatementSorterProps = {
  title: "Sort Unfamiliar Filing Line Items",
  explanation: "Place each real filing line item into its statement and category.",
  initial_placements: {},
  buckets: [
    {
      bucket_id: "bs_liability",
      statement: "balance_sheet",
      label: "Balance Sheet — Liability",
      short_hint: "Obligation owed to customers or lenders",
    },
    {
      bucket_id: "is_revenue",
      statement: "income_statement",
      label: "Income Statement — Revenue",
      short_hint: "Earned sales during the period",
    },
    {
      bucket_id: "cf_investing",
      statement: "cash_flow",
      label: "Cash Flow — Investing",
      short_hint: "Cash spent on long-term assets",
    },
  ],
  items: [
    {
      item_id: "deferred_rev",
      label: "Deferred Revenue (Customer Prepayments)",
      company_context: "Netflix annual gift-card & prepaid subscriptions",
      amount_label: "$925M",
      correct_statement: "balance_sheet",
      correct_bucket_id: "bs_liability",
      why_here: "Cash arrived before service was delivered, creating an obligation on the Balance Sheet.",
      common_trap: "Booking cash collected in advance as Income Statement revenue inflates today's earnings.",
    },
    {
      item_id: "capex_line",
      label: "Purchases of Property, Plant & Equipment",
      company_context: "Coca-Cola bottling and production equipment",
      amount_label: "$2,054M",
      correct_statement: "cash_flow",
      correct_bucket_id: "cf_investing",
      why_here: "Cash outflow for multi-year productive assets belongs in Investing Cash Flows.",
      common_trap: "Expensing all CapEx immediately on the Income Statement hides multi-year asset life.",
    },
  ],
};

const ACCRUAL_PROPS: AccrualVsCashProps = {
  title: "Accrual Earnings vs. Cash Flow Over Four Quarters",
  explanation: "Step quarter by quarter through the same outpatient clinic transactions.",
  business_label: "Harborview Outpatient Clinic",
  unit_label: "$ in thousands",
  initial_period_index: 0,
  periods: [
    {
      period_id: "q1",
      label: "Q1",
      headline: "Annual corporate wellness retainer collected upfront",
      transactions: ["Collected $240k upfront for a 4-quarter wellness contract"],
      accrual_revenue: 60,
      accrual_expense: 45,
      accrual_profit: 15,
      cash_inflow: 240,
      cash_outflow: 45,
      net_cash_flow: 195,
      ending_cash: 195,
      ending_receivables: 0,
      ending_deferred_revenue: 180,
      gap_explanation: "Cash jumped $195k while accrual profit is $15k because 3 quarters are still unearned.",
      consequence_note: "Confusing upfront cash with quarterly profit overstates recurring earnings by 13x.",
    },
    {
      period_id: "q2",
      label: "Q2",
      headline: "Billed insurer $120k with 60-day payment lag",
      transactions: ["Delivered $120k procedures on insurer credit"],
      accrual_revenue: 180,
      accrual_expense: 90,
      accrual_profit: 90,
      cash_inflow: 30,
      cash_outflow: 90,
      net_cash_flow: -60,
      ending_cash: 135,
      ending_receivables: 90,
      ending_deferred_revenue: 120,
      gap_explanation: "Accrual profit rose to $90k while cash fell $60k because receivables grew.",
      consequence_note: "Profitable clinics can still run out of payroll cash when receivables balloon.",
    },
  ],
};

const RISK_FREE_PROPS: RiskFreePickerProps = {
  title: "Clean Risk-Free Rate by Currency",
  explanation: "Subtract sovereign default spread from government bond yields.",
  as_of: "January 2026",
  initial_country: "United States",
  deduct_default_spread: true,
  countries: [
    {
      country: "United States",
      currency: "USD",
      moodys_rating: "Aaa",
      govt_bond_yield_pct: 4.25,
      default_spread_pct: 0.0,
      reasoning: "Aaa sovereign carries zero default spread.",
    },
    {
      country: "Brazil",
      currency: "BRL",
      moodys_rating: "Ba1",
      govt_bond_yield_pct: 11.5,
      default_spread_pct: 2.65,
      reasoning: "Ba1 rating embeds 2.65% default spread inside the 11.50% local bond yield.",
    },
  ],
};

const COUNTRY_RISK_PROPS: CountryRiskMapProps = {
  title: "Country Risk Premium & Equity Risk Premium Buildup",
  explanation: "Compare mature-market ERP and country risk premiums across markets.",
  as_of: "January 2026",
  mature_market_erp_pct: 4.23,
  initial_country: "Brazil",
  initial_revenue_exposure_pct: 100,
  countries: [
    {
      country: "United States",
      region: "North America",
      moodys_rating: "Aaa",
      default_spread_pct: 0,
      country_risk_premium_pct: 0,
      total_erp_pct: 4.23,
      corporate_tax_rate_pct: 25,
    },
    {
      country: "Brazil",
      region: "Latin America",
      moodys_rating: "Ba1",
      default_spread_pct: 2.65,
      country_risk_premium_pct: 3.41,
      total_erp_pct: 7.64,
      corporate_tax_rate_pct: 34,
    },
  ],
};

const COST_OF_EQUITY_PROPS: CostOfEquityBuilderProps = {
  title: "Build Cost of Equity (CAPM)",
  explanation: "Combine risk-free rate, beta, and equity risk premium.",
  company_label: "Netflix, Inc. (NFLX)",
  risk_free_rate_pct: 4.25,
  beta: 1.18,
  equity_risk_premium_pct: 4.23,
  guides: [
    {
      control: "risk_free_rate_pct",
      label: "Risk-Free Rate",
      where_it_comes_from: "10-year default-free government bond rate in the valuation currency.",
      common_mistake: "Mixing USD risk-free rates with INR cash flows.",
    },
    {
      control: "beta",
      label: "Beta",
      where_it_comes_from: "Bottom-up industry unlevered beta relevered for company D/E.",
      common_mistake: "Using a noisy 2-year regression beta.",
    },
    {
      control: "equity_risk_premium_pct",
      label: "ERP",
      where_it_comes_from: "Implied forward-looking ERP from Damodaran's January 2026 update.",
      common_mistake: "Using historical arithmetic averages blindly.",
    },
  ],
};

const WATERFALL_PROPS: CashFlowWaterfallProps = {
  title: "From Revenue to Free Cash Flow to the Firm (FCFF)",
  explanation: "Step from Coca-Cola revenue to after-tax EBIT and FCFF.",
  company_label: "The Coca-Cola Company (KO)",
  unit_label: "$ in millions",
  revenue: 37266,
  operating_margin_pct: 27.06,
  tax_rate_pct: 25,
  da_pct_of_revenue: 3.66,
  capex_pct_of_revenue: 5.51,
  wc_change_pct_of_revenue: 0.94,
};

const VALUATION_PROPS: ValuationModelProps = {
  title: "Intrinsic Valuation Model (5-Year FCFF DCF)",
  explanation: "Adjust operating assumptions and inspect intrinsic value per share.",
  currency_symbol: "$",
  unit_label: "$ in millions",
  share_unit_label: "per share",
  risk_free_rate_reference_pct: 4.25,
  active_preset_id: "coca_cola",
  company_name: "The Coca-Cola Company",
  ticker: "KO",
  filing_source: "FY2019 Form 10-K",
  base_revenue: 37266,
  revenue_growth_yr1_5_pct: 4.5,
  target_operating_margin_pct: 27.5,
  tax_rate_pct: 25,
  sales_to_capital_ratio: 1.8,
  wacc_pct: 7.0,
  terminal_growth_pct: 3.0,
  terminal_roic_pct: 15.0,
  excess_cash: 11175,
  debt: 42763,
  shares_outstanding: 4314,
  current_market_price: 55.35,
  presets: [
    {
      preset_id: "coca_cola",
      company_name: "The Coca-Cola Company",
      ticker: "KO",
      filing_source: "FY2019 Form 10-K",
      unit_label: "$ in millions",
      share_unit_label: "per share",
      base_revenue: 37266,
      revenue_growth_yr1_5_pct: 4.5,
      target_operating_margin_pct: 27.5,
      tax_rate_pct: 25,
      sales_to_capital_ratio: 1.8,
      wacc_pct: 7.0,
      terminal_growth_pct: 3.0,
      terminal_roic_pct: 15.0,
      excess_cash: 11175,
      debt: 42763,
      shares_outstanding: 4314,
      current_market_price: 55.35,
    },
    {
      preset_id: "harborview_clinic",
      company_name: "Harborview Outpatient Clinic",
      ticker: "OWNER",
      filing_source: "Owner Operating P&L",
      unit_label: "$ in thousands",
      share_unit_label: "per 1% unit",
      base_revenue: 4800,
      revenue_growth_yr1_5_pct: 6.0,
      target_operating_margin_pct: 22.0,
      tax_rate_pct: 26.0,
      sales_to_capital_ratio: 2.2,
      wacc_pct: 10.0,
      terminal_growth_pct: 3.0,
      terminal_roic_pct: 14.0,
      excess_cash: 620,
      debt: 1450,
      shares_outstanding: 100,
      current_market_price: 68.0,
    },
  ],
};

const TORNADO_PROPS: SensitivityTornadoProps = {
  title: "What Actually Drives Intrinsic Value?",
  explanation: "Rank valuation inputs from widest to narrowest impact.",
  company_label: "Harborview Outpatient Clinic",
  currency_symbol: "$",
  share_unit_label: "per 1% unit",
  base_revenue: 4800,
  revenue_growth_yr1_5_pct: 6.0,
  target_operating_margin_pct: 22.0,
  tax_rate_pct: 26.0,
  sales_to_capital_ratio: 2.2,
  wacc_pct: 10.0,
  terminal_growth_pct: 3.0,
  terminal_roic_pct: 14.0,
  excess_cash: 620,
  debt: 1450,
  shares_outstanding: 100,
  current_market_price: 68.0,
  shock_scale: 1.0,
  selected_driver: "wacc_pct",
};

const MULTIPLES_PROPS: MultiplesComparatorProps = {
  title: "When a 'Cheap' Multiple Stops Looking Cheap",
  explanation: "Compare P/E and EV/EBITDA across peers and inspect companion fundamentals.",
  sector_label: "Beverages & Branded Consumer Peers",
  as_of: "January 2026",
  initial_metric: "pe",
  initial_target_ticker: "KHC",
  adjust_for_fundamentals: false,
  target_growth_override_pct: 2.2,
  target_wacc_override_pct: 7.4,
  peers: [
    {
      ticker: "KO",
      name: "The Coca-Cola Company",
      pe_ratio: 24.5,
      ev_ebitda: 19.2,
      expected_growth_pct: 5.5,
      roic_pct: 17.4,
      wacc_pct: 6.5,
      payout_ratio_pct: 72,
      story_note: "Global concentrate franchise with strong pricing power.",
    },
    {
      ticker: "KHC",
      name: "Kraft Heinz",
      pe_ratio: 11.2,
      ev_ebitda: 9.8,
      expected_growth_pct: 2.2,
      roic_pct: 7.8,
      wacc_pct: 7.4,
      payout_ratio_pct: 55,
      story_note: "Low multiple reflects slow growth and heavy debt burden.",
    },
  ],
};

const RATIO_PROPS: RatioDrilldownProps = {
  title: "Trace Any Ratio Back to the Filing",
  explanation: "Select a company and ratio to trace numerator and denominator to real lines.",
  initial_company_id: "netflix",
  initial_ratio_key: "interest_coverage",
  initial_stress_pct: 0,
  companies: [
    {
      company_id: "netflix",
      name: "Netflix, Inc.",
      ticker: "NFLX",
      filing_label: "FY2019 Form 10-K",
      unit_label: "$ in millions",
      ratios: [
        {
          ratio_key: "interest_coverage",
          label: "Interest Coverage Ratio",
          formula_text: "EBIT / Interest Expense",
          numerator_label: "Operating Income (EBIT)",
          numerator_statement: "Income Statement",
          numerator_value: 2604,
          denominator_label: "Interest Expense",
          denominator_statement: "Income Statement",
          denominator_value: 626,
          is_percentage: false,
          unit_suffix: "x",
          what_it_answers: "How many times operating profit covers annual interest payments.",
          danger_threshold: 3.0,
          danger_when_below: true,
          danger_message: "Falling below 3x pushes synthetic credit ratings toward junk spreads.",
        },
        {
          ratio_key: "operating_margin_pct",
          label: "Operating Margin (EBIT %)",
          formula_text: "EBIT / Revenue",
          numerator_label: "Operating Income (EBIT)",
          numerator_statement: "Income Statement",
          numerator_value: 2604,
          denominator_label: "Total Revenue",
          denominator_statement: "Income Statement",
          denominator_value: 20156,
          is_percentage: true,
          unit_suffix: "%",
          what_it_answers: "Operating profit earned on every dollar of subscription revenue.",
          danger_threshold: 10.0,
          danger_when_below: true,
          danger_message: "Operating margin below 10% squeezes free cash flow headroom.",
        },
      ],
    },
  ],
};

describe("Phase 6 interactive React widgets", () => {
  it("StatementSorter sorts items with immediate consequence explanation and emits place_item", () => {
    const onEvent = vi.fn();
    render(
      <StatementSorter
        props={STATEMENT_SORTER_PROPS}
        interactive={true}
        reportEvents={true}
        onWidgetEvent={onEvent}
      />,
    );
    expect(screen.getByText("Sort Unfamiliar Filing Line Items")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Income Statement — Revenue/i }));
    expect(screen.getByText(/inflates today's earnings/i)).toBeInTheDocument();
    expect(screen.getByText(/Common mistake:/i)).toBeInTheDocument();
    expect(screen.queryByText(/creating an obligation on the Balance Sheet/i)).not.toBeInTheDocument();
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        control: "place_item",
        new_value: "deferred_rev:is_revenue",
        output_snapshot: expect.objectContaining({
          item_id: "deferred_rev",
          chosen_bucket_id: "is_revenue",
          is_correct: false,
        }),
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: /Balance Sheet — Liability/i }));
    expect(screen.getByText(/creating an obligation on the Balance Sheet/i)).toBeInTheDocument();
    expect(screen.getByText(/Mistake avoided:/i)).toBeInTheDocument();
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        control: "place_item",
        new_value: "deferred_rev:bs_liability",
        output_snapshot: expect.objectContaining({
          item_id: "deferred_rev",
          chosen_bucket_id: "bs_liability",
          is_correct: true,
          correct_count: 1,
        }),
      }),
    );
  });

  it("StatementSorter restores persisted initial_placements on remount (T6)", () => {
    render(
      <StatementSorter
        props={{ ...STATEMENT_SORTER_PROPS, initial_placements: { deferred_rev: "bs_liability" } }}
        interactive={true}
        reportEvents={true}
        onWidgetEvent={vi.fn()}
      />,
    );
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    expect(screen.getByText("Sorted")).toBeInTheDocument();
  });

  it("AccrualVsCash steps quarters, compares accrual vs cash, and emits step_period", () => {
    const onEvent = vi.fn();
    render(
      <AccrualVsCash
        props={ACCRUAL_PROPS}
        interactive={true}
        reportEvents={true}
        onWidgetEvent={onEvent}
      />,
    );
    expect(screen.getByText(/Harborview Outpatient Clinic/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Q2" }));
    expect(screen.getByText(/receivables grew/i)).toBeInTheDocument();
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({ control: "step_period", new_value: 1 }),
    );
  });

  it("RiskFreePicker subtracts default spread for Brazil and warns when spread deduction is off", () => {
    const onEvent = vi.fn();
    render(
      <RiskFreePicker
        props={RISK_FREE_PROPS}
        interactive={true}
        reportEvents={true}
        onWidgetEvent={onEvent}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Brazil/i }));
    expect(screen.getByText("8.85%")).toBeInTheDocument();
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        control: "country_select",
        new_value: "Brazil",
        output_snapshot: expect.objectContaining({ clean_risk_free_rate_pct: 8.85 }),
      }),
    );

    const toggle = screen.getByRole("button", { name: /Default spread deducted/i });
    fireEvent.click(toggle);
    expect(screen.getByText(/Double-counting default risk/i)).toBeInTheDocument();
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({ control: "deduct_default_spread", new_value: false }),
    );
  });

  it("CountryRiskMap switches countries and updates revenue-weighted ERP", () => {
    const onEvent = vi.fn();
    render(
      <CountryRiskMap
        props={COUNTRY_RISK_PROPS}
        interactive={true}
        reportEvents={true}
        onWidgetEvent={onEvent}
      />,
    );
    const slider = screen.getByRole("slider", { name: "Country Revenue Exposure (%)" });
    fireEvent.change(slider, { target: { value: "50" } });
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        control: "revenue_exposure_pct",
        new_value: 50,
        output_snapshot: expect.objectContaining({ blended_erp_pct: 5.94 }),
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: /United States/i }));
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        control: "country_select",
        new_value: "United States",
        output_snapshot: expect.objectContaining({ blended_erp_pct: 4.23 }),
      }),
    );
  });

  it("CostOfEquityBuilder updates CAPM live and opens where-it-comes-from guide", () => {
    const onEvent = vi.fn();
    render(
      <CostOfEquityBuilder
        props={COST_OF_EQUITY_PROPS}
        interactive={true}
        reportEvents={true}
        onWidgetEvent={onEvent}
      />,
    );
    const betaSlider = screen.getByRole("slider", { name: "Company Beta" });
    fireEvent.change(betaSlider, { target: { value: "1.15" } });
    expect(screen.getAllByText("9.11%").length).toBeGreaterThanOrEqual(1);
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        control: "beta",
        new_value: 1.15,
        output_snapshot: expect.objectContaining({ cost_of_equity_pct: 9.1145 }),
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: /Where does Beta come from/i }));
    expect(screen.getByText(/Bottom-up industry unlevered beta/i)).toBeInTheDocument();
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({ control: "inspect_guide", new_value: "beta" }),
    );
  });

  it("CashFlowWaterfall recomputes Coca-Cola FCFF identically to core/finance when CapEx changes", () => {
    const onEvent = vi.fn();
    render(
      <CashFlowWaterfall
        props={WATERFALL_PROPS}
        interactive={true}
        reportEvents={true}
        onWidgetEvent={onEvent}
      />,
    );
    const capexSlider = screen.getByRole("slider", {
      name: "Capital Expenditures (% of Revenue)",
    });
    fireEvent.change(capexSlider, { target: { value: "8" } });
    expect(screen.getAllByText("$5,595").length).toBeGreaterThanOrEqual(1);
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        control: "capex_pct_of_revenue",
        new_value: 8,
        output_snapshot: expect.objectContaining({
          after_tax_ebit: 7563.13,
          net_reinvestment: 1967.64,
          fcff: 5595.49,
        }),
      }),
    );
  });

  it("ValuationModel switches presets, computes exact Harborview Clinic value, and flags g > Rf and g >= WACC", () => {
    const onEvent = vi.fn();
    render(
      <ValuationModel
        props={VALUATION_PROPS}
        interactive={true}
        reportEvents={true}
        onWidgetEvent={onEvent}
      />,
    );
    expect(screen.getByTestId("valuation-value-per-share")).toHaveTextContent("$32.63");

    // Switch preset to Harborview Outpatient Clinic
    fireEvent.click(screen.getByRole("button", { name: /Harborview Outpatient Clinic/i }));
    expect(screen.getByTestId("valuation-value-per-share")).toHaveTextContent("$96.25");
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        control: "preset_id",
        new_value: "harborview_clinic",
        output_snapshot: expect.objectContaining({
          value_per_share: 96.25,
          valuation_status: "undervalued",
        }),
      }),
    );

    // Move terminal growth slider above 4.25% Rf -> shows perpetual growth warning
    const terminalGrowthSlider = screen.getByRole("slider", { name: "Terminal Growth Rate (%)" });
    fireEvent.change(terminalGrowthSlider, { target: { value: "5.5" } });
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({ control: "terminal_growth_pct", new_value: 5.5 }),
    );
    expect(screen.getByText(/Terminal growth exceeds the risk-free rate/i)).toBeInTheDocument();
    expect(screen.getByText(/above the currency's risk-free rate \(4\.25%\)/i)).toBeInTheDocument();

    // Move WACC slider down below terminal growth -> shows Gordon denominator break warning
    const waccSlider = screen.getByRole("slider", { name: "WACC (%)" });
    fireEvent.change(waccSlider, { target: { value: "5" } });
    expect(screen.getByTestId("valuation-value-per-share")).toHaveTextContent("Undefined");
    expect(screen.getByText(/Terminal growth must be below WACC/i)).toBeInTheDocument();
    expect(screen.getByText(/g ≥ WACC breaks model/i)).toBeInTheDocument();
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        control: "wacc_pct",
        new_value: 5,
        output_snapshot: expect.objectContaining({
          valid_model: false,
          valuation_status: "invalid_terminal_growth",
        }),
      }),
    );
  });

  it("SensitivityTornado ranks drivers, scales shocks, and selects a driver for inspection", () => {
    const onEvent = vi.fn();
    render(
      <SensitivityTornado
        props={TORNADO_PROPS}
        interactive={true}
        reportEvents={true}
        onWidgetEvent={onEvent}
      />,
    );
    expect(screen.getByText("$96.25")).toBeInTheDocument();

    const shockSlider = screen.getByRole("slider", { name: "Uncertainty Shock Scale" });
    fireEvent.change(shockSlider, { target: { value: "1.5" } });
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({ control: "shock_scale", new_value: 1.5 }),
    );

    fireEvent.click(screen.getByRole("button", { name: /Target Operating Margin/i }));
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        control: "select_driver",
        new_value: "target_operating_margin_pct",
      }),
    );
  });

  it("MultiplesComparator toggles P/E vs EV/EBITDA and exposes fundamental cheap-trap adjustments", () => {
    const onEvent = vi.fn();
    render(
      <MultiplesComparator
        props={MULTIPLES_PROPS}
        interactive={true}
        reportEvents={true}
        onWidgetEvent={onEvent}
      />,
    );
    fireEvent.click(screen.getByRole("tab", { name: /EV\/EBITDA/i }));
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({ control: "metric_toggle", new_value: "ev_ebitda" }),
    );
    expect(screen.getByText("Cheap Trap Detected")).toBeInTheDocument();

    const adjustToggle = screen.getByRole("button", { name: /Adjust for Growth & Quality/i });
    fireEvent.click(adjustToggle);
    expect(screen.getByText("Companion Adjustment: ON")).toBeInTheDocument();
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({ control: "adjust_for_fundamentals", new_value: true }),
    );
  });

  it("RatioDrilldown switches ratios, stresses numerator, and disables controls when interactive=false", () => {
    const onEvent = vi.fn();
    const { rerender } = render(
      <RatioDrilldown
        props={RATIO_PROPS}
        interactive={true}
        reportEvents={true}
        onWidgetEvent={onEvent}
      />,
    );
    fireEvent.click(screen.getByRole("tab", { name: /Operating Margin/i }));
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({ control: "ratio_select", new_value: "operating_margin_pct" }),
    );

    const stressSlider = screen.getByRole("slider", { name: "Numerator Stress (%)" });
    fireEvent.change(stressSlider, { target: { value: "-25" } });
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        control: "numerator_stress_pct",
        new_value: -25,
        output_snapshot: expect.objectContaining({ in_danger_zone: true }),
      }),
    );
    expect(screen.getByText(/Threshold breached/i)).toBeInTheDocument();

    rerender(
      <RatioDrilldown
        props={RATIO_PROPS}
        interactive={false}
        reportEvents={false}
        onWidgetEvent={onEvent}
      />,
    );
    expect(screen.getByRole("slider", { name: "Numerator Stress (%)" })).toBeDisabled();
  });
});
