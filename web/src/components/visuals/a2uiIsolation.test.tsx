import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import bannedJargon from "@/copy/bannedJargon.json";
import {
  CHROME_TIERS,
  COURSE_CONTENT_TIERS,
  findJargon,
  formatJargonHit,
} from "@/copy/jargon";
import type {
  ChartMode,
  VisualEnvelope,
  VisualPrimitiveName,
  VisualSurfaceSnapshot,
} from "@/generated/visuals";
import { assertNoJargon, COURSE_CONTENT_SELECTOR } from "@/test/assertNoJargon";
import { PRIMITIVE_RULES, VISUAL_CATALOG_ID } from "./catalog";
import { createFinanceOperationSync } from "./financeSync";
import { VisualRenderer } from "./VisualRenderer";
import type { LocalVisualCalculator } from "./useVisualMathSync";

const ALL_ARIA_AND_TEXT_ATTRS = [
  "aria-label",
  "aria-description",
  "aria-valuetext",
  "aria-roledescription",
  "title",
  "placeholder",
  "alt",
] as const;

const SKIPPED_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"]);

const CHAT_OR_TRANSCRIPT_SELECTORS = [
  'form[aria-label="Ask a question"]',
  '[data-testid="chat-pane"]',
  '[data-testid="tutor-message"]',
  '[data-testid="transcript"]',
  '[role="log"]',
] as const;

const TIMER_OR_GAMIFICATION_RE =
  /\b(countdown|time left|seconds left|streak|streaks|badge|badges|leaderboard|leaderboards|xp)\b/i;

/**
 * Exhaustive DOM + ARIA jargon audit backed directly by `bannedJargon.json`
 * (every system-tier rule everywhere; system + chrome tiers outside `[data-course-content]`).
 */
function assertZeroBannedJargonInDomAndAria(container: HTMLElement): void {
  // 1. Reuse canonical DOM + ARIA helper.
  assertNoJargon(container);

  // 2. Verify `bannedJargon.json` rules directly across all text nodes & ARIA attributes
  // including `aria-roledescription`.
  expect(bannedJargon.tiers.system.length).toBeGreaterThan(0);
  expect(bannedJargon.tiers.chrome.length).toBeGreaterThan(0);

  const hits: string[] = [];
  const elements = [container, ...Array.from(container.querySelectorAll("*"))];
  for (const el of elements) {
    if (SKIPPED_TAGS.has(el.tagName)) continue;
    const tiers = el.closest(COURSE_CONTENT_SELECTOR)
      ? COURSE_CONTENT_TIERS
      : CHROME_TIERS;
    for (const attr of ALL_ARIA_AND_TEXT_ATTRS) {
      const value = el.getAttribute(attr);
      if (!value) continue;
      for (const hit of findJargon(value, tiers)) {
        hits.push(formatJargonHit(hit, `${attr} of <${el.tagName.toLowerCase()}>`));
      }
    }
  }
  expect(hits).toEqual([]);
}

/** Assert rendered A2UI surface has zero transcript, chat, timer, or gamification coupling. */
function assertNoChatTranscriptOrTimerCoupling(container: HTMLElement): void {
  for (const selector of CHAT_OR_TRANSCRIPT_SELECTORS) {
    expect(container.querySelector(selector), `unexpected ${selector}`).toBeNull();
  }
  expect(container.querySelector('[role="timer"]')).toBeNull();
  expect(container.querySelector("time")).toBeNull();

  const text = container.textContent ?? "";
  expect(text).not.toMatch(TIMER_OR_GAMIFICATION_RE);

  const buttons = Array.from(container.querySelectorAll("button"));
  for (const btn of buttons) {
    const label = `${btn.getAttribute("aria-label") ?? ""} ${btn.textContent ?? ""}`.trim();
    expect(label).not.toMatch(/\b(ask tutor|send message|show hint|need a hint)\b/i);
  }
}

function makeAssessmentInteractiveModelTaskSnapshot(): VisualSurfaceSnapshot {
  return {
    surface_id: "surf.asmt-model-task",
    catalog_id: VISUAL_CATALOG_ID,
    mode: "assessment",
    title: "Clinic Cash Sensitivity Model",
    components: [
      {
        component: "VisualStage",
        id: "stage.asmt",
        title: "Clinic Cash Sensitivity Model",
        subtitle: "Adjust billing terms and volume to inspect operating cash flow",
        mode: "assessment",
        children: ["kpi.asmt", "eq.asmt", "ctrl.asmt", "sorter.asmt"],
      },
      {
        component: "MetricStrip",
        id: "kpi.asmt",
        items: [
          {
            label: "Operating Profit (EBIT)",
            value: { "@path": "/computed/ebit" },
            delta: { "@path": "/computed/ebit_delta" },
            unit: "$",
            tone: "info",
          },
          {
            label: "Operating Cash Flow (OCF)",
            value: { "@path": "/computed/ocf" },
            delta: null,
            unit: "$",
            tone: "positive",
          },
        ],
      },
      {
        component: "EquationBar",
        id: "eq.asmt",
        left_label: "Assets",
        left_value: { "@path": "/computed/assets" },
        operator: "=",
        right_terms: [
          { label: "Liabilities", value: { "@path": "/computed/liabilities" }, sign: "+" },
          { label: "Equity", value: { "@path": "/computed/equity" }, sign: "+" },
        ],
        balanced: { "@path": "/computed/balanced" },
      },
      {
        component: "ControlGroup",
        id: "ctrl.asmt",
        title: "Model Assumptions",
        controls: [
          {
            control_id: "visits",
            control_kind: "slider",
            label: "Monthly Visits",
            binding: { "@path": "/inputs/visits" },
            min_value: 200,
            max_value: 600,
            step: 50,
            unit: "visits",
            options: [],
          },
          {
            control_id: "cap_lease",
            control_kind: "toggle",
            label: "Capitalize Lease",
            binding: { "@path": "/inputs/cap_lease" },
            min_value: null,
            max_value: null,
            step: null,
            unit: null,
            options: [],
          },
          {
            control_id: "terms",
            control_kind: "segmented",
            label: "Billing Terms",
            binding: { "@path": "/inputs/terms" },
            min_value: null,
            max_value: null,
            step: null,
            unit: null,
            options: ["Immediate", "30-day credit"],
          },
        ],
      },
      {
        component: "ConceptSorter",
        id: "sorter.asmt",
        prompt: "Place each line item into the right cash flow bucket.",
        buckets: ["Operating", "Investing", "Financing"],
        cards: [
          {
            card_id: "card.capex",
            label: "CapEx for imaging machine",
            binding: { "@path": "/inputs/card_capex" },
          },
        ],
      },
    ],
    data_model: [
      { path: "/inputs/visits", value: 400 },
      { path: "/inputs/cap_lease", value: false },
      { path: "/inputs/terms", value: "Immediate" },
      { path: "/inputs/card_capex", value: null },
      { path: "/computed/ebit", value: 12000 },
      { path: "/computed/ebit_delta", value: 0 },
      { path: "/computed/ocf", value: 12000 },
      { path: "/computed/assets", value: 420000 },
      { path: "/computed/liabilities", value: 160000 },
      { path: "/computed/equity", value: 260000 },
      { path: "/computed/balanced", value: true },
    ],
  };
}

function makeAssessmentDecisionSnapshot(): VisualSurfaceSnapshot {
  return {
    surface_id: "surf.asmt-decision",
    catalog_id: VISUAL_CATALOG_ID,
    mode: "assessment",
    title: "Capital Allocation Check",
    components: [
      {
        component: "VisualStage",
        id: "stage.asmt-decision",
        title: "Capital Allocation Check",
        subtitle: "Review the computed figures and record your call locally",
        mode: "assessment",
        children: ["decision.asmt", "note.asmt"],
      },
      {
        component: "DecisionPrompt",
        id: "decision.asmt",
        prompt: "Does ROIC stay safely above WACC under the downside case?",
        verdict_options: ["Yes, cushion holds", "No, spread turns negative"],
        verdict_binding: { "@path": "/inputs/verdict" },
        evidence_paths: [
          { "@path": "/computed/roic_pct" },
          { "@path": "/computed/wacc_pct" },
        ],
        falsifier_binding: { "@path": "/inputs/falsifier" },
        action_name: "commit_decision",
      },
      {
        component: "Callout",
        id: "note.asmt",
        tone: "neutral",
        title: "Check your reasoning",
        body: { "@path": "/annotations/reminder" },
      },
    ],
    data_model: [
      { path: "/computed/roic_pct", value: 14.2 },
      { path: "/computed/wacc_pct", value: 8.1 },
      { path: "/inputs/verdict", value: "" },
      { path: "/inputs/falsifier", value: "" },
      {
        path: "/annotations/reminder",
        value: "Compare operating return against funding cost before committing.",
      },
    ],
  };
}

function makeAllRemainingPrimitivesSnapshot(chartMode: ChartMode = "grouped"): VisualSurfaceSnapshot {
  return {
    surface_id: `surf.all-primitives-${chartMode}`,
    catalog_id: VISUAL_CATALOG_ID,
    mode: "assessment",
    title: "Cross-Statement Cash Trace",
    components: [
      {
        component: "VisualStage",
        id: "stage.remaining",
        title: "Cross-Statement Cash Trace",
        subtitle: "Follow revenue through EBIT into operating cash flow",
        mode: "assessment",
        children: ["flow.trace", "table.trace", "chart.trace", "ctrl.preset"],
      },
      {
        component: "FlowDiagram",
        id: "flow.trace",
        nodes: [
          { node_id: "n.rev", label: "Revenue", value: { "@path": "/computed/rev" } },
          { node_id: "n.ebit", label: "EBIT", value: { "@path": "/computed/ebit" } },
          { node_id: "n.ocf", label: "OCF", value: { "@path": "/computed/ocf" } },
        ],
        edges: [
          { from_node_id: "n.rev", to_node_id: "n.ebit", label: "Less operating costs" },
          { from_node_id: "n.ebit", to_node_id: "n.ocf", label: "Adjust non-cash items" },
          { from_node_id: "n.rev", to_node_id: "n.ocf", label: "Cash conversion bridge" },
        ],
      },
      {
        component: "ComparisonTable",
        id: "table.trace",
        title: "Selected Annual Figures ($M)",
        columns: ["Line item", "Prior Year", "Current Year"],
        rows: [
          {
            row_id: "row.ebit",
            label: "Operating Profit (EBIT)",
            cells: [{ "@path": "/computed/ebit_prev" }, { "@path": "/computed/ebit" }],
            taggable: true,
            highlight: { "@path": "/annotations/ebit_note" },
          },
          {
            row_id: "row.ocf",
            label: "Operating Cash Flow (OCF)",
            cells: [{ "@path": "/computed/ocf_prev" }, { "@path": "/computed/ocf" }],
            taggable: true,
            highlight: { "@path": "/annotations/ocf_tone" },
          },
        ],
        flow_links: [
          {
            from_row_id: "row.ebit",
            to_row_id: "row.ocf",
            label: "Flows into operating cash",
          },
        ],
      },
      {
        component: "ChartSeries",
        id: "chart.trace",
        title: "Profit vs Cash Flow ($M)",
        chart_mode: chartMode,
        points: [
          { label: "Prior Year", value: { "@path": "/computed/ebit_prev" }, series: "EBIT" },
          { label: "Prior Year", value: { "@path": "/computed/ocf_prev" }, series: "OCF" },
          { label: "Current Year", value: { "@path": "/computed/ebit" }, series: "EBIT" },
          { label: "Current Year", value: { "@path": "/computed/ocf" }, series: "OCF" },
        ],
      },
      {
        component: "ControlGroup",
        id: "ctrl.preset",
        title: "Scenario",
        controls: [
          {
            control_id: "case_preset",
            control_kind: "preset",
            label: "Case Preset",
            binding: { "@path": "/inputs/case_preset" },
            min_value: null,
            max_value: null,
            step: null,
            unit: null,
            options: ["Base", "Downside"],
          },
        ],
      },
    ],
    data_model: [
      { path: "/inputs/case_preset", value: "Base" },
      { path: "/inputs/tagged_rows", value: [] },
      { path: "/computed/rev", value: 1200 },
      { path: "/computed/ebit_prev", value: 310 },
      { path: "/computed/ebit", value: 340 },
      { path: "/computed/ocf_prev", value: 365 },
      { path: "/computed/ocf", value: 390 },
      { path: "/annotations/ebit_note", value: "Higher volume expanded operating profit." },
      { path: "/annotations/ocf_tone", value: "positive" },
    ],
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("A2UI VisualRenderer assessment isolation (#100 model_task)", () => {
  it("allows local interactive /inputs/* state changes and synchronous local math in mode='assessment' while firing zero fetch calls", async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const intervalSpy = vi.spyOn(globalThis, "setInterval");
    const onInputChange = vi.fn();
    const onAction = vi.fn();

    const localCalc: LocalVisualCalculator = (inputs) => {
      const visits = Number(inputs["/inputs/visits"] ?? 400);
      const capLease = Boolean(inputs["/inputs/cap_lease"]);
      const terms = String(inputs["/inputs/terms"] ?? "Immediate");
      const ebit = visits * 125 - 38_000;
      const ocf = Math.round(ebit * (terms === "30-day credit" ? 0.8 : 1));
      const assets = 420_000 + (capLease ? 100_000 : 0);
      const liabilities = 160_000 + (capLease ? 100_000 : 0);
      return [
        { path: "/computed/ebit", value: ebit },
        { path: "/computed/ebit_delta", value: ebit - 12_000 },
        { path: "/computed/ocf", value: ocf },
        { path: "/computed/assets", value: assets },
        { path: "/computed/liabilities", value: liabilities },
        { path: "/computed/equity", value: assets - liabilities },
        { path: "/computed/balanced", value: true },
      ];
    };

    const { container } = render(
      <VisualRenderer
        snapshot={makeAssessmentInteractiveModelTaskSnapshot()}
        interactive={true}
        localCalculator={localCalc}
        remoteCompute={{ operation: "revenue_stress", debounceMs: 25 }}
        onInputChange={onInputChange}
        onAction={onAction}
      />,
    );

    const stage = container.querySelector('[data-visual-primitive="VisualStage"]');
    expect(stage).toHaveAttribute("data-visual-mode", "assessment");
    expect(stage).toHaveAttribute("data-interactive", "true");

    // 1. Slider updates /inputs/visits locally & recomputes synchronously
    const slider = screen.getByRole("slider", { name: "Monthly Visits" });
    expect(slider).toBeEnabled();
    fireEvent.change(slider, { target: { value: "500" } });
    expect(onInputChange).toHaveBeenCalledWith("/inputs/visits", 500, expect.anything());
    expect(screen.getAllByText("$24,500").length).toBeGreaterThanOrEqual(1);

    // 2. Toggle updates /inputs/cap_lease locally
    const toggle = screen.getByRole("switch", { name: /Capitalize Lease/ });
    expect(toggle).toBeEnabled();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(onInputChange).toHaveBeenCalledWith("/inputs/cap_lease", true, expect.anything());

    // 3. Segmented control updates /inputs/terms locally
    const creditBtn = screen.getByRole("radio", { name: "30-day credit" });
    fireEvent.click(creditBtn);
    expect(creditBtn).toHaveAttribute("aria-checked", "true");
    expect(onInputChange).toHaveBeenCalledWith("/inputs/terms", "30-day credit", expect.anything());

    // 4. ConceptSorter writes locally to /inputs/card_capex
    const assignBtn = screen.getByRole("button", {
      name: /Assign CapEx for imaging machine to Investing/i,
    });
    fireEvent.click(assignBtn);
    expect(assignBtn).toHaveAttribute("aria-pressed", "true");
    expect(onInputChange).toHaveBeenLastCalledWith(
      "/inputs/card_capex",
      "Investing",
      expect.anything(),
    );

    await act(async () => {
      vi.advanceTimersByTime(500);
      await Promise.resolve();
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(onAction).not.toHaveBeenCalled();
    expect(intervalSpy).not.toHaveBeenCalled();
    assertZeroBannedJargonInDomAndAria(container);
    assertNoChatTranscriptOrTimerCoupling(container);
  });

  it("strictly blocks remoteCompute / fetch in mode='assessment' even when no localCalculator is provided", async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ computed: { ebit: 99_999 } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const onInputChange = vi.fn();

    const remoteOnlySync = createFinanceOperationSync({
      operation: "revenue_stress",
      baseParams: { revenue: 1000, variable_costs: 400, fixed_costs: 200 },
      forceRemote: true,
      debounceMs: 20,
    });

    const { container } = render(
      <VisualRenderer
        snapshot={makeAssessmentInteractiveModelTaskSnapshot()}
        interactive={true}
        remoteCompute={remoteOnlySync.remoteCompute}
        onInputChange={onInputChange}
      />,
    );

    // Local /inputs/* mutations MUST still work for #100 model_task
    fireEvent.change(screen.getByRole("slider", { name: "Monthly Visits" }), {
      target: { value: "550" },
    });
    expect(onInputChange).toHaveBeenCalledWith("/inputs/visits", 550, expect.anything());
    const lastSnap = onInputChange.mock.calls.at(-1)?.[2];
    expect(lastSnap?.data_model).toContainEqual({ path: "/inputs/visits", value: 550 });

    // Advance well past debounce window — remoteCompute MUST be strictly blocked
    await act(async () => {
      vi.advanceTimersByTime(1000);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(container.querySelector("[data-visual-compute-error]")).toBeNull();
  });

  it("strictly blocks tutor action emission (onAction) in mode='assessment' while allowing local DecisionPrompt input updates", async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const onInputChange = vi.fn();
    const onAction = vi.fn();

    const { container } = render(
      <VisualRenderer
        snapshot={makeAssessmentDecisionSnapshot()}
        interactive={true}
        remoteCompute={{ operation: "revenue_stress", debounceMs: 20 }}
        onInputChange={onInputChange}
        onAction={onAction}
      />,
    );

    // Local verdict & falsifier input state updates still work
    const verdict = screen.getByRole("radio", { name: "Yes, cushion holds" });
    fireEvent.click(verdict);
    expect(verdict).toHaveAttribute("aria-checked", "true");
    expect(onInputChange).toHaveBeenCalledWith(
      "/inputs/verdict",
      "Yes, cushion holds",
      expect.anything(),
    );

    const falsifier = screen.getByLabelText(/What evidence would change your mind/i);
    fireEvent.change(falsifier, {
      target: { value: "If operating margin falls below 8% for two years." },
    });
    expect(onInputChange).toHaveBeenCalledWith(
      "/inputs/falsifier",
      "If operating margin falls below 8% for two years.",
      expect.anything(),
    );

    // Even if commit button is clicked in assessment mode, tutor action emission MUST be blocked
    const commitButton = screen.getByRole("button", { name: /Commit decision/i });
    fireEvent.click(commitButton);

    await act(async () => {
      vi.advanceTimersByTime(500);
      await Promise.resolve();
    });

    expect(onAction).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    assertZeroBannedJargonInDomAndAria(container);
    assertNoChatTranscriptOrTimerCoupling(container);
  });

  it("enforces the same assessment isolation when hydrated via A2UI wire envelopes and disables controls when interactive=false", async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const onInputChange = vi.fn();
    const onAction = vi.fn();
    const snapshot = makeAssessmentDecisionSnapshot();
    const envelopes: VisualEnvelope[] = [
      {
        kind: "createSurface",
        surface_id: snapshot.surface_id,
        catalog_id: VISUAL_CATALOG_ID,
        mode: "assessment",
        title: snapshot.title,
      },
      {
        kind: "updateComponents",
        surface_id: snapshot.surface_id,
        components: snapshot.components,
      },
      {
        kind: "updateDataModel",
        surface_id: snapshot.surface_id,
        entries: snapshot.data_model,
      },
    ];

    const { rerender } = render(
      <VisualRenderer
        envelopes={envelopes}
        interactive={true}
        remoteCompute={{ operation: "revenue_stress", debounceMs: 15 }}
        onInputChange={onInputChange}
        onAction={onAction}
      />,
    );

    fireEvent.click(screen.getByRole("radio", { name: "Yes, cushion holds" }));
    fireEvent.change(screen.getByLabelText(/What evidence would change your mind/i), {
      target: { value: "If debt coverage drops under 3x." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Commit decision/i }));

    await act(async () => {
      vi.advanceTimersByTime(300);
      await Promise.resolve();
    });

    expect(onInputChange).toHaveBeenCalledTimes(2);
    expect(onAction).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();

    // Static assessment exhibit (interactive=false) disables controls completely
    rerender(
      <VisualRenderer
        envelopes={envelopes}
        interactive={false}
        onInputChange={onInputChange}
        onAction={onAction}
      />,
    );
    expect(screen.getByRole("radio", { name: "Yes, cushion holds" })).toBeDisabled();
    expect(screen.getByLabelText(/What evidence would change your mind/i)).toBeDisabled();
  });
});

describe("A2UI zero bannedJargon.json & zero transcript/chat/timer coupling across all 10 primitives", () => {
  it("renders all 10 catalog primitives with zero bannedJargon.json leaks in visible DOM and ARIA attributes", () => {
    const intervalSpy = vi.spyOn(globalThis, "setInterval");
    const renderedPrimitives = new Set<VisualPrimitiveName>();

    // Surface 1: VisualStage, MetricStrip, EquationBar, ControlGroup (slider/toggle/segmented), ConceptSorter
    const first = render(
      <VisualRenderer snapshot={makeAssessmentInteractiveModelTaskSnapshot()} />,
    );
    renderedPrimitives.add("VisualStage");
    renderedPrimitives.add("MetricStrip");
    renderedPrimitives.add("EquationBar");
    renderedPrimitives.add("ControlGroup");
    renderedPrimitives.add("ConceptSorter");

    // Trigger ConceptSorter placement so remove-chip ARIA attributes are also scanned
    fireEvent.click(
      screen.getByRole("button", { name: /Assign CapEx for imaging machine to Investing/i }),
    );
    expect(
      screen.getByRole("button", { name: /Remove CapEx for imaging machine from Investing/i }),
    ).toBeInTheDocument();
    assertZeroBannedJargonInDomAndAria(first.container);
    assertNoChatTranscriptOrTimerCoupling(first.container);
    first.unmount();

    // Surface 2: DecisionPrompt, Callout
    const second = render(<VisualRenderer snapshot={makeAssessmentDecisionSnapshot()} />);
    renderedPrimitives.add("DecisionPrompt");
    renderedPrimitives.add("Callout");
    assertZeroBannedJargonInDomAndAria(second.container);
    assertNoChatTranscriptOrTimerCoupling(second.container);
    second.unmount();

    // Surface 3: FlowDiagram, ComparisonTable (flow_links + row tagging), ChartSeries (all 5 modes), ControlGroup (preset)
    const chartModes: readonly ChartMode[] = [
      "grouped",
      "waterfall",
      "diverging",
      "timeline",
      "line_curve",
    ];
    for (const mode of chartModes) {
      const third = render(
        <VisualRenderer snapshot={makeAllRemainingPrimitivesSnapshot(mode)} />,
      );
      renderedPrimitives.add("FlowDiagram");
      renderedPrimitives.add("ComparisonTable");
      renderedPrimitives.add("ChartSeries");

      // Interact with ComparisonTable row tag, flow link, and ChartSeries point selection
      fireEvent.click(screen.getByRole("button", { name: /Mark Operating Profit \(EBIT\)/i }));
      fireEvent.click(
        screen.getByRole("button", {
          name: /Operating Profit \(EBIT\) to Operating Cash Flow \(OCF\)/i,
        }),
      );
      const chartChip = screen.getByRole("button", { name: /Prior Year.*310/i });
      fireEvent.click(chartChip);
      expect(chartChip).toHaveAttribute("aria-pressed", "true");

      assertZeroBannedJargonInDomAndAria(third.container);
      assertNoChatTranscriptOrTimerCoupling(third.container);
      third.unmount();
    }

    // Confirm all 10 primitives from PRIMITIVE_RULES were exercised
    const catalogPrimitives = Object.keys(PRIMITIVE_RULES) as VisualPrimitiveName[];
    expect(catalogPrimitives).toHaveLength(10);
    expect(Array.from(renderedPrimitives).sort()).toEqual([...catalogPrimitives].sort());

    // Error card path must also stay jargon-free and timer/chat-free
    const broken = render(
      <VisualRenderer
        snapshot={
          {
            surface_id: "surf.asmt-broken",
            catalog_id: VISUAL_CATALOG_ID,
            mode: "assessment",
            title: "Broken surface",
            components: [
              {
                component: "VisualStage",
                id: "stage.broken",
                title: "Broken surface",
                subtitle: null,
                mode: "assessment",
                children: ["kpi.broken"],
              },
              {
                component: "MetricStrip",
                id: "kpi.broken",
                items: [{ label: "EBIT", value: 123 }],
              },
            ],
            data_model: [],
          } as unknown as VisualSurfaceSnapshot
        }
      />,
    );
    expect(screen.getByRole("alert")).toHaveAttribute("data-visual-error", "VALIDATION_FAILED");
    assertZeroBannedJargonInDomAndAria(broken.container);
    assertNoChatTranscriptOrTimerCoupling(broken.container);

    expect(intervalSpy).not.toHaveBeenCalled();
  });
});
