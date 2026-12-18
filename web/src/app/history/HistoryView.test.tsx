/** @vitest-environment jsdom */

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DiversifiedAuthContext } from "@/components/auth/authContext";
import { ERRORS } from "@/copy/strings";
import { assertNoJargon } from "@/test/assertNoJargon";
import { HistoryView } from "./HistoryView";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type HistoryBody = {
  lessons: Array<Record<string, unknown>>;
  attempts: Array<Record<string, unknown>>;
  next_offset: number | null;
};

function historyBody(title: string, extra: Partial<HistoryBody> = {}): HistoryBody {
  return {
    lessons: [{
      lesson_id: "lesson.legacy_1",
      title,
      started: true,
      finished: false,
      mastered: false,
      attempts: 0,
      best_score: 0,
      last_score: null,
    }],
    attempts: [],
    next_offset: null,
    ...extra,
  };
}

function historyFor(title: string, extra: Partial<HistoryBody> = {}) {
  return new Response(JSON.stringify(historyBody(title, extra)));
}

function view(userId: string | null) {
  return (
    <DiversifiedAuthContext.Provider value={{
      enabled: true,
      loading: false,
      user: userId ? { id: userId, email: `${userId}@example.com`, firstName: null, lastName: null } : null,
    }}>
      <HistoryView />
    </DiversifiedAuthContext.Provider>
  );
}

it("loads only signed-in history and clears a previous account's records before fetching the next", async () => {
  const fetchHistory = vi.fn()
    .mockResolvedValueOnce(historyFor("Previous account"))
    .mockResolvedValueOnce(historyFor("Current account"));
  vi.stubGlobal("fetch", fetchHistory);

  const { rerender } = render(view(null));
  expect(screen.getByRole("link", { name: "Sign in" })).toBeTruthy();
  expect(screen.getByText("Sign in to see your history.")).toBeTruthy();
  expect(fetchHistory).not.toHaveBeenCalled();

  rerender(view("learner_a"));
  await screen.findByText("Previous account");
  expect(fetchHistory).toHaveBeenCalledWith(
    "/api/bff/api/course/history?limit=20&offset=0",
    expect.objectContaining({ cache: "no-store", credentials: "same-origin", method: "GET" }),
  );

  rerender(view("learner_b"));
  expect(screen.queryByText("Previous account")).toBeNull();
  await screen.findByText("Current account");

  rerender(view(null));
  expect(screen.queryByText("Current account")).toBeNull();
  expect(screen.getByRole("link", { name: "Sign in" })).toBeTruthy();
});

it("drops visible records when a tab returns with an expired session", async () => {
  let finishRefresh: (response: Response) => void = () => {};
  const refresh = new Promise<Response>((resolve) => { finishRefresh = resolve; });
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(historyFor("Previous session"))
    .mockReturnValueOnce(refresh));

  render(view("learner_a"));
  await screen.findByText("Previous session");
  act(() => window.dispatchEvent(new Event("focus")));
  expect(screen.queryByText("Previous session")).toBeNull();
  finishRefresh(new Response(null, { status: 401 }));
  await screen.findByRole("link", { name: "Sign in" });
});

it("uses plain words, points to Your progress and never to the old map", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(historyFor("Reading a balance sheet", {
    lessons: [{
      lesson_id: "lesson.legacy_1",
      title: "Reading a balance sheet",
      started: true,
      finished: true,
      mastered: false,
      attempts: 2,
      best_score: 0.8,
      last_score: 0.65,
    }],
    attempts: [{
      lesson_id: "lesson.legacy_1",
      title: "Reading a balance sheet",
      assessment_id: "asmt.legacy_1",
      submitted_at: "2026-11-02T15:04:00Z",
      score: 10,
      max_score: 12,
      passed: true,
    }],
    next_offset: 20,
  })));

  const { container } = render(view("learner_a"));
  await screen.findAllByText("Reading a balance sheet");
  expect(screen.getByText("These results are from the earlier version of the course.", { exact: false })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Your progress" }).getAttribute("href")).toBe("/progress");
  expect(container.querySelector('a[href="/map"]')).toBeNull();
  expect(container.textContent).not.toMatch(/concept map|attempt|previous course|lesson\.legacy|asmt\./i);

  const lessons = screen.getByRole("region", { name: "Lessons" });
  expect(within(lessons).getByText("Finished")).toBeTruthy();
  expect(within(lessons).getByText("2 tries")).toBeTruthy();
  expect(within(lessons).getByText("Best 80%")).toBeTruthy();
  expect(within(lessons).getByText("Last 65%")).toBeTruthy();

  const tests = screen.getByRole("region", { name: "Short tests" });
  expect(within(tests).getByText("Score 10 of 12")).toBeTruthy();
  expect(within(tests).getByText("Passed")).toBeTruthy();
  expect(within(tests).getByRole("button", { name: "Older results" })).toBeTruthy();
  for (const title of container.querySelectorAll("[data-course-content]")) {
    expect(title.textContent).toBe("Reading a balance sheet");
  }
  assertNoJargon(container);
});

it("shows a plain error with Try again and recovers", async () => {
  const fetchHistory = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ detail: "boom" }), { status: 500 }))
    .mockResolvedValueOnce(historyFor("Back again"));
  vi.stubGlobal("fetch", fetchHistory);

  const { container } = render(view("learner_a"));
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("We couldn't load your history.");
  expect(alert.textContent).toContain(ERRORS.generic);
  assertNoJargon(container);

  fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
  await screen.findByText("Back again");
});
