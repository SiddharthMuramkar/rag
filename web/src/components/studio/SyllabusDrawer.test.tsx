import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dispatchPreferencesChanged } from "@/components/chrome/preferencesEvent";
import { lessonHref } from "@/lib/links";
import { assertNoJargon } from "@/test/assertNoJargon";
import { fakeBackend, firstLessons, lessonAt } from "@/test/learner";
import {
  computeStepStatus,
  SyllabusDrawer,
  syllabusStepTitle,
  type SyllabusStep,
} from "./SyllabusDrawer";

const ACTIVE_LESSON = lessonAt(1);
const FIRST_LESSON = lessonAt(0);
const THIRD_LESSON = lessonAt(2);

const SAMPLE_STEPS: SyllabusStep[] = [
  { place: 1, label: "Go to step 1: Where revenue comes from", done: true },
  { place: 2, title: "How operating expenses shape profit", done: false },
  { place: 3, title: "Reading cash versus accrual earnings", done: false },
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SyllabusDrawer helpers", () => {
  it("computes 3-step statuses directly without external popover helpers", () => {
    expect(computeStepStatus({ place: 1, done: true }, 2, 2, false)).toBe("done");
    expect(computeStepStatus({ place: 2, done: false }, 2, 2, false)).toBe("current");
    expect(computeStepStatus({ place: 3, done: false }, 2, 2, false)).toBe("available");
    expect(computeStepStatus({ place: 3, done: false, disabled: true }, 2, 2, false)).toBe(
      "future",
    );
    expect(computeStepStatus({ place: 1, done: false }, 3, 3, false)).toBe("done");
    expect(computeStepStatus({ place: 3, done: false }, 4, 3, false)).toBe("done");
    expect(computeStepStatus({ place: 3, done: false }, 1, 1, true)).toBe("done");
  });

  it("extracts clean learner-facing step titles", () => {
    expect(syllabusStepTitle({ place: 1, title: "Cash flow basics" })).toBe("Cash flow basics");
    expect(
      syllabusStepTitle({ place: 2, label: "Go to step 2: Margin drivers" }),
    ).toBe("Margin drivers");
    expect(syllabusStepTitle({ place: 3 })).toBe("Step 3");
  });
});

describe("SyllabusDrawer", () => {
  it("fetches /api/curriculum lazily only when opened and refreshes on preference changes", async () => {
    const backend = fakeBackend({
      finished: [FIRST_LESSON],
      begun: { [ACTIVE_LESSON]: 2 },
      openAll: false,
    });
    const onClose = vi.fn();

    const { rerender } = render(
      <SyllabusDrawer
        open={false}
        activeSessionId={ACTIVE_LESSON}
        activeTrackId="track.1_accounting"
        onClose={onClose}
      />,
    );

    expect(screen.queryByRole("dialog", { name: "Course syllabus" })).not.toBeInTheDocument();
    expect(backend.calls).toHaveLength(0);

    rerender(
      <SyllabusDrawer
        open={true}
        activeSessionId={ACTIVE_LESSON}
        activeTrackId="track.1_accounting"
        onClose={onClose}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "Course syllabus" });
    await waitFor(() => {
      expect(within(dialog).getByText("1 / 163 lessons")).toBeInTheDocument();
    });
    expect(backend.calls).toEqual(["GET /api/curriculum"]);

    // Third lesson is locked before unlock_all is turned on.
    expect(within(dialog).getAllByText("Locked").length).toBeGreaterThan(0);

    // Global preference changes trigger a live refresh and unlock lessons immediately.
    backend.learner = { ...backend.learner, openAll: true };
    act(() => {
      dispatchPreferencesChanged({ unlock_all: true });
    });

    await waitFor(() => {
      expect(backend.calls).toEqual(["GET /api/curriculum", "GET /api/curriculum"]);
    });
    await waitFor(() => {
      expect(within(dialog).queryByText("Locked")).not.toBeInTheDocument();
    });
  });

  it("shows all 7 courses grouped cleanly and drills into any course's lesson list with links", async () => {
    fakeBackend({
      finished: firstLessons(2),
      begun: { [THIRD_LESSON]: 2 },
      openAll: true,
    });

    const { container } = render(
      <SyllabusDrawer
        open={true}
        currentSessionId={FIRST_LESSON}
        onClose={vi.fn()}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "Course syllabus" });
    await waitFor(() => {
      expect(within(dialog).getByText("2 / 163 lessons")).toBeInTheDocument();
    });

    // Starts on "This course" showing Accounting, highlighting currentSessionId, completion checks, and step resume hint.
    expect(within(dialog).getByRole("heading", { level: 3, name: "Accounting" })).toBeInTheDocument();
    const activeLink = dialog.querySelector<HTMLAnchorElement>('[data-active-lesson="true"]');
    expect(activeLink).not.toBeNull();
    expect(activeLink?.getAttribute("href")).toBe(lessonHref(FIRST_LESSON));
    expect(within(dialog).getByText("Done")).toBeInTheDocument();
    expect(within(dialog).getByText("Resume · Step 2 of 3")).toBeInTheDocument();
    expect(
      dialog.querySelector(`a[href="${lessonHref(THIRD_LESSON)}"]`),
    ).not.toBeNull();
    assertNoJargon(container);

    // Switch to "All 7 courses"
    fireEvent.click(within(dialog).getByRole("button", { name: "All 7 courses" }));
    expect(within(dialog).getByText("Foundations")).toBeInTheDocument();
    expect(within(dialog).getAllByText("Corporate Finance").length).toBeGreaterThanOrEqual(2);
    expect(within(dialog).getByText("Valuation & Investing")).toBeInTheDocument();

    for (const [code, courseName] of [
      ["01", "Accounting"],
      ["02", "Statistics"],
      ["03", "Foundations of Finance"],
      ["04", "Corporate Finance"],
      ["05", "Valuation"],
      ["06", "Investment Philosophies"],
      ["07", "Corporate Life Cycle"],
    ]) {
      expect(
        within(dialog).getByRole("button", { name: new RegExp(`${code}.*${courseName}`) }),
      ).toBeInTheDocument();
    }
    assertNoJargon(container);

    // Drill into Valuation to inspect its lessons and links
    fireEvent.click(within(dialog).getByRole("button", { name: /05.*Valuation/i }));
    expect(within(dialog).getByRole("heading", { level: 3, name: "Valuation" })).toBeInTheDocument();
    const valuationLinks = within(dialog).getAllByRole("link");
    expect(valuationLinks.length).toBeGreaterThan(0);
    for (const link of valuationLinks) {
      const href = link.getAttribute("href") ?? "";
      expect(href.startsWith("/learn/")).toBe(true);
      expect(href).not.toContain("/map");
      expect(href).not.toMatch(/^\/dev(\/|$)/);
    }
    expect(dialog.textContent).not.toMatch(/\bStudio\b/);
    assertNoJargon(container);
  });

  it("renders inline active 3-step controls, respects disabled future steps, and triggers Short test", async () => {
    fakeBackend({
      finished: [FIRST_LESSON],
      begun: { [ACTIVE_LESSON]: 2 },
    });
    const onSelectStep = vi.fn();
    const onStartTest = vi.fn();
    const onClose = vi.fn();

    const stepsWithFuture: SyllabusStep[] = [
      SAMPLE_STEPS[0],
      SAMPLE_STEPS[1],
      { ...SAMPLE_STEPS[2], disabled: true },
    ];

    const { container, rerender } = render(
      <SyllabusDrawer
        open={true}
        activeSessionId={ACTIVE_LESSON}
        activeTrackId="track.1_accounting"
        activeSteps={stepsWithFuture}
        currentPlace={2}
        furthestStep={2}
        onSelectStep={onSelectStep}
        onStartTest={onStartTest}
        onClose={onClose}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "Course syllabus" });
    await waitFor(() => {
      expect(within(dialog).getByRole("list", { name: "Active lesson steps" })).toBeInTheDocument();
    });

    const stepList = within(dialog).getByRole("list", { name: "Active lesson steps" });
    const step1 = within(stepList).getByRole("button", { name: /Where revenue comes from/ });
    const step2 = within(stepList).getByRole("button", {
      name: /How operating expenses shape profit/,
    });
    const step3 = within(stepList).getByRole("button", {
      name: /Reading cash versus accrual earnings/,
    });

    expect(step1).toHaveAttribute("data-step-status", "done");
    expect(step1).not.toBeDisabled();
    expect(step2).toHaveAttribute("data-step-status", "current");
    expect(step2).toHaveAttribute("aria-current", "step");
    expect(step3).toHaveAttribute("data-step-status", "future");
    expect(step3).toBeDisabled();

    // Jumping to a completed step triggers onSelectStep and closes the drawer
    fireEvent.click(step1);
    expect(onSelectStep).toHaveBeenCalledWith(1);
    expect(onClose).toHaveBeenCalledTimes(1);

    // Clicking Short test triggers onStartTest and closes the drawer
    const shortTestBtn = within(stepList).getByRole("button", { name: /Short test/i });
    fireEvent.click(shortTestBtn);
    expect(onStartTest).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(2);

    // All step controls work freely when step 3 is available (not disabled)
    rerender(
      <SyllabusDrawer
        open={true}
        activeSessionId={ACTIVE_LESSON}
        activeTrackId="track.1_accounting"
        activeSteps={SAMPLE_STEPS}
        currentPlace={2}
        furthestStep={2}
        onSelectStep={onSelectStep}
        onStartTest={onStartTest}
        onClose={onClose}
      />,
    );

    const openStep3 = within(stepList).getByRole("button", {
      name: /Reading cash versus accrual earnings/,
    });
    expect(openStep3).toHaveAttribute("data-step-status", "available");
    expect(openStep3).not.toBeDisabled();
    fireEvent.click(openStep3);
    expect(onSelectStep).toHaveBeenCalledWith(3);

    // Busy state disables step navigation and short test
    rerender(
      <SyllabusDrawer
        open={true}
        activeSessionId={ACTIVE_LESSON}
        activeTrackId="track.1_accounting"
        activeSteps={SAMPLE_STEPS}
        currentPlace={2}
        furthestStep={2}
        busy={true}
        onSelectStep={onSelectStep}
        onStartTest={onStartTest}
        onClose={onClose}
      />,
    );
    expect(openStep3).toBeDisabled();
    expect(within(stepList).getByRole("button", { name: /Short test/i })).toBeDisabled();

    assertNoJargon(container);
  });

  it("manages focus, wraps Tab inside the drawer, and closes on Escape or backdrop click", async () => {
    fakeBackend({ finished: [FIRST_LESSON] });
    const onClose = vi.fn();
    const triggerRef = createRef<HTMLButtonElement>();

    render(
      <>
        <button id="lesson-breadcrumb-trigger" ref={triggerRef} type="button">
          Open syllabus
        </button>
        <SyllabusDrawer
          open={true}
          activeSessionId={FIRST_LESSON}
          returnFocusTo={triggerRef}
          onClose={onClose}
        />
      </>,
    );

    const closeBtn = screen.getByRole("button", { name: "Close syllabus" });
    expect(closeBtn).toHaveFocus();

    const dialog = screen.getByRole("dialog", { name: "Course syllabus" });
    await waitFor(() => {
      expect(within(dialog).getByText("1 / 163 lessons")).toBeInTheDocument();
    });

    // Shift+Tab on first focusable element wraps to last focusable element inside drawer
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    const focusables = dialog.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    expect(focusables[focusables.length - 1]).toHaveFocus();

    // Tab on last focusable element wraps back to close button
    fireEvent.keyDown(window, { key: "Tab" });
    expect(closeBtn).toHaveFocus();

    // Escape closes and restores focus to trigger
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(triggerRef.current).toHaveFocus();

    // Backdrop click also closes
    fireEvent.click(screen.getByTestId("syllabus-backdrop"));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("shows a calm loading state and recovers cleanly after a fetch error via Try again", async () => {
    const backend = fakeBackend({ finished: [FIRST_LESSON] }, "silent");

    const { container } = render(
      <SyllabusDrawer
        open={true}
        activeSessionId={FIRST_LESSON}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText("Loading your courses…")).toBeInTheDocument();
    assertNoJargon(container);

    // Re-render against a failing backend to verify error + retry recovery
    vi.unstubAllGlobals();
    const failing = fakeBackend({ finished: [FIRST_LESSON] }, "down");

    const second = render(
      <SyllabusDrawer
        open={true}
        activeSessionId={FIRST_LESSON}
        onClose={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(
        within(second.container).getByText("We couldn't load the course list. Try again."),
      ).toBeInTheDocument();
    });
    assertNoJargon(second.container);

    failing.state = "up";
    fireEvent.click(within(second.container).getByRole("button", { name: "Try again" }));

    await waitFor(() => {
      expect(within(second.container).getByText("1 / 163 lessons")).toBeInTheDocument();
    });
    expect(backend.calls.length).toBe(1);
    expect(failing.calls).toEqual(["GET /api/curriculum", "GET /api/curriculum"]);
  });
});
