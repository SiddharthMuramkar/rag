import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FinanceComputeResponse } from "@/generated/api";
import type { VisualSurfaceSnapshot } from "@/generated/visuals";
import { assertNoJargon } from "@/test/assertNoJargon";
import { VISUAL_CATALOG_ID } from "./catalog";
import {
  createFinanceOperationSync,
  flattenComputedEntries,
  inputsRecordToParams,
} from "./financeSync";
import { VisualRenderer } from "./VisualRenderer";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("financeSync helpers (#89 bridge)", () => {
  it("flattens nested objects, scalar arrays, and object arrays identically to visuals/calculators.py", () => {
    const entries = flattenComputedEntries({
      operating_profit: 12500,
      is_balanced: true,
      notes: ["a", "b"],
      optional_metric: null,
      nested: { margin_pct: 25.5 },
      steps: [{ amount: 100 }, { amount: -40 }],
    });

    expect(entries).toEqual([
      { path: "/computed/operating_profit", value: 12500 },
      { path: "/computed/is_balanced", value: true },
      { path: "/computed/notes", value: ["a", "b"] },
      { path: "/computed/optional_metric", value: null },
      { path: "/computed/nested/margin_pct", value: 25.5 },
      { path: "/computed/steps/0/amount", value: 100 },
      { path: "/computed/steps/1/amount", value: -40 },
    ]);
  });

  it("merges baseParams with /inputs/* overrides cleanly", () => {
    const params = inputsRecordToParams(
      {
        "/inputs/revenue": 120000,
        "/inputs/shock_pct": -25,
      },
      {
        revenue: 100000,
        variable_costs: 40000,
        fixed_costs: 30000,
      },
    );

    expect(params).toEqual({
      revenue: 120000,
      variable_costs: 40000,
      fixed_costs: 30000,
      shock_pct: -25,
    });
  });
});

describe("VisualRenderer + #89 local-first & remote compute integration", () => {
  it("runs Class 1 simple_pnl synchronously at 60 fps via class1Math.ts with zero network calls", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const sync = createFinanceOperationSync({
      operation: "simple_pnl",
      baseParams: {
        variable_costs: 30000,
        fixed_costs: 38000,
        interest_expense: 2000,
        tax_rate: 0.25,
      },
    });

    const snapshot: VisualSurfaceSnapshot = {
      surface_id: "surf.clinic-simple-pnl",
      catalog_id: VISUAL_CATALOG_ID,
      mode: "lesson",
      title: "Clinic Simple P&L",
      components: [
        {
          component: "VisualStage",
          id: "stage-pnl",
          title: "Clinic Simple P&L",
          subtitle: null,
          mode: "lesson",
          children: ["kpi-pnl", "ctrl-pnl"],
        },
        {
          component: "MetricStrip",
          id: "kpi-pnl",
          items: [
            {
              label: "Contribution Margin",
              value: { "@path": "/computed/contribution_margin" },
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
              label: "Operating Margin",
              value: { "@path": "/computed/operating_margin_pct" },
              delta: null,
              unit: "%",
              tone: "neutral",
            },
          ],
        },
        {
          component: "ControlGroup",
          id: "ctrl-pnl",
          title: null,
          controls: [
            {
              control_id: "rev",
              control_kind: "slider",
              label: "Monthly Revenue",
              binding: { "@path": "/inputs/revenue" },
              min_value: 60000,
              max_value: 140000,
              step: 10000,
              unit: "$",
              options: [],
            },
          ],
        },
      ],
      data_model: [
        { path: "/inputs/revenue", value: 80000 },
        { path: "/computed/contribution_margin", value: 50000 },
        { path: "/computed/operating_profit", value: 12000 },
        { path: "/computed/operating_margin_pct", value: 15 },
      ],
    };

    const { container } = render(
      <VisualRenderer snapshot={snapshot} {...sync} />,
    );

    expect(screen.getByText("$12,000")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Monthly Revenue"), {
      target: { value: "100000" },
    });

    // Synchronous parity update: revenue 100k - var 30k = 70k CM; 70k - fixed 38k = 32k EBIT (32%)
    expect(screen.getByText("$70,000")).toBeInTheDocument();
    expect(screen.getByText("$32,000")).toBeInTheDocument();
    expect(screen.getByText("32%")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();

    assertNoJargon(container);
  });

  it("falls back to debounced POST /api/bff/api/finance/compute matching strict FinanceComputeRequest/Response", async () => {
    vi.useFakeTimers();

    const serverResponse: FinanceComputeResponse = {
      operation: "wacc",
      result: {
        cost_of_equity_pct: 7.0,
        after_tax_cost_of_debt_pct: 3.83,
        wacc_pct: 6.21,
      },
      computed_entries: [
        { path: "/computed/cost_of_equity_pct", value: 7.0 },
        { path: "/computed/after_tax_cost_of_debt_pct", value: 3.83 },
        { path: "/computed/wacc_pct", value: 6.21 },
      ],
      unit_scale: null,
    };

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify(serverResponse), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );

    const sync = createFinanceOperationSync({
      operation: "wacc",
      baseParams: {
        risk_free_rate_pct: 4.25,
        beta: 0.65,
        equity_risk_premium_pct: 4.23,
        pre_tax_cost_of_debt_pct: 5.1,
        tax_rate_pct: 25.0,
      },
      debounceMs: 150,
    });

    const snapshot: VisualSurfaceSnapshot = {
      surface_id: "surf.wacc-remote",
      catalog_id: VISUAL_CATALOG_ID,
      mode: "lesson",
      title: "Cost of Capital",
      components: [
        {
          component: "VisualStage",
          id: "stage-wacc",
          title: "Cost of Capital",
          subtitle: null,
          mode: "lesson",
          children: ["kpi-wacc", "ctrl-wacc"],
        },
        {
          component: "MetricStrip",
          id: "kpi-wacc",
          items: [
            {
              label: "WACC",
              value: { "@path": "/computed/wacc_pct" },
              delta: null,
              unit: "%",
              tone: "info",
            },
          ],
        },
        {
          component: "ControlGroup",
          id: "ctrl-wacc",
          title: null,
          controls: [
            {
              control_id: "debt-wt",
              control_kind: "slider",
              label: "Debt Weight",
              binding: { "@path": "/inputs/debt_weight_pct" },
              min_value: 0,
              max_value: 80,
              step: 5,
              unit: "%",
              options: [],
            },
          ],
        },
      ],
      data_model: [
        { path: "/inputs/debt_weight_pct", value: 20 },
        { path: "/computed/wacc_pct", value: 6.37 },
      ],
    };

    render(<VisualRenderer snapshot={snapshot} {...sync} />);

    fireEvent.change(screen.getByLabelText("Debt Weight"), {
      target: { value: "25" },
    });

    expect(fetchSpy).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("/api/bff/api/finance/compute");
    expect(init?.method).toBe("POST");
    const parsedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
    // Exact FinanceComputeRequest schema (extra="forbid" on FastAPI!)
    expect(Object.keys(parsedBody).sort()).toEqual(["operation", "params"]);
    expect(parsedBody).toEqual({
      operation: "wacc",
      params: {
        risk_free_rate_pct: 4.25,
        beta: 0.65,
        equity_risk_premium_pct: 4.23,
        pre_tax_cost_of_debt_pct: 5.1,
        tax_rate_pct: 25.0,
        debt_weight_pct: 25,
      },
    });

    expect(screen.getByText("6.2%")).toBeInTheDocument();
  });
});
