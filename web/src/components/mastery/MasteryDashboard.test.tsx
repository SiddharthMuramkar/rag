import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DISABLED_AUTH_STATE, DiversifiedAuthContext } from "@/components/auth/authContext";
import type {
  ConceptMasteryDetailResponse,
  MasteryOverviewResponse,
} from "@/generated/api";
import { MasteryDashboard } from "./MasteryDashboard";

const OVERVIEW: MasteryOverviewResponse = {
  user_id: "doctor_maya",
  evaluated_at: "2026-12-16T12:00:00Z",
  summary: {
    total_concepts: 2,
    solid_count: 1,
    working_count: 0,
    introduced_count: 0,
    unseen_count: 1,
    frontier_count: 1,
    locked_count: 0,
    due_for_refresh_count: 1,
  },
  concepts: [
    {
      concept_id: "concept.income_statement",
      name: "Income Statement",
      track_id: "track.1_accounting",
      track_number: 1,
      track_title: "Accounting",
      plain_definition: "Measures revenues earned and expenses incurred over a period.",
      difficulty: 1,
      introduced_in_session_id: "session.1_1_three_statements",
      level: "solid",
      status: "solid",
      stored_confidence: 0.95,
      effective_confidence: 0.48,
      decay_status: "due",
      days_since_seen: 31.5,
      days_until_due: -10.5,
      needs_resurfacing: true,
      last_seen: "2026-11-15T00:00:00Z",
      decay_due_at: "2026-12-06T00:00:00Z",
      evidence_count: 1,
      is_frontier: false,
      is_locked: false,
      unmet_prerequisite_ids: [],
      prerequisite_ids: [],
      dependent_ids: ["concept.wacc"],
    },
    {
      concept_id: "concept.wacc",
      name: "WACC",
      track_id: "track.3_foundations",
      track_number: 3,
      track_title: "Foundations of finance",
      plain_definition: "Blended hurdle rate across equity and after-tax debt.",
      difficulty: 3,
      introduced_in_session_id: "session.3_3_wacc",
      level: "unseen",
      status: "frontier",
      stored_confidence: 0.0,
      effective_confidence: 0.0,
      decay_status: "unseen",
      days_since_seen: null,
      days_until_due: null,
      needs_resurfacing: false,
      last_seen: null,
      decay_due_at: null,
      evidence_count: 0,
      is_frontier: true,
      is_locked: false,
      unmet_prerequisite_ids: [],
      prerequisite_ids: ["concept.income_statement"],
      dependent_ids: [],
    },
  ],
  due_for_refresh: [
    {
      concept_id: "concept.income_statement",
      name: "Income Statement",
      track_id: "track.1_accounting",
      track_number: 1,
      track_title: "Accounting",
      plain_definition: "Measures revenues earned and expenses incurred over a period.",
      difficulty: 1,
      introduced_in_session_id: "session.1_1_three_statements",
      level: "solid",
      status: "solid",
      stored_confidence: 0.95,
      effective_confidence: 0.48,
      decay_status: "due",
      days_since_seen: 31.5,
      days_until_due: -10.5,
      needs_resurfacing: true,
      last_seen: "2026-11-15T00:00:00Z",
      decay_due_at: "2026-12-06T00:00:00Z",
      evidence_count: 1,
      is_frontier: false,
      is_locked: false,
      unmet_prerequisite_ids: [],
      prerequisite_ids: [],
      dependent_ids: ["concept.wacc"],
    },
  ],
  recent_evidence: [
    {
      evidence_id: "mev_001",
      user_id: "doctor_maya",
      concept_id: "concept.income_statement",
      from_level: "working",
      to_level: "solid",
      kind: "assessment_item",
      summary: "Passed isolated Track 1 income statement item.",
      source_id: "session.1_1_three_statements",
      attempt_id: "att.t1_01",
      item_id: "item.1_1_mc_01",
      widget_event_id: null,
      recorded_at: "2026-11-15T00:00:00Z",
    },
  ],
  concept_map_mount: {
    widget: "ConceptMap",
    anchor: "after_text",
    interactive: true,
    report_events: true,
    props: {
      title: "Your Concept Map — Mastery & Cross-Track Weave",
      explanation: "Click any concept to inspect prerequisites and decay status.",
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
          effective_confidence: 0.48,
          decay_status: "due",
          needs_resurfacing: true,
          evidence_count: 1,
          introduced_in_session_id: "session.1_1_three_statements",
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
          status: "frontier",
          effective_confidence: 0.0,
          decay_status: "unseen",
          needs_resurfacing: false,
          evidence_count: 0,
          introduced_in_session_id: "session.3_3_wacc",
          unmet_prerequisite_ids: [],
          is_current: false,
          is_callback: false,
        },
      ],
      edges: [
        {
          prerequisite_id: "concept.income_statement",
          dependent_id: "concept.wacc",
          reason: "Operating profit feeds cash-flow hurdle analysis.",
          cross_track: true,
        },
      ],
      selected_concept_id: "concept.income_statement",
      current_concept_id: null,
      highlight_cross_track_only: false,
    },
  },
};

const INCOME_DETAIL: ConceptMasteryDetailResponse = {
  user_id: "doctor_maya",
  evaluated_at: "2026-12-16T12:00:00Z",
  status: OVERVIEW.concepts[0],
  prerequisites: [],
  dependents: [
    {
      concept_id: "concept.wacc",
      name: "WACC",
      track_id: "track.3_foundations",
      level: "unseen",
      reason: "Operating profit feeds cash-flow hurdle analysis.",
      cross_track: true,
    },
  ],
  evidence: OVERVIEW.recent_evidence,
};

const WACC_DETAIL: ConceptMasteryDetailResponse = {
  user_id: "doctor_maya",
  evaluated_at: "2026-12-16T12:00:00Z",
  status: OVERVIEW.concepts[1],
  prerequisites: [
    {
      concept_id: "concept.income_statement",
      name: "Income Statement",
      track_id: "track.1_accounting",
      level: "solid",
      reason: "Operating profit feeds cash-flow hurdle analysis.",
      cross_track: true,
    },
  ],
  dependents: [],
  evidence: [],
};

function renderDashboard() {
  return render(
    <DiversifiedAuthContext.Provider value={DISABLED_AUTH_STATE}>
      <MasteryDashboard />
    </DiversifiedAuthContext.Provider>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("MasteryDashboard (/map)", () => {
  it("renders summary counts, due refresh queue, interactive ConceptMap, and switches auditable evidence ledgers", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/mastery")) {
        return new Response(JSON.stringify(OVERVIEW), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.endsWith("/api/mastery/concept.income_statement")) {
        return new Response(JSON.stringify(INCOME_DETAIL), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.endsWith("/api/mastery/concept.wacc")) {
        return new Response(JSON.stringify(WACC_DETAIL), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("Not found", { status: 404 });
    });

    renderDashboard();

    // Due refresh queue & initial evidence ledger for Income Statement
    expect(
      await screen.findByRole("heading", { name: "Ready for a gentle refresh" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Last seen 31\.5d ago/i)).toBeInTheDocument();
    expect(
      await screen.findByText(/Why Diversified thinks you know Income Statement/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/attempt: att\.t1_01/i)).toBeInTheDocument();

    // Clicking WACC inside ConceptMap updates the evidence ledger to WACC's empty-evidence state
    const waccButtons = screen.getAllByRole("button", { name: /WACC/i });
    fireEvent.click(waccButtons[0]);

    await waitFor(() => {
      expect(
        screen.getByText(/Why Diversified thinks you know WACC/i),
      ).toBeInTheDocument();
    });
    expect(screen.getByText(/No recorded evidence for WACC yet/i)).toBeInTheDocument();

    // Clicking a concept in the Recent evidence feed jumps back to Income Statement ledger
    fireEvent.click(screen.getByRole("button", { name: "concept.income_statement" }));
    await waitFor(() => {
      expect(
        screen.getByText(/Why Diversified thinks you know Income Statement/i),
      ).toBeInTheDocument();
    });
  });

  it("renders a visible error alert and supports retry when /api/mastery fails", async () => {
    let attempt = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/mastery")) {
        attempt += 1;
        if (attempt === 1) {
          return new Response(JSON.stringify({ detail: "Database temporarily unavailable" }), {
            status: 503,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response(JSON.stringify(OVERVIEW), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify(INCOME_DETAIL), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    renderDashboard();
    expect(await screen.findByRole("alert")).toHaveTextContent(/Database temporarily unavailable/i);

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(
      await screen.findByRole("heading", { name: "Ready for a gentle refresh" }),
    ).toBeInTheDocument();
  });
});
