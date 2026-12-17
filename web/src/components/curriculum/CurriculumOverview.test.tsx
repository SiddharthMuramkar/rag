import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
      completed_count: 1,
      total_count: 2,
      unlocked: true,
      modules: [
        {
          module: {
            module_id: "mod.1_1_three_statements",
            track_id: "track.1_accounting",
            title: "The Three Statements",
            summary: "How the three statements connect.",
            order: 1,
            session_ids: ["session.1_00_preview", "session.1_02_income_statements"],
          },
          sessions: [
            {
              session: {
                session_id: "session.1_00_preview",
                module_id: "mod.1_1_three_statements",
                track_id: "track.1_accounting",
                title: "Preview: Introduction to sessions",
                summary: "Overview of Accounting.",
                order: 1,
                objective_ids: ["obj.1_00_preview"],
                callbacks: [],
                lesson_id: "lesson.1_00_preview",
                is_capstone: false,
                has_test: false,
              },
              beat_count: 3,
              unlocked: true,
              completed: true,
              locked_reason: null,
              missing_prerequisites: [],
              started: true,
              completed_beat_count: 3,
              current_beat_id: "beat.1_00_03",
              assessment_passed: null,
              in_progress_assessment_id: null,
            },
            {
              session: {
                session_id: "session.1_02_income_statements",
                module_id: "mod.1_1_three_statements",
                track_id: "track.1_accounting",
                title: "2. Income Statements: Measuring Profits",
                summary: "Follow revenue and profits across real filings.",
                order: 2,
                objective_ids: ["obj.1_02_income_statements"],
                callbacks: [],
                lesson_id: "lesson.1_02_income_statements",
                is_capstone: false,
                has_test: true,
              },
              beat_count: 3,
              unlocked: true,
              completed: false,
              locked_reason: null,
              missing_prerequisites: [],
              started: true,
              completed_beat_count: 2,
              current_beat_id: "beat.1_02_02",
              assessment_passed: null,
              in_progress_assessment_id: "asmt.resume_1",
            },
          ],
        },
      ],
    },
    {
      track: {
        track_id: "track.2_statistics",
        number: 2,
        title: "Statistics",
        purpose: "Sampling, distributions, and probability.",
        module_ids: ["mod.2_1_intro"],
      },
      completed_count: 0,
      total_count: 1,
      unlocked: false,
      modules: [
        {
          module: {
            module_id: "mod.2_1_intro",
            track_id: "track.2_statistics",
            title: "Statistics Intro",
            summary: "Data fundamentals.",
            order: 1,
            session_ids: ["session.2_00_preview"],
          },
          sessions: [
            {
              session: {
                session_id: "session.2_00_preview",
                module_id: "mod.2_1_intro",
                track_id: "track.2_statistics",
                title: "Preview: Class Preview",
                summary: "Statistics class preview.",
                order: 1,
                objective_ids: ["obj.2_00_preview"],
                callbacks: [],
                lesson_id: "lesson.2_00_preview",
                is_capstone: false,
                has_test: false,
              },
              beat_count: 3,
              unlocked: false,
              completed: false,
              locked_reason: "Complete '2. Income Statements: Measuring Profits' to unlock.",
              missing_prerequisites: [],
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
  concepts: [],
  mastery: {},
  unlock_all: false,
  resume_session_id: "session.1_02_income_statements",
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("CurriculumOverview", () => {
  it("renders continue banner, collapsible classes, test/exercise pills, locked reason, and unlock-all toggle", async () => {
    const putBodies: unknown[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/curriculum/preferences") && init?.method === "PUT") {
        putBodies.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify({ unlock_all: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.endsWith("/api/curriculum")) {
        const unlocked = putBodies.length > 0;
        const payload: CurriculumOverviewResponse = unlocked
          ? {
              ...MOCK_OVERVIEW,
              unlock_all: true,
              tracks: MOCK_OVERVIEW.tracks.map((t) => ({
                ...t,
                unlocked: true,
                modules: t.modules.map((m) => ({
                  ...m,
                  sessions: m.sessions.map((s) => ({ ...s, unlocked: true, locked_reason: null })),
                })),
              })),
            }
          : MOCK_OVERVIEW;
        return new Response(JSON.stringify(payload), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("Not found", { status: 404 });
    });

    render(<CurriculumOverview />);

    expect(await screen.findByText(/Continue where you left off/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Resume in one click/i })).toHaveAttribute(
      "href",
      "/learn/session.1_02_income_statements",
    );
    expect(screen.getByText("Completed")).toBeInTheDocument();
    expect(screen.getByText("Exercises")).toBeInTheDocument();
    expect(screen.getByText("Test")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Resume test/i })).toHaveAttribute(
      "href",
      "/test/asmt.resume_1",
    );

    // Expand Class 2 to inspect linear locked reason
    fireEvent.click(screen.getByRole("button", { name: /Class 2/i }));
    expect(
      screen.getByText(/Complete '2\. Income Statements: Measuring Profits' to unlock\./i),
    ).toBeInTheDocument();

    // Toggle "Unlock all / Jump ahead"
    const toggle = screen.getByRole("switch", { name: /Unlock all \/ Jump ahead/i });
    fireEvent.click(toggle);
    await waitFor(() => {
      expect(putBodies).toEqual([{ unlock_all: true }]);
    });
    expect(toggle).toBeChecked();
  });

  it("renders visible alert card on HTTP failure", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("boom", { status: 500 }));

    render(<CurriculumOverview />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/Curriculum unavailable/i);
  });
});
