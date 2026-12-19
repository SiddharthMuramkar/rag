import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DISABLED_AUTH_STATE, DiversifiedAuthContext } from "@/components/auth/authContext";
import type {
  CompanyCardView,
  LabListResponse,
  LabWorkspaceView,
} from "@/generated/api";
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
          class_number: 1,
          title: "Lab 1.1: Follow the Cash",
          after_session_id: "session.1_04a_cashflow_statements_illustrations",
          is_class_gate: false,
          allowed_concept_ids: ["concept.cash_flow_statement"],
          contrast_peer_map: { CMG: "COST", COST: "NVDA" },
          prompt_summary: "Compare reported profit against audited cash flow.",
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
    phase1_inputs: {
      step: 1,
      tagged_line_ids: [],
      user_headline_fcf: null,
      user_payout_exceeds_fcf: null,
      user_cash_reconciled_total: null,
      clinic_tieback_choice: null,
      primary_call: null,
      selected_evidence_paths: [],
      falsifier: "",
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
    visual_surface: {
      surface_id: "surface.lab.1_1.cmg",
      catalog_id: "diversified.v2",
      mode: "lab",
      root_id: "stage.root",
      components: [],
      data_model: [],
    },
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
      })
      .mockResolvedValueOnce(makeWorkspace());
    bffGet.mockResolvedValueOnce(
      makeLabList({
        anchor: {
          user_id: "offline-learner",
          ticker: "CMG",
          selected_at: "2026-03-01T12:00:00Z",
        },
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: /chipotle mexican grill/i }));
    await screen.findByTestId("lab-workspace-pane");
    expect(bffPost).toHaveBeenCalledWith("/api/labs/anchor", { ticker: "CMG" });
    expect(bffPost).toHaveBeenCalledWith("/api/labs/lab.1_1/start");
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
            { text: "Chipotle's buybacks exceeded Headline Free Cash Flow this year." },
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
        opts.onEvent("status", { status: "Checking your call against the 10-K…" });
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

  it("displays the saved Decision Brief card with links to Lesson 1.05 and Progress", async () => {
    bffGet.mockResolvedValueOnce(
      makeLabList({
        anchor: {
          user_id: "offline-learner",
          ticker: "CMG",
          selected_at: "2026-03-01T12:00:00Z",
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
            is_baseline_snapshot: false,
          },
          trap_outcomes: [],
          remediation_triggered: false,
          created_at: "2026-03-01T12:05:00Z",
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
});
