import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { VisualSurfaceSnapshot } from "@/generated/visuals";
import { assertNoJargon } from "@/test/assertNoJargon";
import { VISUAL_CATALOG_ID } from "../catalog";
import { VisualRenderer } from "../VisualRenderer";

function makeSorterSnapshot(): VisualSurfaceSnapshot {
  return {
    surface_id: "surf.statement-sorter",
    catalog_id: VISUAL_CATALOG_ID,
    mode: "lesson",
    title: "Classify statement line items",
    components: [
      {
        component: "VisualStage",
        id: "stage-root",
        title: "Classify statement line items",
        subtitle: null,
        mode: "lesson",
        children: ["sorter-main"],
      },
      {
        component: "ConceptSorter",
        id: "sorter-main",
        prompt: "Sort each line item into Operating, Investing, or Financing cash flows.",
        buckets: ["Operating", "Investing", "Financing"],
        cards: [
          {
            card_id: "card-capex",
            label: "CapEx for new equipment",
            binding: { "@path": "/inputs/sort_capex" },
          },
          {
            card_id: "card-collections",
            label: "Cash collected from customers",
            binding: { "@path": "/inputs/sort_collections" },
          },
        ],
      },
    ],
    data_model: [
      { path: "/inputs/sort_capex", value: null },
      { path: "/inputs/sort_collections", value: null },
    ],
  };
}

function makeDecisionSnapshot(): VisualSurfaceSnapshot {
  return {
    surface_id: "surf.lab-decision",
    catalog_id: VISUAL_CATALOG_ID,
    mode: "lab",
    title: "Capital allocation verdict",
    components: [
      {
        component: "VisualStage",
        id: "stage-root",
        title: "Capital allocation verdict",
        subtitle: "Commit to a clear call backed by the computed figures",
        mode: "lab",
        children: ["decision-main"],
      },
      {
        component: "DecisionPrompt",
        id: "decision-main",
        prompt: "Does the business earn enough ROIC above its WACC to justify expanding?",
        verdict_options: ["Expand now", "Hold steady", "Return cash"],
        verdict_binding: { "@path": "/inputs/verdict" },
        evidence_paths: [
          { "@path": "/computed/roic_pct" },
          { "@path": "/computed/wacc_pct" },
          { "@path": "/computed/operating_cash_flow" },
        ],
        falsifier_binding: { "@path": "/inputs/falsifier" },
        action_name: "commit_decision",
      },
    ],
    data_model: [
      { path: "/computed/roic_pct", value: 14.6 },
      { path: "/computed/wacc_pct", value: 8.4 },
      { path: "/computed/operating_cash_flow", value: 188 },
      { path: "/inputs/verdict", value: "" },
      { path: "/inputs/falsifier", value: "" },
    ],
  };
}

describe("ConceptSorter primitive", () => {
  it("assigns and clears cards into buckets, updates /inputs/*, respects non-interactive mode, and passes jargon guard", () => {
    const onInputChange = vi.fn();
    const { container, rerender } = render(
      <VisualRenderer
        snapshot={makeSorterSnapshot()}
        onInputChange={onInputChange}
      />,
    );

    expect(screen.getByText("0 of 2 sorted")).toBeInTheDocument();
    expect(screen.getByText("CapEx").closest("abbr")).toHaveAttribute(
      "aria-label",
      expect.stringContaining("Capital Expenditures"),
    );

    const assignCapexInvesting = screen.getByRole("button", {
      name: /Assign CapEx for new equipment to Investing/i,
    });
    fireEvent.click(assignCapexInvesting);

    expect(onInputChange).toHaveBeenLastCalledWith(
      "/inputs/sort_capex",
      "Investing",
      expect.anything(),
    );
    expect(assignCapexInvesting).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("1 of 2 sorted")).toBeInTheDocument();

    // Clicking active bucket toggles off (clears to null)
    fireEvent.click(assignCapexInvesting);
    expect(onInputChange).toHaveBeenLastCalledWith(
      "/inputs/sort_capex",
      null,
      expect.anything(),
    );
    expect(screen.getByText("0 of 2 sorted")).toBeInTheDocument();

    assertNoJargon(container);

    // Non-interactive static mode disables assignment buttons
    rerender(
      <VisualRenderer
        snapshot={makeSorterSnapshot()}
        interactive={false}
        onInputChange={onInputChange}
      />,
    );
    expect(
      screen.getByRole("button", {
        name: /Assign CapEx for new equipment to Investing/i,
      }),
    ).toBeDisabled();
  });
});

describe("DecisionPrompt primitive", () => {
  it("renders humanized /computed/* evidence pills, requires verdict + falsifier, emits validated VisualAction, and passes jargon guard", () => {
    const onAction = vi.fn();
    const onInputChange = vi.fn();
    const { container } = render(
      <VisualRenderer
        snapshot={makeDecisionSnapshot()}
        onInputChange={onInputChange}
        onAction={onAction}
      />,
    );

    // Evidence pills humanized (no raw snake_case paths) with computed values
    expect(screen.getByText("14.6")).toBeInTheDocument();
    expect(screen.getByText("8.4")).toBeInTheDocument();
    expect(screen.getByText("188")).toBeInTheDocument();
    expect(screen.getByText("Operating Cash Flow")).toBeInTheDocument();
    expect(screen.queryByText(/operating_cash_flow/)).toBeNull();
    expect(screen.queryByText(/roic_pct/)).toBeNull();

    // Commit button disabled until verdict + falsifier entered
    const commitBtn = screen.getByRole("button", { name: /Commit decision/i });
    expect(commitBtn).toBeDisabled();

    // Choose verdict
    const expandOption = screen.getByRole("radio", { name: "Expand now" });
    fireEvent.click(expandOption);
    expect(expandOption).toHaveAttribute("aria-checked", "true");
    expect(onInputChange).toHaveBeenCalledWith(
      "/inputs/verdict",
      "Expand now",
      expect.anything(),
    );
    // Still disabled without falsifier
    expect(commitBtn).toBeDisabled();

    // Enter falsifier
    const falsifierInput = screen.getByLabelText(/What evidence would change your mind/i);
    fireEvent.change(falsifierInput, {
      target: { value: "If ROIC drops below 9% for two consecutive quarters." },
    });
    expect(onInputChange).toHaveBeenLastCalledWith(
      "/inputs/falsifier",
      "If ROIC drops below 9% for two consecutive quarters.",
      expect.anything(),
    );
    expect(commitBtn).toBeEnabled();

    // Trigger action
    fireEvent.click(commitBtn);
    expect(onAction).toHaveBeenCalledTimes(1);
    const [action] = onAction.mock.calls[0];
    expect(action).toMatchObject({
      kind: "action",
      surface_id: "surf.lab-decision",
      component_id: "decision-main",
      action_name: "commit_decision",
      send_data_model: true,
    });
    expect(action.changed_inputs).toEqual(
      expect.arrayContaining([
        { path: "/inputs/verdict", value: "Expand now" },
        {
          path: "/inputs/falsifier",
          value: "If ROIC drops below 9% for two consecutive quarters.",
        },
      ]),
    );

    assertNoJargon(container);
  });
});
