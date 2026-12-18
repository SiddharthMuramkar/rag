import { describe, expect, it } from "vitest";
import type { WidgetMount } from "@/generated/domain";
import { hydrateMountWithSavedState } from "./hydrateMount";

describe("hydrateMountWithSavedState", () => {
  it("merges known control props while ignoring unknown keys to preserve strict Zod schemas", () => {
    const mount: WidgetMount = {
      widget: "WaccAssembler",
      props: {
        debt_weight_pct: 18,
        tax_rate_pct: 25,
      },
      anchor: "after_text",
      interactive: true,
      report_events: true,
    };

    const hydrated = hydrateMountWithSavedState(mount, {
      WaccAssembler: {
        debt_weight_pct: 32,
        unknown_key_ignored: 999,
        _last_snapshot: { wacc_pct: 5.98 },
      },
    });

    expect(hydrated.props).toEqual({
      debt_weight_pct: 32,
      tax_rate_pct: 25,
    });
  });

  it("maps StatementExplorer _last_snapshot fields onto initial_* props on exact resume", () => {
    const mount: WidgetMount = {
      widget: "StatementExplorer",
      props: {
        initial_company_id: "apple_fy2024",
        initial_statement_id: "income_statement",
        initial_row_key: "revenue",
      },
      anchor: "after_text",
      interactive: true,
      report_events: true,
    };

    const hydrated = hydrateMountWithSavedState(mount, {
      StatementExplorer: {
        statement_tab: "cash_flow_statement",
        _last_snapshot: {
          company_id: "msft_fy2024",
          statement_id: "cash_flow_statement",
          selected_row_key: "net_income",
        },
      },
    });

    expect(hydrated.props).toEqual({
      initial_company_id: "msft_fy2024",
      initial_statement_id: "cash_flow_statement",
      initial_row_key: "net_income",
    });
  });

  it("restores ValuationModel preset fields before applying subsequent slider overrides", () => {
    const mount: WidgetMount = {
      widget: "ValuationModel",
      props: {
        active_preset_id: "ko_fy2024",
        company_name: "Coca-Cola",
        ticker: "KO",
        base_revenue: 47061,
        wacc_pct: 7.2,
        presets: [
          {
            preset_id: "ko_fy2024",
            company_name: "Coca-Cola",
            ticker: "KO",
            base_revenue: 47061,
            wacc_pct: 7.2,
          },
          {
            preset_id: "nvda_fy2025",
            company_name: "NVIDIA",
            ticker: "NVDA",
            base_revenue: 130497,
            wacc_pct: 9.8,
          },
        ],
      },
      anchor: "after_text",
      interactive: true,
      report_events: true,
    };

    const hydrated = hydrateMountWithSavedState(mount, {
      ValuationModel: {
        preset_id: "nvda_fy2025",
        wacc_pct: 10.5,
        _last_snapshot: { value_per_share: 120 },
      },
    });

    expect(hydrated.props).toEqual({
      active_preset_id: "nvda_fy2025",
      company_name: "NVIDIA",
      ticker: "NVDA",
      base_revenue: 130497,
      wacc_pct: 10.5,
      presets: mount.props.presets,
    });
    expect("preset_id" in hydrated.props).toBe(false);
  });

  it("hydrates StatementSorter initial_placements and mapped control keys across all interactive widgets (T6)", () => {
    const sorterMount: WidgetMount = {
      widget: "StatementSorter",
      props: { title: "Sort", explanation: "Sort", buckets: [], items: [], initial_placements: {} },
      anchor: "after_text",
      interactive: true,
      report_events: true,
    };
    const hydratedSorter = hydrateMountWithSavedState(sorterMount, {
      StatementSorter: {
        place_item: "capex_line:cf_investing",
        initial_placements: { deferred_rev: "bs_liability", capex_line: "cf_investing" },
      },
    });
    expect(hydratedSorter.props.initial_placements).toEqual({
      deferred_rev: "bs_liability",
      capex_line: "cf_investing",
    });

    const cases: Array<{
      widget: string;
      props: Record<string, unknown>;
      saved: Record<string, unknown>;
      expected: Record<string, unknown>;
    }> = [
      {
        widget: "AccrualVsCash",
        props: { initial_period_index: 0 },
        saved: { step_period: 2 },
        expected: { initial_period_index: 2 },
      },
      {
        widget: "RiskFreePicker",
        props: { initial_country: "United States", deduct_default_spread: true },
        saved: { country_select: "Brazil", deduct_default_spread: false },
        expected: { initial_country: "Brazil", deduct_default_spread: false },
      },
      {
        widget: "CountryRiskMap",
        props: { initial_country: "Brazil", initial_revenue_exposure_pct: 100 },
        saved: { country_select: "India", revenue_exposure_pct: 40 },
        expected: { initial_country: "India", initial_revenue_exposure_pct: 40 },
      },
      {
        widget: "SensitivityTornado",
        props: { selected_driver: "wacc_pct", shock_scale: 1 },
        saved: { select_driver: "target_operating_margin_pct", shock_scale: 1.5 },
        expected: { selected_driver: "target_operating_margin_pct", shock_scale: 1.5 },
      },
      {
        widget: "MultiplesComparator",
        props: { initial_metric: "pe", initial_target_ticker: "KO" },
        saved: { metric_toggle: "ev_ebitda", target_ticker: "PEP" },
        expected: { initial_metric: "ev_ebitda", initial_target_ticker: "PEP" },
      },
      {
        widget: "RatioDrilldown",
        props: { initial_company_id: "coca_cola", initial_ratio_key: "operating_margin_pct", initial_stress_pct: 0 },
        saved: { company_select: "netflix", ratio_select: "interest_coverage", numerator_stress_pct: -20 },
        expected: { initial_company_id: "netflix", initial_ratio_key: "interest_coverage", initial_stress_pct: -20 },
      },
      {
        widget: "ConceptMap",
        props: { selected_concept_id: "concept.wacc", highlight_cross_track_only: false },
        saved: { select_concept: "concept.income_statement", toggle_cross_track_only: true },
        expected: { selected_concept_id: "concept.income_statement", highlight_cross_track_only: true },
      },
    ];

    for (const c of cases) {
      const m: WidgetMount = {
        widget: c.widget,
        props: c.props,
        anchor: "after_text",
        interactive: true,
        report_events: true,
      };
      expect(hydrateMountWithSavedState(m, { [c.widget]: c.saved }).props).toEqual(c.expected);
    }
  });

  it("returns mount unchanged when no saved state exists for that widget", () => {
    const mount: WidgetMount = {
      widget: "BondBuilder",
      props: { yield_pct: 5.0 },
      anchor: "inline",
      interactive: true,
      report_events: true,
    };
    expect(hydrateMountWithSavedState(mount, {})).toBe(mount);
  });
});
