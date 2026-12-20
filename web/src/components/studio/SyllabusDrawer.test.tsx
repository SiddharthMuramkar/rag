import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dispatchPreferencesChanged } from "@/components/chrome/preferencesEvent";
import {
  BASE_STATE,
  BEATS,
  FIXTURE_SESSION_ID,
  makeV2LadderState,
  withState,
} from "@/components/lesson/lessonFixtures";
import { buildCurriculum, SAMPLE_TRACKS, withProgress } from "@/components/lessons/lessonsFixtures";
import { assertNoJargon } from "@/test/assertNoJargon";
import { SyllabusDrawer } from "./SyllabusDrawer";

function stubCurriculumFetch(unlockAll = false) {
  let current = buildCurriculum(
    withProgress(SAMPLE_TRACKS, {
      "session.1_00_preview": { completed: true },
    }),
    { unlockAll },
  );
  const fetchMock = vi.fn((...args: Parameters<typeof fetch>) => {
    void args;
    return Promise.resolve(
      new Response(JSON.stringify(current), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
  });
  vi.stubGlobal("fetch", fetchMock);
  return {
    fetchMock,
    setUnlockAll(next: boolean) {
      current = buildCurriculum(
        withProgress(SAMPLE_TRACKS, {
          "session.1_00_preview": { completed: true },
        }),
        { unlockAll: next },
      );
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SyllabusDrawer", () => {
  it("fetches /api/curriculum lazily only when opened and refreshes on preference changes", async () => {
    const api = stubCurriculumFetch(false);
    const onClose = vi.fn();

    const { rerender } = render(
      <SyllabusDrawer
        open={false}
        activeSessionId={FIXTURE_SESSION_ID}
        activeTrackId="track.1_accounting"
        onClose={onClose}
      />,
    );

    expect(screen.queryByRole("dialog", { name: "Course syllabus" })).not.toBeInTheDocument();
    expect(api.fetchMock).not.toHaveBeenCalled();

    rerender(
      <SyllabusDrawer
        open={true}
        activeSessionId={FIXTURE_SESSION_ID}
        activeTrackId="track.1_accounting"
        onClose={onClose}
      />,
    );

    expect(screen.getByRole("dialog", { name: "Course syllabus" })).toBeInTheDocument();
    await waitFor(() => {
      expect(api.fetchMock).toHaveBeenCalledTimes(1);
    });
    expect(String(api.fetchMock.mock.calls[0]?.[0])).toContain("/api/bff/api/curriculum");

    // Global preference changes trigger a live refresh while open
    api.setUnlockAll(true);
    act(() => {
      dispatchPreferencesChanged({ unlock_all: true });
    });

    await waitFor(() => {
      expect(api.fetchMock).toHaveBeenCalledTimes(2);
    });
  });

  it("switches between 'This course' and 'All 7 courses' tabs and drills into another course", async () => {
    stubCurriculumFetch(false);

    const { container } = render(
      <SyllabusDrawer
        open={true}
        activeSessionId={FIXTURE_SESSION_ID}
        activeTrackId="track.1_accounting"
        activeLessonState={BASE_STATE}
        onClose={vi.fn()}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "Course syllabus" });
    await waitFor(() => {
      expect(within(dialog).getByText(/1 \/ 6 lessons/i)).toBeInTheDocument();
    });

    // Starts on "This course" showing Accounting
    expect(within(dialog).getByRole("heading", { level: 3, name: "Accounting" })).toBeInTheDocument();
    assertNoJargon(container);

    // Switch to "All 7 courses"
    fireEvent.click(within(dialog).getByRole("button", { name: "All 7 courses" }));
    expect(within(dialog).getByText("Foundations")).toBeInTheDocument();
    expect(within(dialog).getAllByText("Corporate Finance").length).toBeGreaterThanOrEqual(2);
    expect(within(dialog).getByText("Valuation & Investing")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Valuation/i })).toBeInTheDocument();
    assertNoJargon(container);

    // Clicking a course switches back to "This course" showing that course
    fireEvent.click(within(dialog).getByRole("button", { name: /Valuation/i }));
    expect(within(dialog).getByRole("heading", { level: 3, name: "Valuation" })).toBeInTheDocument();
    assertNoJargon(container);

    // Clicking "This course" keeps the current course view cleanly
    fireEvent.click(within(dialog).getByRole("button", { name: "This course" }));
    expect(within(dialog).getByRole("heading", { level: 3, name: "Valuation" })).toBeInTheDocument();
  });

  it("renders inline active lesson steps, selects visited/done steps, disables future steps, and triggers Short test", async () => {
    stubCurriculumFetch(false);
    const onSelectStep = vi.fn();
    const onStartTest = vi.fn();
    const onClose = vi.fn();

    const activeState = withState({
      progress: {
        ...BASE_STATE.progress,
        current_beat_id: BEATS[1].beat_id,
        completed_beat_ids: [BEATS[0].beat_id],
      },
      has_test: true,
      ready_for_assessment: true,
    });

    const { container } = render(
      <SyllabusDrawer
        open={true}
        activeSessionId={FIXTURE_SESSION_ID}
        activeTrackId="track.1_accounting"
        activeLessonState={activeState}
        visitedBeatIds={[BEATS[0].beat_id, BEATS[1].beat_id]}
        onSelectStep={onSelectStep}
        onStartTest={onStartTest}
        onClose={onClose}
      />,
    );

    const stepList = screen.getByRole("list", { name: "Active lesson steps" });
    await waitFor(() => {
      expect(screen.getByText(/1 \/ 6 lessons/i)).toBeInTheDocument();
    });
    const doneStep = within(stepList).getByRole("button", { name: new RegExp(BEATS[0].title) });
    const currentStep = within(stepList).getByRole("button", { name: new RegExp(BEATS[1].title) });
    const futureStep = within(stepList).getByRole("button", { name: new RegExp(BEATS[2].title) });

    expect(doneStep).toHaveAttribute("data-step-status", "done");
    expect(doneStep).not.toBeDisabled();
    expect(currentStep).toHaveAttribute("data-step-status", "current");
    expect(currentStep).toHaveAttribute("aria-current", "step");
    expect(futureStep).toHaveAttribute("data-step-status", "future");
    expect(futureStep).toBeDisabled();

    // Selecting a done step jumps and closes drawer
    fireEvent.click(doneStep);
    expect(onSelectStep).toHaveBeenCalledWith(BEATS[0].beat_id);
    expect(onClose).toHaveBeenCalledTimes(1);

    // "Short test" button triggers onStartTest and closes drawer
    const shortTestBtn = within(stepList).getByRole("button", { name: /Short test/i });
    fireEvent.click(shortTestBtn);
    expect(onStartTest).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(2);

    assertNoJargon(container);
  });

  it("closes on Escape key and restores focus to the breadcrumb trigger", async () => {
    stubCurriculumFetch(false);
    const onClose = vi.fn();

    render(
      <>
        <button id="lesson-breadcrumb-trigger" type="button">
          Open syllabus
        </button>
        <SyllabusDrawer
          open={true}
          activeSessionId={FIXTURE_SESSION_ID}
          activeTrackId="track.1_accounting"
          onClose={onClose}
        />
      </>,
    );

    expect(screen.getByRole("button", { name: "Close syllabus" })).toHaveFocus();
    await waitFor(() => {
      expect(screen.getByText(/1 \/ 6 lessons/i)).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: "Escape" });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.getElementById("lesson-breadcrumb-trigger")).toHaveFocus();
  });

  it("renders v2_ladder rungs inside Active lesson steps and jumps freely via onSelectRung", async () => {
    stubCurriculumFetch(false);
    const onSelectRung = vi.fn();
    const onStartTest = vi.fn();
    const onClose = vi.fn();

    const baseV2 = makeV2LadderState();
    const v2State = {
      ...baseV2,
      has_test: true,
      progress: {
        ...baseV2.progress,
        active_rung: 2 as const,
      },
    };

    const { container } = render(
      <SyllabusDrawer
        open={true}
        activeSessionId={FIXTURE_SESSION_ID}
        activeTrackId="track.1_accounting"
        activeLessonState={v2State}
        onSelectRung={onSelectRung}
        onStartTest={onStartTest}
        onClose={onClose}
      />,
    );

    const stepList = screen.getByRole("list", { name: "Active lesson steps" });
    await waitFor(() => {
      expect(screen.getByText(/1 \/ 6 lessons/i)).toBeInTheDocument();
    });

    const rungs = v2State.lesson.rungs;
    const rung1 = within(stepList).getByRole("button", { name: new RegExp(rungs[0].title) });
    const rung2 = within(stepList).getByRole("button", { name: new RegExp(rungs[1].title) });
    const rung3 = within(stepList).getByRole("button", { name: new RegExp(rungs[2].title) });

    expect(rung1).toHaveAttribute("data-step-status", "done");
    expect(rung1).not.toBeDisabled();
    expect(rung2).toHaveAttribute("data-step-status", "current");
    expect(rung2).toHaveAttribute("aria-current", "step");
    expect(rung3).toHaveAttribute("data-step-status", "available");
    expect(rung3).not.toBeDisabled();

    fireEvent.click(rung3);
    expect(onSelectRung).toHaveBeenCalledWith(3);
    expect(onClose).toHaveBeenCalledTimes(1);

    const shortTestBtn = within(stepList).getByRole("button", { name: /Short test/i });
    fireEvent.click(shortTestBtn);
    expect(onStartTest).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(2);

    assertNoJargon(container);
  });
});
