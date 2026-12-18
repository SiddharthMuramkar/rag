import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { assertNoJargon } from "@/test/assertNoJargon";
import { LessonRow } from "./LessonRow";
import { buildCurriculum, SAMPLE_TRACKS, withProgress, type LessonSpec } from "./lessonsFixtures";
import { buildLessonsModel, type LessonItem } from "./lessonsModel";

function itemFor(id: string, progress: Record<string, Partial<LessonSpec>> = {}): LessonItem {
  const model = buildLessonsModel(buildCurriculum(withProgress(SAMPLE_TRACKS, progress)));
  const item = model.classes
    .flatMap((c) => c.groups.flatMap((g) => g.lessons))
    .find((l) => l.lesson.session.session_id === id);
  if (!item) throw new Error(`no lesson ${id}`);
  return item;
}

function renderRow(item: LessonItem) {
  return render(
    <ul>
      <LessonRow item={item} />
    </ul>,
  );
}

describe("LessonRow", () => {
  it("shows a finished lesson as a link marked Done", () => {
    const { container } = renderRow(
      itemFor("session.1_00_preview", { "session.1_00_preview": { completed: true } }),
    );
    const row = screen.getByTestId("lesson-row");
    expect(row).toHaveAttribute("data-status", "done");
    expect(within(row).getByText("Done")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Preview: Introduction to sessions" })).toHaveAttribute(
      "href",
      "/learn/session.1_00_preview",
    );
    assertNoJargon(container);
  });

  it("shows the next lesson as Up next and says when it ends with a short test", () => {
    const { container } = renderRow(
      itemFor("session.1_01_overview", { "session.1_00_preview": { completed: true } }),
    );
    expect(screen.getByTestId("lesson-row")).toHaveAttribute("data-status", "next");
    expect(screen.getByText("Up next")).toBeInTheDocument();
    expect(screen.getByText("Ends with a short test")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "1. Financial Statements: An Overview" })).toBeInTheDocument();
    assertNoJargon(container);
  });

  it("keeps a locked lesson out of reach and names the lesson to finish first", () => {
    const { container } = renderRow(itemFor("session.2_01_data"));
    const row = screen.getByTestId("lesson-row");
    expect(row).toHaveAttribute("data-status", "locked");
    expect(screen.getByText("Locked")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
    expect(row).toHaveTextContent("Opens after you finish 1. Financial Statements: An Overview");
    expect(row).not.toHaveTextContent(/post-class|session\.|track\./);
    assertNoJargon(container);
  });

  it("falls back to a plain line when a locked lesson has nothing before it", () => {
    const base = itemFor("session.2_01_data");
    const { container } = renderRow({ ...base, previousTitle: null });
    expect(screen.getByText("This lesson isn't open yet.")).toBeInTheDocument();
    assertNoJargon(container);
  });

  it("offers to finish a short test that was left open", () => {
    const { container } = renderRow(
      itemFor("session.1_01_overview", {
        "session.1_00_preview": { completed: true },
        "session.1_01_overview": { started: true, testId: "attempt 7" },
      }),
    );
    expect(screen.getByRole("link", { name: "Finish your short test" })).toHaveAttribute(
      "href",
      "/test/attempt%207",
    );
    assertNoJargon(container);
  });

  it("wraps the lesson title in course content", () => {
    renderRow(itemFor("session.1_00_preview"));
    const title = screen.getByText("Preview: Introduction to sessions");
    expect(title.closest("[data-course-content]")).not.toBeNull();
  });
});
