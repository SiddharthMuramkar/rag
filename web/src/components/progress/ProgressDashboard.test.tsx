import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ERRORS } from "@/copy/strings";
import type { CurriculumOverviewResponse, MasteryOverviewResponse } from "@/generated/api";
import { assertNoJargon } from "@/test/assertNoJargon";
import { ProgressDashboard } from "./ProgressDashboard";
import { ACCOUNTING, buildCurriculum, buildMastery, CONCEPTS, concept } from "./progressFixtures";

type Routes = { curriculum: () => Response; mastery: () => Response };

function stub(routes: Routes) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === "/api/bff/api/curriculum") return routes.curriculum();
    if (url === "/api/bff/api/mastery") return routes.mastery();
    return Response.json({ detail: "unexpected" }, { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function ok(curriculum: CurriculumOverviewResponse = buildCurriculum(), mastery: MasteryOverviewResponse = buildMastery()): Routes {
  return { curriculum: () => Response.json(curriculum), mastery: () => Response.json(mastery) };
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
      "/api/bff/api/mastery",
    ]);
    assertNoJargon(container);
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
