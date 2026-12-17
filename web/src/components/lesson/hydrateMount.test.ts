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
