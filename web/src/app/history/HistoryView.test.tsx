import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DiversifiedAuthContext } from "@/components/auth/authContext";
import { fetchCourseHistory, type CourseHistory } from "@/lib/course/api";
import { HistoryView } from "./HistoryView";

vi.mock("@/lib/course/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/course/api")>(),
  fetchCourseHistory: vi.fn(),
}));

const empty: CourseHistory = { lessons: [], attempts: [], next_offset: null };
const history: CourseHistory = {
  lessons: [{
    lesson_id: "lesson-1",
    title: "Financial statements",
    started: true,
    finished: true,
    mastered: true,
    attempts: 1,
    best_score: 1,
    last_score: 1,
  }],
  attempts: [{
    lesson_id: "lesson-1",
    title: "Financial statements",
    assessment_id: "test-1",
    submitted_at: "2026-12-12T06:00:00Z",
    score: 4,
    max_score: 4,
    passed: true,
  }],
  next_offset: 20,
};

function signedIn(id: string) {
  return (
    <DiversifiedAuthContext.Provider value={{
      enabled: true,
      loading: false,
      user: { id, email: `${id}@example.com`, firstName: null, lastName: null },
    }}>
      <HistoryView />
    </DiversifiedAuthContext.Provider>
  );
}

it("loads, retries, paginates and clears the previous learner's history when the account changes", async () => {
  const fetchHistory = vi.mocked(fetchCourseHistory);
  fetchHistory.mockRejectedValueOnce(new Error("Request failed"));
  fetchHistory.mockResolvedValueOnce(history);
  fetchHistory.mockResolvedValue(empty);
  const { rerender } = render(signedIn("user_a"));

  expect(screen.getByRole("status")).toHaveTextContent("Loading history");
  expect(await screen.findByRole("alert")).toHaveTextContent("History could not be loaded.");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("4 / 4")).toBeVisible();
  expect(screen.getByText("Mastered")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Older attempts" }));
  expect(await screen.findByText("There are no results on this page.")).toBeVisible();
  expect(fetchHistory).toHaveBeenLastCalledWith("user_a", 20, expect.any(AbortSignal));
  fetchHistory.mockResolvedValueOnce(history);
  fireEvent.click(screen.getByRole("button", { name: "Newer attempts" }));
  expect(await screen.findByText("Passed")).toBeVisible();

  rerender(signedIn("user_b"));
  expect(screen.queryByText("Financial statements")).not.toBeInTheDocument();
  expect(await screen.findByText("Your results will appear here after you submit a test.")).toBeVisible();
  expect(fetchHistory).toHaveBeenLastCalledWith("user_b", 0, expect.any(AbortSignal));
});
