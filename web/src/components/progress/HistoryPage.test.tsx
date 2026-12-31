import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DiversifiedAuthContext } from "@/components/auth/authContext";
import { HISTORY } from "@/copy/history";
import type { LegacyAttempt, LegacyHistory, LegacyLesson } from "@/generated/api";
import { assertNoJargon } from "@/test/assertNoJargon";
import { renderSignedIn } from "@/test/signedIn";
import { HistoryPage } from "./HistoryPage";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const lesson = (title: string, l: Partial<LegacyLesson> = {}): LegacyLesson => ({ lesson_id: `acc-${title}`, title, started: true, finished: false, mastered: false, attempts: 0, best_score: 0, last_score: null, ...l });
const taken = (title: string, a: Partial<LegacyAttempt> = {}): LegacyAttempt => ({ lesson_id: `acc-${title}`, title, assessment_id: `asmt.${title}`, submitted_at: "2026-11-02T15:04:00Z", score: 10, max_score: 12, passed: true, ...a });
const history = (h: Partial<LegacyHistory> = {}): LegacyHistory => ({ lessons: [], attempts: [], next_offset: null, ...h });

/** The backend gives these answers in turn, then repeats the last one. */
function backend(...answers: Array<LegacyHistory | number>) {
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    asked.push(url.replace("/api/bff/api/course/history", ""));
    const answer = answers.length > 1 ? answers.shift()! : answers[0];
    return typeof answer === "number" ? new Response("{}", { status: answer }) : Response.json(answer);
  }));
  return asked;
}
const region = (name: string) => screen.findByRole("region", { name });

afterEach(() => vi.unstubAllGlobals());

describe("what someone did before the course was rewritten", () => {
  it("is all there, in plain words", async () => {
    backend(history({
      lessons: [
        lesson("Balance sheets", { finished: true, mastered: true, attempts: 2, best_score: 0.8, last_score: 0.65 }),
        lesson("Cash", { finished: true, attempts: 1, best_score: 0.7, last_score: 0.7 }),
        lesson("Ratios"),
        lesson("Tried once", { started: false, attempts: 1, best_score: 0.2 }),
        lesson("Never opened", { started: false }),
      ],
      attempts: [taken("Balance sheets"), taken("Cash", { score: 6, passed: false }), taken("Unmarked", { score: null, max_score: null, passed: null })],
    }));
    const { container } = renderSignedIn(<HistoryPage />);
    const lessons = within(await region(HISTORY.lessons)).getAllByRole("listitem").map((li) => li.textContent);
    expect(lessons).toEqual([
      "Balance sheetsFinished, and you knew it well. 2 tries, best 80%, last 65%.",
      "CashFinished. 1 try, 70%.",
      "RatiosStarted.",
      "Tried once1 try, 20%.",
    ]);
    const tests = within(await region(HISTORY.tests)).getAllByRole("listitem");
    expect(tests[0]).toHaveTextContent("Balance sheets10 of 12, passed. November 2, 2026");
    expect(tests[1]).toHaveTextContent("6 of 12, not passed.");
    expect(tests[2]).toHaveTextContent(/^Unmarked November 2, 2026/);
    expect(within(tests[0]).getByText(/2026/)).toHaveAttribute("datetime", "2026-11-02T15:04:00Z");
    expect(screen.getByRole("heading", { level: 1, name: "From the earlier course" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: HISTORY.now })).toHaveAttribute("href", "/notebook?tab=review&section=done");
    expect(screen.getByRole("banner")).toHaveClass("lg-glass-bar", "learner-head");
    const mainNav = screen.getByRole("navigation", { name: "Main" });
    expect(within(mainNav).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "/learn",
      "/notebook",
      "/value",
    ]);
    expect(within(mainNav).queryByRole("link", { current: "page" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    const accountMenu = screen.getByRole("menu", { name: "Account menu" });
    expect(within(accountMenu).getByRole("menuitem", { name: "History" })).toHaveAttribute(
      "href",
      "/history",
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(container.querySelectorAll(".lg-glass-card").length).toBeGreaterThanOrEqual(4);
    expect(container.textContent).not.toMatch(/acc-|asmt\.|attempt|mastered|failed/i);
    assertNoJargon(container);
  });

  it("adds older tests under the ones on screen until there are no more", async () => {
    const asked = backend(history({ attempts: [taken("New")], next_offset: 20 }), history({ attempts: [taken("Old")] }));
    renderSignedIn(<HistoryPage />);
    fireEvent.click(await screen.findByRole("button", { name: HISTORY.older }));
    await screen.findByText("Old");
    expect(screen.getByText("New")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: HISTORY.older })).toBeNull();
    expect(asked).toEqual(["?limit=20&offset=0", "?limit=20&offset=20"]);
  });

  it("says there's nothing, with a way on, to someone who typed the address", async () => {
    backend(history({ lessons: [lesson("Never opened", { started: false })] }));
    renderSignedIn(<HistoryPage />);
    expect(await screen.findByText(HISTORY.empty)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: HISTORY.now })).toHaveAttribute("href", "/notebook?tab=review&section=done");
    expect(screen.queryByRole("region")).toBeNull();
  });
});

describe("when something is in the way", () => {
  it("offers another try when the backend is down, and keeps what is already on screen", async () => {
    backend(500, history({ attempts: [taken("New")], next_offset: 20 }), 502, history({ attempts: [taken("Old")] }));
    const { container } = renderSignedIn(<HistoryPage />);
    expect(await screen.findByText(HISTORY.lost)).toBeInTheDocument();
    assertNoJargon(container);
    fireEvent.click(screen.getByRole("button", { name: HISTORY.tryAgain }));
    fireEvent.click(await screen.findByRole("button", { name: HISTORY.older }));
    expect(await screen.findByRole("alert")).toHaveTextContent(HISTORY.lost);
    expect(screen.getByText("New")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: HISTORY.tryAgain }));
    await screen.findByText("Old");
  });

  it("takes everything off the screen once they've signed out in another tab", async () => {
    backend(history({ attempts: [taken("Mine")] }), 401);
    renderSignedIn(<HistoryPage />);
    await screen.findByText("Mine");
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(await screen.findByRole("link", { name: HISTORY.signIn })).toHaveAttribute("href", "/login?returnTo=%2Fhistory");
    expect(screen.queryByText("Mine")).toBeNull();
  });

  it("never shows one person's results to the next", async () => {
    backend(history({ attempts: [taken("Pat's")] }), history({ attempts: [taken("Sam's")] }));
    const { rerender } = renderSignedIn(<HistoryPage />);
    await screen.findByText("Pat's");
    const sam = { enabled: true, loading: false, user: { id: "sam", email: "sam@example.com", firstName: null, lastName: null } };
    rerender(<DiversifiedAuthContext.Provider value={sam}><HistoryPage /></DiversifiedAuthContext.Provider>);
    expect(screen.queryByText("Pat's")).toBeNull();
    await waitFor(() => expect(screen.getByText("Sam's")).toBeInTheDocument());
  });
});
