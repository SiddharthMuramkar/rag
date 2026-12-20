import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ERRORS } from "@/copy/strings";
import type {
  CurriculumOverviewResponse,
  DecisionBriefsResponse,
  MasteryOverviewResponse,
} from "@/generated/api";
import { assertNoJargon } from "@/test/assertNoJargon";
import { ProgressDashboard } from "./ProgressDashboard";
import {
  ACCOUNTING,
  buildBriefs,
  buildCurriculum,
  buildMastery,
  CONCEPTS,
  concept,
} from "./progressFixtures";

type Routes = {
  curriculum: () => Response;
  mastery: () => Response;
  briefs: () => Response;
};

function stub(routes: Routes) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === "/api/bff/api/curriculum") return routes.curriculum();
    if (url === "/api/bff/api/mastery") return routes.mastery();
    if (url === "/api/bff/api/labs/briefs") return routes.briefs();
    return Response.json({ detail: "unexpected" }, { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function ok(
  curriculum: CurriculumOverviewResponse = buildCurriculum(),
  mastery: MasteryOverviewResponse = buildMastery(),
  briefs: DecisionBriefsResponse = buildBriefs(),
): Routes {
  return {
    curriculum: () => Response.json(curriculum),
    mastery: () => Response.json(mastery),
    briefs: () => Response.json(briefs),
  };
}

const FORBIDDEN = /ledger|stored|effective|decay|certified|confidence|recall|evidence|frontier|\d+(\.\d+)?\s*d\b|days?\b|ago|due|schedule|2026|%/i;

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

describe("ProgressDashboard", () => {
  it("shows a plain bar per class from the course overview", async () => {
    const fetchMock = stub(ok());
    const { container } = render(<ProgressDashboard />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading your progress…");

    const first = await screen.findByRole("progressbar", { name: `Course 1 · ${ACCOUNTING}` });
    expect(first).toHaveAttribute("aria-valuenow", "3");
    expect(first).toHaveAttribute("aria-valuemax", "5");
    expect(first).toHaveAttribute("aria-valuetext", "3 of 5 lessons done");
    expect(screen.getByText("0 of 4 lessons done")).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => String(url)).sort()).toEqual([
      "/api/bff/api/curriculum",
      "/api/bff/api/labs/briefs",
      "/api/bff/api/mastery",
    ]);
    assertNoJargon(container);
  });

  it("shows a live Concept Map summary linking directly to /map", async () => {
    stub(ok());
    const { container } = render(<ProgressDashboard />);
    const mapSummary = await screen.findByTestId("progress-concept-map-summary");
    expect(within(mapSummary).getByRole("heading", { name: "Concept Map" })).toBeInTheDocument();
    expect(within(mapSummary).getByRole("link", { name: "Open Concept Map" })).toHaveAttribute(
      "href",
      "/map",
    );
    expect(mapSummary.textContent).not.toMatch(FORBIDDEN);
    expect(mapSummary.textContent).not.toMatch(/streak|badge|leaderboard|point|countdown/i);
    assertNoJargon(container);
  });

  it("shows a calm empty Decision Brief timeline before Lab 1.1 and renders chronological briefs once completed", async () => {
    stub(ok());
    const { container, unmount } = render(<ProgressDashboard />);
    const emptyTimeline = await screen.findByTestId("progress-decision-briefs");
    expect(
      within(emptyTimeline).getByRole("heading", { name: "Decision Brief timeline" }),
    ).toBeInTheDocument();
    expect(
      within(emptyTimeline).getByText(/Complete Lab 1\.1 to choose your Anchor Company/i),
    ).toBeInTheDocument();
    expect(emptyTimeline.textContent).not.toMatch(FORBIDDEN);
    assertNoJargon(container);
    unmount();

    const populated = buildBriefs({
      anchor_company: {
        user_id: "u1",
        ticker: "COST",
        selected_at: "2026-03-01T10:00:00Z",
        updated_at: "2026-03-01T10:00:00Z",
      },
      briefs: [
        {
          brief_id: "brief.cost_1_1",
          user_id: "u1",
          lab_id: "lab.1_1",
          class_number: 1,
          ticker: "COST",
          peer_ticker: "NVDA",
          verdict: {
            primary_call: "Cash-Backed",
            secondary_call: null,
            is_baseline_snapshot: false,
          },
          evidence_pills: [
            { label: "Operating Cash Flow", computed_path: "/computed/ocf", formatted_value: "$11.3B" },
          ],
          falsifier: "Cash flow trailing net income for a full fiscal year.",
          trap_outcomes: [],
          revision_count: 0,
          created_at: "2026-03-01T10:00:00Z",
          updated_at: "2026-03-01T10:00:00Z",
        },
        {
          brief_id: "brief.cost_1_2",
          user_id: "u1",
          lab_id: "lab.1_2",
          class_number: 1,
          ticker: "COST",
          peer_ticker: "XOM",
          verdict: {
            primary_call: "Safe Cushion",
            secondary_call: "Watchlist",
            is_baseline_snapshot: false,
          },
          evidence_pills: [
            { label: "All-In Coverage", computed_path: "/computed/all_in_coverage", formatted_value: "28.4x" },
          ],
          falsifier: "Operating margin dipping below 2.5%.",
          trap_outcomes: [],
          revision_count: 2,
          created_at: "2026-03-15T10:00:00Z",
          updated_at: "2026-03-15T10:00:00Z",
        },
        {
          brief_id: "brief.cmg_1_1",
          user_id: "u1",
          lab_id: "lab.1_1",
          class_number: 1,
          ticker: "CMG",
          peer_ticker: "LLY",
          verdict: {
            primary_call: "Mixed — Watch Closely",
            secondary_call: null,
            is_baseline_snapshot: false,
          },
          evidence_pills: [],
          falsifier: "Buybacks dropping below free cash flow.",
          trap_outcomes: [],
          revision_count: 1,
          created_at: "2026-03-20T10:00:00Z",
          updated_at: "2026-03-20T10:00:00Z",
        },
      ],
    });
    stub(ok(buildCurriculum(), buildMastery(), populated));
    const rendered = render(<ProgressDashboard />);
    const timeline = await screen.findByTestId("progress-decision-briefs");
    const cards = within(timeline).getAllByTestId("decision-brief-card");
    expect(cards).toHaveLength(3);
    expect(cards[0]).toHaveTextContent("Lab 1.1: Follow the Cash");
    expect(cards[0]).toHaveTextContent("Cash-Backed");
    expect(cards[0]).toHaveTextContent("$11.3B");
    expect(cards[0]).toHaveTextContent("No revisions");
    expect(cards[1]).toHaveTextContent("Lab 1.2: The Reality Check");
    expect(cards[1]).toHaveTextContent("Safe Cushion");
    expect(cards[1]).toHaveTextContent("Watchlist");
    expect(cards[1]).toHaveTextContent("2 revisions");
    expect(cards[2]).toHaveTextContent("1 revision");
    expect(timeline.textContent).not.toMatch(/2026|brief\.|lab\.1_/);
    expect(timeline.textContent).not.toMatch(/streak|badge|leaderboard|point|countdown/i);
    expect(timeline.querySelector("time")).toBeNull();
    assertNoJargon(rendered.container);
  });

  it("lists what you know by class with plain level words", async () => {
    stub(ok());
    const { container } = render(<ProgressDashboard />);
    const know = await screen.findByTestId("progress-know");
    expect(within(know).getByRole("heading", { name: "What you know" })).toBeInTheDocument();
    for (const label of ["Mastered", "Practicing", "New", "Not started"]) {
      expect(within(know).getAllByText(label).length).toBeGreaterThanOrEqual(2);
    }
    const balance = within(know).getByText("The balance sheet").closest("li");
    expect(balance).toHaveTextContent("Mastered");
    const stats = within(know).getByText("Standard deviation").closest("li");
    expect(stats).toHaveTextContent("Not started");
    expect(within(know).getByText("Statistics for Finance")).toBeInTheDocument();
    expect(know.textContent).not.toMatch(FORBIDDEN);
    expect(container.textContent).not.toMatch(/concept\.|track\.|session\.|user_/);
    assertNoJargon(container);
  });

  it("shows ideas worth a quick refresh with no dates or countdowns", async () => {
    stub(ok());
    const { container } = render(<ProgressDashboard />);
    const refresh = await screen.findByTestId("progress-refresh");
    expect(within(refresh).getByRole("heading", { name: "Worth a quick refresh" })).toBeInTheDocument();
    expect(within(refresh).getByText("The income statement")).toBeInTheDocument();
    expect(within(refresh).getByRole("link", { name: "Revisit the lesson" })).toHaveAttribute(
      "href",
      "/learn/session.1_1_intro",
    );
    expect(refresh.textContent).not.toMatch(FORBIDDEN);
    expect(refresh.querySelector("time")).toBeNull();
    assertNoJargon(container);
  });

  it("says when nothing needs a refresh and when nothing has started", async () => {
    stub(ok(buildCurriculum(), buildMastery([concept("concept.x", "Present value", 1, ACCOUNTING, "unseen")], [])));
    const { container } = render(<ProgressDashboard />);
    expect(await screen.findByText("Nothing needs a refresh right now.")).toBeInTheDocument();
    expect(screen.getByText("You haven't started any lessons yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to lessons" })).toHaveAttribute("href", "/learn");
    assertNoJargon(container);
  });

  it("shows a plain error with Try again, then recovers", async () => {
    let fail = true;
    stub({
      curriculum: () => Response.json(buildCurriculum()),
      mastery: () => (fail ? Response.json({ detail: "boom" }, { status: 500 }) : Response.json(buildMastery(CONCEPTS))),
      briefs: () => Response.json(buildBriefs()),
    });
    const { container } = render(<ProgressDashboard />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("We couldn't load your progress.");
    expect(alert).toHaveTextContent(ERRORS.generic);
    assertNoJargon(container);

    fail = false;
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("progress-know")).toBeInTheDocument();
  });
});
