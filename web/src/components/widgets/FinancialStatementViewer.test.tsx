import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";
import { LessonWidgetProvider } from "@/components/studio/WidgetInteractionBar";
import { FinancialStatementViewer } from "./FinancialStatementViewer";

const LESSON = { lessonId: "acc-03-income-statement", stepId: "acc-03-income-statement--s1" };
const CLINIC_LESSON = { lessonId: "acc-02-cash-vs-profit", stepId: "acc-02-cash-vs-profit--s1" };

beforeEach(() => {
  window.sessionStorage.clear();
});

describe("FinancialStatementViewer", () => {
  it("checks spot_item selection and emits statement_spot", () => {
    const onAction = vi.fn();
    render(
      <LessonWidgetProvider value={LESSON}>
        <FinancialStatementViewer
          companyName="Peloton Interactive, Inc."
          filingBadge="2019 Prospectus"
          unitLabel="$ in millions"
          mode="spot_item"
          prompt="Click Gross Profit."
          targetRowKey="gross_profit"
          statements={[
            {
              id: "is",
              label: "Income Statement",
              periods: ["2018", "2019"],
              rows: [
                { key: "revenue", label: "Total Revenue", values: [435.0, 915.0], role: "line" },
                { key: "gross_profit", label: "Gross Profit", values: [189.6, 383.6], role: "subtotal" },
              ],
            },
          ]}
          onAction={onAction}
        />
      </LessonWidgetProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Gross Profit" }));
    expect(onAction).toHaveBeenCalledWith(
      "report_widget_interaction",
      expect.objectContaining({
        widget: "FinancialStatementViewer",
        interactionType: "statement_spot",
        outputs: { is_correct: 1 },
      }),
    );
  });

  it("checks fill_in input and emits reveal_answer on Show me the answer", () => {
    const onAction = vi.fn();
    render(
      <LessonWidgetProvider value={LESSON}>
        <FinancialStatementViewer
          companyName="The Coca-Cola Company"
          filingBadge="2019 Annual Filing"
          unitLabel="$ in millions"
          mode="fill_in"
          prompt="Compute 2019 Gross Profit."
          statements={[
            {
              id: "is",
              label: "Income Statement",
              periods: ["2019"],
              rows: [
                { key: "revenue", label: "Net Revenues", values: [37266], role: "line" },
                {
                  key: "gross_profit",
                  label: "Gross Profit",
                  values: [22647],
                  role: "subtotal",
                  editableIndices: [0],
                },
              ],
            },
          ]}
          onAction={onAction}
        />
      </LessonWidgetProvider>,
    );

    const input = screen.getByLabelText("Gross Profit for 2019");
    fireEvent.change(input, { target: { value: "22647" } });
    fireEvent.click(screen.getByRole("button", { name: /Check answer/i }));
    expect(onAction).toHaveBeenCalledWith(
      "report_widget_interaction",
      expect.objectContaining({
        interactionType: "statement_fill",
        outputs: { is_correct: 1 },
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: /Show me the answer/i }));
    expect(onAction).toHaveBeenCalledWith(
      "report_widget_interaction",
      expect.objectContaining({
        interactionType: "reveal_answer",
      }),
    );
  });

  it("updates 3-statement numbers deterministically in what_if mode", () => {
    render(
      <LessonWidgetProvider value={LESSON}>
        <FinancialStatementViewer
          companyName="Neighborhood Bakery"
          filingBadge="Credit Sales Scenario"
          isIllustrative
          unitLabel="$ thousands"
          mode="what_if"
          prompt="Increase uncollected credit sales and watch cash fall behind profit."
          drivers={[
            {
              key: "creditSalesUncollected",
              label: "Uncollected credit sales",
              value: 15,
              min: 0,
              max: 40,
              step: 5,
              unit: "$k",
            },
          ]}
          statements={[
            {
              id: "bs",
              label: "Balance Sheet",
              periods: ["End"],
              rows: [
                { key: "cash", label: "Cash", values: [15.4], role: "line" },
                { key: "total_assets", label: "Total Assets", values: [98.4], role: "total" },
              ],
            },
          ]}
        />
      </LessonWidgetProvider>,
    );

    expect(screen.getByText(/Illustrative Example/i)).toBeInTheDocument();
    const slider = screen.getByLabelText("Uncollected credit sales");
    fireEvent.change(slider, { target: { value: "30" } });
    expect(screen.getByText("3.4")).toBeInTheDocument();
  });

  it("uses scenarioBaseline and negative delta_ncwc sign for scaled worlds", () => {
    render(
      <LessonWidgetProvider value={LESSON}>
        <FinancialStatementViewer
          companyName="CloudFlow SaaS"
          filingBadge="Credit Sales Scenario"
          isIllustrative
          unitLabel="$ in thousands"
          mode="what_if"
          prompt="Slide credit sales and capex."
          scenarioBaseline={{
            revenue: 240,
            cogs: 90,
            sga: 80,
            depreciation: 10,
            interestExpense: 4,
            taxRate: 0.2,
            beginningCash: 50,
            beginningPpe: 100,
            beginningDebt: 40,
            beginningEquity: 110,
            creditSalesUncollected: 30,
            inventoryIncrease: 10,
            upfrontGiftCardsCash: 16,
            capex: 36,
            dividends: 8,
          }}
          drivers={[
            {
              key: "creditSalesUncollected",
              label: "Uncollected credit sales",
              value: 30,
              min: 0,
              max: 80,
              step: 10,
              unit: "$k",
            },
            {
              key: "capex",
              label: "New equipment bought",
              value: 36,
              min: 0,
              max: 80,
              step: 4,
              unit: "$k",
            },
          ]}
          statements={[
            {
              id: "cf",
              label: "Cash Flow Statement",
              periods: ["This Year"],
              rows: [
                { key: "net_income", label: "Net Income", values: [44.8], role: "line" },
                { key: "delta_ncwc", label: "Less cash tied up in Receivables & Inventory", values: [-24], role: "line" },
                { key: "capex_out", label: "Cash spent on new long-lasting equipment", values: [-36], role: "line" },
              ],
            },
            {
              id: "is",
              label: "Income Statement",
              periods: ["This Year"],
              rows: [{ key: "profit", label: "Net Income", values: [44.8], role: "total" }],
            },
            {
              id: "bs",
              label: "Balance Sheet",
              periods: ["Start", "End"],
              rows: [{ key: "cash", label: "Cash in bank", values: [50, 36.8], role: "line" }],
            },
          ]}
        />
      </LessonWidgetProvider>,
    );

    expect(screen.getByText("44.8")).toBeInTheDocument();
    expect(screen.getByText("(24)")).toBeInTheDocument();
    expect(screen.getByText("(36)")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("New equipment bought"), { target: { value: "44" } });
    expect(screen.getByText("(44)")).toBeInTheDocument();
  });

  it("highlights changed clinic rows, isolates sessionStorage per user, and resets cleanly", () => {
    const clinicStatements = [
      {
        id: "bs",
        label: "Balance sheet",
        periods: ["Month end"],
        rows: [
          { key: "cash", label: "Closing bank cash", values: [83000], role: "line" as const },
          { key: "ar", label: "Money customers owe", values: [20000], role: "line" as const },
        ],
      },
      {
        id: "is",
        label: "Income statement",
        periods: ["This month"],
        rows: [
          { key: "revenue", label: "Work earned", values: [30000], role: "line" as const },
          { key: "profit", label: "Profit", values: [18000], role: "total" as const },
        ],
      },
      {
        id: "cf",
        label: "Cash flow statement",
        periods: ["This month"],
        rows: [
          { key: "cfo", label: "Cash from running the clinic", values: [-2000], role: "subtotal" as const },
          { key: "closing_cash", label: "Closing bank cash", values: [83000], role: "total" as const },
        ],
      },
    ];
    const clinicBaseline = {
      revenue: 30000,
      cogs: 0,
      sga: 12000,
      depreciation: 0,
      interestExpense: 0,
      taxRate: 0,
      beginningCash: 100000,
      beginningPpe: 0,
      beginningDebt: 0,
      beginningEquity: 100000,
      creditSalesUncollected: 20000,
      inventoryIncrease: 0,
      upfrontGiftCardsCash: 0,
      capex: 15000,
      dividends: 0,
    };
    const clinicDrivers = [
      {
        key: "creditSalesUncollected",
        label: "Invoice payment timing",
        value: 20000,
        min: 0,
        max: 20000,
        step: 20000,
        unit: "USD",
      },
    ];
    const userA: DiversifiedAuthState = {
      enabled: true,
      loading: false,
      user: { id: "user_clinic_a", email: "a@example.com", firstName: "A", lastName: "One" },
    };
    const userB: DiversifiedAuthState = {
      enabled: true,
      loading: false,
      user: { id: "user_clinic_b", email: "b@example.com", firstName: "B", lastName: "Two" },
    };

    const first = render(
      <DiversifiedAuthContext.Provider value={userA}>
        <LessonWidgetProvider value={CLINIC_LESSON}>
          <FinancialStatementViewer
            companyName="Northside Clinic"
            filingBadge="Fictional Month 1"
            scenarioKey="clinic-invoice"
            scenarioBaseline={clinicBaseline}
            isIllustrative
            unitLabel="USD for the month"
            mode="what_if"
            prompt="Compare paid next month vs paid this month."
            drivers={clinicDrivers}
            statements={clinicStatements}
          />
        </LessonWidgetProvider>
      </DiversifiedAuthContext.Provider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Paid this month" }));
    expect(screen.getByText(/Bank cash: \$103,000/i)).toBeInTheDocument();
    expect(
      screen.getByText(/moves \$20,000 out of Money customers owe \(\$0\) into Closing bank cash \(\$103,000\)/i),
    ).toBeInTheDocument();
    expect(first.container.querySelector('[data-changed-row="cash"]')).toBeInTheDocument();
    expect(first.container.querySelector('[data-changed-row="ar"]')).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Cash flow statement/i })).toHaveTextContent(/changed/i);
    expect(window.sessionStorage.getItem("clinic-invoice-payment:user_clinic_a")).toBe("this-month");
    first.unmount();

    // User B does not inherit User A's paid toggle state
    const second = render(
      <DiversifiedAuthContext.Provider value={userB}>
        <LessonWidgetProvider value={CLINIC_LESSON}>
          <FinancialStatementViewer
            companyName="Northside Clinic"
            filingBadge="Fictional Month 1"
            scenarioKey="clinic-invoice"
            scenarioBaseline={clinicBaseline}
            isIllustrative
            unitLabel="USD for the month"
            mode="what_if"
            prompt="Compare paid next month vs paid this month."
            drivers={clinicDrivers}
            statements={clinicStatements}
          />
        </LessonWidgetProvider>
      </DiversifiedAuthContext.Provider>,
    );
    expect(screen.getByText(/Bank cash: \$83,000/i)).toBeInTheDocument();
    second.unmount();

    // Reset clears both UI state and User A's scoped sessionStorage
    const third = render(
      <DiversifiedAuthContext.Provider value={userA}>
        <LessonWidgetProvider value={CLINIC_LESSON}>
          <FinancialStatementViewer
            companyName="Northside Clinic"
            filingBadge="Fictional Month 1"
            scenarioKey="clinic-invoice"
            scenarioBaseline={clinicBaseline}
            isIllustrative
            unitLabel="USD for the month"
            mode="what_if"
            prompt="Compare paid next month vs paid this month."
            drivers={clinicDrivers}
            statements={clinicStatements}
          />
        </LessonWidgetProvider>
      </DiversifiedAuthContext.Provider>,
    );
    expect(screen.getByText(/Bank cash: \$103,000/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Reset numbers/i }));
    expect(screen.getByText(/Bank cash: \$83,000/i)).toBeInTheDocument();
    expect(third.container.querySelector('[data-changed-row="cash"]')).toBeNull();
    expect(window.sessionStorage.getItem("clinic-invoice-payment:user_clinic_a")).toBeNull();
  });
});
