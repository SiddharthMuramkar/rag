import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { STILL_CONFUSED_LABEL } from "@/components/workspace/Composer";
import type { AdaptiveWidgetEvent, LessonProgress } from "@/lib/a2ui/schemas";
import { JOURNEY_HREF } from "@/lib/course/routes";
import { findLesson } from "@/lib/curriculum/curriculum";
import fixtures from "@/test/fixtures/course-api-responses.json";
import {
  AdaptiveWidgetBadge,
  DEFAULT_LOCK_REASON,
  LessonIntro,
  LessonLocked,
  SimplerVisualPending,
  StillConfusedButton,
} from "./LessonStage";

const found = findLesson("fin-05-equity-and-option-basics");
if (!found) throw new Error("the lesson is missing from the syllabus");
const { course, unit } = found;
const REASON = "Pass 'Bonds, Yields & Credit Spreads' (>= 75%) or enable Unlock All to start this lesson.";

function saved(overrides: Partial<LessonProgress>): LessonProgress {
  return {
    lesson_id: unit.id,
    status: "in_progress",
    active_step_id: unit.steps[0]?.id ?? null,
    steps: {},
    exam_unlocked: false,
    attempts: 0,
    best_score: 0,
    last_score: null,
    mastered: false,
    remediation_step_ids: [],
    remediation_summary: "",
    ...overrides,
  };
}

function intro(props: Partial<Parameters<typeof LessonIntro>[0]> = {}) {
  const onStart = vi.fn();
  render(
    <LessonIntro
      course={course}
      unit={unit}
      saved={null}
      detail={null}
      busy={false}
      onStart={onStart}
      onOpenQa={vi.fn()}
      {...props}
    />,
  );
  return { onStart, overview: within(screen.getByRole("region", { name: "Lesson overview" })) };
}

describe("LessonIntro", () => {
  it("waits, and says so, while a lesson not started is about to start by itself", () => {
    const { onStart, overview } = intro({ opening: true });
    const button = overview.getByRole("button", { name: "Opening your lesson…" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onStart).not.toHaveBeenCalled();
    expect(overview.queryByRole("button", { name: "Start Lesson" })).toBeNull();
  });

  it("offers a started lesson to resume and shows a mastered one's score, with one click to go on", () => {
    const { onStart, overview } = intro({ saved: saved({ status: "passed", mastered: true, best_score: 0.92 }) });
    expect(overview.getByText("Mastered 92%")).toBeInTheDocument();
    fireEvent.click(overview.getByRole("button", { name: "Resume Lesson" }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("still offers Start Lesson for a lesson that is neither opening nor started", () => {
    const { onStart, overview } = intro();
    fireEvent.click(overview.getByRole("button", { name: "Start Lesson" }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });
});

describe("LessonLocked", () => {
  it("names the lesson, gives the server's reason, and links back to the journey", () => {
    render(<LessonLocked course={course} unit={unit} reason={REASON} onUnlockAll={vi.fn(() => Promise.resolve())} />);
    const panel = screen.getByTestId("lesson-locked");
    expect(panel).toHaveAccessibleName("Lesson locked");
    expect(within(panel).getByRole("heading", { name: unit.title })).toBeInTheDocument();
    // The state is in words, not in a colour or an icon alone.
    expect(panel).toHaveTextContent("This lesson is locked");
    expect(within(panel).getByTestId("lesson-lock-reason")).toHaveTextContent(REASON);
    expect(JOURNEY_HREF).toBe("/learn");
    expect(within(panel).getByRole("link", { name: "Back to your course journey" })).toHaveAttribute("href", "/learn");
    expect(DEFAULT_LOCK_REASON).toMatch(/Unlock All/);
  });

  it("turns Unlock All on from its own button, which waits while the preference is saved", async () => {
    let saved: () => void = () => undefined;
    const onUnlockAll = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          saved = resolve;
        }),
    );
    render(<LessonLocked course={course} unit={unit} reason={REASON} onUnlockAll={onUnlockAll} />);
    const button = screen.getByTestId("locked-lesson-unlock-all");
    expect(button).toHaveAccessibleName("Unlock All lessons");
    expect(button).toHaveAccessibleDescription(/opens every lesson of all 7 courses/);
    // Its own control: the journey map's toggle keeps its own test id.
    expect(screen.queryByTestId("unlock-all-toggle")).toBeNull();

    fireEvent.click(button);
    expect(onUnlockAll).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent("Unlocking…");
    fireEvent.click(button);
    expect(onUnlockAll).toHaveBeenCalledTimes(1);

    saved();
    await waitFor(() => expect(button).toBeEnabled());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says so when Unlock All could not be saved, and can be tried again", async () => {
    const onUnlockAll = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(undefined);
    render(<LessonLocked course={course} unit={unit} reason={REASON} onUnlockAll={onUnlockAll} />);
    const button = screen.getByTestId("locked-lesson-unlock-all");

    fireEvent.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent("Unlock All could not be saved");
    expect(button).toBeEnabled();

    fireEvent.click(button);
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(onUnlockAll).toHaveBeenCalledTimes(2);
  });
});

describe("StillConfusedButton", () => {
  it("is a button with the spec's name that asks in one click, and is off while the tutor is busy", () => {
    const onClick = vi.fn();
    const { rerender } = render(<StillConfusedButton busy={false} onClick={onClick} />);
    const button = screen.getByTestId("still-confused-btn");
    expect(STILL_CONFUSED_LABEL).toBe("I don't understand — show a simpler visual");
    expect(button).toHaveAccessibleName(STILL_CONFUSED_LABEL);
    expect(button).toHaveAttribute("type", "button");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(<StillConfusedButton busy onClick={onClick} />);
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("AdaptiveWidgetBadge", () => {
  const adaptive = fixtures.adaptive_widget as AdaptiveWidgetEvent;

  it("says the visual was adapted and why, as a status a screen reader hears once", () => {
    render(<AdaptiveWidgetBadge adaptive={adaptive} />);
    const badge = screen.getByTestId("adaptive-widget-badge");
    expect(badge).toHaveAttribute("role", "status");
    expect(badge).toHaveTextContent("Adapted Visual Breakdown");
    expect(badge).toHaveTextContent(adaptive.reason);
    expect(badge).toHaveAttribute("data-simplification-angle", adaptive.simplification_angle);
  });
});

describe("SimplerVisualPending", () => {
  it("tells the learner the visual in front of them is about to change, without a second live region", () => {
    render(<SimplerVisualPending />);
    const note = screen.getByTestId("simpler-visual-pending");
    expect(note).toHaveTextContent("Preparing a simpler visual of this concept…");
    expect(note).not.toHaveAttribute("role");
    expect(note).not.toHaveAttribute("aria-live");
  });
});
