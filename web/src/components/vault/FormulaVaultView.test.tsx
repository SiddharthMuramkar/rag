import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NOTEBOOK } from "@/copy/notebook";
import type {
  FormulaRecallPrompt,
  FormulaRecallResult,
  FormulaVaultItem,
  FormulaVaultResponse,
} from "@/generated/api";
import type { Scene } from "@/generated/lesson-steps";
import { JOURNEY_HREF } from "@/lib/curriculum/courseCatalog";
import { assertNoJargon } from "@/test/assertNoJargon";
import { renderSignedIn } from "@/test/signedIn";
import { FormulaRecallCard } from "./FormulaRecallCard";
import { FormulaVaultView } from "./FormulaVaultView";

const WACC_TRANSFER_SCENE: Scene = {
  title: "Disney Nov 2013 Cost of Capital",
  controls: [],
  values: [
    { id: "ke", formula: "0.0852" },
    { id: "kd_after", formula: "0.0239" },
    { id: "we", formula: "0.884" },
    { id: "wd", formula: "0.116" },
    { id: "wacc", formula: "we * ke + wd * kd_after" },
  ],
  view: {
    kind: "receipt",
    heading: "Disney Nov 2013 WACC",
    fmt: "%2",
    lines: [
      { label: "Equity weight × Cost of equity", value: "we * ke", role: "plus", term: null },
      { label: "Debt weight × After-tax debt cost", value: "wd * kd_after", role: "plus", term: null },
      { label: "Weighted average cost of capital", value: "wacc", role: "total", term: null },
    ],
  },
  say: [{ when: null, text: "Disney blends 88.4% equity with 11.6% debt for a 7.81% hurdle rate." }],
  task: null,
};

function makeFormulaItem(overrides: Partial<{
  id: string;
  symbol: string;
  plain_name: string;
  expression_display: string;
  plain_intuition: string;
  session_id: string;
  session_title: string;
  pinned: boolean;
  is_due: boolean;
  recall_count: number;
}> = {}): FormulaVaultItem {
  const id = overrides.id ?? "formula.wacc";
  return {
    formula: {
      id,
      symbol: overrides.symbol ?? "WACC",
      plain_name: overrides.plain_name ?? "Weighted Average Cost of Capital",
      expression_display:
        overrides.expression_display ?? "WACC = E/(D+E) × Ke + D/(D+E) × Kd × (1 − t)",
      secondary_display: null,
      variables: [
        { symbol: "E/(D+E)", meaning: "Market value share of equity", unit_hint: "%" },
        { symbol: "D/(D+E)", meaning: "Market value share of debt", unit_hint: "%" },
        { symbol: "Kd × (1 − t)", meaning: "After-tax cost of debt", unit_hint: "%" },
      ],
      plain_intuition:
        overrides.plain_intuition ??
        "The blended yearly hurdle rate both lenders and shareholders expect.",
      when_to_use: "Whenever you discount cash flows available to the entire firm.",
      common_trap: "Using book values or forgetting the tax shield on interest.",
      introduced_abbreviations: ["WACC"],
      confusable_with: ["formula.capm_ke"],
      concept_id: "concept.wacc",
      calc_binding: {
        finance_module: "wacc",
        finance_fn: "compute_wacc",
        canonical_expr: "wacc",
        display_fmt: "%1",
        step_sync: null,
      },
      default_ticker: "DIS",
      reveal_mode: "inline",
    },
    state: {
      user_id: "learner_1",
      formula_id: id,
      concept_id: "concept.wacc",
      session_id: overrides.session_id ?? "session.4_15_cost_of_capital",
      unlocked_at: "2026-03-01T12:00:00Z",
      pinned: overrides.pinned ?? false,
      review_stage: 1,
      recall_cycle: 1,
      last_recalled_at: overrides.recall_count ? "2026-03-02T12:00:00Z" : null,
      next_due_at: "2026-03-05T12:00:00Z",
      recall_count: overrides.recall_count ?? 0,
      miss_count: 0,
    },
    is_due: overrides.is_due ?? true,
    has_active_misconception: false,
    session_title: overrides.session_title ?? "From Cost of Debt to Cost of Capital",
    track_id: "track.4_corporate_finance",
  };
}

function makePrompt(overrides: Partial<FormulaRecallPrompt> = {}): FormulaRecallPrompt {
  return {
    formula_id: "formula.wacc",
    recall_cycle: 1,
    stage: "cloze",
    prompt_id: "prompt-1",
    prompt_text: "Pick the missing piece of the blended financing rate.",
    formula_frame: "WACC = E/(D+E) × Ke + D/(D+E) × [___]",
    choices: [
      { id: "c1", label: "Kd × (1 − t)" },
      { id: "c2", label: "Pre-Tax Kd" },
    ],
    tiles: [],
    slot_count: 0,
    segments: [],
    fix_choices: [],
    transfer_scene: null,
    ticker: "DIS",
    fiscal_period: "Nov 2013",
    ...overrides,
  };
}

function makeResult(overrides: Partial<FormulaRecallResult> = {}): FormulaRecallResult {
  return {
    passed: true,
    revealed_first: false,
    feedback: "Interest is tax-deductible, so debt enters at its after-tax rate.",
    misconception_tag: null,
    resolved_misconception: false,
    next_review_stage: 2,
    next_due_at: "2026-03-10T12:00:00Z",
    recall_cycle: 2,
    ...overrides,
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("FormulaVaultView", () => {
  it("renders a calm empty state pointing to /learn with zero jargon when no formulas are earned", async () => {
    const emptyPayload: FormulaVaultResponse = {
      evaluated_at: "2026-03-10T12:00:00Z",
      due_count: 0,
      unlocked_count: 0,
      items: [],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(emptyPayload)),
    );

    const { container } = renderSignedIn(<FormulaVaultView />);
    const empty = await screen.findByTestId("formula-vault-empty");
    expect(empty).toHaveTextContent(NOTEBOOK.vault.emptyTitle);
    expect(within(empty).getByRole("link", { name: NOTEBOOK.vault.emptyAction })).toHaveAttribute(
      "href",
      JOURNEY_HREF,
    );
    assertNoJargon(container);
  });

  it("hides filter controls for 1 item, shows filters + search for >= 2 items, and toggles pin via PATCH", async () => {
    const wacc = makeFormulaItem({
      id: "formula.wacc",
      pinned: false,
      is_due: true,
      recall_count: 0,
    });
    const grossMargin = makeFormulaItem({
      id: "formula.gross_margin",
      symbol: "GM",
      plain_name: "Gross Margin",
      expression_display: "Gross Margin = (Revenue − COGS) / Revenue",
      plain_intuition: "How much of each sales dollar survives direct production costs.",
      session_id: "session.1_02_income_statements",
      session_title: "Income Statements",
      pinned: true,
      is_due: false,
      recall_count: 2,
    });

    const singleFetch = vi.fn(async () =>
      Response.json({
        evaluated_at: "2026-03-10T12:00:00Z",
        due_count: 1,
        unlocked_count: 1,
        items: [wacc],
      } satisfies FormulaVaultResponse),
    );
    vi.stubGlobal("fetch", singleFetch);
    const first = renderSignedIn(<FormulaVaultView />);
    await screen.findByTestId("formula-vault-view");
    expect(screen.queryByRole("group", { name: NOTEBOOK.vault.filterGroupLabel })).toBeNull();
    expect(screen.queryByRole("searchbox")).toBeNull();
    first.unmount();

    const patchCalls: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (init?.method === "PATCH") {
          const body = JSON.parse(String(init.body));
          patchCalls.push({ url, body });
          return Response.json({
            ...wacc,
            state: { ...wacc.state, pinned: Boolean(body.pinned) },
          } satisfies FormulaVaultItem);
        }
        return Response.json({
          evaluated_at: "2026-03-10T12:00:00Z",
          due_count: 1,
          unlocked_count: 2,
          items: [wacc, grossMargin],
        } satisfies FormulaVaultResponse);
      }),
    );

    const { container } = renderSignedIn(<FormulaVaultView />);
    await screen.findByTestId("formula-vault-view");
    expect(screen.getAllByTestId("formula-vault-card")).toHaveLength(2);

    // Filter chips: Due, Pinned, Practiced, All
    const filterGroup = screen.getByRole("group", { name: NOTEBOOK.vault.filterGroupLabel });
    fireEvent.click(within(filterGroup).getByRole("button", { name: NOTEBOOK.vault.filterDue }));
    expect(screen.getAllByTestId("formula-vault-card")).toHaveLength(1);
    expect(screen.getByText("Weighted Average Cost of Capital")).toBeInTheDocument();

    fireEvent.click(within(filterGroup).getByRole("button", { name: NOTEBOOK.vault.filterPinned }));
    expect(screen.getAllByTestId("formula-vault-card")).toHaveLength(1);
    expect(screen.getByText("Gross Margin")).toBeInTheDocument();

    fireEvent.click(within(filterGroup).getByRole("button", { name: NOTEBOOK.vault.filterPracticed }));
    expect(screen.getAllByTestId("formula-vault-card")).toHaveLength(1);

    fireEvent.click(within(filterGroup).getByRole("button", { name: NOTEBOOK.vault.filterAll }));
    expect(screen.getAllByTestId("formula-vault-card")).toHaveLength(2);

    // Search filter
    const search = screen.getByRole("searchbox", { name: NOTEBOOK.vault.searchLabel });
    fireEvent.change(search, { target: { value: "margin" } });
    expect(screen.getAllByTestId("formula-vault-card")).toHaveLength(1);
    expect(screen.getByText("Gross Margin")).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "" } });

    // Pin toggle sends PATCH /api/vault/formulas/formula.wacc
    const waccCard = screen.getAllByTestId("formula-vault-card")[0]!;
    const pinBtn = within(waccCard).getByRole("button", { name: NOTEBOOK.vault.pinAction });
    expect(pinBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(pinBtn);

    await waitFor(() => {
      expect(patchCalls).toEqual([
        { url: "/api/bff/api/vault/formulas/formula.wacc", body: { pinned: true } },
      ]);
    });
    expect(within(waccCard).getByRole("button", { name: NOTEBOOK.vault.unpinAction })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Zero raw formula IDs and zero banned jargon
    expect(container.textContent).not.toContain("formula.wacc");
    expect(container.textContent).not.toContain("formula.gross_margin");
    assertNoJargon(container);
  });

  it("opens inline recall from 'Remember the formula' and invokes onRecallCompleted on submit", async () => {
    const wacc = makeFormulaItem();
    const onRecallCompleted = vi.fn();

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/vault/formulas")) {
          return Response.json({
            evaluated_at: "2026-03-10T12:00:00Z",
            due_count: 1,
            unlocked_count: 1,
            items: [wacc],
          } satisfies FormulaVaultResponse);
        }
        if (url.includes("/recall/submit")) {
          return Response.json(makeResult());
        }
        if (url.includes("/recall")) {
          return Response.json(makePrompt({ stage: "cloze" }));
        }
        return Response.json({});
      }),
    );

    const { container } = renderSignedIn(
      <FormulaVaultView onRecallCompleted={onRecallCompleted} />,
    );
    const rememberBtn = await screen.findByRole("button", { name: NOTEBOOK.vault.rememberCta });
    fireEvent.click(rememberBtn);

    const choice = await screen.findByRole("button", { name: "Kd × (1 − t)" });
    fireEvent.click(choice);

    const resultBox = await screen.findByTestId("formula-recall-result");
    expect(resultBox).toHaveTextContent(NOTEBOOK.recall.feedbackHeadingPass);
    expect(resultBox.textContent).not.toContain("!");
    expect(onRecallCompleted).toHaveBeenCalledTimes(1);
    assertNoJargon(container);
  });
});

describe("FormulaRecallCard (all 5 tap-only stages, reveal escape hatch, and 409 conflict)", () => {
  it("supports discriminate stage with tap-only choices and zero text inputs", async () => {
    const submitted: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).includes("/recall/submit")) {
          submitted.push(JSON.parse(String(init?.body)));
          return Response.json(makeResult());
        }
        return Response.json(
          makePrompt({
            stage: "discriminate",
            prompt_text: "Which rate discounts cash flows to the whole firm?",
            formula_frame: null,
            choices: [
              { id: "formula.wacc", label: "Weighted Average Cost of Capital" },
              { id: "formula.capm_ke", label: "Cost of Equity" },
            ],
          }),
        );
      }),
    );

    const { container } = renderSignedIn(
      <FormulaRecallCard formulaId="formula.wacc" formulaName="Weighted Average Cost of Capital" />,
    );
    const option = await screen.findByRole("button", { name: "Weighted Average Cost of Capital" });
    expect(container.querySelector("input, textarea")).toBeNull();
    fireEvent.click(option);

    await screen.findByTestId("formula-recall-result");
    expect(submitted[0]).toMatchObject({
      stage: "discriminate",
      discriminate_formula_id: "formula.wacc",
      reveal: false,
    });
    assertNoJargon(container);
  });

  it("supports parsons stage with flex-wrap, 44px targets, aria-pressed, aria-live announcements, slot removal, and ordered slot_tiles submission", async () => {
    const submitted: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).includes("/recall/submit")) {
          submitted.push(JSON.parse(String(init?.body)));
          return Response.json(makeResult());
        }
        return Response.json(
          makePrompt({
            stage: "parsons",
            prompt_text: "Assemble the WACC equation using market weights and after-tax debt.",
            formula_frame: "WACC = [___] × Ke + [___] × [___]",
            slot_count: 3,
            tiles: [
              "Market E/(D+E)",
              "Market D/(D+E)",
              "Kd × (1 − t)",
              "Pre-Tax Kd",
              "Book E/(D+E)",
            ],
          }),
        );
      }),
    );

    const { container } = renderSignedIn(
      <FormulaRecallCard formulaId="formula.wacc" formulaName="Weighted Average Cost of Capital" />,
    );
    const tray = await screen.findByTestId("parsons-tile-tray");
    const slotsBox = screen.getByTestId("parsons-slots");
    expect(tray).toHaveClass("flex-wrap");
    expect(slotsBox).toHaveClass("flex-wrap");

    const checkBtn = screen.getByRole("button", { name: NOTEBOOK.recall.checkFormula });
    expect(checkBtn).toBeDisabled();

    // Tap a wrong tile first, verify aria-pressed & aria-live, then remove by tapping slot
    const bookTile = within(tray).getByRole("button", { name: "Book E/(D+E)" });
    expect(bookTile).toHaveClass("min-h-[44px]");
    expect(bookTile).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(bookTile);
    expect(bookTile).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Placed Book E/(D+E) in slot 1 of 3.");

    const removeSlot1 = within(slotsBox).getByRole("button", {
      name: NOTEBOOK.recall.slotRemoveLabel("Book E/(D+E)", 1),
    });
    expect(removeSlot1).toHaveClass("min-h-[44px]");
    fireEvent.click(removeSlot1);
    expect(bookTile).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("status")).toHaveTextContent("Removed Book E/(D+E) from slot 1.");

    // Place the 3 correct tiles in order
    fireEvent.click(within(tray).getByRole("button", { name: "Market E/(D+E)" }));
    fireEvent.click(within(tray).getByRole("button", { name: "Market D/(D+E)" }));
    fireEvent.click(within(tray).getByRole("button", { name: "Kd × (1 − t)" }));
    expect(checkBtn).toBeEnabled();
    fireEvent.click(checkBtn);

    await screen.findByTestId("formula-recall-result");
    expect(submitted[0]).toMatchObject({
      stage: "parsons",
      slot_tiles: ["Market E/(D+E)", "Market D/(D+E)", "Kd × (1 − t)"],
      reveal: false,
    });
    assertNoJargon(container);
  });

  it("supports single-flaw trap stage selecting a segment then one of 3 fix chips", async () => {
    const submitted: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).includes("/recall/submit")) {
          submitted.push(JSON.parse(String(init?.body)));
          return Response.json(makeResult());
        }
        return Response.json(
          makePrompt({
            stage: "trap",
            prompt_text: "Find the mistake in this WACC setup for Disney.",
            segments: [
              { id: "seg_eq", text: "E/(D+E) × Ke" },
              { id: "seg_debt", text: "D/(D+E) × Pre-Tax Kd" },
            ],
            fix_choices: [
              { id: "fix_tax", label: "Multiply Kd by (1 − t)" },
              { id: "fix_book", label: "Switch to book equity" },
              { id: "fix_rf", label: "Subtract the risk-free rate" },
            ],
          }),
        );
      }),
    );

    const { container } = renderSignedIn(
      <FormulaRecallCard formulaId="formula.wacc" formulaName="Weighted Average Cost of Capital" />,
    );
    const flawedSegment = await screen.findByRole("button", { name: "D/(D+E) × Pre-Tax Kd" });
    fireEvent.click(flawedSegment);
    expect(flawedSegment).toHaveAttribute("aria-pressed", "true");

    const fixBtn = screen.getByRole("button", { name: "Multiply Kd by (1 − t)" });
    fireEvent.click(fixBtn);
    expect(fixBtn).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: NOTEBOOK.recall.checkAnswer }));
    await screen.findByTestId("formula-recall-result");
    expect(submitted[0]).toMatchObject({
      stage: "trap",
      flawed_segment_id: "seg_debt",
      fix_id: "fix_tax",
      reveal: false,
    });
    assertNoJargon(container);
  });

  it("supports transfer stage rendering a live SceneView bare receipt and directional choice", async () => {
    const submitted: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).includes("/recall/submit")) {
          submitted.push(JSON.parse(String(init?.body)));
          return Response.json(makeResult());
        }
        return Response.json(
          makePrompt({
            stage: "transfer",
            prompt_text: "If Disney's tax rate rises while pre-tax debt cost stays unchanged, what happens to WACC?",
            transfer_scene: WACC_TRANSFER_SCENE,
            choices: [
              { id: "down", label: "WACC falls because the interest tax shield grows" },
              { id: "up", label: "WACC rises because taxes reduce equity returns" },
            ],
          }),
        );
      }),
    );

    const { container } = renderSignedIn(
      <FormulaRecallCard formulaId="formula.wacc" formulaName="Weighted Average Cost of Capital" />,
    );
    // Live SceneView bare={true} renders Disney Nov 2013 receipt
    await screen.findByText("Disney Nov 2013 WACC");
    expect(screen.getByText("7.81%")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "WACC falls because the interest tax shield grows" }),
    );
    await screen.findByTestId("formula-recall-result");
    expect(submitted[0]).toMatchObject({
      stage: "transfer",
      choice_id: "down",
      reveal: false,
    });
    assertNoJargon(container);
  });

  it("supports 'Show me the formula' escape hatch and calm 409 cycle_already_completed reload", async () => {
    let promptLoads = 0;
    const submitted: unknown[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/recall/submit")) {
          const body = JSON.parse(String(init?.body));
          submitted.push(body);
          if (submitted.length === 1) {
            return Response.json(
              { detail: { error: "cycle_already_completed" } },
              { status: 409 },
            );
          }
          return Response.json(
            makeResult({
              passed: false,
              revealed_first: true,
              feedback: "Keep the after-tax debt term in view next time.",
            }),
          );
        }
        promptLoads += 1;
        return Response.json(
          makePrompt({
            recall_cycle: promptLoads,
            prompt_id: `prompt-${promptLoads}`,
            stage: "cloze",
          }),
        );
      }),
    );

    const { container } = renderSignedIn(
      <FormulaRecallCard
        formulaId="formula.wacc"
        formulaName="Weighted Average Cost of Capital"
        formulaExpression="WACC = E/(D+E) × Ke + D/(D+E) × Kd × (1 − t)"
      />,
    );

    // First submission triggers 409 cycle_already_completed -> calm notice + reload of cycle 2
    fireEvent.click(await screen.findByRole("button", { name: "Kd × (1 − t)" }));
    expect(await screen.findByText(NOTEBOOK.recall.staleCycleNotice)).toBeInTheDocument();
    await waitFor(() => expect(promptLoads).toBe(2));

    // Escape hatch submits reveal: true and shows the formula expression calmly
    fireEvent.click(screen.getByRole("button", { name: NOTEBOOK.recall.showFormula }));
    const result = await screen.findByTestId("formula-recall-result");
    expect(result).toHaveTextContent(NOTEBOOK.recall.feedbackHeadingReview);
    expect(result).toHaveTextContent("WACC = E/(D+E) × Ke + D/(D+E) × Kd × (1 − t)");
    expect(submitted[1]).toMatchObject({ recall_cycle: 2, reveal: true });
    assertNoJargon(container);
  });
});
