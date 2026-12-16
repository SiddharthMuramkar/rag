import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CurriculumOverviewResponse } from "@/generated/api";
import { CurriculumOverview } from "./CurriculumOverview";

const MOCK_OVERVIEW: CurriculumOverviewResponse = {
  tracks: [
    {
      track: {
        track_id: "track.1_accounting",
        number: 1,
        title: "Accounting",
        purpose: "How businesses report.",
        module_ids: ["mod.1_1_three_statements"],
      },
      modules: [
        {
          module: {
            module_id: "mod.1_1_three_statements",
            track_id: "track.1_accounting",
            title: "The Three Statements",
            summary: "How the three statements connect.",
            order: 1,
            session_ids: ["session.1_1_three_statements"],
          },
          sessions: [
            {
              session: {
                session_id: "session.1_1_three_statements",
                module_id: "mod.1_1_three_statements",
                track_id: "track.1_accounting",
                title: "Reading the Three Statements",
                summary: "Follow revenue, assets, and cash across Apple's filing.",
                order: 1,
                objective_ids: ["obj.1_1_three_statements"],
                callbacks: [],
                lesson_id: "lesson.1_1_three_statements",
                is_capstone: false,
              },
              beat_count: 4,
              unlocked: true,
              missing_prerequisites: [],
              started: true,
              completed_beat_count: 2,
              current_beat_id: "beat.1_1_03_cash_flow",
              assessment_passed: true,
              in_progress_assessment_id: "asmt.resume_1",
            },
          ],
        },
      ],
    },
    {
      track: {
        track_id: "track.3_foundations",
        number: 3,
        title: "Foundations of finance",
        purpose: "Time value of money and discount rates.",
        module_ids: ["mod.3_2_hurdle_rates"],
      },
      modules: [
        {
          module: {
            module_id: "mod.3_2_hurdle_rates",
            track_id: "track.3_foundations",
            title: "Hurdle Rates",
            summary: "Cost of equity, debt, and WACC.",
            order: 2,
            session_ids: ["session.3_3_wacc"],
          },
          sessions: [
            {
              session: {
                session_id: "session.3_3_wacc",
                module_id: "mod.3_2_hurdle_rates",
                track_id: "track.3_foundations",
                title: "Assembling WACC",
                summary: "Blend equity and after-tax debt.",
                order: 1,
                objective_ids: ["obj.3_3_wacc"],
                callbacks: ["concept.tax_shield"],
                lesson_id: "lesson.3_3_wacc",
                is_capstone: false,
              },
              beat_count: 3,
              unlocked: false,
              missing_prerequisites: ["concept.cost_of_equity"],
              started: false,
              completed_beat_count: 0,
              current_beat_id: null,
              assessment_passed: null,
              in_progress_assessment_id: null,
            },
          ],
        },
      ],
    },
  ],
  concepts: [
    {
      concept_id: "concept.cost_of_equity",
      name: "Cost of Equity",
      plain_definition: "Return shareholders demand for owning equity risk.",
      track_id: "track.3_foundations",
      difficulty: 3,
      abbreviations: ["Ke"],
      introduced_in_session_id: "session.3_2_bonds_and_rf",
    },
  ],
  mastery: {},
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("CurriculumOverview", () => {
  it("renders one-click resume banner, unlocked session link, and locked prerequisite hints", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify(MOCK_OVERVIEW), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    render(<CurriculumOverview />);

    expect(await screen.findByText("Where you left off")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Resume in one click/i })).toHaveAttribute(
      "href",
      "/learn/session.1_1_three_statements",
    );
    expect(screen.getByText("Certified · solid")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Resume test/i })).toHaveAttribute(
      "href",
      "/test/asmt.resume_1",
    );
    expect(screen.getByText("Needs prerequisites")).toBeInTheDocument();
    expect(screen.getByText(/Cost of Equity/)).toBeInTheDocument();
  });

  it("renders visible alert card on HTTP failure", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("boom", { status: 500 }));

    render(<CurriculumOverview />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/Curriculum unavailable/i);
  });
});
