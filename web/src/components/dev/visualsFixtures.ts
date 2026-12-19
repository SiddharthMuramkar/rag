import { VISUAL_CATALOG_ID } from "@/components/visuals/catalog";
import type { LocalVisualCalculator } from "@/components/visuals/useVisualMathSync";
import type { ChartMode, DataModelEntry, VisualSurfaceSnapshot } from "@/generated/visuals";
import { computeSimplePnl } from "@/lib/finance/class1Math";

/** Local synchronous clinic calculator powered by #89's parity-tested `computeSimplePnl` mirror. */
export const computeClinicDemo: LocalVisualCalculator = (inputs) => {
  const visits =
    typeof inputs["/inputs/monthly_visits"] === "number"
      ? inputs["/inputs/monthly_visits"]
      : 400;
  const pricePerVisit = 200;
  const fixedRent = 38_000;
  const variablePerVisit = 75;
  const leaseOnBalanceSheet = inputs["/inputs/capitalize_lease"] === true;
  const mode =
    typeof inputs["/inputs/collection_terms"] === "string"
      ? inputs["/inputs/collection_terms"]
      : "Immediate";

  const pnl = computeSimplePnl({
    revenue: visits * pricePerVisit,
    variable_costs: visits * variablePerVisit,
    fixed_costs: fixedRent,
    units_sold: visits,
  });
  const collectionFactor = mode === "30-day credit" ? 0.82 : mode === "60-day credit" ? 0.65 : 1;
  const operatingCash = Math.round(pnl.operating_profit * collectionFactor);

  const baseAssets = 420_000 + (leaseOnBalanceSheet ? 120_000 : 0);
  const baseLiabilities = 160_000 + (leaseOnBalanceSheet ? 120_000 : 0);
  const equity = baseAssets - baseLiabilities;

  const entries: DataModelEntry[] = [
    { path: "/computed/revenue", value: pnl.revenue },
    { path: "/computed/operating_profit", value: pnl.operating_profit },
    { path: "/computed/operating_cash", value: operatingCash },
    { path: "/computed/operating_margin_pct", value: pnl.operating_margin_pct ?? 0 },
    { path: "/computed/total_assets", value: baseAssets },
    { path: "/computed/total_liabilities", value: baseLiabilities },
    { path: "/computed/owner_equity", value: equity },
    { path: "/computed/is_balanced", value: baseAssets === baseLiabilities + equity },
  ];
  return entries;
};

export const CLINIC_INTERACTIVE_SNAPSHOT: VisualSurfaceSnapshot = {
  surface_id: "surf.dev-clinic-interactive",
  catalog_id: VISUAL_CATALOG_ID,
  mode: "lesson",
  title: "Outpatient Clinic: Profit, Cash, and Balance",
  components: [
    {
      component: "VisualStage",
      id: "stage-clinic",
      title: "Outpatient Clinic: Profit, Cash, and Balance",
      subtitle: "Adjust monthly visits, credit terms, and lease treatment to watch computed numbers update live",
      mode: "lesson",
      children: ["kpi-clinic", "eq-clinic", "ctrl-clinic", "note-clinic"],
    },
    {
      component: "MetricStrip",
      id: "kpi-clinic",
      items: [
        {
          label: "Monthly Revenue",
          value: { "@path": "/computed/revenue" },
          delta: null,
          unit: "$",
          tone: "info",
        },
        {
          label: "Operating Profit (EBIT)",
          value: { "@path": "/computed/operating_profit" },
          delta: null,
          unit: "$",
          tone: "positive",
        },
        {
          label: "Operating Cash Flow (OCF)",
          value: { "@path": "/computed/operating_cash" },
          delta: null,
          unit: "$",
          tone: "positive",
        },
        {
          label: "Operating Margin",
          value: { "@path": "/computed/operating_margin_pct" },
          delta: null,
          unit: "%",
          tone: "neutral",
        },
      ],
    },
    {
      component: "EquationBar",
      id: "eq-clinic",
      left_label: "Assets",
      left_value: { "@path": "/computed/total_assets" },
      operator: "=",
      right_terms: [
        { label: "Liabilities", value: { "@path": "/computed/total_liabilities" }, sign: "+" },
        { label: "Equity", value: { "@path": "/computed/owner_equity" }, sign: "+" },
      ],
      balanced: { "@path": "/computed/is_balanced" },
    },
    {
      component: "ControlGroup",
      id: "ctrl-clinic",
      title: "Clinic Operating Drivers",
      controls: [
        {
          control_id: "visits",
          control_kind: "slider",
          label: "Monthly Patient Visits",
          binding: { "@path": "/inputs/monthly_visits" },
          min_value: 200,
          max_value: 700,
          step: 25,
          unit: "visits",
          options: [],
        },
        {
          control_id: "terms",
          control_kind: "segmented",
          label: "Billing Terms",
          binding: { "@path": "/inputs/collection_terms" },
          min_value: null,
          max_value: null,
          step: null,
          unit: null,
          options: ["Immediate", "30-day credit", "60-day credit"],
        },
        {
          control_id: "lease",
          control_kind: "toggle",
          label: "Capitalize Equipment Lease",
          binding: { "@path": "/inputs/capitalize_lease" },
          min_value: null,
          max_value: null,
          step: null,
          unit: null,
          options: [],
        },
      ],
    },
    {
      component: "Callout",
      id: "note-clinic",
      tone: "info",
      title: "Cash conversion takeaway",
      body: { "@path": "/annotations/clinic_takeaway" },
    },
  ],
  data_model: [
    { path: "/inputs/monthly_visits", value: 400 },
    { path: "/inputs/collection_terms", value: "Immediate" },
    { path: "/inputs/capitalize_lease", value: false },
    {
      path: "/annotations/clinic_takeaway",
      value:
        "Higher visits scale revenue faster than fixed rent, while credit terms delay cash collections.",
    },
    ...(computeClinicDemo(
      {
        "/inputs/monthly_visits": 400,
        "/inputs/collection_terms": "Immediate",
        "/inputs/capitalize_lease": false,
      },
      new Map(),
      "surf.dev-clinic-interactive",
    ) ?? []),
  ],
};

export const FILING_AND_FLOW_SNAPSHOT: VisualSurfaceSnapshot = {
  surface_id: "surf.dev-filing-flow",
  catalog_id: VISUAL_CATALOG_ID,
  mode: "lab",
  title: "Coca-Cola (KO): Cross-Statement Trace",
  components: [
    {
      component: "VisualStage",
      id: "stage-filing",
      title: "Coca-Cola (KO): Cross-Statement Trace",
      subtitle: "Mark key lines and highlight how reported profit moves into cash flow",
      mode: "lab",
      children: ["flow-ko", "tbl-ko"],
    },
    {
      component: "FlowDiagram",
      id: "flow-ko",
      nodes: [
        { node_id: "rev", label: "Revenue", value: { "@path": "/computed/ko_rev" } },
        { node_id: "ebit", label: "EBIT", value: { "@path": "/computed/ko_ebit" } },
        { node_id: "ni", label: "Net Income", value: { "@path": "/computed/ko_ni" } },
        { node_id: "ocf", label: "OCF", value: { "@path": "/computed/ko_ocf" } },
      ],
      edges: [
        { from_node_id: "rev", to_node_id: "ebit", label: "Less operating costs" },
        { from_node_id: "ebit", to_node_id: "ni", label: "Less interest & tax" },
        { from_node_id: "ni", to_node_id: "ocf", label: "Add back non-cash items" },
      ],
    },
    {
      component: "ComparisonTable",
      id: "tbl-ko",
      title: "Selected FY2019–FY2020 Figures ($M)",
      columns: ["Line item", "FY2019", "FY2020"],
      rows: [
        {
          row_id: "ko-revenue",
          label: "Net Operating Revenues",
          cells: [{ "@path": "/computed/ko_rev_19" }, { "@path": "/computed/ko_rev" }],
          taggable: true,
          highlight: null,
        },
        {
          row_id: "ko-net-income",
          label: "Net Income",
          cells: [{ "@path": "/computed/ko_ni_19" }, { "@path": "/computed/ko_ni" }],
          taggable: true,
          highlight: { "@path": "/annotations/ni_link" },
        },
        {
          row_id: "ko-ocf",
          label: "Operating Cash Flow (OCF)",
          cells: [{ "@path": "/computed/ko_ocf_19" }, { "@path": "/computed/ko_ocf" }],
          taggable: true,
          highlight: { "@path": "/annotations/ocf_strong" },
        },
      ],
      flow_links: [
        {
          from_row_id: "ko-net-income",
          to_row_id: "ko-ocf",
          label: "Top line of the cash flow statement",
        },
      ],
    },
  ],
  data_model: [
    { path: "/computed/ko_rev_19", value: 37266 },
    { path: "/computed/ko_rev", value: 33014 },
    { path: "/computed/ko_ebit", value: 8997 },
    { path: "/computed/ko_ni_19", value: 8985 },
    { path: "/computed/ko_ni", value: 7768 },
    { path: "/computed/ko_ocf_19", value: 10471 },
    { path: "/computed/ko_ocf", value: 9844 },
    { path: "/annotations/ni_link", value: "Carries directly to Operating Cash Flow" },
    { path: "/annotations/ocf_strong", value: "positive" },
    { path: "/inputs/tagged_rows", value: [] },
  ],
};

export function makeChartShowcaseSnapshot(mode: ChartMode): VisualSurfaceSnapshot {
  const modeConfigs: Record<
    ChartMode,
    {
      title: string;
      points: Array<{ label: string; path: string; value: number; series: string | null }>;
    }
  > = {
    grouped: {
      title: "Reported Profit vs Operating Cash Flow ($M)",
      points: [
        { label: "FY2019", path: "/computed/g1", value: 8985, series: "Net Income" },
        { label: "FY2019", path: "/computed/g2", value: 10471, series: "OCF" },
        { label: "FY2020", path: "/computed/g3", value: 7768, series: "Net Income" },
        { label: "FY2020", path: "/computed/g4", value: 9844, series: "OCF" },
      ],
    },
    waterfall: {
      title: "Revenue to Operating Profit Bridge ($M)",
      points: [
        { label: "Revenue", path: "/computed/w1", value: 37266, series: "total" },
        { label: "COGS", path: "/computed/w2", value: -14619, series: "delta" },
        { label: "SG&A", path: "/computed/w3", value: -12561, series: "delta" },
        { label: "EBIT", path: "/computed/w4", value: 10086, series: "total" },
      ],
    },
    diverging: {
      title: "Valuation Impact by Assumption Swing ($/share)",
      points: [
        { label: "Operating Margin", path: "/computed/d1", value: 9.4, series: null },
        { label: "WACC", path: "/computed/d2", value: -7.8, series: null },
        { label: "Sales Growth", path: "/computed/d3", value: 5.2, series: null },
        { label: "Tax Rate", path: "/computed/d4", value: -3.1, series: null },
      ],
    },
    timeline: {
      title: "Clinic Equipment Cash Flow Timeline ($K)",
      points: [
        { label: "Year 0", path: "/computed/t0", value: -300, series: null },
        { label: "Year 1", path: "/computed/t1", value: 110, series: null },
        { label: "Year 2", path: "/computed/t2", value: 125, series: null },
        { label: "Year 3", path: "/computed/t3", value: 140, series: null },
      ],
    },
    line_curve: {
      title: "Return on Invested Capital Trajectory (%)",
      points: [
        { label: "2020", path: "/computed/l1", value: 12.1, series: "ROIC" },
        { label: "2021", path: "/computed/l2", value: 13.8, series: "ROIC" },
        { label: "2022", path: "/computed/l3", value: 14.5, series: "ROIC" },
        { label: "2023", path: "/computed/l4", value: 15.2, series: "ROIC" },
      ],
    },
  };

  const cfg = modeConfigs[mode];
  return {
    surface_id: `surf.dev-chart-${mode.replace("_", "-")}`,
    catalog_id: VISUAL_CATALOG_ID,
    mode: "lesson",
    title: "Pure SVG Chart Modes",
    components: [
      {
        component: "VisualStage",
        id: "stage-chart",
        title: "Pure SVG Chart Modes",
        subtitle: "Zero third-party chart libraries — built with React 19 and semantic finance tokens",
        mode: "lesson",
        children: ["chart-demo"],
      },
      {
        component: "ChartSeries",
        id: "chart-demo",
        title: cfg.title,
        chart_mode: mode,
        points: cfg.points.map((p) => ({
          label: p.label,
          value: { "@path": p.path },
          series: p.series,
        })),
      },
    ],
    data_model: cfg.points.map((p) => ({ path: p.path, value: p.value })),
  };
}

export const SORTER_AND_DECISION_SNAPSHOT: VisualSurfaceSnapshot = {
  surface_id: "surf.dev-lab-decision",
  catalog_id: VISUAL_CATALOG_ID,
  mode: "lab",
  title: "Cash Flow Classification & Expansion Call",
  components: [
    {
      component: "VisualStage",
      id: "stage-lab",
      title: "Cash Flow Classification & Expansion Call",
      subtitle: "Classify line items first, then commit to a decision backed by the numbers",
      mode: "lab",
      children: ["sorter-demo", "decision-demo"],
    },
    {
      component: "ConceptSorter",
      id: "sorter-demo",
      prompt: "Assign each transaction to its cash flow section.",
      buckets: ["Operating", "Investing", "Financing"],
      cards: [
        {
          card_id: "card-capex",
          label: "CapEx for bottling equipment",
          binding: { "@path": "/inputs/sort_capex" },
        },
        {
          card_id: "card-dividends",
          label: "Dividends paid to shareholders",
          binding: { "@path": "/inputs/sort_dividends" },
        },
        {
          card_id: "card-customers",
          label: "Cash collected from retailers",
          binding: { "@path": "/inputs/sort_customers" },
        },
      ],
    },
    {
      component: "DecisionPrompt",
      id: "decision-demo",
      prompt: "Should the company fund a new regional plant from internal cash flow?",
      verdict_options: ["Expand now", "Wait one year", "Return cash"],
      verdict_binding: { "@path": "/inputs/verdict" },
      evidence_paths: [
        { "@path": "/computed/roic_pct" },
        { "@path": "/computed/wacc_pct" },
        { "@path": "/computed/cash_conversion_pct" },
      ],
      falsifier_binding: { "@path": "/inputs/falsifier" },
      action_name: "commit_decision",
    },
  ],
  data_model: [
    { path: "/computed/roic_pct", value: 15.2 },
    { path: "/computed/wacc_pct", value: 7.4 },
    { path: "/computed/cash_conversion_pct", value: 126.7 },
    { path: "/inputs/sort_capex", value: null },
    { path: "/inputs/sort_dividends", value: null },
    { path: "/inputs/sort_customers", value: null },
    { path: "/inputs/verdict", value: "" },
    { path: "/inputs/falsifier", value: "" },
  ],
};

/** Deliberately invalid snapshot (raw numeric literal instead of /computed/* binding) to test visible error card. */
export const INVALID_VISUAL_SURFACE_DEMO = {
  surface_id: "surf.dev-invalid",
  catalog_id: VISUAL_CATALOG_ID,
  mode: "lesson",
  title: "Broken numeric literal check",
  components: [
    {
      component: "VisualStage",
      id: "stage-bad",
      title: "Broken numeric literal check",
      subtitle: null,
      mode: "lesson",
      children: ["kpi-bad"],
    },
    {
      component: "MetricStrip",
      id: "kpi-bad",
      items: [
        {
          label: "Unbound Margin",
          value: 42.5,
          delta: null,
          unit: "%",
          tone: "warning",
        },
      ],
    },
  ],
  data_model: [],
} as unknown as VisualSurfaceSnapshot;
