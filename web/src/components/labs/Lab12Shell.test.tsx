import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DISABLED_AUTH_STATE, DiversifiedAuthContext } from "@/components/auth/authContext";
import { VISUAL_CATALOG_ID } from "@/components/visuals";
import type {
  CompanyCardView,
  LabCarryoverContext,
  LabListResponse,
  LabWorkspaceView,
} from "@/generated/api";
import type { VisualSurfaceSnapshot } from "@/generated/visuals";
import { assertNoJargon } from "@/test/assertNoJargon";
import { LabShell } from "./LabShell";

const bffGet = vi.fn();
const bffPost = vi.fn();
const bffPostStream = vi.fn();

vi.mock("@/lib/bff", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bff")>();
  return {
    ...actual,
    bffGet: (...args: unknown[]) => bffGet(...args),
    bffPost: (...args: unknown[]) => bffPost(...args),
    bffPostStream: (...args: unknown[]) => bffPostStream(...args),
  };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

afterEach(() => {
  bffGet.mockReset();
  bffPost.mockReset();
  bffPostStream.mockReset();
  window.localStorage.clear();
});

function makeCompany(
  ticker: string,
  name: string,
  isStarter: boolean,
  peer11: string,
  peer12: string,
): CompanyCardView {
  return {
    ticker,
    name,
    archetype: "inventory_lease_heavy",
    sector: "Consumer",
    is_starter: isStarter,
    starter_order: isStarter ? 1 : null,
    complexity_note: null,
    fiscal_year_label: "FY2025",
    filing_date: "2026-02-05",
    accession_number: "0001058090-26-000012",
    edgar_url: "https://www.sec.gov/edgar/browse/",
    units_note: "USD millions",
    contrast_peer_1_1: peer11,
    contrast_peer_1_2: peer12,
  };
}

const CMG = makeCompany("CMG", "Chipotle Mexican Grill", true, "COST", "DAL");
const DAL = makeCompany("DAL", "Delta Air Lines", false, "COST", "CMG");
const COST = makeCompany("COST", "Costco Wholesale", true, "NVDA", "XOM");
const XOM = makeCompany("XOM", "Exxon Mobil", false, "MSFT", "COST");

function makeLab12List(overrides: Partial<LabListResponse> = {}): LabListResponse {
  return {
    anchor: {
      user_id: "offline-learner",
      ticker: "CMG",
      selected_at: "2026-03-01T12:00:00Z",
      updated_at: "2026-03-01T12:00:00Z",
    },
    starter_companies: [COST, CMG],
    all_companies: [COST, CMG, XOM, DAL],
    labs: [
      {
        lab: {
          lab_id: "lab.1_2",
          track_id: "track.1_accounting",
          class_number: 1,
          after_session_id: "session.1_06a_financial_ratios_illustrations",
          title: "Lab 1.2: First-Pass Stock Screen — Would You Lend or Own?",
          summary: "Clean up leases, R&D, SBC, and stress-test coverage before making a lender and owner call.",
          is_class_gate: true,
          allowed_concept_ids: [
            "concept.accounting_inconsistencies",
            "concept.financial_ratios",
          ],
          starter_macro: "lab_workspace",
        },
        unlocked: true,
        offered: true,
        completed: false,
        skipped: false,
        status: "in_progress",
        locked_reason: null,
        latest_brief_id: null,
        next_lesson_session_id: "session.2_00_preview",
      },
    ],
    ...overrides,
  };
}

function makeLab12Surface(): VisualSurfaceSnapshot {
  return {
    surface_id: "surf.lab_1_2_cmg_dal",
    catalog_id: VISUAL_CATALOG_ID,
    mode: "lab",
    title: "First-Pass Stock Screen — Chipotle Mexican Grill (CMG) vs. DAL",
    components: [
      {
        id: "stage_lab1_2",
        component: "VisualStage",
        title: "First-Pass Stock Screen — Chipotle Mexican Grill (CMG) vs. Delta Air Lines (DAL)",
        subtitle: "FY2025 · USD millions · Class 1 Gate",
        mode: "lab",
        children: ["metrics_lab1_2", "controls_lab1_2", "tbl_lab1_2", "chart_lab1_2", "decision_lab1_2"],
      },
      {
        id: "metrics_lab1_2",
        component: "MetricStrip",
        items: [
          {
            label: "Basis B ROIC",
            value: { "@path": "/computed/basis_b_roic_after_tax_pct" },
            unit: "%",
            delta: null,
            tone: "positive",
          },
          {
            label: "All-In Coverage",
            value: { "@path": "/computed/all_in_interest_coverage" },
            unit: "x",
            delta: null,
            tone: "positive",
          },
          {
            label: "Stressed Coverage",
            value: { "@path": "/computed/stressed_all_in_interest_coverage" },
            unit: "x",
            delta: null,
            tone: "positive",
          },
        ],
      },
      {
        id: "controls_lab1_2",
        component: "ControlGroup",
        title: "Accounting Cleanup & Revenue Shock Controls",
        controls: [
          {
            control_id: "ctrl_shock_pct",
            label: "Revenue Shock (%)",
            control_kind: "slider",
            binding: { "@path": "/inputs/shock_pct" },
            min_value: -30,
            max_value: 0,
            step: 5,
            unit: "%",
            options: [],
          },
          {
            control_id: "ctrl_leases",
            label: "Include Leases (Basis B)",
            control_kind: "toggle",
            binding: { "@path": "/inputs/include_lease_basis_b" },
            min_value: null,
            max_value: null,
            step: null,
            unit: null,
            options: [],
          },
        ],
      },
      {
        id: "tbl_lab1_2",
        component: "ComparisonTable",
        title: "Audited SEC 10-K Screen Lines",
        columns: ["10-K Line Item ($M)", "CMG", "DAL"],
        rows: [
          {
            row_id: "row.ebit",
            label: "Operating Income (EBIT)",
            cells: [
              { "@path": "/computed/line_ebit_anchor_m" },
              { "@path": "/computed/line_ebit_peer_m" },
            ],
            highlight: null,
            taggable: true,
          },
        ],
        flow_links: [],
      },
      {
        id: "chart_lab1_2",
        component: "ChartSeries",
        title: "CMG -20% Revenue Stress & SBC Cash Impact ($M)",
        chart_mode: "grouped",
        points: [
          { label: "Lease-Adj EBIT", value: { "@path": "/computed/lease_adjusted_ebit" }, series: null },
          { label: "Stressed EBIT", value: { "@path": "/computed/stressed_ebit" }, series: null },
        ],
      },
      {
        id: "decision_lab1_2",
        component: "DecisionPrompt",
        prompt: "Commit your Lender verdict (Safe Cushion / Watch Leverage / Fragile Credit):",
        verdict_options: ["Safe Cushion", "Watch Leverage", "Fragile Credit"],
        verdict_binding: { "@path": "/inputs/verdict" },
        evidence_paths: [
          { "@path": "/computed/basis_b_roic_after_tax_pct" },
          { "@path": "/computed/stressed_all_in_interest_coverage" },
        ],
        falsifier_binding: { "@path": "/inputs/falsifier" },
        action_name: "commit_lab_verdict",
      },
    ],
    data_model: [
      { path: "/inputs/shock_pct", value: -20 },
      { path: "/inputs/include_lease_basis_b", value: true },
      { path: "/inputs/verdict", value: "" },
      { path: "/inputs/falsifier", value: "" },
      { path: "/inputs/tagged_rows", value: [] },
      { path: "/annotations/labels/basis_b_roic_after_tax_pct", value: "Basis B ROIC (%)" },
      { path: "/annotations/labels/stressed_all_in_interest_coverage", value: "Stressed Coverage (x)" },
      { path: "/computed/basis_b_roic_after_tax_pct", value: 21.57 },
      { path: "/computed/all_in_interest_coverage", value: 7.96 },
      { path: "/computed/stressed_all_in_interest_coverage", value: 3.63 },
      { path: "/computed/lease_adjusted_ebit", value: 2212.15 },
      { path: "/computed/stressed_ebit", value: 730.99 },
      { path: "/computed/line_ebit_anchor_m", value: 1934.09 },
      { path: "/computed/line_ebit_peer_m", value: 5820.0 },
    ],
  };
}

const PRIOR_BRIEF_CARRYOVER: LabCarryoverContext = {
  source: "prior_brief",
  source_lab_id: "lab.1_1",
  ticker: "CMG",
  peer_ticker: "COST",
  headline_call: "Mixed — Watch Closely",
  summary: "Carried over from your Lab 1.1 Follow the Cash brief on Chipotle Mexican Grill (CMG) vs. COST.",
  switched_from_ticker: null,
  evidence_pills: [
    {
      computed_path: "/computed/ocf_to_net_income_pct",
      label: "OCF / Net Income",
      formatted_value: "137.7%",
    },
  ],
  falsifier_or_truths: "Buybacks staying above free cash flow for two consecutive years.",
};

function makeLab12Workspace(overrides: Partial<LabWorkspaceView> = {}): LabWorkspaceView {
  return {
    lab: makeLab12List().labs[0].lab,
    anchor: CMG,
    peer: DAL,
    session: {
      user_id: "offline-learner",
      lab_id: "lab.1_2",
      anchor_ticker: "CMG",
      peer_ticker: "DAL",
      phase: "investigate",
      status: "in_progress",
      visual_state: {},
      draft_brief: null,
      updated_at: "2026-03-01T12:00:00Z",
    },
    filing_lines: [
      {
        line_id: "line.ebit",
        statement: "income_statement",
        label: "Operating Income (EBIT)",
        anchor_value: 1934.09,
        peer_value: 5820.0,
        formatted_anchor: "$1,934.1M",
        formatted_peer: "$5,820.0M",
        computed_path: "/computed/ebit_m",
        taggable: true,
        required_tag: true,
        filing_ref: "Consolidated Statements of Income",
      },
      {
        line_id: "line.gross_interest",
        statement: "income_statement",
        label: "Gross Interest Expense",
        anchor_value: 0.0,
        peer_value: 749.0,
        formatted_anchor: "$0.0M",
        formatted_peer: "$749.0M",
        computed_path: "/computed/gross_interest_m",
        taggable: true,
        required_tag: true,
        filing_ref: "Consolidated Statements of Income",
      },
      {
        line_id: "line.headline_debt",
        statement: "balance_sheet",
        label: "Headline Financial Debt (Basis A)",
        anchor_value: 0.0,
        peer_value: 14193.0,
        formatted_anchor: "$0.0M",
        formatted_peer: "$14,193.0M",
        computed_path: "/computed/basis_a_debt",
        taggable: true,
        required_tag: true,
        filing_ref: "Consolidated Balance Sheets",
      },
      {
        line_id: "line.operating_leases",
        statement: "balance_sheet",
        label: "Operating Lease Liabilities (ASC 842)",
        anchor_value: 4634.34,
        peer_value: 6996.0,
        formatted_anchor: "$4,634.3M",
        formatted_peer: "$6,996.0M",
        computed_path: "/computed/operating_lease_liability_m",
        taggable: true,
        required_tag: true,
        filing_ref: "Balance Sheet & Lease Note",
      },
    ],
    computed_metrics: [
      {
        path: "/computed/basis_b_roic_after_tax_pct",
        label: "Basis B After-Tax ROIC",
        value: 21.57,
        formatted_value: "21.6%",
        peer_value: 12.8,
        peer_formatted_value: "12.8%",
        tone: "positive",
      },
      {
        path: "/computed/all_in_interest_coverage",
        label: "All-In Interest Coverage",
        value: 7.96,
        formatted_value: "7.96x",
        peer_value: 5.48,
        peer_formatted_value: "5.48x",
        tone: "positive",
      },
      {
        path: "/computed/stressed_all_in_interest_coverage",
        label: "Stressed All-In Coverage (-20%)",
        value: 3.63,
        formatted_value: "3.63x",
        peer_value: -1.52,
        peer_formatted_value: "-1.52x",
        tone: "positive",
      },
    ],
    available_evidence_pills: [
      {
        computed_path: "/computed/basis_b_roic_after_tax_pct",
        label: "Basis B After-Tax ROIC",
        formatted_value: "21.6%",
      },
      {
        computed_path: "/computed/all_in_interest_coverage",
        label: "All-In Interest Coverage",
        formatted_value: "7.96x",
      },
      {
        computed_path: "/computed/stressed_all_in_interest_coverage",
        label: "Stressed All-In Coverage (-20%)",
        formatted_value: "3.63x",
      },
    ],
    verdict_options: ["Safe Cushion", "Watch Leverage", "Fragile Credit"],
    primary_verdict_label: "Lender Verdict",
    secondary_verdict_label: "Owner Verdict",
    secondary_verdict_options: ["Watchlist", "Dig Deeper", "Pass"],
    clinic_tieback_prompt:
      "After adding leases and testing a -20% revenue shock, what separates a lender's question from an owner's question?",
    clinic_tieback_options: [
      {
        option_id: "lender_downside_owner_returns",
        label: "Lenders focus on downside coverage; owners focus on adjusted ROIC and true free cash flow.",
      },
      {
        option_id: "headline_roe_suffices",
        label: "Reported ROE alone answers both questions.",
      },
    ],
    required_tag_line_ids: [
      "line.ebit",
      "line.gross_interest",
      "line.headline_debt",
      "line.operating_leases",
    ],
    screen_params: {
      revenue: 11926.17,
      ebit: 1934.09,
      net_income: 1535.76,
      depreciation: 365.58,
      interest_expense: 0.0,
      tax_rate: 0.232,
      book_equity: 3172.09,
      headline_debt: 0.0,
      cash: 373.92,
      short_term_investments: 601.79,
      current_assets: 1353.36,
      accounts_receivable: 151.14,
      current_liabilities: 1212.91,
      operating_lease_liability: 4634.34,
      hidden_finance_lease_liability: 0.0,
      lease_discount_rate_pct: 6.0,
      lease_commitments: [478.0, 492.0, 488.0, 474.0, 456.0],
      thereafter_lease_commitment: 4326.0,
      uncommenced_lease_commitments: 526.0,
      capitalized_interest: 0.0,
      operating_cash_flow: 2113.93,
      capex: 666.34,
      stock_based_comp: 119.54,
      rsu_tax_withholdings: 68.0,
      rd_applicable: false,
      current_rd: 0.0,
      past_rd_by_year: [],
      default_rd_amort_life: 5,
      variable_costs: 5910.67,
      fixed_costs: 4081.41,
    },
    carryover: PRIOR_BRIEF_CARRYOVER,
    phase1_inputs: {
      step: 1,
      tagged_line_ids: [],
      user_headline_fcf: null,
      user_payout_exceeds_fcf: null,
      user_cash_reconciled_total: null,
      clinic_tieback_choice: null,
      primary_call: null,
      secondary_call: null,
      selected_evidence_paths: [],
      falsifier: "",
      stress_shock_pct: -20,
      include_lease_basis_b: true,
      capitalize_rd: true,
      rd_amort_life_years: null,
      deduct_sbc_from_fcf: true,
      user_basis_b_roic_pct: null,
      user_all_in_coverage: null,
      user_stressed_all_in_coverage: null,
      user_stress_breaks_coverage: null,
      screen_diagnostic_choice: null,
    },
    phase1_verification: {
      all_passed: false,
      step1_passed: false,
      step2_passed: false,
      step3_passed: false,
      step4_passed: false,
      checks: [],
      mismatches: [],
    },
    turns: [],
    active_blockers: [],
    stress_questions_asked: 0,
    ready_to_save_brief: false,
    saved_brief: null,
    can_revise_brief: false,
    next_lesson_session_id: "session.2_00_preview",
    visual_surface: makeLab12Surface(),
    ...overrides,
  };
}

function renderLab12() {
  return render(
    <DiversifiedAuthContext.Provider value={DISABLED_AUTH_STATE}>
      <LabShell labId="lab.1_2" />
    </DiversifiedAuthContext.Provider>,
  );
}

describe("LabShell (Lab 1.2 First-Pass Stock Screen)", () => {
  it("renders Lab 1.1 carryover banner, live -20% -> -30% stress math, and dual Lender/Owner commit", async () => {
    bffGet.mockResolvedValueOnce(makeLab12List());
    bffPost.mockResolvedValueOnce(makeLab12Workspace());

    const { container } = renderLab12();
    await screen.findByTestId("lab-workspace-pane");

    // Lab 1.1 brief digest carryover banner rendered cleanly.
    const banner = screen.getByTestId("lab-carryover-banner");
    expect(banner).toHaveAttribute("data-carryover-source", "prior_brief");
    expect(banner).toHaveTextContent("Carried Over from Lab 1.1");
    expect(banner).toHaveTextContent("Mixed — Watch Closely");

    // Live 60 fps local math preview updates immediately when dragging revenue shock slider.
    expect(screen.getByTestId("lab12-live-stressed-cov")).toHaveTextContent("3.63x");
    fireEvent.change(screen.getByLabelText(/revenue shock preview/i), {
      target: { value: "-30" },
    });
    expect(screen.getByTestId("lab12-live-stressed-cov")).toHaveTextContent("1.47x");

    // Reset slider to canonical -20% check.
    fireEvent.click(screen.getByRole("button", { name: /reset -20%/i }));
    expect(screen.getByTestId("lab12-live-stressed-cov")).toHaveTextContent("3.63x");

    // Fill Step 2 deterministic checks.
    fireEvent.change(screen.getByLabelText(/basis b after-tax roic/i), {
      target: { value: "21.57" },
    });
    fireEvent.change(screen.getByLabelText(/baseline all-in coverage/i), {
      target: { value: "7.96" },
    });
    fireEvent.change(screen.getByLabelText(/stressed -20% coverage/i), {
      target: { value: "3.63" },
    });
    fireEvent.click(screen.getByRole("button", { name: /no, coverage stays above 1\.0x/i }));
    fireEvent.click(screen.getByRole("button", { name: /lenders focus on downside coverage/i }));

    // Step 3: Commit button stays disabled until BOTH Lender and Owner verdicts + >=2 pills + falsifier are set.
    const commitBtn = screen.getByRole("button", { name: /commit decision brief/i });
    expect(commitBtn).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Safe Cushion" }));
    fireEvent.click(screen.getByRole("button", { name: /Basis B After-Tax ROIC/i }));
    fireEvent.click(screen.getByRole("button", { name: /Stressed All-In Coverage/i }));
    fireEvent.change(screen.getByLabelText(/what would change your call/i), {
      target: { value: "Basis B ROIC dropping below 15% or lease coverage falling under 3x." },
    });
    expect(commitBtn).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Watchlist" }));
    expect(commitBtn).not.toBeDisabled();

    bffPost.mockResolvedValueOnce(
      makeLab12Workspace({
        session: {
          ...makeLab12Workspace().session,
          phase: "defend",
        },
        can_revise_brief: true,
      }),
    );
    fireEvent.click(commitBtn);

    await waitFor(() => {
      expect(bffPost).toHaveBeenCalledWith(
        "/api/labs/lab.1_2/commit",
        expect.objectContaining({
          inputs: expect.objectContaining({
            primary_call: "Safe Cushion",
            secondary_call: "Watchlist",
            user_basis_b_roic_pct: 21.57,
            user_all_in_coverage: 7.96,
            user_stressed_all_in_coverage: 3.63,
            user_stress_breaks_coverage: false,
          }),
        }),
      );
    });
    assertNoJargon(container);
  });

  it("shows Anchor switch neutral baseline banner and hides skip link on Class-end gate picker", async () => {
    const switchCarryover: LabCarryoverContext = {
      source: "baseline_snapshot",
      source_lab_id: "lab.1_1",
      ticker: "CMG",
      peer_ticker: "COST",
      headline_call: "Neutral Filing Baseline",
      summary:
        "Switched Anchor Company from COST to Chipotle Mexican Grill (CMG). Loaded verified neutral Lab 1.1 filing figures with no assumed prior verdict.",
      switched_from_ticker: "COST",
      evidence_pills: [
        {
          computed_path: "/computed/free_cash_flow_m",
          label: "Headline Free Cash Flow",
          formatted_value: "$1,447.6M",
        },
      ],
      falsifier_or_truths: "Audited FY2025 filings show OCF $2,113.9M vs. CapEx $666.3M.",
    };

    bffGet.mockResolvedValueOnce(makeLab12List());
    bffPost.mockResolvedValueOnce(makeLab12Workspace({ carryover: switchCarryover }));

    const { container } = renderLab12();
    const banner = await screen.findByTestId("lab-carryover-banner");
    expect(banner).toHaveAttribute("data-carryover-source", "baseline_snapshot");
    expect(banner).toHaveTextContent("Anchor Company Switched");
    expect(banner).toHaveTextContent("COST → CMG");
    expect(banner).toHaveTextContent("Neutral Filing Baseline");

    // Opening Company picker shows Lab 1.2 contrast peer (DAL) and NO skip link because Lab 1.2 is a Class gate.
    fireEvent.click(screen.getByRole("button", { name: /company: cmg/i }));
    await screen.findByText("Choose your Anchor Company");
    expect(screen.getByText("DAL")).toBeInTheDocument();
    expect(screen.queryByText(/skip lab/i)).not.toBeInTheDocument();
    assertNoJargon(container);
  });

  it("shows Lesson 1.06a prerequisite link when locked and Continue to Class 2 CTA when completed", async () => {
    const baseList = makeLab12List();
    bffGet.mockResolvedValueOnce({
      ...baseList,
      labs: [
        {
          ...baseList.labs[0],
          unlocked: false,
          offered: false,
          locked_reason: "Finish Lesson 1.06a to unlock Lab 1.2: First-Pass Stock Screen.",
        },
      ],
    });
    const { unmount } = renderLab12();
    const lockedLink = await screen.findByRole("link", { name: /open lesson 1\.06a/i });
    expect(lockedLink).toHaveAttribute(
      "href",
      "/learn/session.1_06a_financial_ratios_illustrations",
    );
    unmount();

    bffGet.mockResolvedValueOnce(makeLab12List());
    bffPost.mockResolvedValueOnce(
      makeLab12Workspace({
        session: {
          ...makeLab12Workspace().session,
          phase: "complete",
          status: "completed",
        },
        saved_brief: {
          brief_id: "brief.lab1_2.cmg.1",
          user_id: "offline-learner",
          lab_id: "lab.1_2",
          class_number: 1,
          ticker: "CMG",
          peer_ticker: "DAL",
          verdict: {
            primary_call: "Safe Cushion",
            secondary_call: "Watchlist",
            is_baseline_snapshot: false,
          },
          evidence_pills: [],
          falsifier: "Basis B ROIC dropping below 15%.",
          trap_outcomes: [],
          revision_count: 0,
          created_at: "2026-03-01T12:05:00Z",
          updated_at: "2026-03-01T12:05:00Z",
        },
      }),
    );

    const { container } = renderLab12();
    await screen.findByText("Decision Brief Saved");
    expect(screen.getByText(/CMG · Safe Cushion · Watchlist/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /continue to class 2/i })).toHaveAttribute(
      "href",
      "/learn/session.2_00_preview",
    );
    assertNoJargon(container);
  });
});
