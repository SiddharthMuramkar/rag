/** @vitest-environment jsdom */

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DiversifiedAuthContext } from "@/components/auth/authContext";
import { HistoryView } from "./HistoryView";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function historyFor(title: string) {
  return new Response(JSON.stringify({
    lessons: [{
      lesson_id: "lesson",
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
  }));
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
  expect(fetchHistory).not.toHaveBeenCalled();

  rerender(view("learner_a"));
  await screen.findByText("Previous account");
  expect(fetchHistory).toHaveBeenCalledWith(
    "/api/bff/api/course/history?limit=20&offset=0",
    expect.objectContaining({ cache: "no-store", credentials: "same-origin" }),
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
