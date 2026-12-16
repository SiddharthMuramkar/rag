import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ConceptMap from "@widgets/ConceptMap";
import type { ConceptMapProps } from "@/generated/widgets";

const CONCEPT_MAP_PROPS: ConceptMapProps = {
  title: "Your Concept Map — Mastery & Cross-Track Weave",
  explanation: "Click any concept to inspect prerequisites, dependents, and decay status.",
  tracks: [
    { track_id: "track.1_accounting", number: 1, title: "Accounting" },
    { track_id: "track.3_foundations", number: 3, title: "Foundations of finance" },
  ],
  nodes: [
    {
      concept_id: "concept.income_statement",
      name: "Income Statement",
      track_id: "track.1_accounting",
      track_number: 1,
      plain_definition: "Measures revenues earned and expenses incurred over a period.",
      difficulty: 1,
      level: "solid",
      status: "solid",
      effective_confidence: 0.92,
      decay_status: "fresh",
      needs_resurfacing: false,
      evidence_count: 3,
      introduced_in_session_id: "session.1_1_three_statements",
      unmet_prerequisite_ids: [],
      is_current: false,
      is_callback: false,
    },
    {
      concept_id: "concept.effective_vs_marginal_tax",
      name: "Effective vs Marginal Tax Rate",
      track_id: "track.1_accounting",
      track_number: 1,
      plain_definition: "Marginal rate applies to the next dollar of interest tax shield.",
      difficulty: 2,
      level: "solid",
      status: "solid",
      effective_confidence: 0.44,
      decay_status: "due",
      needs_resurfacing: true,
      evidence_count: 2,
      introduced_in_session_id: "session.1_2_claims_and_taxes",
      unmet_prerequisite_ids: [],
      is_current: false,
      is_callback: true,
    },
    {
      concept_id: "concept.risk_free_rate",
      name: "Risk-Free Rate",
      track_id: "track.3_foundations",
      track_number: 3,
      plain_definition: "Expected return with zero default and reinvestment risk.",
      difficulty: 2,
      level: "working",
      status: "working",
      effective_confidence: 0.68,
      decay_status: "aging",
      needs_resurfacing: false,
      evidence_count: 2,
      introduced_in_session_id: "session.3_2_bonds_and_rf",
      unmet_prerequisite_ids: [],
      is_current: false,
      is_callback: false,
    },
    {
      concept_id: "concept.wacc",
      name: "WACC",
      track_id: "track.3_foundations",
      track_number: 3,
      plain_definition: "Blended hurdle rate across equity and after-tax debt.",
      difficulty: 3,
      level: "unseen",
      status: "locked",
      effective_confidence: 0.0,
      decay_status: "unseen",
      needs_resurfacing: false,
      evidence_count: 0,
      introduced_in_session_id: "session.3_3_wacc",
      unmet_prerequisite_ids: ["concept.cost_of_equity"],
      is_current: true,
      is_callback: false,
    },
  ],
  edges: [
    {
      prerequisite_id: "concept.effective_vs_marginal_tax",
      dependent_id: "concept.wacc",
      reason: "After-tax cost of debt uses the marginal tax rate from Track 1.",
      cross_track: true,
    },
    {
      prerequisite_id: "concept.risk_free_rate",
      dependent_id: "concept.wacc",
      reason: "WACC builds up from a clean currency-matched risk-free rate.",
      cross_track: false,
    },
  ],
  selected_concept_id: "concept.wacc",
  current_concept_id: "concept.wacc",
  highlight_cross_track_only: false,
};

describe("ConceptMap widget", () => {
  it("renders DAG nodes, filters by track/status/cross-track weave, traverses edges, and emits typed events", () => {
    const onEvent = vi.fn();
    render(
      <ConceptMap props={CONCEPT_MAP_PROPS} interactive reportEvents onWidgetEvent={onEvent} />,
    );

    // Initial locked consequence callout for WACC
    expect(screen.getByText(/Why this concept is locked/i)).toBeInTheDocument();
    expect(screen.getByText(/1 cross-track links/i)).toBeInTheDocument();

    // Traverse prerequisite edge directly from inspector -> Effective vs Marginal Tax Rate (due for refresh)
    fireEvent.click(
      screen.getByRole("button", { name: /← Effective vs Marginal Tax Rate.*Cross-track/i }),
    );
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        control: "select_concept",
        old_value: "concept.wacc",
        new_value: "concept.effective_vs_marginal_tax",
      }),
    );
    expect(screen.getByText(/Ready for a gentle refresh/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open teaching session/i })).toHaveAttribute(
      "href",
      "/learn/session.1_2_claims_and_taxes",
    );

    // Select a working node -> verifies working-not-yet-solid callout
    fireEvent.click(screen.getByRole("button", { name: /Risk-Free Rate/i }));
    expect(screen.getByText(/Demonstrated in lesson — test to certify Solid/i)).toBeInTheDocument();

    // Toggle cross-track weave only -> drops non-cross-track nodes (Income Statement, Risk-Free Rate)
    fireEvent.click(screen.getByRole("button", { name: /Cross-track weave only/i }));
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        control: "toggle_cross_track_only",
        old_value: false,
        new_value: true,
      }),
    );
    expect(screen.getByText(/Showing 2 of 4/i)).toBeInTheDocument();

    // Filter by status "Due for refresh" -> keeps Effective vs Marginal Tax Rate
    fireEvent.click(screen.getByRole("button", { name: "Due for refresh" }));
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        control: "status_filter",
        old_value: "all",
        new_value: "due",
      }),
    );
    expect(screen.getByText(/Showing 1 of 4/i)).toBeInTheDocument();

    // Filter to Track 3 while status=due -> empty combination message
    fireEvent.click(screen.getByRole("button", { name: /Track 3: Foundations of finance/i }));
    expect(onEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        control: "track_filter",
        old_value: "all",
        new_value: "track.3_foundations",
      }),
    );
    expect(screen.getByText(/No concepts match this combination of filters/i)).toBeInTheDocument();

    // Reset filters back to All
    fireEvent.click(screen.getByRole("button", { name: "All tracks" }));
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    fireEvent.click(screen.getByRole("button", { name: /Showing cross-track weave only/i }));
    expect(screen.getByText(/Showing 4 of 4/i)).toBeInTheDocument();
  });

  it("disables manipulation cleanly when interactive is false", () => {
    const onEvent = vi.fn();
    render(
      <ConceptMap props={CONCEPT_MAP_PROPS} interactive={false} reportEvents={false} onWidgetEvent={onEvent} />,
    );
    expect(screen.getByRole("button", { name: /Cross-track weave only/i })).toBeDisabled();
    expect(onEvent).not.toHaveBeenCalled();
  });
});
