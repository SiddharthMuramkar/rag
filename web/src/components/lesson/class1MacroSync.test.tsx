import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VISUAL_CATALOG_ID, VisualRenderer } from "@/components/visuals";
import type { DataModelEntry, VisualSurfaceSnapshot } from "@/generated/visuals";
import { ACCRUAL_V2_SNAPSHOT, CLINIC_V2_SNAPSHOT } from "./lessonFixtures";
import { extractInputMap, resolveSurfaceMathSync } from "./visualState";

const here = dirname(fileURLToPath(import.meta.url));
const REAL_STATEMENTS_PATH = resolve(here, "../../../../content/datasets/real_statements.json");
const LAB_LIBRARY_PATH = resolve(here, "../../../../content/datasets/real_world_lab_library.json");

function entriesToMap(entries: readonly DataModelEntry[] | null): Map<string, unknown> {
  expect(entries).not.toBeNull();
  return new Map((entries ?? []).map((entry) => [entry.path, entry.value]));
}

function makeThreeStatementsSnapshot(
  company = "KO",
  compareWith = "NONE",
  revenueDeltaPct = 0,
): VisualSurfaceSnapshot {
  const hasPeer = compareWith !== "NONE" && compareWith !== company;
  return {
    surface_id: "surf.three_statements",
    catalog_id: VISUAL_CATALOG_ID,
    mode: "lesson",
    title: "Three-Statement Map",
    components: [
      {
        component: "VisualStage",
        id: "stage_statements",
        title: "Three-Statement Map",
        subtitle: "FY2019 Form 10-K ($M)",
        mode: "lesson",
        children: ["metrics_stmt", "ctrl_stmt"],
      },
      {
        component: "MetricStrip",
        id: "metrics_stmt",
        items: [
          { label: "Revenue ($M)", value: { "@path": "/computed/revenue" }, delta: null, unit: "$M", tone: "neutral" },
          { label: "EBIT ($M)", value: { "@path": "/computed/operating_income" }, delta: null, unit: "$M", tone: "neutral" },
          { label: "Operating CF ($M)", value: { "@path": "/computed/operating_cash_flow" }, delta: null, unit: "$M", tone: "positive" },
        ],
      },
      {
        component: "ControlGroup",
        id: "ctrl_stmt",
        title: "Switch Real Filing or Stress Revenue",
        controls: [
          {
            control_id: "ctrl.company",
            control_kind: "segmented",
            label: "Company",
            binding: { "@path": "/inputs/company" },
            min_value: null,
            max_value: null,
            step: null,
            unit: null,
            options: ["KO", "NFLX", "PTON"],
          },
          {
            control_id: "ctrl.compare_with",
            control_kind: "segmented",
            label: "Compare With",
            binding: { "@path": "/inputs/compare_with" },
            min_value: null,
            max_value: null,
            step: null,
            unit: null,
            options: ["NONE", "KO", "NFLX", "PTON"],
          },
          {
            control_id: "ctrl.revenue_delta_pct",
            control_kind: "slider",
            label: "Revenue Shock (%)",
            binding: { "@path": "/inputs/revenue_delta_pct" },
            min_value: -30,
            max_value: 30,
            step: 5,
            unit: "%",
            options: [],
          },
        ],
      },
    ],
    data_model: [
      { path: "/inputs/company", value: company },
      { path: "/inputs/compare_with", value: compareWith },
      { path: "/inputs/revenue_delta_pct", value: revenueDeltaPct },
      { path: "/computed/revenue", value: 37266 },
      { path: "/computed/operating_income", value: 10086 },
      { path: "/computed/operating_cash_flow", value: 10471 },
      ...(hasPeer ? [{ path: "/computed/peer_revenue", value: 37266 }] : []),
    ],
  };
}

function makeSorterSnapshot(preset: "KO" | "NFLX" = "KO"): VisualSurfaceSnapshot {
  const cards =
    preset === "KO"
      ? [
          { card_id: "card.revenues", label: "Net Operating Revenues ($37,266M)", binding: { "@path": "/inputs/card_revenues" } },
          { card_id: "card.cogs", label: "Cost of Goods Sold ($14,619M)", binding: { "@path": "/inputs/card_cogs" } },
          { card_id: "card.receivables", label: "Trade Accounts Receivable ($3,971M)", binding: { "@path": "/inputs/card_receivables" } },
          { card_id: "card.lt_debt", label: "Long-Term Debt ($27,516M)", binding: { "@path": "/inputs/card_lt_debt" } },
          { card_id: "card.capex", label: "Purchases of PP&E — CapEx (-$2,054M)", binding: { "@path": "/inputs/card_capex" } },
          { card_id: "card.dividends", label: "Dividends Paid (-$6,845M)", binding: { "@path": "/inputs/card_dividends" } },
        ]
      : [
          { card_id: "card.revenues", label: "Streaming Revenues ($20,156M)", binding: { "@path": "/inputs/card_revenues" } },
          { card_id: "card.interest", label: "Interest Expense ($626M)", binding: { "@path": "/inputs/card_interest" } },
          { card_id: "card.deferred_rev", label: "Deferred Revenue ($925M)", binding: { "@path": "/inputs/card_deferred_rev" } },
          { card_id: "card.content_assets", label: "Non-Current Content Assets ($24,505M)", binding: { "@path": "/inputs/card_content_assets" } },
          { card_id: "card.content_adds", label: "Additions to Streaming Content (-$13,917M)", binding: { "@path": "/inputs/card_content_adds" } },
          { card_id: "card.debt_proceeds", label: "Proceeds from Debt Issuance ($4,469M)", binding: { "@path": "/inputs/card_debt_proceeds" } },
        ];
  return {
    surface_id: "surf.statement_sorter",
    catalog_id: VISUAL_CATALOG_ID,
    mode: "lesson",
    title: `Statement Sorter — ${preset} Form 10-K`,
    components: [
      {
        component: "VisualStage",
        id: "stage_sorter",
        title: `Statement Sorter — ${preset} Form 10-K`,
        subtitle: null,
        mode: "lesson",
        children: ["metrics_sorter", "board_sorter", "note_sorter"],
      },
      {
        component: "MetricStrip",
        id: "metrics_sorter",
        items: [
          { label: "Placed", value: { "@path": "/computed/sorted_count" }, delta: null, unit: null, tone: "neutral" },
          { label: "Correct", value: { "@path": "/computed/correct_count" }, delta: null, unit: null, tone: "neutral" },
          { label: "Accuracy", value: { "@path": "/computed/accuracy_pct" }, delta: null, unit: "%", tone: "neutral" },
        ],
      },
      {
        component: "ConceptSorter",
        id: "board_sorter",
        prompt: `Place each ${preset} line item:`,
        buckets: ["Income Statement", "Balance Sheet", "Cash Flow Statement"],
        cards,
      },
      {
        component: "Callout",
        id: "note_sorter",
        tone: "info",
        title: "Classification Check",
        body: { "@path": "/annotations/sorter_feedback" },
      },
    ],
    data_model: [
      { path: "/inputs/preset", value: preset },
      ...cards.map((c) => ({ path: c.binding["@path"], value: "" })),
      { path: "/computed/sorted_count", value: 0 },
      { path: "/computed/correct_count", value: 0 },
      { path: "/computed/total_cards", value: 6 },
      { path: "/computed/accuracy_pct", value: 0 },
      { path: "/annotations/sorter_feedback", value: "Assign each line item." },
    ],
  };
}

function makeCleanupSnapshot(company = "AMGN", amortLife = 5, postAsc842 = true): VisualSurfaceSnapshot {
  return {
    surface_id: "surf.accounting_cleanup",
    catalog_id: VISUAL_CATALOG_ID,
    mode: "lesson",
    title: "Accounting Cleanup",
    components: [
      {
        component: "VisualStage",
        id: "stage_cleanup",
        title: "Accounting Cleanup",
        subtitle: null,
        mode: "lesson",
        children: ["metrics_cleanup", "ctrl_cleanup", "note_cleanup"],
      },
      {
        component: "MetricStrip",
        id: "metrics_cleanup",
        items: [
          { label: "Research Asset ($M)", value: { "@path": "/computed/research_asset" }, delta: null, unit: "$M", tone: "info" },
          { label: "Adjusted EBIT ($M)", value: { "@path": "/computed/combined_adjusted_ebit" }, delta: null, unit: "$M", tone: "positive" },
          { label: "Total Debt", value: { "@path": "/computed/adjusted_debt" }, delta: null, unit: "$M", tone: "neutral" },
          { label: "Adjusted Pre-Tax ROIC", value: { "@path": "/computed/adjusted_roic_pretax_pct" }, delta: null, unit: "%", tone: "neutral" },
        ],
      },
      {
        component: "ControlGroup",
        id: "ctrl_cleanup",
        title: "Cleanup Assumptions",
        controls: [
          {
            control_id: "ctrl.cleanup_company",
            control_kind: "segmented",
            label: "Company",
            binding: { "@path": "/inputs/company" },
            min_value: null,
            max_value: null,
            step: null,
            unit: null,
            options: ["AMGN", "JWN", "NVDA"],
          },
          {
            control_id: "ctrl.amort_life",
            control_kind: "slider",
            label: "R&D Amortizable Life (Yrs)",
            binding: { "@path": "/inputs/amort_life" },
            min_value: 3,
            max_value: 10,
            step: 1,
            unit: "yrs",
            options: [],
          },
          {
            control_id: "ctrl.post_asc842",
            control_kind: "toggle",
            label: "Post-ASC 842 (No Debt Double-Count)",
            binding: { "@path": "/inputs/post_asc842" },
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
        id: "note_cleanup",
        tone: "info",
        title: "Accounting Regime Check",
        body: { "@path": "/annotations/cleanup_note" },
      },
    ],
    data_model: [
      { path: "/inputs/company", value: company },
      { path: "/inputs/amort_life", value: amortLife },
      { path: "/inputs/cost_of_debt_pct", value: company === "JWN" ? 4.7 : company === "NVDA" ? 4.38 : 4.5 },
      { path: "/inputs/post_asc842", value: postAsc842 },
      { path: "/computed/research_asset", value: 0 },
      { path: "/computed/combined_adjusted_ebit", value: 5594 },
      { path: "/computed/adjusted_debt", value: 9784 },
      { path: "/computed/adjusted_roic_pretax_pct", value: 25.44 },
      { path: "/annotations/cleanup_note", value: "Initial note." },
    ],
  };
}

function makeRatioStressSnapshot(company = "KO", shock = 0, bump = 0): VisualSurfaceSnapshot {
  return {
    surface_id: "surf.ratio_stress",
    catalog_id: VISUAL_CATALOG_ID,
    mode: "lesson",
    title: "Ratio Stress Test",
    components: [
      {
        component: "VisualStage",
        id: "stage_ratios",
        title: "Ratio Stress Test",
        subtitle: null,
        mode: "lesson",
        children: ["metrics_ratios", "ctrl_ratios", "note_ratios"],
      },
      {
        component: "MetricStrip",
        id: "metrics_ratios",
        items: [
          { label: "Stressed Op. Margin", value: { "@path": "/computed/stressed_op_margin_pct" }, delta: null, unit: "%", tone: "neutral" },
          { label: "Stressed After-Tax ROIC", value: { "@path": "/computed/stressed_roic_pct" }, delta: null, unit: "%", tone: "neutral" },
          { label: "All-In Coverage", value: { "@path": "/computed/stressed_all_in_coverage" }, delta: null, unit: "x", tone: "positive" },
          { label: "Debt / EBITDA", value: { "@path": "/computed/stressed_debt_to_ebitda" }, delta: null, unit: "x", tone: "neutral" },
        ],
      },
      {
        component: "ControlGroup",
        id: "ctrl_ratios",
        title: "Stress Operating Leverage & Rates",
        controls: [
          {
            control_id: "ctrl.ratio_company",
            control_kind: "segmented",
            label: "Company",
            binding: { "@path": "/inputs/company" },
            min_value: null,
            max_value: null,
            step: null,
            unit: null,
            options: ["KO", "NFLX", "CMG"],
          },
          {
            control_id: "ctrl.revenue_shock_pct",
            control_kind: "slider",
            label: "Revenue Shock (%)",
            binding: { "@path": "/inputs/revenue_shock_pct" },
            min_value: -40,
            max_value: 20,
            step: 5,
            unit: "%",
            options: [],
          },
          {
            control_id: "ctrl.interest_rate_bump_bps",
            control_kind: "slider",
            label: "Borrowing Rate Bump (bps)",
            binding: { "@path": "/inputs/interest_rate_bump_bps" },
            min_value: 0,
            max_value: 400,
            step: 50,
            unit: "bps",
            options: [],
          },
        ],
      },
      {
        component: "Callout",
        id: "note_ratios",
        tone: "info",
        title: "Leverage & Coverage Diagnosis",
        body: { "@path": "/annotations/stress_note" },
      },
    ],
    data_model: [
      { path: "/inputs/company", value: company },
      { path: "/inputs/revenue_shock_pct", value: shock },
      { path: "/inputs/interest_rate_bump_bps", value: bump },
      { path: "/computed/stressed_op_margin_pct", value: 27.06 },
      { path: "/computed/stressed_roic_pct", value: 15.95 },
      { path: "/computed/stressed_all_in_coverage", value: 10.66 },
      { path: "/computed/stressed_debt_to_ebitda", value: 3.73 },
      { path: "/annotations/stress_note", value: "Initial stress note." },
    ],
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("60 fps local-first math sync across all 6 Class 1 macros", () => {
  it("resolves a synchronous localCalculator for every one of the 6 Class 1 macros", () => {
    const snapshots = [
      CLINIC_V2_SNAPSHOT,
      ACCRUAL_V2_SNAPSHOT,
      makeThreeStatementsSnapshot(),
      makeSorterSnapshot("KO"),
      makeCleanupSnapshot("AMGN"),
      makeRatioStressSnapshot("KO"),
    ];
    for (const snapshot of snapshots) {
      const sync = resolveSurfaceMathSync(snapshot);
      expect(sync.localCalculator, `${snapshot.surface_id} must expose a localCalculator`).toBeTypeOf("function");
    }
  });

  it("matches Python three_statements outputs for KO shock, PTON vs KO peer, and NFLX baseline", () => {
    const snap = makeThreeStatementsSnapshot("KO", "NONE", 0);
    const { localCalculator } = resolveSurfaceMathSync(snap);
    const dm = new Map(snap.data_model.map((e) => [e.path, e.value]));

    const koShock = entriesToMap(
      localCalculator!(
        { "/inputs/company": "KO", "/inputs/compare_with": "NONE", "/inputs/revenue_delta_pct": -20 },
        dm,
        snap.surface_id,
      ),
    );
    expect(koShock.get("/computed/revenue")).toBe(29812.8);
    expect(koShock.get("/computed/operating_income")).toBe(4153.18);
    expect(koShock.get("/computed/net_income")).toBe(4042.81);
    expect(koShock.get("/computed/operating_cash_flow")).toBe(5528.81);
    expect(koShock.get("/computed/free_cash_flow")).toBe(3474.81);
    expect(koShock.get("/computed/total_assets")).toBe(86381);
    expect(koShock.get("/computed/bs_balanced")).toBe(true);

    const ptonVsKo = entriesToMap(
      localCalculator!(
        { "/inputs/company": "PTON", "/inputs/compare_with": "KO", "/inputs/revenue_delta_pct": 20 },
        dm,
        snap.surface_id,
      ),
    );
    expect(ptonVsKo.get("/computed/revenue")).toBe(1098);
    expect(ptonVsKo.get("/computed/operating_income")).toBe(-80.84);
    expect(ptonVsKo.get("/computed/net_income")).toBe(-74.14);
    expect(ptonVsKo.get("/computed/operating_cash_flow")).toBe(12.76);
    expect(ptonVsKo.get("/computed/free_cash_flow")).toBe(-70.24);
    expect(ptonVsKo.get("/computed/mezzanine_equity")).toBe(941.1);
    expect(ptonVsKo.get("/computed/book_equity")).toBe(-538.6);
    expect(ptonVsKo.get("/computed/peer_revenue")).toBe(37266);
    expect(ptonVsKo.get("/computed/peer_operating_cash_flow")).toBe(10471);

    const nflx = entriesToMap(
      localCalculator!(
        { "/inputs/company": "NFLX", "/inputs/compare_with": "NONE", "/inputs/revenue_delta_pct": 0 },
        dm,
        snap.surface_id,
      ),
    );
    expect(nflx.get("/computed/revenue")).toBe(20156.45);
    expect(nflx.get("/computed/operating_income")).toBe(2604.25);
    expect(nflx.get("/computed/operating_cash_flow")).toBe(-2887.32);
    expect(nflx.get("/computed/book_equity")).toBe(7582.16);
  });

  it("matches Python statement_sorter counts, accuracy, and callout feedback for KO and NFLX", () => {
    const koSnap = makeSorterSnapshot("KO");
    const koCalc = resolveSurfaceMathSync(koSnap).localCalculator!;
    const koDm = new Map(koSnap.data_model.map((e) => [e.path, e.value]));
    const koRes = entriesToMap(
      koCalc(
        {
          ...extractInputMap(koSnap),
          "/inputs/card_revenues": "Income Statement",
          "/inputs/card_lt_debt": "Income Statement", // wrong bucket
          "/inputs/card_capex": "Cash Flow Statement",
        },
        koDm,
        koSnap.surface_id,
      ),
    );
    expect(koRes.get("/computed/sorted_count")).toBe(3);
    expect(koRes.get("/computed/correct_count")).toBe(2);
    expect(koRes.get("/computed/total_cards")).toBe(6);
    expect(koRes.get("/computed/accuracy_pct")).toBe(66.67);
    expect(koRes.get("/annotations/sorter_feedback")).toContain("2 of 3 placed items match the KO Form 10-K.");

    const nflxSnap = makeSorterSnapshot("NFLX");
    const nflxCalc = resolveSurfaceMathSync(nflxSnap).localCalculator!;
    const nflxDm = new Map(nflxSnap.data_model.map((e) => [e.path, e.value]));
    const nflxRes = entriesToMap(
      nflxCalc(
        {
          "/inputs/preset": "NFLX",
          "/inputs/card_revenues": "Income Statement",
          "/inputs/card_interest": "Income Statement",
          "/inputs/card_deferred_rev": "Balance Sheet",
          "/inputs/card_content_assets": "Balance Sheet",
          "/inputs/card_content_adds": "Cash Flow Statement",
          "/inputs/card_debt_proceeds": "Cash Flow Statement",
        },
        nflxDm,
        nflxSnap.surface_id,
      ),
    );
    expect(nflxRes.get("/computed/sorted_count")).toBe(6);
    expect(nflxRes.get("/computed/correct_count")).toBe(6);
    expect(nflxRes.get("/computed/accuracy_pct")).toBe(100);
    expect(nflxRes.get("/annotations/sorter_feedback")).toBe(
      "All 6 NFLX line items are placed in the right financial statement.",
    );
  });

  it("matches Python accounting_cleanup outputs for AMGN 10-yr R&D, JWN post/pre ASC 842, and NVDA", () => {
    const snap = makeCleanupSnapshot("AMGN", 5, true);
    const calc = resolveSurfaceMathSync(snap).localCalculator!;
    const dm = new Map(snap.data_model.map((e) => [e.path, e.value]));

    const amgn10 = entriesToMap(
      calc({ "/inputs/company": "AMGN", "/inputs/amort_life": 10, "/inputs/post_asc842": true }, dm, snap.surface_id),
    );
    expect(amgn10.get("/computed/research_asset")).toBe(13283.6);
    expect(amgn10.get("/computed/rd_current_amort")).toBe(1694.1);
    expect(amgn10.get("/computed/rd_net_ebit_adj")).toBe(1335.9);
    expect(amgn10.get("/computed/combined_adjusted_ebit")).toBe(6929.9);
    expect(amgn10.get("/computed/adjusted_book_equity")).toBe(31152.6);
    expect(amgn10.get("/computed/stated_roic_pretax_pct")).toBe(25.44);
    expect(amgn10.get("/computed/adjusted_roic_pretax_pct")).toBe(19.65);

    // Switching AMGN -> JWN picks up JWN's 4.7% default cost of debt even though AMGN's 4.5% was in data_model
    const jwnPost = entriesToMap(
      calc(
        {
          "/inputs/company": "JWN",
          "/inputs/amort_life": 5,
          "/inputs/cost_of_debt_pct": 4.5,
          "/inputs/post_asc842": true,
        },
        dm,
        snap.surface_id,
      ),
    );
    expect(jwnPost.get("/computed/lease_pv")).toBe(2119);
    expect(jwnPost.get("/computed/lease_ebit_uplift")).toBe(99.59);
    expect(jwnPost.get("/computed/combined_adjusted_ebit")).toBe(883.59);
    expect(jwnPost.get("/computed/adjusted_debt")).toBe(4795);
    expect(jwnPost.get("/computed/adjusted_roic_pretax_pct")).toBe(17.96);

    const jwnPre = entriesToMap(
      calc({ "/inputs/company": "JWN", "/inputs/amort_life": 5, "/inputs/post_asc842": false }, dm, snap.surface_id),
    );
    expect(jwnPre.get("/computed/lease_pv")).toBe(2180.95);
    expect(jwnPre.get("/computed/lease_ebit_uplift")).toBe(90.67);
    expect(jwnPre.get("/computed/combined_adjusted_ebit")).toBe(874.67);
    expect(jwnPre.get("/computed/adjusted_debt")).toBe(6975.95);
    expect(jwnPre.get("/computed/adjusted_roic_pretax_pct")).toBe(12.32);

    const nvda = entriesToMap(
      calc({ "/inputs/company": "NVDA", "/inputs/amort_life": 5, "/inputs/post_asc842": true }, dm, snap.surface_id),
    );
    expect(nvda.get("/computed/research_asset")).toBe(38022.4);
    expect(nvda.get("/computed/combined_adjusted_ebit")).toBe(141388.95);
    expect(nvda.get("/computed/adjusted_roic_pretax_pct")).toBe(98.07);
  });

  it("matches Python ratio_stress outputs for KO, NFLX, and debt-free-yet-leased CMG", () => {
    const snap = makeRatioStressSnapshot("KO", 0, 0);
    const calc = resolveSurfaceMathSync(snap).localCalculator!;
    const dm = new Map(snap.data_model.map((e) => [e.path, e.value]));

    const koStress = entriesToMap(
      calc(
        { "/inputs/company": "KO", "/inputs/revenue_shock_pct": -20, "/inputs/interest_rate_bump_bps": 200 },
        dm,
        snap.surface_id,
      ),
    );
    expect(koStress.get("/computed/base_op_margin_pct")).toBe(27.06);
    expect(koStress.get("/computed/stressed_op_margin_pct")).toBe(18.31);
    expect(koStress.get("/computed/stressed_roic_pct")).toBe(8.63);
    expect(koStress.get("/computed/stressed_all_in_coverage")).toBe(3.03);
    expect(koStress.get("/computed/stressed_debt_to_ebitda")).toBe(6.27);
    expect(koStress.get("/computed/degree_of_operating_leverage")).toBe(2.29);

    const nflxStress = entriesToMap(
      calc(
        { "/inputs/company": "NFLX", "/inputs/revenue_shock_pct": -20, "/inputs/interest_rate_bump_bps": 200 },
        dm,
        snap.surface_id,
      ),
    );
    expect(nflxStress.get("/computed/stressed_op_margin_pct")).toBe(-3.41);
    expect(nflxStress.get("/computed/stressed_all_in_coverage")).toBe(-0.6);

    const cmgStress = entriesToMap(
      calc(
        { "/inputs/company": "CMG", "/inputs/revenue_shock_pct": -15, "/inputs/interest_rate_bump_bps": 100 },
        dm,
        snap.surface_id,
      ),
    );
    expect(cmgStress.get("/computed/stated_interest_coverage")).toBe("N/A");
    expect(cmgStress.get("/computed/base_all_in_coverage")).toBe(7.96);
    expect(cmgStress.get("/computed/stressed_all_in_coverage")).toBe(3.98);
    expect(cmgStress.get("/annotations/stress_note")).toContain("All-In Coverage is 3.98x.");
  });

  it("recomputes VisualRenderer DOM synchronously at 60 fps with zero network calls when controls change", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    // 1. three_statements slider drag
    const stmtSnap = makeThreeStatementsSnapshot("KO", "NONE", 0);
    const stmtSync = resolveSurfaceMathSync(stmtSnap);
    const { unmount: unmountStmt } = render(
      <VisualRenderer snapshot={stmtSnap} localCalculator={stmtSync.localCalculator} />,
    );
    fireEvent.change(screen.getByRole("slider", { name: "Revenue Shock (%)" }), { target: { value: "-20" } });
    expect(screen.getByText("$29,812.8M")).toBeInTheDocument();
    expect(screen.getByText("$4,153.2M")).toBeInTheDocument();
    unmountStmt();

    // 2. statement_sorter card bucket click updates metrics + Callout annotation live
    const sorterSnap = makeSorterSnapshot("KO");
    const sorterSync = resolveSurfaceMathSync(sorterSnap);
    const { container: sorterContainer, unmount: unmountSorter } = render(
      <VisualRenderer snapshot={sorterSnap} localCalculator={sorterSync.localCalculator} />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Assign Net Operating Revenues \(\$37,266M\) to Income Statement/i }),
    );
    expect(screen.getByText("100%")).toBeInTheDocument();
    expect(
      sorterContainer.querySelector('[data-visual-primitive="Callout"]')?.textContent,
    ).toContain("1 of 1 placed items match the KO Form 10-K");
    unmountSorter();

    // 3. accounting_cleanup slider + company switch + Post-ASC 842 toggle
    const cleanSnap = makeCleanupSnapshot("AMGN", 5, true);
    const cleanSync = resolveSurfaceMathSync(cleanSnap);
    const { unmount: unmountClean } = render(
      <VisualRenderer snapshot={cleanSnap} localCalculator={cleanSync.localCalculator} />,
    );
    fireEvent.change(screen.getByRole("slider", { name: "R&D Amortizable Life (Yrs)" }), {
      target: { value: "10" },
    });
    expect(screen.getByText("$13,283.6M")).toBeInTheDocument();
    expect(screen.getByText("$6,929.9M")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "JWN" }));
    expect(screen.getByText("$883.6M")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: /Post-ASC 842/i }));
    expect(screen.getByText("$6,976M")).toBeInTheDocument();
    unmountClean();

    // 4. ratio_stress company switch + sliders
    const ratioSnap = makeRatioStressSnapshot("KO", 0, 0);
    const ratioSync = resolveSurfaceMathSync(ratioSnap);
    const { unmount: unmountRatio } = render(
      <VisualRenderer snapshot={ratioSnap} localCalculator={ratioSync.localCalculator} />,
    );
    fireEvent.change(screen.getByRole("slider", { name: "Revenue Shock (%)" }), { target: { value: "-20" } });
    fireEvent.change(screen.getByRole("slider", { name: "Borrowing Rate Bump (bps)" }), {
      target: { value: "200" },
    });
    expect(screen.getByText("18.3%")).toBeInTheDocument();
    expect(screen.getByText("3x")).toBeInTheDocument();
    unmountRatio();

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("stays in exact parity with audited JSON fixtures in content/datasets/", () => {
    const realStatements = JSON.parse(readFileSync(REAL_STATEMENTS_PATH, "utf-8")) as {
      companies: Array<{
        ticker: string;
        statements: Array<{ id: string; rows: Array<{ key: string; values: Array<number | null> }> }>;
      }>;
      adjustments_exhibits: {
        amgen_rd_capitalization: { current_rd: number; stated_ebit: number; stated_book_equity: number };
        nordstrom_post_asc842_leases: {
          stated_ebit: number;
          stated_debt_incl_leases: number;
          reported_operating_lease_liability: number;
          pre_tax_cost_of_debt_pct: number;
        };
      };
    };
    const labLibrary = JSON.parse(readFileSync(LAB_LIBRARY_PATH, "utf-8")) as {
      companies: Array<{
        ticker: string;
        income_statements: Array<{ revenue: number; ebit: number }>;
        balance_sheets: Array<{ operating_lease_current: number; operating_lease_noncurrent: number }>;
      }>;
    };

    // Verify KO revenue from real_statements.json matches our live KO baseline at 0% shock
    const koJson = realStatements.companies.find((c) => c.ticker === "KO")!;
    const koIs = koJson.statements.find((s) => s.id === "income_statement")!;
    const koRev = koIs.rows.find((r) => r.key === "revenues")!.values.at(-1)!;
    const stmtCalc = resolveSurfaceMathSync(makeThreeStatementsSnapshot("KO"))!.localCalculator!;
    const koComputed = entriesToMap(
      stmtCalc({ "/inputs/company": "KO", "/inputs/compare_with": "NONE", "/inputs/revenue_delta_pct": 0 }, new Map(), "surf.three_statements"),
    );
    expect(koComputed.get("/computed/revenue")).toBe(koRev);

    // Verify AMGN & JWN stated EBIT match adjustments_exhibits in real_statements.json
    const cleanCalc = resolveSurfaceMathSync(makeCleanupSnapshot("AMGN"))!.localCalculator!;
    const amgnComputed = entriesToMap(
      cleanCalc({ "/inputs/company": "AMGN", "/inputs/amort_life": 10, "/inputs/post_asc842": true }, new Map(), "surf.accounting_cleanup"),
    );
    expect(amgnComputed.get("/computed/stated_ebit")).toBe(
      realStatements.adjustments_exhibits.amgen_rd_capitalization.stated_ebit,
    );
    const jwnComputed = entriesToMap(
      cleanCalc({ "/inputs/company": "JWN", "/inputs/amort_life": 5, "/inputs/post_asc842": true }, new Map(), "surf.accounting_cleanup"),
    );
    expect(jwnComputed.get("/computed/stated_ebit")).toBe(
      realStatements.adjustments_exhibits.nordstrom_post_asc842_leases.stated_ebit,
    );
    expect(jwnComputed.get("/computed/stated_debt")).toBe(
      realStatements.adjustments_exhibits.nordstrom_post_asc842_leases.stated_debt_incl_leases,
    );

    // Verify CMG baseline in ratio_stress matches real_world_lab_library.json
    const cmgJson = labLibrary.companies.find((c) => c.ticker === "CMG")!;
    const cmgRev = cmgJson.income_statements.at(-1)!.revenue;
    const cmgEbit = cmgJson.income_statements.at(-1)!.ebit;
    const ratioCalc = resolveSurfaceMathSync(makeRatioStressSnapshot("CMG"))!.localCalculator!;
    const cmgComputed = entriesToMap(
      ratioCalc({ "/inputs/company": "CMG", "/inputs/revenue_shock_pct": 0, "/inputs/interest_rate_bump_bps": 0 }, new Map(), "surf.ratio_stress"),
    );
    expect(cmgComputed.get("/computed/base_op_margin_pct")).toBeCloseTo((cmgEbit / cmgRev) * 100, 1);
  });
});
