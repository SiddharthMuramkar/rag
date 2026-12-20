import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { LessonState } from "@/generated/api";
import { LESSON_PAGE, NEXT_LESSON_PREFIX, READINESS } from "@/copy/lesson";
import { assertNoJargon } from "@/test/assertNoJargon";
import {
  BASE_STATE,
  BEATS,
  FIXTURE_NEXT_ID,
  FIXTURE_NEXT_TITLE,
  makeV2LadderState,
  withState,
} from "./lessonFixtures";
import { ReadinessCard, shouldShowReadiness } from "./ReadinessCard";

function renderCard(state: LessonState, flags: Partial<{ busy: boolean; completing: boolean; startingTest: boolean }> = {}) {
  const onStartTest = vi.fn();
  const onComplete = vi.fn();
  const utils = render(
    <ReadinessCard
      state={state}
      busy={flags.busy ?? false}
      completing={flags.completing ?? false}
      startingTest={flags.startingTest ?? false}
      onStartTest={onStartTest}
      onComplete={onComplete}
    />,
  );
  return { ...utils, onStartTest, onComplete };
}

describe("shouldShowReadiness", () => {
  it("stays hidden mid-lesson and appears on the last step, when ready or finished", () => {
    expect(shouldShowReadiness(BASE_STATE)).toBe(false);
    const lastStep = { ...BASE_STATE.progress, current_beat_id: BEATS[BEATS.length - 1]!.beat_id };
    expect(shouldShowReadiness(withState({ progress: lastStep }))).toBe(true);
    expect(shouldShowReadiness(withState({ ready_for_assessment: true }))).toBe(true);
    expect(shouldShowReadiness(withState({ session_completed: true }))).toBe(true);
  });

  it("stays hidden on v2_ladder rungs 1-2 even when beats=[] and appears on the final rung", () => {
    const baseV2 = makeV2LadderState();
    expect(shouldShowReadiness(makeV2LadderState({ progress: { ...baseV2.progress, active_rung: 1 } }))).toBe(false);
    expect(shouldShowReadiness(makeV2LadderState({ progress: { ...baseV2.progress, active_rung: 2 } }))).toBe(false);
    expect(shouldShowReadiness(makeV2LadderState({ progress: { ...baseV2.progress, active_rung: 3 } }))).toBe(true);
  });
});

describe("ReadinessCard", () => {
  it("offers the short test when the learner is ready", () => {
    const { container, onStartTest } = renderCard(withState({ ready_for_assessment: true }));
    expect(screen.getByRole("heading", { name: READINESS.readyTitle })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: READINESS.takeTest }));
    expect(onStartTest).toHaveBeenCalledTimes(1);
    expect(container.textContent).not.toMatch(/beats remaining/i);
    assertNoJargon(container);
  });

  it("disables the test button while it opens", () => {
    renderCard(withState({ ready_for_assessment: true }), { startingTest: true });
    expect(screen.getByRole("button", { name: READINESS.openingTest })).toBeDisabled();
  });

  it("offers Finish lesson for a lesson without a test", () => {
    const { container, onComplete } = renderCard(withState({ has_test: false }));
    fireEvent.click(screen.getByRole("button", { name: READINESS.finishLesson }));
    expect(onComplete).toHaveBeenCalledTimes(1);
    assertNoJargon(container);
  });

  it("links to the next lesson by name once finished", () => {
    const { container } = renderCard(withState({ session_completed: true }));
    const link = screen.getByRole("link", { name: `${NEXT_LESSON_PREFIX} ${FIXTURE_NEXT_TITLE}` });
    expect(link).toHaveAttribute("href", `/learn/${FIXTURE_NEXT_ID}`);
    expect(link.querySelector("[data-course-content]")).toHaveTextContent(FIXTURE_NEXT_TITLE);
    assertNoJargon(container);
  });

  it("goes back to the lessons list after the last lesson", () => {
    renderCard(withState({ session_completed: true, next_session_id: null, next_session_title: null }));
    expect(screen.getByRole("link", { name: LESSON_PAGE.backToLessons })).toHaveAttribute("href", "/learn");
  });
});
