import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DISABLED_AUTH_STATE, DiversifiedAuthContext } from "@/components/auth/authContext";
import type {
  CompanyCardView,
  LabListResponse,
  LabWorkspaceView,
} from "@/generated/api";
import type { VisualSurfaceSnapshot } from "@/generated/visuals";
import { VISUAL_CATALOG_ID } from "@/components/visuals";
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

const routerPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush, refresh: vi.fn() }),
}));

afterEach(() => {
  bffGet.mockReset();
  bffPost.mockReset();
  bffPostStream.mockReset();
  routerPush.mockReset();
  window.localStorage.clear();
});

function makeCompany(
  ticker: string,
  name: string,
  isStarter: boolean,
  peer11: string,
): CompanyCardView {
  return {
    ticker,
    name,
    archetype: "inventory_lease_heavy",
    sector: "Consumer",
    is_starter: isStarter,
    starter_order: isStarter ? 1 : null,
    complexity_note: isStarter ? null : "Richer multi-line filing details.",
    fiscal_year_label: "FY2025",
    filing_date: "2026-02-05",
    accession_number: "0001058090-26-000012",
    edgar_url: "https://www.sec.gov/edgar/browse/",
    units_note: "USD millions",
    contrast_peer_1_1: peer11,
    contrast_peer_1_2: peer11,
  };
}

const STARTERS: CompanyCardView[] = [
  makeCompany("COST", "Costco Wholesale", true, "NVDA"),
  makeCompany("CMG", "Chipotle Mexican Grill", true, "COST"),
  makeCompany("PG", "Procter & Gamble", true, "MSFT"),
  makeCompany("MSFT", "Microsoft", true, "PG"),
];

const ALL_EIGHT: CompanyCardView[] = [
  ...STARTERS,
  makeCompany("LLY", "Eli Lilly", false, "COST"),
  makeCompany("NVDA", "NVIDIA", false, "COST"),
  makeCompany("XOM", "Exxon Mobil", false, "MSFT"),
  makeCompany("DAL", "Delta Air Lines", false, "COST"),
];

function makeLabList(overrides: Partial<LabListResponse> = {}): LabListResponse {
  return {
    anchor: null,
    starter_companies: STARTERS,
    all_companies: ALL_EIGHT,
    labs: [
      {
        lab: {
          lab_id: "lab.1_1",
          track_id: "track.1_accounting",
          class_number: 1,
          after_session_id: "session.1_04a_cashflow_statements_illustrations",
          title: "Lab 1.1: Follow the Cash",
          summary: "Compare reported profit against audited cash flow.",
          is_class_gate: false,
          allowed_concept_ids: ["concept.cash_flow_statement"],
          starter_macro: "lab_workspace",
        },
        unlocked: true,
        offered: true,
        completed: false,
        skipped: false,
        status: "not_started",
        locked_reason: null,
        latest_brief_id: null,
        next_lesson_session_id: "session.1_05_accounting_inconsistencies",
      },
    ],
    ...overrides,
  };
}

function makeValidVisualSurface(): VisualSurfaceSnapshot {
  return {
    surface_id: "surf.lab_1_1_cmg_cost",
    catalog_id: VISUAL_CATALOG_ID,
    mode: "lab",
    title: "Follow the Cash — Chipotle Mexican Grill (CMG) vs. COST",
    components: [
      {
        id: "stage_lab1_1",
        component: "VisualStage",
        title: "Follow the Cash — Chipotle Mexican Grill (CMG) vs. Costco Wholesale (COST)",
        subtitle: "FY2025 · USD millions",
        mode: "lab",
        children: ["metrics_lab1_1", "tbl_lab1_1", "chart_lab1_1", "decision_lab1_1"],
      },
      {
        id: "metrics_lab1_1",
        component: "MetricStrip",
        items: [
          {
            label: "OCF / Net Income",
            value: { "@path": "/computed/ocf_to_net_income_pct" },
            unit: "%",
            delta: null,
            tone: "positive",
          },
          {
            label: "Headline FCF ($M)",
            value: { "@path": "/computed/free_cash_flow_m" },
            unit: "$M",
            delta: null,
            tone: "positive",
          },
        ],
      },
      {
        id: "tbl_lab1_1",
        component: "ComparisonTable",
        title: "Audited SEC Form 10-K Lines",
        columns: ["10-K Line Item ($M)", "CMG", "COST"],
        rows: [
          {
            row_id: "row.net_income",
            label: "Net Income (Consolidated)",
            cells: [
              { "@path": "/computed/line_net_income_anchor_m" },
              { "@path": "/computed/line_net_income_peer_m" },
            ],
            highlight: null,
            taggable: true,
          },
          {
            row_id: "row.operating_cash_flow",
            label: "Operating Cash Flow",
            cells: [
              { "@path": "/computed/line_ocf_anchor_m" },
              { "@path": "/computed/line_ocf_peer_m" },
            ],
            highlight: null,
            taggable: true,
          },
        ],
        flow_links: [
          {
            from_row_id: "row.net_income",
            to_row_id: "row.operating_cash_flow",
            label: "Working Capital & Non-Cash Bridge",
          },
        ],
      },
      {
        id: "chart_lab1_1",
        component: "ChartSeries",
        title: "CMG Cash Reality Bridge ($M)",
        chart_mode: "waterfall",
        points: [
          { label: "Net Income", value: { "@path": "/computed/net_income_m" }, series: null },
          {
            label: "Operating Cash Flow",
            value: { "@path": "/computed/operating_cash_flow_m" },
            series: null,
          },
          {
            label: "Headline FCF",
            value: { "@path": "/computed/free_cash_flow_m" },
            series: null,
          },
        ],
      },
      {
        id: "decision_lab1_1",
        component: "DecisionPrompt",
        prompt: "Commit your Follow the Cash verdict for CMG and name what would change your mind:",
        verdict_options: ["Cash-Backed", "Mixed — Watch Closely", "Cash Mirage"],
        verdict_binding: { "@path": "/inputs/verdict" },
        evidence_paths: [
          { "@path": "/computed/ocf_to_net_income_pct" },
          { "@path": "/computed/free_cash_flow_m" },
        ],
        falsifier_binding: { "@path": "/inputs/falsifier" },
        action_name: "commit_lab_verdict",
      },
    ],
    data_model: [
      { path: "/inputs/verdict", value: "" },
      { path: "/inputs/falsifier", value: "" },
      { path: "/inputs/tagged_rows", value: [] },
      { path: "/annotations/labels/ocf_to_net_income_pct", value: "OCF / Net Income (%)" },
      { path: "/annotations/labels/free_cash_flow_m", value: "Headline Free Cash Flow ($M)" },
      { path: "/computed/ocf_to_net_income_pct", value: 137.65 },
      { path: "/computed/free_cash_flow_m", value: 1447.59 },
      { path: "/computed/net_income_m", value: 1535.76 },
      { path: "/computed/operating_cash_flow_m", value: 2113.93 },
      { path: "/computed/line_net_income_anchor_m", value: 1535.76 },
      { path: "/computed/line_net_income_peer_m", value: 7367.0 },
      { path: "/computed/line_ocf_anchor_m", value: 2113.93 },
      { path: "/computed/line_ocf_peer_m", value: 11339.0 },
    ],
  };
}

function makeWorkspace(overrides: Partial<LabWorkspaceView> = {}): LabWorkspaceView {
  return {
    lab: makeLabList().labs[0].lab,
    anchor: STARTERS[1],
    peer: STARTERS[0],
    session: {
      user_id: "offline-learner",
      lab_id: "lab.1_1",
      anchor_ticker: "CMG",
      peer_ticker: "COST",
      phase: "investigate",
      status: "in_progress",
      visual_state: {},
      draft_brief: null,
      updated_at: "2026-03-01T12:00:00Z",
    },
    filing_lines: [
      {
        line_id: "line.net_income",
        statement: "income_statement",
        label: "Net Income",
        anchor_value: 1535.76,
        peer_value: 7367.0,
        formatted_anchor: "$1,535.8M",
        formatted_peer: "$7,367.0M",
        computed_path: "/computed/net_income_m",
        taggable: true,
        required_tag: true,
        filing_ref: "Consolidated Statements of Income",
      },
      {
        line_id: "line.operating_cash_flow",
        statement: "cash_flow",
        label: "Operating Cash Flow",
        anchor_value: 2113.93,
        peer_value: 11339.0,
        formatted_anchor: "$2,113.9M",
        formatted_peer: "$11,339.0M",
        computed_path: "/computed/operating_cash_flow_m",
        taggable: true,
        required_tag: true,
        filing_ref: "Consolidated Statements of Cash Flows",
      },
      {
        line_id: "line.capex",
        statement: "cash_flow",
        label: "Capital Expenditures",
        anchor_value: 666.34,
        peer_value: 4710.0,
        formatted_anchor: "$666.3M",
        formatted_peer: "$4,710.0M",
        computed_path: "/computed/capex_m",
        taggable: true,
        required_tag: true,
        filing_ref: "Consolidated Statements of Cash Flows",
      },
      {
        line_id: "line.ending_cash_and_restricted",
        statement: "balance_sheet",
        label: "Ending Cash & Restricted Cash",
        anchor_value: 385.91,
        peer_value: 10848.0,
        formatted_anchor: "$385.9M",
        formatted_peer: "$10,848.0M",
        computed_path: "/computed/bs_cash_and_restricted_m",
        taggable: true,
        required_tag: true,
        filing_ref: "Consolidated Balance Sheets",
      },
    ],
    computed_metrics: [
      {
        path: "/computed/ocf_to_net_income_pct",
        label: "OCF / Net Income",
        value: 137.65,
        formatted_value: "137.7%",
        peer_value: 153.92,
        peer_formatted_value: "153.9%",
        tone: "positive",
      },
      {
        path: "/computed/free_cash_flow_m",
        label: "Headline Free Cash Flow",
        value: 1447.59,
        formatted_value: "$1,447.6M",
        peer_value: 6629.0,
        peer_formatted_value: "$6,629.0M",
        tone: "positive",
      },
    ],
    available_evidence_pills: [
      {
        computed_path: "/computed/ocf_to_net_income_pct",
        label: "OCF / Net Income",
        formatted_value: "137.7%",
      },
      {
        computed_path: "/computed/free_cash_flow_m",
        label: "Headline Free Cash Flow",
        formatted_value: "$1,447.6M",
      },
      {
        computed_path: "/computed/payout_pct_of_fcf",
        label: "Shareholder Payout / FCF",
        formatted_value: "167.6%",
      },
    ],
    verdict_options: ["Cash-Backed", "Mixed — Watch Closely", "Cash Mirage"],
    primary_verdict_label: "Verdict",
    secondary_verdict_label: null,
    secondary_verdict_options: [],
    clinic_tieback_prompt:
      "What explains the gap between reported Net Income and cash arriving in the bank?",
    clinic_tieback_options: [
      {
        option_id: "timing_and_noncash",
        label: "Payment timing and non-cash charges or gains separate profit from cash.",
      },
      {
        option_id: "profit_equals_cash",
        label: "Reported Net Income always lands in the bank dollar-for-dollar.",
      },
    ],
    required_tag_line_ids: [
      "line.net_income",
      "line.operating_cash_flow",
      "line.capex",
      "line.ending_cash_and_restricted",
    ],
    screen_params: null,
    carryover: null,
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
    next_lesson_session_id: "session.1_05_accounting_inconsistencies",
    visual_surface: makeValidVisualSurface(),
    ...overrides,
  };
}

function renderLab(props: Partial<React.ComponentProps<typeof LabShell>> = {}) {
  return render(
    <DiversifiedAuthContext.Provider value={DISABLED_AUTH_STATE}>
      <LabShell labId="lab.1_1" {...props} />
    </DiversifiedAuthContext.Provider>,
  );
}

describe("LabShell", () => {
  it("shows 4 starter companies first, reveals all 8 on toggle, selects anchor, and keeps DOM jargon-free", async () => {
    bffGet.mockResolvedValueOnce(makeLabList());
    const { container } = renderLab();

    await screen.findByText("Choose your Anchor Company");
    expect(screen.getByText("Costco Wholesale")).toBeInTheDocument();
    expect(screen.getByText("Chipotle Mexican Grill")).toBeInTheDocument();
    expect(screen.queryByText("NVIDIA")).not.toBeInTheDocument();

    assertNoJargon(container);

    fireEvent.click(screen.getByRole("button", { name: /show all 8 companies/i }));
    expect(screen.getByText("NVIDIA")).toBeInTheDocument();
    expect(screen.getByText("Delta Air Lines")).toBeInTheDocument();

    bffPost
      .mockResolvedValueOnce({
        user_id: "offline-learner",
        ticker: "CMG",
        selected_at: "2026-03-01T12:00:00Z",
        updated_at: "2026-03-01T12:00:00Z",
      })
      .mockResolvedValueOnce(makeWorkspace());
    bffGet.mockResolvedValueOnce(
      makeLabList({
        anchor: {
          user_id: "offline-learner",
          ticker: "CMG",
          selected_at: "2026-03-01T12:00:00Z",
          updated_at: "2026-03-01T12:00:00Z",
        },
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: /chipotle mexican grill/i }));
    await screen.findByTestId("lab-workspace-pane");
    expect(bffPost).toHaveBeenCalledWith("/api/labs/anchor", { ticker: "CMG" });
    expect(bffPost).toHaveBeenCalledWith("/api/labs/lab.1_1/start");
    // Verify native #96 VisualRenderer mounted cleanly in the left pane with zero errors.
    expect(container.querySelector('[data-visual-surface-id="surf.lab_1_1_cmg_cost"]')).not.toBeNull();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    assertNoJargon(container);
  });

  it("renders a calm locked state before Lesson 1.04a is completed", async () => {
    const base = makeLabList();
    bffGet.mockResolvedValueOnce({
      ...base,
      labs: [
        {
          ...base.labs[0],
          unlocked: false,
          offered: false,
          locked_reason: "Finish Lesson 1.04a to unlock Lab 1.1: Follow the Cash.",
        },
      ],
    });
    const { container } = renderLab();

    await screen.findByText(/finish lesson 1\.04a/i);
    const link = screen.getByRole("link", { name: /open lesson 1\.04a/i });
    expect(link).toHaveAttribute(
      "href",
      "/learn/session.1_04a_cashflow_statements_illustrations",
    );
    assertNoJargon(container);
  });

  it("completes Phase 1 4-step workflow, commits, handles [ERR] blocker + Revise Brief, and renders visual slot", async () => {
    bffGet.mockResolvedValueOnce(
      makeLabList({
        anchor: {
          user_id: "offline-learner",
          ticker: "CMG",
          selected_at: "2026-03-01T12:00:00Z",
          updated_at: "2026-03-01T12:00:00Z",
        },
      }),
    );
    bffPost.mockResolvedValueOnce(makeWorkspace());

    const { container } = renderLab({
      renderVisualSurface: (surface) => (
        <div data-testid="custom-visual-slot">{surface.mode}</div>
      ),
    });

    await screen.findByTestId("lab-workspace-pane");
    expect(screen.getByTestId("custom-visual-slot")).toHaveTextContent("lab");

    const header = document.querySelector("header");
    expect(header).not.toBeNull();
    const headerControls = within(header as HTMLElement).queryAllByRole("button").length +
      within(header as HTMLElement).queryAllByRole("link").length;
    expect(headerControls).toBeLessThanOrEqual(4);
    assertNoJargon(container);

    // Step 1: tag the 4 required filing lines.
    fireEvent.click(screen.getByRole("button", { name: /tag net income/i }));
    fireEvent.click(screen.getByRole("button", { name: /tag operating cash flow/i }));
    fireEvent.click(screen.getByRole("button", { name: /tag capital expenditures/i }));
    fireEvent.click(screen.getByRole("button", { name: /tag ending cash/i }));

    // Step 2: numeric checks + clinic tie-back.
    fireEvent.change(screen.getByLabelText(/headline free cash flow/i), {
      target: { value: "1447.59" },
    });
    fireEvent.click(screen.getByRole("button", { name: /yes, payouts exceed fcf/i }));
    fireEvent.change(screen.getByLabelText(/cash and restricted cash/i), {
      target: { value: "385.91" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /payment timing and non-cash charges/i }),
    );

    // Step 3: verdict + 2 evidence pills.
    fireEvent.click(screen.getByRole("button", { name: "Mixed — Watch Closely" }));
    fireEvent.click(screen.getByRole("button", { name: /OCF \/ Net Income/i }));
    fireEvent.click(screen.getByRole("button", { name: /Headline Free Cash Flow/i }));

    // Step 4: falsifier + Commit.
    fireEvent.change(screen.getByLabelText(/what would change your call/i), {
      target: { value: "Operating cash flow dropping below net income for two years." },
    });

    const defendWorkspace = makeWorkspace({
      session: {
        ...makeWorkspace().session,
        phase: "defend",
      },
      can_revise_brief: true,
    });
    bffPost.mockResolvedValueOnce(defendWorkspace);

    fireEvent.click(screen.getByRole("button", { name: /commit decision brief/i }));
    await waitFor(() => {
      expect(bffPost).toHaveBeenCalledWith(
        "/api/labs/lab.1_1/commit",
        expect.objectContaining({
          inputs: expect.objectContaining({
            primary_call: "Mixed — Watch Closely",
            user_headline_fcf: 1447.59,
            user_payout_exceeds_fcf: true,
            user_cash_reconciled_total: 385.91,
          }),
        }),
      );
    });

    // Phase 2 SSE turn triggering an [ERR] blocker with Class 1 Lesson link + Revise Brief.
    const blockerWorkspace = makeWorkspace({
      session: {
        ...makeWorkspace().session,
        phase: "defend",
        status: "revision_required",
      },
      can_revise_brief: true,
      active_blockers: [
        {
          concept_id: "concept.cash_flow_statement",
          concept_label: "Cash Flow Statement & Payout Funding",
          remediation_session_id: "session.1_04a_cashflow_statements_illustrations",
          lesson_href: "/learn/session.1_04a_cashflow_statements_illustrations",
          summary: "Check total buybacks against Headline FCF rather than pre-CapEx OCF.",
          status: "active",
        },
      ],
      turns: [
        {
          turn_id: "turn.1",
          role: "tutor",
          phase: "defend",
          paragraphs: [
            {
              text: "Chipotle's buybacks exceeded Headline Free Cash Flow this year.",
              terms: [],
              source_refs: [],
            },
          ],
          created_at: "2026-03-01T12:01:00Z",
          call_site: "tutor_deep",
        },
      ],
    });

    bffPostStream.mockImplementationOnce(
      async (
        _path: string,
        _body: unknown,
        opts: { onEvent: (event: string, data: unknown) => void },
      ) => {
        opts.onEvent("ack", { lab_id: "lab.1_1", phase: "defend" });
        opts.onEvent("status", { message: "Checking your call against the 10-K…" });
        opts.onEvent("reset", { reason: "Refining the explanation…" });
        opts.onEvent("delta", {
          paragraphs: [{ text: "Chipotle's buybacks exceeded Headline Free Cash Flow." }],
        });
        opts.onEvent("final", blockerWorkspace);
      },
    );

    const composer = screen.getByLabelText(/defense response/i);
    fireEvent.change(composer, {
      target: { value: "Buybacks were fully covered by FCF." },
    });
    fireEvent.click(screen.getByRole("button", { name: /^send$/i }));

    await screen.findByText("Cash Flow Statement & Payout Funding");
    expect(screen.getByRole("link", { name: /review class 1 lesson/i })).toHaveAttribute(
      "href",
      "/learn/session.1_04a_cashflow_statements_illustrations",
    );

    // Click Revise Brief -> reopens Phase 1.
    bffPost.mockResolvedValueOnce(makeWorkspace());
    fireEvent.click(screen.getByRole("button", { name: /revise brief/i }));
    await waitFor(() => {
      expect(bffPost).toHaveBeenCalledWith("/api/labs/lab.1_1/checkpoint", {
        reopen_phase1: true,
      });
    });

    assertNoJargon(container);
  });

  it("syncs VisualRenderer row tagging and DecisionPrompt commit action into the Lab workspace", async () => {
    bffGet.mockResolvedValueOnce(
      makeLabList({
        anchor: {
          user_id: "offline-learner",
          ticker: "CMG",
          selected_at: "2026-03-01T12:00:00Z",
          updated_at: "2026-03-01T12:00:00Z",
        },
      }),
    );
    bffPost.mockResolvedValueOnce(makeWorkspace());

    const { container } = renderLab();
    await screen.findByTestId("lab-workspace-pane");

    // Tagging a row inside #96 ComparisonTable syncs into LabWorkspacePane Step 1 count.
    fireEvent.click(screen.getByRole("button", { name: "Mark Net Income (Consolidated)" }));
    expect(screen.getByText("Tagged 1 lines")).toBeInTheDocument();

    // Selecting verdict + falsifier inside #96 DecisionPrompt and clicking "Commit decision" calls /commit.
    fireEvent.click(screen.getByRole("radio", { name: "Cash-Backed" }));
    fireEvent.change(screen.getByLabelText(/what evidence would change your mind/i), {
      target: { value: "Operating cash flow falling below reported net income next year." },
    });

    bffPost.mockResolvedValueOnce(
      makeWorkspace({
        session: {
          ...makeWorkspace().session,
          phase: "defend",
        },
        can_revise_brief: true,
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Commit decision" }));
    await waitFor(() => {
      expect(bffPost).toHaveBeenCalledWith(
        "/api/labs/lab.1_1/commit",
        expect.objectContaining({
          inputs: expect.objectContaining({
            primary_call: "Cash-Backed",
            tagged_line_ids: ["line.net_income"],
          }),
        }),
      );
    });
    assertNoJargon(container);
  });

  it("displays the saved Decision Brief card with links to Lesson 1.05 and Progress", async () => {
    bffGet.mockResolvedValueOnce(
      makeLabList({
        anchor: {
          user_id: "offline-learner",
          ticker: "CMG",
          selected_at: "2026-03-01T12:00:00Z",
          updated_at: "2026-03-01T12:00:00Z",
        },
      }),
    );
    bffPost.mockResolvedValueOnce(
      makeWorkspace({
        session: {
          ...makeWorkspace().session,
          phase: "complete",
          status: "completed",
        },
        saved_brief: {
          brief_id: "brief.lab1_1.cmg.1",
          user_id: "offline-learner",
          lab_id: "lab.1_1",
          class_number: 1,
          ticker: "CMG",
          peer_ticker: "COST",
          verdict: {
            primary_call: "Mixed — Watch Closely",
            secondary_call: null,
            is_baseline_snapshot: false,
          },
          evidence_pills: [
            {
              computed_path: "/computed/ocf_to_net_income_pct",
              label: "OCF / Net Income",
              formatted_value: "137.7%",
            },
            {
              computed_path: "/computed/free_cash_flow_m",
              label: "Headline Free Cash Flow",
              formatted_value: "$1,447.6M",
            },
          ],
          falsifier: "Operating cash flow dropping below net income for two years.",
          trap_outcomes: [],
          revision_count: 0,
          created_at: "2026-03-01T12:05:00Z",
          updated_at: "2026-03-01T12:05:00Z",
        },
      }),
    );

    const { container } = renderLab();
    await screen.findByText("Decision Brief Saved");
    expect(screen.getByRole("link", { name: /continue to lesson 1\.05/i })).toHaveAttribute(
      "href",
      "/learn/session.1_05_accounting_inconsistencies",
    );
    expect(screen.getByRole("link", { name: /view progress/i })).toHaveAttribute(
      "href",
      "/progress",
    );
    assertNoJargon(container);
  });

  it("invokes POST /api/labs/lab.1_1/skip before selecting an anchor and navigates to Lesson 1.05", async () => {
    bffGet.mockResolvedValueOnce(makeLabList({ anchor: null }));
    const { container } = renderLab();

    await screen.findByText("Choose your Anchor Company");
    const skipBtn = screen.getByRole("button", { name: /skip lab 1\.1 for now/i });
    expect(screen.queryByRole("link", { name: /skip lab 1\.1 for now/i })).not.toBeInTheDocument();

    bffPost.mockResolvedValueOnce({
      brief_id: "brief.base.1_1.cost.abc123",
      user_id: "offline-learner",
      lab_id: "lab.1_1",
      class_number: 1,
      ticker: "COST",
      peer_ticker: "NVDA",
      verdict: {
        primary_call: "baseline_snapshot",
        secondary_call: null,
        is_baseline_snapshot: true,
      },
      evidence_pills: [],
      falsifier: "Neutral filing baseline.",
      trap_outcomes: [],
      revision_count: 0,
      created_at: "2026-03-01T12:00:00Z",
      updated_at: "2026-03-01T12:00:00Z",
    });

    fireEvent.click(skipBtn);
    await waitFor(() => {
      expect(bffPost).toHaveBeenCalledWith("/api/labs/lab.1_1/skip", {});
      expect(routerPush).toHaveBeenCalledWith(
        "/learn/session.1_05_accounting_inconsistencies",
      );
    });
    assertNoJargon(container);
  });

  it("offers inline Phase 1 skip in Lab 1.1 without reopening the Anchor picker and hides skip on Lab 1.2 gate", async () => {
    bffGet.mockResolvedValueOnce(
      makeLabList({
        anchor: {
          user_id: "offline-learner",
          ticker: "CMG",
          selected_at: "2026-03-01T12:00:00Z",
          updated_at: "2026-03-01T12:00:00Z",
        },
      }),
    );
    bffPost.mockResolvedValueOnce(makeWorkspace());

    const { container, unmount } = renderLab();
    const workspacePane = await screen.findByTestId("lab-workspace-pane");

    // Quiet header contract remains intact (<= 4 controls in header).
    const header = document.querySelector("header");
    expect(header).not.toBeNull();
    const headerControls =
      within(header as HTMLElement).queryAllByRole("button").length +
      within(header as HTMLElement).queryAllByRole("link").length;
    expect(headerControls).toBeLessThanOrEqual(4);

    // Inline skip lives in Phase 1 workspace (no modal reopen needed).
    const inlineSkip = within(workspacePane).getByRole("button", {
      name: /skip lab 1\.1 for now/i,
    });
    bffPost.mockResolvedValueOnce({
      brief_id: "brief.base.1_1.cmg.abc123",
      user_id: "offline-learner",
      lab_id: "lab.1_1",
      class_number: 1,
      ticker: "CMG",
      peer_ticker: "LLY",
      verdict: {
        primary_call: "baseline_snapshot",
        secondary_call: null,
        is_baseline_snapshot: true,
      },
      evidence_pills: [],
      falsifier: "Neutral filing baseline.",
      trap_outcomes: [],
      revision_count: 0,
      created_at: "2026-03-01T12:00:00Z",
      updated_at: "2026-03-01T12:00:00Z",
    });

    fireEvent.click(inlineSkip);
    await waitFor(() => {
      expect(bffPost).toHaveBeenCalledWith("/api/labs/lab.1_1/skip", {});
      expect(routerPush).toHaveBeenCalledWith(
        "/learn/session.1_05_accounting_inconsistencies",
      );
    });
    assertNoJargon(container);
    unmount();

    // Lab 1.2 is a Class-end gate and must NOT render an inline skip button.
    const lab12Catalog = makeLabList({
      anchor: {
        user_id: "offline-learner",
        ticker: "CMG",
        selected_at: "2026-03-01T12:00:00Z",
        updated_at: "2026-03-01T12:00:00Z",
      },
      labs: [
        {
          ...makeLabList().labs[0],
          lab: {
            ...makeLabList().labs[0].lab,
            lab_id: "lab.1_2",
            after_session_id: "session.1_06a_financial_ratios_illustrations",
            title: "Lab 1.2: First-Pass Stock Screen",
            is_class_gate: true,
          },
          next_lesson_session_id: "session.2_00_preview",
        },
      ],
    });
    bffGet.mockResolvedValueOnce(lab12Catalog);
    bffPost.mockResolvedValueOnce(
      makeWorkspace({
        lab: lab12Catalog.labs[0].lab,
        session: {
          ...makeWorkspace().session,
          lab_id: "lab.1_2",
        },
      }),
    );

    renderLab({ labId: "lab.1_2" });
    const lab12Pane = await screen.findByTestId("lab-workspace-pane");
    expect(
      within(lab12Pane).queryByRole("button", { name: /skip/i }),
    ).not.toBeInTheDocument();
  });

  it("renders status.message and reset.reason frames while lab SSE turn is streaming", async () => {
    bffGet.mockResolvedValueOnce(
      makeLabList({
        anchor: {
          user_id: "offline-learner",
          ticker: "CMG",
          selected_at: "2026-03-01T12:00:00Z",
          updated_at: "2026-03-01T12:00:00Z",
        },
      }),
    );
    bffPost.mockResolvedValueOnce(makeWorkspace());
    renderLab();
    await screen.findByTestId("lab-workspace-pane");

    let emitEvent!: (event: string, data: unknown) => void;
    let resolveStream!: () => void;
    bffPostStream.mockImplementationOnce(
      async (
        _path: string,
        _body: unknown,
        opts: { onEvent: (event: string, data: unknown) => void },
      ) => {
        emitEvent = opts.onEvent;
        await new Promise<void>((resolve) => {
          resolveStream = resolve;
        });
      },
    );

    const composer = screen.getByLabelText(/filing hint question/i);
    fireEvent.change(composer, { target: { value: "Check my filing numbers." } });
    fireEvent.click(screen.getByRole("button", { name: /^send$/i }));

    await waitFor(() => expect(emitEvent).toBeDefined());
    emitEvent("status", { message: "Reading your cash flow lines…" });
    await screen.findByText("Reading your cash flow lines…");

    emitEvent("reset", { reason: "Refining the explanation…" });
    await screen.findByText("Refining the explanation…");

    emitEvent("final", makeWorkspace());
    resolveStream();
  });
});
