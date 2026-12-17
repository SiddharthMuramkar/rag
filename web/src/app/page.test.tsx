import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import HomePage from "./page";
import { DiversifiedAuthContext } from "@/components/auth/authContext";
import type { CurriculumOverviewResponse } from "@/generated/api";

const MOCK_CURRICULUM: CurriculumOverviewResponse = {
  tracks: [
    {
      track: {
        track_id: "track.1_accounting",
        number: 1,
        title: "Accounting",
        purpose: "How businesses report.",
        module_ids: [],
      },
      modules: [],
      completed_count: 0,
      total_count: 11,
      unlocked: true,
    },
    {
      track: {
        track_id: "track.3_foundations",
        number: 3,
        title: "Foundations of finance",
        purpose: "Time value of money, bonds, and discount rates.",
        module_ids: [],
      },
      modules: [],
      completed_count: 0,
      total_count: 12,
      unlocked: false,
    },
    {
      track: {
        track_id: "track.5_valuation",
        number: 5,
        title: "Valuation",
        purpose: "Intrinsic value and DCF.",
        module_ids: [],
      },
      modules: [],
      completed_count: 0,
      total_count: 25,
      unlocked: false,
    },
    {
      track: {
        track_id: "track.7_corporate_life_cycle",
        number: 7,
        title: "The Corporate Life Cycle",
        purpose: "Narrative and numbers.",
        module_ids: [],
      },
      modules: [],
      completed_count: 0,
      total_count: 21,
      unlocked: false,
    },
  ],
  concepts: [],
  mastery: {},
  unlock_all: false,
  resume_session_id: null,
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("HomePage", () => {
  it("renders curriculum tracks from /api/curriculum, dev links, and four mastery stages", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "1");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify(MOCK_CURRICULUM), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    render(
      <DiversifiedAuthContext.Provider value={{ enabled: false, loading: false, user: null }}>
        <HomePage />
      </DiversifiedAuthContext.Provider>,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: /Learn finance from real filings/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("/dev/traces")).toBeInTheDocument();
    expect(await screen.findByText("Accounting")).toBeInTheDocument();
    expect(screen.getByText("Foundations of finance")).toBeInTheDocument();
    expect(screen.getByText("Valuation")).toBeInTheDocument();
    expect(screen.getByText("The Corporate Life Cycle")).toBeInTheDocument();
    expect(screen.getByText("solid")).toBeInTheDocument();
  });

  it("prompts guests to sign in without fetching learner data", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    render(
      <DiversifiedAuthContext.Provider value={{ enabled: true, loading: false, user: null }}>
        <HomePage />
      </DiversifiedAuthContext.Provider>,
    );

    expect(screen.getByText(/to see the full curriculum and resume your lessons/)).toBeInTheDocument();
    expect(screen.queryByText("/dev/traces")).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
