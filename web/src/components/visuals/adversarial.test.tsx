import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import bannedJargon from "@/copy/bannedJargon.json";
import type {
  ChartMode,
  ControlGroup as ControlGroupSpec,
  VisualEnvelope,
  VisualSurfaceSnapshot,
} from "@/generated/visuals";
import { Abbrev, renderTextWithAbbrevs } from "@/components/widgets/Abbrev";
import { assertNoJargon, CHECKED_ATTRIBUTES } from "@/test/assertNoJargon";
import { VISUAL_CATALOG_ID } from "./catalog";
import { PlainText } from "./PlainText";
import { ControlGroup } from "./primitives/ControlGroup";
import {
  applyLocalInputChange,
  applyVisualEnvelope,
  buildVisualAction,
  createInitialSurfaceState,
} from "./reducer";
import { VisualErrorCard } from "./VisualErrorCard";
import { VisualRenderer } from "./VisualRenderer";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function assertNoSvgMathCorruption(container: HTMLElement) {
  const numericAttrs = [
    "x",
    "y",
    "width",
    "height",
    "cx",
    "cy",
    "x1",
    "y1",
    "x2",
    "y2",
    "points",
    "d",
  ];
  for (const svg of container.querySelectorAll("svg")) {
    for (const el of svg.querySelectorAll("*")) {
      for (const attr of numericAttrs) {
        const val = el.getAttribute(attr);
        if (val !== null) {
          expect(val, `corrupted SVG ${el.tagName}[${attr}]="${val}"`).not.toMatch(
            /NaN|Infinity|undefined/,
          );
        }
      }
    }
  }
}

function assertNoNestedInteractiveInButtons(container: HTMLElement) {
  const buttons = container.querySelectorAll("button");
  for (const btn of buttons) {
    const nested = btn.querySelectorAll(
      'button, a[href], input, select, textarea, [tabindex="0"]',
    );
    expect(
      nested.length,
      `Nested interactive element inside button "${btn.textContent?.trim()}"`,
    ).toBe(0);
  }
}

function assertZeroBannedJargonEverywhere(container: HTMLElement) {
  assertNoJargon(container);

  const systemMatchers = bannedJargon.tiers.system.map((rule) => ({
    id: rule.id,
    re: new RegExp(rule.pattern, rule.case_sensitive ? "" : "i"),
  }));
  const visibleText = container.textContent ?? "";
  for (const { id, re } of systemMatchers) {
    expect(visibleText, `system jargon rule "${id}" leaked in text`).not.toMatch(re);
  }
  const elements = [container, ...Array.from(container.querySelectorAll("*"))];
  for (const el of elements) {
    for (const attr of CHECKED_ATTRIBUTES) {
      const value = el.getAttribute(attr);
      if (!value) continue;
      for (const { id, re } of systemMatchers) {
        expect(value, `system jargon rule "${id}" leaked in ${attr}`).not.toMatch(re);
      }
    }
  }
}

/** Surface A (5 children <= lab cap 6): VisualStage, MetricStrip, EquationBar, FlowDiagram, ComparisonTable, ChartSeries. */
function makeDataVisualsSnapshot(opts?: {
  extremeValues?: boolean;
  longStrings?: boolean;
}): VisualSurfaceSnapshot {
  const longText = opts?.longStrings
    ? "SupercalifragilisticLongUnspacedOperatingCashFlowMetricIdentifierWithEBITAndROICAndWACC".repeat(2)
    : null;

  const dataModel: VisualSurfaceSnapshot["data_model"] = opts?.extremeValues
    ? [
        { path: "/computed/rev", value: 1e308 },
        { path: "/computed/delta_neg", value: -1e308 },
        { path: "/computed/zero_neg", value: -0 },
        { path: "/computed/empty_val", value: null },
        { path: "/computed/eq_left", value: 1e308 },
        { path: "/computed/eq_r1", value: 1e308 },
        { path: "/computed/eq_r2", value: -1e308 },
        { path: "/computed/eq_bal", value: false },
        { path: "/computed/p1", value: 1e308 },
        { path: "/computed/p2", value: -1e308 },
        { path: "/computed/p3", value: 0 },
        { path: "/computed/p4", value: -999999999999.45 },
        { path: "/computed/flow_a", value: -420000000000 },
        { path: "/computed/flow_b", value: 1e308 },
        { path: "/computed/flow_c", value: null },
        { path: "/annotations/row_hl", value: "warning" },
      ]
    : [
        { path: "/computed/rev", value: 1250 },
        { path: "/computed/delta_neg", value: -45.5 },
        { path: "/computed/zero_neg", value: 0 },
        { path: "/computed/empty_val", value: null },
        { path: "/computed/eq_left", value: 1000 },
        { path: "/computed/eq_r1", value: 600 },
        { path: "/computed/eq_r2", value: 400 },
        { path: "/computed/eq_bal", value: true },
        { path: "/computed/p1", value: 120 },
        { path: "/computed/p2", value: -35 },
        { path: "/computed/p3", value: 65 },
        { path: "/computed/p4", value: 150 },
        { path: "/computed/flow_a", value: 500 },
        { path: "/computed/flow_b", value: 310 },
        { path: "/computed/flow_c", value: null },
        { path: "/annotations/row_hl", value: "Cash timing gap on AR" },
      ];

  return {
    surface_id: "surf.adversarial_data",
    catalog_id: VISUAL_CATALOG_ID,
    mode: "lab",
    title: longText ?? "Data Primitives Fuzz Surface (EBIT & ROIC)",
    components: [
      {
        component: "VisualStage",
        id: "stage.data",
        title: longText ?? "Data Primitives Fuzz Surface (EBIT & ROIC)",
        subtitle: longText ?? "Inspect cash flow, debt, and WACC together.",
        mode: "lab",
        children: ["kpi.strip", "eq.main", "flow.main", "tbl.main", "chart.main"],
      },
      {
        component: "MetricStrip",
        id: "kpi.strip",
        items: [
          {
            label: longText ?? "Operating Profit (EBIT)",
            value: { "@path": "/computed/rev" },
            delta: { "@path": "/computed/delta_neg" },
            unit: "$M",
            tone: "info",
          },
          {
            label: "Null Bound",
            value: { "@path": "/computed/empty_val" },
            delta: { "@path": "/computed/empty_val" },
            unit: "%",
            tone: "neutral",
          },
        ],
      },
      {
        component: "EquationBar",
        id: "eq.main",
        left_label: longText ?? "Assets",
        left_value: { "@path": "/computed/eq_left" },
        operator: "=",
        right_terms: [
          { label: "Liabilities (Debt)", value: { "@path": "/computed/eq_r1" }, sign: "+" },
          { label: "Equity (ROIC)", value: { "@path": "/computed/eq_r2" }, sign: "-" },
        ],
        balanced: { "@path": "/computed/eq_bal" },
      },
      {
        component: "FlowDiagram",
        id: "flow.main",
        nodes: [
          { node_id: "n1", label: longText ?? "Sales (EBIT)", value: { "@path": "/computed/flow_a" } },
          { node_id: "n2", label: "Cash Collected (OCF)", value: { "@path": "/computed/flow_b" } },
          { node_id: "n3", label: "Null Readout", value: { "@path": "/computed/flow_c" } },
        ],
        edges: [
          { from_node_id: "n1", to_node_id: "n2", label: "Collections" },
          { from_node_id: "n1", to_node_id: "n3", label: "Direct link" },
        ],
      },
      {
        component: "ComparisonTable",
        id: "tbl.main",
        title: longText ?? "Three Statements (COGS & OCF)",
        columns: ["Line Item", "Current", "Prior"],
        rows: [
          {
            row_id: "r1",
            label: longText ?? "Operating Profit (EBIT)",
            cells: [{ "@path": "/computed/rev" }, { "@path": "/computed/empty_val" }],
            highlight: { "@path": "/annotations/row_hl" },
            taggable: true,
          },
          {
            row_id: "r2",
            label: "Cash from Operations (OCF)",
            cells: [{ "@path": "/computed/delta_neg" }, { "@path": "/computed/zero_neg" }],
            highlight: null,
            taggable: true,
          },
        ],
        flow_links: [{ from_row_id: "r1", to_row_id: "r2", label: "Feeds OCF" }],
      },
      {
        component: "ChartSeries",
        id: "chart.main",
        title: longText ?? "Cash Bridge (EBIT to OCF)",
        chart_mode: "waterfall",
        points: [
          { label: longText ?? "Start EBIT", value: { "@path": "/computed/p1" }, series: "total" },
          { label: "AR Change", value: { "@path": "/computed/p2" }, series: "delta" },
          { label: "CapEx", value: { "@path": "/computed/p3" }, series: "delta" },
          { label: "Ending OCF", value: { "@path": "/computed/p4" }, series: "total" },
        ],
      },
    ],
    data_model: dataModel,
  };
}

/** Surface B (5 children <= lab cap 6): VisualStage, ControlGroup, ConceptSorter, DecisionPrompt, Callout (titled & untitled). */
function makeInteractiveVisualsSnapshot(opts?: {
  extremeValues?: boolean;
  longStrings?: boolean;
}): VisualSurfaceSnapshot {
  const longText = opts?.longStrings
    ? "SupercalifragilisticLongUnspacedOperatingCashFlowMetricIdentifierWithEBITAndROICAndWACC".repeat(2)
    : null;

  return {
    surface_id: "surf.adversarial_interactive",
    catalog_id: VISUAL_CATALOG_ID,
    mode: "lab",
    title: longText ?? "Interactive Primitives Fuzz Surface (WACC & OCF)",
    components: [
      {
        component: "VisualStage",
        id: "stage.interactive",
        title: longText ?? "Interactive Primitives Fuzz Surface (WACC & OCF)",
        subtitle: longText ?? "Adjust controls, sort concepts, and commit your decision.",
        mode: "lab",
        children: ["ctrl.main", "sort.main", "decide.main", "note.titled", "note.untitled"],
      },
      {
        component: "ControlGroup",
        id: "ctrl.main",
        title: "Assumptions",
        controls: [
          {
            control_id: "c_slider",
            control_kind: "slider",
            label: "Revenue Change (EBIT)",
            binding: { "@path": "/inputs/slider_x" },
            min_value: -50,
            max_value: 50,
            step: 5,
            unit: "%",
            options: [],
          },
          {
            control_id: "c_toggle",
            control_kind: "toggle",
            label: "Capitalize R&D",
            binding: { "@path": "/inputs/toggle_x" },
            min_value: null,
            max_value: null,
            step: null,
            unit: null,
            options: [],
          },
          {
            control_id: "c_seg",
            control_kind: "segmented",
            label: "Debt Basis",
            binding: { "@path": "/inputs/seg_x" },
            min_value: null,
            max_value: null,
            step: null,
            unit: null,
            options: ["Bonds Only (EBIT)", "Include Leases (ROIC)", "Full Debt (WACC)"],
          },
          {
            control_id: "c_preset",
            control_kind: "preset",
            label: "Quick Case",
            binding: { "@path": "/inputs/preset_x" },
            min_value: null,
            max_value: null,
            step: null,
            unit: null,
            options: ["Reported", "Stress Case (WACC)"],
          },
        ],
      },
      {
        component: "ConceptSorter",
        id: "sort.main",
        prompt: "Classify each line item.",
        buckets: ["Operating (OCF)", "Investing (CapEx)", "Financing"],
        cards: [
          {
            card_id: "card1",
            label: "Equipment purchase (CapEx)",
            binding: { "@path": "/inputs/sort_1" },
          },
          {
            card_id: "card2",
            label: longText ?? "Customer collections (AR)",
            binding: { "@path": "/inputs/sort_2" },
          },
        ],
      },
      {
        component: "DecisionPrompt",
        id: "decide.main",
        prompt: "Does ROIC stay above WACC under pressure?",
        verdict_options: ["Invest (ROIC > WACC)", "Hold steady", "Return cash (FCF)"],
        verdict_binding: { "@path": "/inputs/verdict" },
        evidence_paths: [
          { "@path": "/computed/rev" },
          { "@path": "/computed/empty_ev" },
        ],
        falsifier_binding: { "@path": "/inputs/falsifier" },
        action_name: "commit_call",
      },
      {
        component: "Callout",
        id: "note.titled",
        tone: "warning",
        title: "Cash Check",
        body: { "@path": "/annotations/note" },
      },
      {
        component: "Callout",
        id: "note.untitled",
        tone: "info",
        title: null,
        body: "Cash tells the final story.",
      },
    ],
    data_model: [
      { path: "/computed/rev", value: opts?.extremeValues ? 1e308 : 1250 },
      { path: "/computed/empty_ev", value: null },
      { path: "/inputs/slider_x", value: opts?.extremeValues ? 999999 : 10 },
      { path: "/inputs/toggle_x", value: Boolean(opts?.extremeValues) },
      { path: "/inputs/seg_x", value: "Bonds Only (EBIT)" },
      { path: "/inputs/preset_x", value: "Reported" },
      { path: "/inputs/sort_1", value: opts?.extremeValues ? "Operating (OCF)" : null },
      { path: "/inputs/sort_2", value: null },
      { path: "/inputs/verdict", value: "" },
      { path: "/inputs/falsifier", value: "" },
      { path: "/annotations/note", value: longText ?? "Watch AR and CapEx trends." },
    ],
  };
}

describe("Adversarial VisualRenderer & 10-primitive fuzzing", () => {
  it("handles extreme ±1e308 values, negative zero, nulls, and out-of-range slider inputs across all 10 primitives with zero NaN/Infinity", () => {
    const { container: dataDom } = render(
      <VisualRenderer snapshot={makeDataVisualsSnapshot({ extremeValues: true })} />,
    );
    expect(within(dataDom).queryByRole("alert")).toBeNull();
    assertNoSvgMathCorruption(dataDom);
    assertNoNestedInteractiveInButtons(dataDom);
    assertZeroBannedJargonEverywhere(dataDom);
    expect(dataDom.textContent).toContain("1.00e+308");
    expect(dataDom.textContent).toContain("—");

    const { container: interactiveDom } = render(
      <VisualRenderer snapshot={makeInteractiveVisualsSnapshot({ extremeValues: true })} />,
    );
    expect(within(interactiveDom).queryByRole("alert")).toBeNull();
    assertNoSvgMathCorruption(interactiveDom);
    assertNoNestedInteractiveInButtons(interactiveDom);
    assertZeroBannedJargonEverywhere(interactiveDom);

    // Out-of-range /inputs/slider_x = 999999 clamps cleanly to max=50 with explicit ARIA bounds
    const slider = within(interactiveDom).getByRole("slider", {
      name: "Revenue Change (EBIT)",
    });
    expect(slider).toHaveAttribute("aria-valuemin", "-50");
    expect(slider).toHaveAttribute("aria-valuemax", "50");
    expect(slider).toHaveAttribute("aria-valuenow", "50");
    expect(slider).toHaveAttribute("aria-valuetext", "50%");

    // Direct defense-in-depth check on ControlGroup when given inverted min > max and non-positive step
    const malformedControl: ControlGroupSpec = {
      component: "ControlGroup",
      id: "ctrl.malformed",
      title: "Inverted bounds",
      controls: [
        {
          control_id: "inv",
          control_kind: "slider",
          label: "Stress Margin",
          binding: { "@path": "/inputs/inv" },
          min_value: 80,
          max_value: -20,
          step: -5,
          unit: "%",
          options: [],
        },
      ],
    };
    const { container: malformedDom } = render(
      <ControlGroup
        component={malformedControl}
        ctx={{
          surfaceId: "surf.malformed",
          mode: "lab",
          interactive: true,
          dataModel: new Map([["/inputs/inv", -9999]]),
          onInputChange: vi.fn(),
          onEmitAction: vi.fn(),
        }}
      />,
    );
    const invSlider = within(malformedDom).getByRole("slider", { name: "Stress Margin" });
    expect(invSlider).toHaveAttribute("min", "-20");
    expect(invSlider).toHaveAttribute("max", "80");
    expect(invSlider).toHaveAttribute("step", "1");
    expect(invSlider).toHaveAttribute("aria-valuenow", "-20");
  });

  it("handles missing data pointers during progressive envelope streaming and very long unspaced strings without crashing", () => {
    // Streaming envelopes before updateDataModel arrives -> every primitive renders "—" safely
    const dataSnap = makeDataVisualsSnapshot();
    const pendingDataEnvelopes: VisualEnvelope[] = [
      {
        kind: "createSurface",
        surface_id: "surf.pending_data",
        catalog_id: VISUAL_CATALOG_ID,
        mode: "lab",
        title: "Pending Data",
      },
      {
        kind: "updateComponents",
        surface_id: "surf.pending_data",
        components: dataSnap.components,
      },
    ];
    const { container: pendingDom } = render(
      <VisualRenderer envelopes={pendingDataEnvelopes} />,
    );
    expect(within(pendingDom).queryByRole("alert")).toBeNull();
    expect(pendingDom.textContent).toContain("—");
    assertNoSvgMathCorruption(pendingDom);
    assertZeroBannedJargonEverywhere(pendingDom);

    // Very long unspaced strings across both surfaces
    const { container: longDataDom } = render(
      <VisualRenderer snapshot={makeDataVisualsSnapshot({ longStrings: true })} />,
    );
    const { container: longInteractiveDom } = render(
      <VisualRenderer snapshot={makeInteractiveVisualsSnapshot({ longStrings: true })} />,
    );
    expect(within(longDataDom).queryByRole("alert")).toBeNull();
    expect(within(longInteractiveDom).queryByRole("alert")).toBeNull();
    assertNoSvgMathCorruption(longDataDom);
    assertNoNestedInteractiveInButtons(longDataDom);
    assertNoNestedInteractiveInButtons(longInteractiveDom);
    assertZeroBannedJargonEverywhere(longDataDom);
    assertZeroBannedJargonEverywhere(longInteractiveDom);

    // Chart SVG stays clipped via overflow-hidden
    const chartSvg = longDataDom.querySelector("svg[role='img']");
    expect(chartSvg).not.toBeNull();
    expect(chartSvg?.getAttribute("class")).toContain("overflow-hidden");
  });

  it.each<ChartMode>(["grouped", "waterfall", "diverging", "timeline", "line_curve"])(
    "fuzzes ChartSeries %s mode with extreme ±1e308, negative, and null values without NaN or Infinity",
    (mode) => {
      const modeLabel = mode.replace(/_/g, " ");
      const snapshot: VisualSurfaceSnapshot = {
        surface_id: `surf.fuzz_${mode}`,
        catalog_id: VISUAL_CATALOG_ID,
        mode: "lesson",
        title: `Chart ${modeLabel}`,
        components: [
          {
            component: "VisualStage",
            id: "stage.root",
            title: `Chart ${modeLabel}`,
            subtitle: null,
            mode: "lesson",
            children: ["chart.fuzz"],
          },
          {
            component: "ChartSeries",
            id: "chart.fuzz",
            title: `Extreme ${modeLabel} values`,
            chart_mode: mode,
            points: [
              { label: "Peak EBIT", value: { "@path": "/computed/hi" }, series: "EBIT" },
              { label: "Trough OCF", value: { "@path": "/computed/lo" }, series: "OCF" },
              { label: "Null Point", value: { "@path": "/computed/nil" }, series: "EBIT" },
              { label: "Zero Point", value: { "@path": "/computed/zero" }, series: "OCF" },
            ],
          },
        ],
        data_model: [
          { path: "/computed/hi", value: 1e308 },
          { path: "/computed/lo", value: -1e308 },
          { path: "/computed/nil", value: null },
          { path: "/computed/zero", value: -0 },
        ],
      };

      const { container } = render(<VisualRenderer snapshot={snapshot} />);
      expect(screen.queryByRole("alert")).toBeNull();
      assertNoSvgMathCorruption(container);
      assertNoNestedInteractiveInButtons(container);
      assertZeroBannedJargonEverywhere(container);
    },
  );
});

describe("Adversarial fail-closed validation, unknown types, and envelope integrity", () => {
  it("fails closed to VisualErrorCard on unknown component types in snapshot or envelopes", () => {
    const unknownSnapshot = {
      surface_id: "surf.unknown_comp",
      catalog_id: VISUAL_CATALOG_ID,
      mode: "lesson",
      title: "Bad Surface",
      components: [
        {
          component: "VisualStage",
          id: "stage.root",
          title: "Bad Surface",
          subtitle: null,
          mode: "lesson",
          children: ["mystery.1"],
        },
        {
          component: "ArbitraryHtmlWidget",
          id: "mystery.1",
          html: "<script>alert(1)</script>",
        },
      ],
      data_model: [],
    };

    const { container } = render(
      <VisualRenderer snapshot={unknownSnapshot as unknown as VisualSurfaceSnapshot} />,
    );
    const alert = screen.getByRole("alert");
    expect(alert).toHaveAttribute("data-visual-error", "VALIDATION_FAILED");
    assertZeroBannedJargonEverywhere(container);

    const badEnvelopes = [
      {
        kind: "createSurface",
        surface_id: "surf.env_unknown",
        catalog_id: VISUAL_CATALOG_ID,
        mode: "lesson",
        title: "Envelope Unknown",
      },
      {
        kind: "updateComponents",
        surface_id: "surf.env_unknown",
        components: [{ component: "TotallyUnknownPrimitive", id: "x1" }],
      },
    ];
    const { container: envDom } = render(
      <VisualRenderer envelopes={badEnvelopes as unknown as VisualEnvelope[]} />,
    );
    expect(within(envDom).getByRole("alert")).toHaveAttribute(
      "data-visual-error",
      "VALIDATION_FAILED",
    );
    assertZeroBannedJargonEverywhere(envDom);
  });

  it("fails closed on missing /computed/* bindings, dangling child pointers, and cognitive cap violations", () => {
    const missingComputedSnap: VisualSurfaceSnapshot = {
      surface_id: "surf.missing_computed",
      catalog_id: VISUAL_CATALOG_ID,
      mode: "lesson",
      title: "Missing Computed Pointer",
      components: [
        {
          component: "VisualStage",
          id: "stage.root",
          title: "Missing Computed Pointer",
          subtitle: null,
          mode: "lesson",
          children: ["kpi.1"],
        },
        {
          component: "MetricStrip",
          id: "kpi.1",
          items: [
            {
              label: "EBIT",
              value: { "@path": "/computed/absent_metric" },
              delta: null,
              unit: "$",
              tone: "info",
            },
          ],
        },
      ],
      data_model: [],
    };
    const { container: missingDom } = render(
      <VisualRenderer snapshot={missingComputedSnap} />,
    );
    expect(within(missingDom).getByRole("alert")).toHaveAttribute(
      "data-visual-error",
      "VALIDATION_FAILED",
    );
    assertZeroBannedJargonEverywhere(missingDom);

    const danglingChild: VisualSurfaceSnapshot = {
      surface_id: "surf.dangling",
      catalog_id: VISUAL_CATALOG_ID,
      mode: "lesson",
      title: "Dangling",
      components: [
        {
          component: "VisualStage",
          id: "stage.root",
          title: "Dangling",
          subtitle: null,
          mode: "lesson",
          children: ["nonexistent.child"],
        },
      ],
      data_model: [],
    };
    const { container: danglingDom } = render(<VisualRenderer snapshot={danglingChild} />);
    expect(within(danglingDom).getByRole("alert")).toHaveAttribute(
      "data-visual-error",
      "VALIDATION_FAILED",
    );
    assertZeroBannedJargonEverywhere(danglingDom);

    const missingRootEnvelopes: VisualEnvelope[] = [
      {
        kind: "createSurface",
        surface_id: "surf.no_root",
        catalog_id: VISUAL_CATALOG_ID,
        mode: "lesson",
        title: "Missing Root",
      },
      {
        kind: "updateComponents",
        surface_id: "surf.no_root",
        components: [
          {
            component: "Callout",
            id: "orphan.1",
            tone: "info",
            title: "Orphan",
            body: "No root stage wraps me.",
          },
        ],
      },
    ];
    const { container: noRootDom } = render(
      <VisualRenderer envelopes={missingRootEnvelopes} />,
    );
    expect(within(noRootDom).getByRole("alert")).toHaveAttribute(
      "data-visual-error",
      "COMPOSITION_ERROR",
    );
    assertZeroBannedJargonEverywhere(noRootDom);

    // Exceeding VisualStage cognitive cap (> 6 children) fails closed cleanly
    const tooManyChildren = {
      surface_id: "surf.too_many",
      catalog_id: VISUAL_CATALOG_ID,
      mode: "lab",
      title: "Too many blocks",
      components: [
        {
          component: "VisualStage",
          id: "stage.root",
          title: "Too many blocks",
          subtitle: null,
          mode: "lab",
          children: ["n1", "n2", "n3", "n4", "n5", "n6", "n7"],
        },
        ...["n1", "n2", "n3", "n4", "n5", "n6", "n7"].map((id) => ({
          component: "Callout",
          id,
          tone: "info",
          title: null,
          body: "Block copy.",
        })),
      ],
      data_model: [],
    };
    const { container: capDom } = render(
      <VisualRenderer snapshot={tooManyChildren as unknown as VisualSurfaceSnapshot} />,
    );
    expect(within(capDom).getByRole("alert")).toHaveAttribute(
      "data-visual-error",
      "VALIDATION_FAILED",
    );
    assertZeroBannedJargonEverywhere(capDom);
  });

  it("rejects mismatched catalog_id even when followed by valid updateComponents and updateDataModel envelopes", () => {
    const envelopes = [
      {
        kind: "createSurface",
        surface_id: "surf.bad_catalog",
        catalog_id: "evil.v99",
        mode: "lesson",
        title: "Spoofed Catalog",
      },
      {
        kind: "updateComponents",
        surface_id: "surf.bad_catalog",
        components: [
          {
            component: "VisualStage",
            id: "stage.root",
            title: "Spoofed Catalog",
            subtitle: null,
            mode: "lesson",
            children: ["kpi.1"],
          },
          {
            component: "MetricStrip",
            id: "kpi.1",
            items: [
              {
                label: "Cash",
                value: { "@path": "/computed/cash" },
                delta: null,
                unit: "$",
                tone: "positive",
              },
            ],
          },
        ],
      },
      {
        kind: "updateDataModel",
        surface_id: "surf.bad_catalog",
        entries: [{ path: "/computed/cash", value: 500 }],
      },
    ];

    const { container } = render(
      <VisualRenderer envelopes={envelopes as unknown as VisualEnvelope[]} />,
    );
    const alert = screen.getByRole("alert");
    expect(alert).toHaveAttribute("data-visual-error", "VALIDATION_FAILED");
    expect(container.textContent).not.toContain("$500");
    assertZeroBannedJargonEverywhere(container);
  });

  it("never leaks technical jargon from VisualErrorCard diagnostics into learner-visible DOM or ARIA attributes", () => {
    const { container } = render(
      <VisualErrorCard
        code="VALIDATION_FAILED"
        surfaceId="surf.test"
        details={[
          "pydantic ValidationError in a2ui WidgetMount JSON API retrieve_source chunk_id session.1_01_intro",
        ]}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("This visual couldn't load. Try again.");
    assertZeroBannedJargonEverywhere(container);
  });
});

describe("Strict assessment mode isolation", () => {
  it("allows local /inputs/* state updates in interactive assessment model_task mode while blocking remoteCompute fetch and tutor actions, and stays read-only when interactive={false}", async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const localCalc = vi.fn((inputs: Readonly<Record<string, unknown>>) => {
      const rate = typeof inputs["/inputs/rate"] === "number" ? inputs["/inputs/rate"] : 4;
      return [{ path: "/computed/ebit", value: rate * 10 }];
    });
    const onInputChange = vi.fn();
    const onAction = vi.fn();

    const assessmentSnapshot: VisualSurfaceSnapshot = {
      surface_id: "surf.exam_isolated",
      catalog_id: VISUAL_CATALOG_ID,
      mode: "assessment",
      title: "Profit Check",
      components: [
        {
          component: "VisualStage",
          id: "stage.root",
          title: "Profit Check",
          subtitle: "Read the figures below carefully.",
          mode: "assessment",
          children: ["kpi.exam", "tbl.exam"],
        },
        {
          component: "MetricStrip",
          id: "kpi.exam",
          items: [
            {
              label: "EBIT",
              value: { "@path": "/computed/ebit" },
              delta: null,
              unit: "$M",
              tone: "info",
            },
          ],
        },
        {
          component: "ComparisonTable",
          id: "tbl.exam",
          title: "Reported Figures",
          columns: ["Item", "Amount"],
          rows: [
            {
              row_id: "r1",
              label: "Revenue",
              cells: [{ "@path": "/computed/rev" }],
              highlight: null,
              taggable: true,
            },
          ],
          flow_links: [],
        },
      ],
      data_model: [
        { path: "/computed/ebit", value: 120 },
        { path: "/computed/rev", value: 600 },
      ],
    };

    // 1. Static exhibit (`interactive={false}`): strictly read-only, zero callbacks, zero network
    const { container: staticDom } = render(
      <VisualRenderer
        snapshot={assessmentSnapshot}
        interactive={false}
        localCalculator={localCalc}
        remoteCompute={{ calculator: "clinic_cash", debounceMs: 50 }}
        onInputChange={onInputChange}
        onAction={onAction}
      />,
    );

    const staticStage = staticDom.querySelector('[data-visual-primitive="VisualStage"]');
    expect(staticStage).toHaveAttribute("data-visual-mode", "assessment");
    expect(staticStage).toHaveAttribute("data-interactive", "false");

    const disabledMarkBtn = within(staticDom).getByRole("button", { name: /Mark Revenue/i });
    expect(disabledMarkBtn).toBeDisabled();
    fireEvent.click(disabledMarkBtn);

    await act(async () => {
      vi.advanceTimersByTime(300);
      await Promise.resolve();
    });

    expect(localCalc).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(onInputChange).not.toHaveBeenCalled();
    expect(onAction).not.toHaveBeenCalled();

    // 2. Reducer-level isolation: local /inputs/* writes work, non-/inputs/* writes & tutor actions fail closed
    let state = createInitialSurfaceState();
    state = applyVisualEnvelope(state, {
      kind: "createSurface",
      surface_id: "surf.exam_reducer",
      catalog_id: VISUAL_CATALOG_ID,
      mode: "assessment",
      title: "Exam",
    });
    const updatedLocal = applyLocalInputChange(state, "/inputs/answer", "option_a");
    expect(updatedLocal.dataModel.get("/inputs/answer")).toBe("option_a");
    expect(applyLocalInputChange(state, "/computed/ebit", 999)).toBe(state);
    expect(buildVisualAction(updatedLocal, { componentId: "comp.1", actionName: "commit" })).toEqual({
      ok: false,
      errors: ["Interactive visual actions are disabled in assessment mode."],
    });

    // 3. Interactive #100 model_task (`mode="assessment"`, `interactive={true}`):
    //    local sliders, concept sorters, and localCalculator work offline,
    //    while remoteCompute / fetch and tutor DecisionPrompt actions remain strictly blocked.
    const examModelTaskSnapshot: VisualSurfaceSnapshot = {
      ...assessmentSnapshot,
      surface_id: "surf.exam_model_task",
      components: [
        {
          component: "VisualStage",
          id: "stage.root",
          title: "Interactive Model Task",
          subtitle: null,
          mode: "assessment",
          children: ["kpi.task", "ctrl.task", "sort.task", "decide.task"],
        },
        {
          component: "MetricStrip",
          id: "kpi.task",
          items: [
            {
              label: "EBIT",
              value: { "@path": "/computed/ebit" },
              delta: null,
              unit: "$M",
              tone: "info",
            },
          ],
        },
        {
          component: "ControlGroup",
          id: "ctrl.task",
          title: "Model Assumptions",
          controls: [
            {
              control_id: "s1",
              control_kind: "slider",
              label: "Rate",
              binding: { "@path": "/inputs/rate" },
              min_value: 0,
              max_value: 10,
              step: 1,
              unit: "%",
              options: [],
            },
          ],
        },
        {
          component: "ConceptSorter",
          id: "sort.task",
          prompt: "Sort the item.",
          buckets: ["Operating", "Financing"],
          cards: [
            {
              card_id: "c1",
              label: "Customer cash",
              binding: { "@path": "/inputs/sort_c1" },
            },
          ],
        },
        {
          component: "DecisionPrompt",
          id: "decide.task",
          prompt: "Record your call.",
          verdict_options: ["Invest", "Wait"],
          verdict_binding: { "@path": "/inputs/verdict" },
          evidence_paths: [{ "@path": "/computed/ebit" }, { "@path": "/computed/rev" }],
          falsifier_binding: { "@path": "/inputs/falsifier" },
          action_name: "commit_call",
        },
      ],
      data_model: [
        { path: "/computed/ebit", value: 40 },
        { path: "/computed/rev", value: 600 },
        { path: "/inputs/rate", value: 4 },
        { path: "/inputs/sort_c1", value: null },
        { path: "/inputs/verdict", value: "Invest" },
        { path: "/inputs/falsifier", value: "Margin drops below 5%." },
      ],
    };
    const { container: taskDom } = render(
      <VisualRenderer
        snapshot={examModelTaskSnapshot}
        interactive={true}
        localCalculator={localCalc}
        remoteCompute={{ calculator: "clinic_cash", debounceMs: 50 }}
        onInputChange={onInputChange}
        onAction={onAction}
      />,
    );
    const taskStage = taskDom.querySelector('[data-visual-primitive="VisualStage"]');
    expect(taskStage).toHaveAttribute("data-visual-mode", "assessment");
    expect(taskStage).toHaveAttribute("data-interactive", "true");

    const taskSlider = within(taskDom).getByRole("slider", { name: "Rate" });
    expect(taskSlider).not.toBeDisabled();
    fireEvent.change(taskSlider, { target: { value: "9" } });
    expect(onInputChange).toHaveBeenCalledWith(
      "/inputs/rate",
      9,
      expect.objectContaining({ surface_id: "surf.exam_model_task" }),
    );
    expect(localCalc).toHaveBeenCalled();
    expect(within(taskDom).getByText("$90M")).toBeInTheDocument();

    const sortBtn = within(taskDom).getByRole("button", {
      name: /Assign Customer cash to Operating/i,
    });
    expect(sortBtn).not.toBeDisabled();
    fireEvent.click(sortBtn);
    expect(onInputChange).toHaveBeenCalledWith(
      "/inputs/sort_c1",
      "Operating",
      expect.objectContaining({ surface_id: "surf.exam_model_task" }),
    );

    const commitBtn = within(taskDom).getByRole("button", { name: "Commit decision" });
    fireEvent.click(commitBtn);

    await act(async () => {
      vi.advanceTimersByTime(300);
      await Promise.resolve();
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(onAction).not.toHaveBeenCalled();

    // 4. Exceeding assessment control cap (> 3 controls) fails closed to VALIDATION_FAILED
    const overCapExamSnapshot: VisualSurfaceSnapshot = {
      ...assessmentSnapshot,
      components: [
        {
          component: "VisualStage",
          id: "stage.root",
          title: "Over Cap Exam",
          subtitle: null,
          mode: "assessment",
          children: ["ctrl.over"],
        },
        {
          component: "ControlGroup",
          id: "ctrl.over",
          title: "Too Many Controls",
          controls: [1, 2, 3, 4].map((n) => ({
            control_id: `s${n}`,
            control_kind: "slider" as const,
            label: `Rate ${n}`,
            binding: { "@path": `/inputs/rate_${n}` },
            min_value: 0,
            max_value: 10,
            step: 1,
            unit: "%",
            options: [],
          })),
        },
      ],
      data_model: [1, 2, 3, 4].map((n) => ({ path: `/inputs/rate_${n}`, value: n })),
    };
    const { container: overCapDom } = render(
      <VisualRenderer snapshot={overCapExamSnapshot} />,
    );
    expect(within(overCapDom).getByRole("alert")).toHaveAttribute(
      "data-visual-error",
      "VALIDATION_FAILED",
    );
    assertZeroBannedJargonEverywhere(staticDom);
    assertZeroBannedJargonEverywhere(taskDom);
    assertZeroBannedJargonEverywhere(overCapDom);
  });
});

describe("Keyboard accessibility, ARIA contracts, and Abbrev tooltips", () => {
  it("supports WAI-ARIA keyboard navigation on SegmentedControl, DecisionPrompt radiogroups, ConceptSorter, and landmark roles", () => {
    const onInputChange = vi.fn();
    const onAction = vi.fn();
    const { container: dataDom } = render(
      <VisualRenderer snapshot={makeDataVisualsSnapshot()} />,
    );
    const { container: interactiveDom } = render(
      <VisualRenderer
        snapshot={makeInteractiveVisualsSnapshot()}
        onInputChange={onInputChange}
        onAction={onAction}
      />,
    );

    // 1. SegmentedControl radiogroup: roving tabIndex + ArrowRight / ArrowLeft / End / Home
    const debtRadios = within(
      within(interactiveDom).getByRole("radiogroup", { name: "Debt Basis" }),
    ).getAllByRole("radio");
    expect(debtRadios).toHaveLength(3);
    expect(debtRadios[0]).toHaveAttribute("tabindex", "0");
    expect(debtRadios[1]).toHaveAttribute("tabindex", "-1");
    expect(debtRadios[2]).toHaveAttribute("tabindex", "-1");

    debtRadios[0].focus();
    fireEvent.keyDown(debtRadios[0], { key: "ArrowRight" });
    expect(document.activeElement).toBe(debtRadios[1]);
    expect(debtRadios[1]).toHaveAttribute("aria-checked", "true");
    expect(debtRadios[1]).toHaveAttribute("tabindex", "0");

    fireEvent.keyDown(debtRadios[1], { key: "End" });
    expect(document.activeElement).toBe(debtRadios[2]);
    expect(debtRadios[2]).toHaveAttribute("aria-checked", "true");

    fireEvent.keyDown(debtRadios[2], { key: "Home" });
    expect(document.activeElement).toBe(debtRadios[0]);
    expect(debtRadios[0]).toHaveAttribute("aria-checked", "true");

    // Clicking an abbreviation text inside a button still activates the button (no stopPropagation swallow)
    const roicTextInRadio = within(debtRadios[1]).getByText("ROIC");
    expect(roicTextInRadio.closest("abbr")).not.toHaveAttribute("tabindex");
    fireEvent.click(roicTextInRadio);
    expect(debtRadios[1]).toHaveAttribute("aria-checked", "true");

    // 2. DecisionPrompt radiogroup: roving tabIndex + Arrow keys
    const verdictGroup = within(interactiveDom).getByRole("radiogroup", {
      name: "Verdict options",
    });
    const verdictRadios = within(verdictGroup).getAllByRole("radio");
    expect(verdictRadios[0]).toHaveAttribute("tabindex", "0");
    expect(verdictRadios[1]).toHaveAttribute("tabindex", "-1");

    verdictRadios[0].focus();
    fireEvent.keyDown(verdictRadios[0], { key: "ArrowRight" });
    expect(document.activeElement).toBe(verdictRadios[1]);
    expect(verdictRadios[1]).toHaveAttribute("aria-checked", "true");

    fireEvent.keyDown(verdictRadios[1], { key: "ArrowLeft" });
    expect(document.activeElement).toBe(verdictRadios[0]);
    expect(verdictRadios[0]).toHaveAttribute("aria-checked", "true");

    // 3. ConceptSorter bucket group: ArrowRight / ArrowLeft / End / Home focus movement
    const sorterGroup = within(interactiveDom).getByRole("group", {
      name: /Category options for Equipment purchase/i,
    });
    const bucketButtons = within(sorterGroup).getAllByRole("button");
    expect(bucketButtons).toHaveLength(3);
    bucketButtons[0].focus();
    fireEvent.keyDown(bucketButtons[0], { key: "ArrowRight" });
    expect(document.activeElement).toBe(bucketButtons[1]);
    fireEvent.keyDown(bucketButtons[1], { key: "End" });
    expect(document.activeElement).toBe(bucketButtons[2]);
    fireEvent.keyDown(bucketButtons[2], { key: "Home" });
    expect(document.activeElement).toBe(bucketButtons[0]);

    // 4. Landmark accessible names on Callout (<aside>) and FlowDiagram (<figure>)
    expect(
      within(interactiveDom).getByRole("complementary", { name: "Cash Check" }),
    ).toBeInTheDocument();
    expect(
      within(interactiveDom).getByRole("complementary", { name: "Note" }),
    ).toBeInTheDocument();
    expect(
      within(dataDom).getByRole("figure", { name: "Causal flow diagram" }),
    ).toBeInTheDocument();

    assertNoNestedInteractiveInButtons(dataDom);
    assertNoNestedInteractiveInButtons(interactiveDom);
    assertZeroBannedJargonEverywhere(dataDom);
    assertZeroBannedJargonEverywhere(interactiveDom);
  });

  it("opens and dismisses PlainText and widget Abbrev tooltips via keyboard (focus, Enter, Space, Escape) and supports non-interactive button mode", () => {
    const { container } = render(
      <div>
        <p data-course-content="true">
          <PlainText text="Compare EBIT against OCF." />
        </p>
        <p data-course-content="true">
          <Abbrev term="WACC" />
        </p>
        <button type="button" onClick={vi.fn()}>
          {renderTextWithAbbrevs("Inspect ROIC", { interactive: false })}
        </button>
      </div>,
    );

    const ebitAbbr = screen.getByText("EBIT").closest("abbr") as HTMLElement;
    expect(ebitAbbr).toHaveAttribute("tabindex", "0");
    expect(ebitAbbr).toHaveAttribute(
      "aria-label",
      expect.stringContaining("Earnings Before Interest and Taxes"),
    );

    fireEvent.focus(ebitAbbr);
    const ebitTooltip = screen.getByRole("tooltip");
    expect(ebitTooltip).toHaveTextContent(/Earnings Before Interest and Taxes/i);
    expect(ebitAbbr.getAttribute("aria-describedby")).toBe(ebitTooltip.id);

    fireEvent.keyDown(ebitAbbr, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();

    fireEvent.keyDown(ebitAbbr, { key: "Enter" });
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    fireEvent.keyDown(ebitAbbr, { key: " " });
    expect(screen.queryByRole("tooltip")).toBeNull();

    const waccAbbr = screen.getByText("WACC").closest("abbr") as HTMLElement;
    expect(waccAbbr).toHaveAttribute("tabindex", "0");
    fireEvent.focus(waccAbbr);
    expect(screen.getByRole("tooltip")).toHaveTextContent(/Weighted Average Cost of Capital/i);
    fireEvent.keyDown(waccAbbr, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();

    const roicBtn = screen.getByRole("button", { name: /Inspect/i });
    const roicAbbr = within(roicBtn).getByText("ROIC").closest("abbr");
    expect(roicAbbr).not.toBeNull();
    expect(roicAbbr).not.toHaveAttribute("tabindex");
    expect(roicAbbr).toHaveAttribute(
      "aria-label",
      expect.stringContaining("Return on Invested Capital"),
    );

    assertNoNestedInteractiveInButtons(container);
    assertZeroBannedJargonEverywhere(container);
  });
});
