import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { STILL_CONFUSED_LABEL } from "@/components/workspace/Composer";
import type { AdaptiveWidgetEvent, CourseAnswerEvent, LessonProgress } from "@/lib/a2ui/schemas";
import { JOURNEY_HREF } from "@/lib/course/routes";
import type { CourseTurn } from "@/lib/course/types";
import { COURSE_MODULES, findLesson } from "@/lib/curriculum/curriculum";
import fixtures from "@/test/fixtures/course-api-responses.json";
import {
  AdaptiveWidgetBadge,
  COMMON_FOLLOW_UP_CHIPS,
  COURSE_FOLLOW_UP_CHIP,
  CourseTurnFooter,
  DEFAULT_FOLLOW_UP_CHIP,
  DEFAULT_LOCK_REASON,
  followUpChipsFor,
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
    warmup_completed: false,
    seen_question_ids: [],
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
      busy={false}
      onStart={onStart}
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

  it("renders conversational CTA copy with data-cta when cta and onCta are provided", () => {
    const onCta = vi.fn();
    const cta = { kind: "resume" as const, label: "Resume Lesson →" as const };
    const { overview } = intro({ saved: saved({}), cta, onCta });
    const button = overview.getByRole("button", { name: "Resume lesson" });
    expect(button).toHaveAttribute("data-cta", "resume");
    fireEvent.click(button);
    expect(onCta).toHaveBeenCalledWith(cta);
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
    expect(within(panel).getByRole("link", { name: "Back to your lessons" })).toHaveAttribute("href", "/learn");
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
    expect(button).toHaveAccessibleName("Unlock all lessons");
    expect(button).toHaveAccessibleDescription(/Unlocking opens every lesson across all 7 courses/i);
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
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Couldn't update your lesson preference right now/i,
    );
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
    expect(button).toHaveTextContent("I don't understand");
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
    expect(badge).toHaveTextContent("Simpler view");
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

describe("follow-up chips", () => {
  const VALUATION_CHIP = "Why does this matter for valuation?";

  /** A tutor turn that was answered: the footer shows under it. */
  function answeredTurn(): CourseTurn {
    const answer = {
      ...(fixtures.answer as unknown as CourseAnswerEvent),
      refusal: false,
      key_takeaway: "Value is the present value of expected cash flows.",
      next_action_hint: "Try the widget.",
    };
    return {
      id: "turn-1",
      question: "Step 1",
      status: "done",
      phase: null,
      answer,
      sources: null,
      error: null,
      processor: null as unknown as CourseTurn["processor"],
      surfaceIds: [],
      kind: "start_step",
      stepId: unit.steps[0]?.id ?? "",
      focusStepId: unit.steps[0]?.id ?? "",
      lessonState: null,
      courseAnswer: answer,
      streamingText: "",
      adaptiveWidget: null,
      focusConcept: null,
    };
  }

  function chipsOf(courseSlug: string | null | undefined, onAsk = vi.fn()) {
    const { unmount } = render(
      <CourseTurnFooter turn={answeredTurn()} latest busy={false} courseSlug={courseSlug} onAsk={onAsk} />,
    );
    const buttons = within(screen.getByRole("group", { name: "Follow-up questions" })).getAllByRole("button");
    return { buttons, labels: buttons.map((button) => button.textContent), unmount };
  }

  it("has a question of its own for each of the seven courses of the syllabus", () => {
    expect(COURSE_MODULES).toHaveLength(7);
    expect(Object.keys(COURSE_FOLLOW_UP_CHIP).sort()).toEqual(COURSE_MODULES.map((item) => item.slug).sort());
    const questions = Object.values(COURSE_FOLLOW_UP_CHIP);
    expect(new Set(questions).size).toBe(7);
    // Short enough to wrap cleanly in a 390px pane.
    for (const question of [...questions, DEFAULT_FOLLOW_UP_CHIP]) expect(question.length).toBeLessThanOrEqual(70);
  });

  it.each([
    "accounting",
    "statistics",
    "foundations-of-finance",
    "corporate-finance",
    "valuation",
    "investment-philosophies",
    "corporate-life-cycle",
  ])("offers the %s course its own question after the common numeric chip", (slug) => {
    const onAsk = vi.fn();
    const { buttons, labels } = chipsOf(slug, onAsk);
    expect(labels).toEqual([...COMMON_FOLLOW_UP_CHIPS, COURSE_FOLLOW_UP_CHIP[slug]]);
    // Only the Valuation course asks about valuation.
    expect(labels.includes(VALUATION_CHIP)).toBe(slug === "valuation");
    fireEvent.click(buttons[buttons.length - 1] as HTMLElement);
    expect(onAsk).toHaveBeenCalledWith(COURSE_FOLLOW_UP_CHIP[slug]);
  });

  it.each([null, undefined, "", "no-such-course", "toString"])(
    "falls back to a neutral question for a course it does not know (%s)",
    (slug) => {
      expect(followUpChipsFor(slug)).toEqual([...COMMON_FOLLOW_UP_CHIPS, DEFAULT_FOLLOW_UP_CHIP]);
      expect(chipsOf(slug).labels).toEqual([...COMMON_FOLLOW_UP_CHIPS, DEFAULT_FOLLOW_UP_CHIP]);
    },
  );

  it("turns the chips off while the tutor is busy, and shows them only under the latest turn", () => {
    const { rerender } = render(<CourseTurnFooter turn={answeredTurn()} latest busy courseSlug="accounting" onAsk={vi.fn()} />);
    for (const button of screen.getAllByRole("button")) expect(button).toBeDisabled();
    rerender(<CourseTurnFooter turn={answeredTurn()} latest={false} busy={false} courseSlug="accounting" onAsk={vi.fn()} />);
    expect(screen.queryByRole("group", { name: "Follow-up questions" })).toBeNull();
  });

  it("renders the conversational primary [data-cta] button and Simpler visual pill on the latest turn only", () => {
    const onCta = vi.fn();
    const onStillConfused = vi.fn();
    const cta = { kind: "next" as const, label: "Next Concept →" as const };
    const { rerender } = render(
      <CourseTurnFooter
        turn={answeredTurn()}
        latest
        busy={false}
        courseSlug={course.slug}
        onAsk={vi.fn()}
        unit={unit}
        activeStepId={unit.steps[0]?.id ?? null}
        cta={cta}
        onCta={onCta}
        canBeConfused
        onStillConfused={onStillConfused}
      />,
    );

    const ctaBtn = screen.getByRole("button", {
      name: `Continue to: ${unit.steps[1]?.title}`,
    });
    expect(ctaBtn).toHaveAttribute("data-cta", "next");
    expect(ctaBtn.className).toContain("lg-btn-primary");
    fireEvent.click(ctaBtn);
    expect(onCta).toHaveBeenCalledWith(cta);

    const confusedBtn = screen.getByTestId("still-confused-btn");
    expect(confusedBtn).toHaveTextContent("I don't understand");
    expect(confusedBtn).toHaveAccessibleName(STILL_CONFUSED_LABEL);
    fireEvent.click(confusedBtn);
    expect(onStillConfused).toHaveBeenCalledTimes(1);

    rerender(
      <CourseTurnFooter
        turn={answeredTurn()}
        latest={false}
        busy={false}
        courseSlug={course.slug}
        onAsk={vi.fn()}
        unit={unit}
        activeStepId={unit.steps[0]?.id ?? null}
        cta={cta}
        onCta={onCta}
        canBeConfused
        onStillConfused={onStillConfused}
      />,
    );
    expect(document.querySelector("[data-cta]")).toBeNull();
    expect(screen.queryByTestId("still-confused-btn")).toBeNull();
  });
});
