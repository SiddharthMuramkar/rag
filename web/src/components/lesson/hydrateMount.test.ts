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
