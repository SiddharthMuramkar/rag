/** @vitest-environment jsdom */

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DiversifiedAuthContext } from "@/components/auth/authContext";
import { HISTORY_COPY } from "@/copy/glass/progress";
import { HISTORY } from "@/copy/history";
import type { LegacyAttempt, LegacyHistory, LegacyLesson } from "@/generated/api";
import { assertNoJargon } from "@/test/assertNoJargon";
import { HistoryView } from "./HistoryView";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const lesson = (title: string, extra: Partial<LegacyLesson> = {}): LegacyLesson => ({
  lesson_id: `lesson.legacy_${title.toLowerCase().replace(/\s+/g, "_")}`,
  title,
  started: true,
  finished: false,
  mastered: false,
  attempts: 0,
  best_score: 0,
  last_score: null,
  ...extra,
});

const attempt = (title: string, extra: Partial<LegacyAttempt> = {}): LegacyAttempt => ({
  lesson_id: `lesson.legacy_${title.toLowerCase().replace(/\s+/g, "_")}`,
  title,
  assessment_id: `asmt.legacy_${title.toLowerCase().replace(/\s+/g, "_")}`,
  submitted_at: "2026-11-02T15:04:00Z",
  score: 10,
  max_score: 12,
  passed: true,
  ...extra,
});

function historyFor(title: string, extra: Partial<LegacyHistory> = {}) {
  const payload: LegacyHistory = {
    lessons: [lesson(title)],
    attempts: [],
    next_offset: null,
    ...extra,
  };
  return Response.json(payload);
}

function view(userId: string | null, loading = false, enabled = true) {
  return (
    <DiversifiedAuthContext.Provider
      value={{
        enabled,
        loading,
        user: userId
          ? { id: userId, email: `${userId}@example.com`, firstName: null, lastName: null }
          : null,
      }}
    >
      <HistoryView />
    </DiversifiedAuthContext.Provider>
  );
}

describe("HistoryView", () => {
  it("shows a loading card while auth is resolving", () => {
    const fetchHistory = vi.fn();
    vi.stubGlobal("fetch", fetchHistory);

    const { container } = render(view(null, true));
    expect(screen.getByRole("status")).toHaveTextContent(HISTORY.loading);
    expect(fetchHistory).not.toHaveBeenCalled();
    assertNoJargon(container);
  });

  it("loads only signed-in history and clears a previous account's records before fetching the next", async () => {
    const fetchHistory = vi
      .fn()
      .mockResolvedValueOnce(historyFor("Previous account"))
      .mockResolvedValueOnce(historyFor("Current account"));
    vi.stubGlobal("fetch", fetchHistory);

    const { rerender, container } = render(view(null));
    expect(screen.getByRole("link", { name: HISTORY.signIn })).toHaveAttribute(
      "href",
      "/login?returnTo=%2Fhistory",
    );
    expect(screen.getByText(HISTORY.signedOut)).toBeInTheDocument();
    expect(fetchHistory).not.toHaveBeenCalled();
    assertNoJargon(container);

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
    expect(screen.getByRole("link", { name: HISTORY.signIn })).toBeInTheDocument();
  });

  it("drops visible records on focus or pageshow when a session expires", async () => {
    const fetchHistory = vi
      .fn()
      .mockResolvedValueOnce(historyFor("Previous session"))
      .mockResolvedValueOnce(new Response("{}", { status: 401 }));
    vi.stubGlobal("fetch", fetchHistory);

    render(view("learner_a"));
    await screen.findByText("Previous session");

    act(() => void window.dispatchEvent(new Event("pageshow")));
    const signIn = await screen.findByRole("link", { name: HISTORY.signIn });
    expect(signIn).toHaveAttribute("href", "/login?returnTo=%2Fhistory");
    expect(screen.queryByText("Previous session")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(HISTORY.signedOut);
    expect(fetchHistory).toHaveBeenLastCalledWith(
      "/api/bff/api/course/history?limit=1",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("uses plain words, Liquid Glass cards, points to /notebook?tab=review&section=done, and never links to /map", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        historyFor("2A. Reading a balance sheet", {
          lessons: [
            lesson("2A. Reading a balance sheet", {
              finished: true,
              mastered: true,
              attempts: 2,
              best_score: 0.8,
              last_score: 0.65,
            }),
            lesson("Never opened", { started: false, attempts: 0 }),
          ],
          attempts: [attempt("Reading a balance sheet")],
          next_offset: 20,
        }),
      ),
    );

    const { container } = render(view("learner_a"));
    await screen.findAllByText("Reading a balance sheet");
    expect(screen.getByText(HISTORY.intro)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: HISTORY.now })).toHaveAttribute(
      "href",
      "/notebook?tab=review&section=done",
    );
    expect(container.querySelector('a[href="/map"]')).toBeNull();
    expect(container.querySelectorAll(".lg-glass-card").length).toBeGreaterThanOrEqual(3);
    expect(container.textContent).not.toMatch(
      /concept map|attempt|mastered|failed|lesson\.legacy|asmt\./i,
    );

    const lessons = screen.getByRole("region", { name: HISTORY.lessons });
    expect(within(lessons).getAllByRole("listitem")).toHaveLength(1);
    expect(within(lessons).getByText("Reading a balance sheet")).toBeInTheDocument();
    expect(
      within(lessons).getByText("Finished, and you knew it well. 2 tries, best 80%, last 65%."),
    ).toBeInTheDocument();

    const tests = screen.getByRole("region", { name: HISTORY.tests });
    expect(within(tests).getByText("10 of 12, passed.")).toBeInTheDocument();
    expect(within(tests).getByRole("button", { name: HISTORY.older })).toBeInTheDocument();
    for (const title of container.querySelectorAll("[data-course-content]")) {
      expect(title.textContent).toBe("Reading a balance sheet");
    }
    assertNoJargon(container);
  });

  it("shows the empty state with a link to /notebook?tab=review&section=done when nothing was opened", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        Response.json({
          lessons: [lesson("Never opened", { started: false, attempts: 0 })],
          attempts: [],
          next_offset: null,
        }),
      ),
    );

    const { container } = render(view("learner_a"));
    expect(await screen.findByText(HISTORY.empty)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: HISTORY.now })).toHaveAttribute(
      "href",
      "/notebook?tab=review&section=done",
    );
    expect(screen.queryByRole("region")).toBeNull();
    assertNoJargon(container);
  });

  it("appends older tests and hides the pager when next_offset is null", async () => {
    const fetchHistory = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          lessons: [],
          attempts: [attempt("Recent test")],
          next_offset: 20,
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          lessons: [],
          attempts: [attempt("Older test")],
          next_offset: null,
        }),
      );
    vi.stubGlobal("fetch", fetchHistory);

    render(view("learner_a"));
    fireEvent.click(await screen.findByRole("button", { name: HISTORY.older }));
    await screen.findByText("Older test");
    expect(screen.getByText("Recent test")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: HISTORY.older })).toBeNull();
    expect(screen.queryByRole("region", { name: HISTORY.lessons })).toBeNull();
    expect(fetchHistory.mock.calls.map(([url]) => url)).toEqual([
      "/api/bff/api/course/history?limit=20&offset=0",
      "/api/bff/api/course/history?limit=20&offset=20",
    ]);
  });

  it("shows a plain Liquid Glass ErrorBanner on backend failure or invalid payload and recovers", async () => {
    const fetchHistory = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: "boom" }), { status: 500 }))
      .mockResolvedValueOnce(Response.json({ unexpected: true }))
      .mockResolvedValueOnce(historyFor("Back again"));
    vi.stubGlobal("fetch", fetchHistory);

    const { container } = render(view("learner_a"));
    const firstAlert = await screen.findByRole("alert");
    expect(firstAlert).toHaveTextContent(HISTORY_COPY.errorTitle);
    expect(firstAlert).toHaveTextContent(HISTORY.lost);
    assertNoJargon(container);

    // Retry returns malformed payload -> rejected by zero-zod guard without leaking internals.
    fireEvent.click(within(firstAlert).getByRole("button", { name: HISTORY.tryAgain }));
    const secondAlert = await screen.findByRole("alert");
    expect(secondAlert).toHaveTextContent(HISTORY.lost);
    expect(secondAlert.textContent).not.toMatch(/payload|schema|zod|invalid/i);
    assertNoJargon(container);

    fireEvent.click(within(secondAlert).getByRole("button", { name: HISTORY.tryAgain }));
    await screen.findByText("Back again");
  });

  it("still loads from the backend when local auth is disabled and respects 401 responses", async () => {
    const fetchHistory = vi
      .fn()
      .mockResolvedValueOnce(historyFor("Local learner"))
      .mockResolvedValueOnce(new Response("{}", { status: 401 }));
    vi.stubGlobal("fetch", fetchHistory);

    const { rerender } = render(view(null, false, false));
    await screen.findByText("Local learner");

    rerender(view("signed_in_user", false, true));
    const signIn = await screen.findByRole("link", { name: HISTORY.signIn });
    expect(signIn).toHaveAttribute("href", "/login?returnTo=%2Fhistory");
    expect(screen.getByRole("alert")).toHaveTextContent(HISTORY.signedOut);
  });
});
