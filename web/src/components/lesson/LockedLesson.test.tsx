import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { COURSE_OUTLINE } from "@/generated/courseOutline";
import { LESSON_PAGE, LOCKED } from "@/copy/lesson";
import { assertNoJargon } from "@/test/assertNoJargon";
import { FIXTURE_PREVIOUS_TITLE, FIXTURE_SESSION_ID } from "./lessonFixtures";
import { LockedLesson } from "./LockedLesson";

describe("LockedLesson", () => {
  it("names the lesson to finish first and links straight to it", () => {
    const { container } = render(<LockedLesson sessionId={FIXTURE_SESSION_ID} />);
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent(`${LOCKED.opensAfter} ${FIXTURE_PREVIOUS_TITLE}`);
    const link = screen.getByRole("link", { name: LOCKED.goToPrevious });
    expect(link).toHaveAttribute("href", "/learn/session.1_01_financial_statements_overview");
    assertNoJargon(container);
  });

  it("falls back to a plain message and the lessons list for the very first lesson", () => {
    const firstId = COURSE_OUTLINE[0]!.lessons[0]!.id;
    const { container } = render(<LockedLesson sessionId={firstId} />);
    expect(screen.getByText(LOCKED.fallbackBody)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: LESSON_PAGE.backToLessons })).toHaveAttribute("href", "/learn");
    assertNoJargon(container);
  });

  it("never links to the home page or the old map", () => {
    const { container } = render(<LockedLesson sessionId={FIXTURE_SESSION_ID} />);
    const hrefs = Array.from(container.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    expect(hrefs).not.toContain("/");
    expect(hrefs).not.toContain("/map");
  });
});
