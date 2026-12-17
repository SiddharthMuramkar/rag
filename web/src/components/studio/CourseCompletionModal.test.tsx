import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CourseCompletionModal, type MasteryCelebration } from "./CourseCompletionModal";

const LESSON: MasteryCelebration = {
  kind: "lesson",
  score: 0.916,
  lesson: { id: "acc-02-income-statement", title: "The Income Statement", order: 2 },
  course: { slug: "accounting", code: "ACC-101", title: "Accounting", order: 1 },
  next: {
    lessonId: "acc-03-balance-sheet",
    lessonTitle: "The Balance Sheet",
    lessonOrder: 3,
    courseSlug: "accounting",
    courseCode: "ACC-101",
    courseTitle: "Accounting",
  },
  totals: { masteredLessons: 2, totalLessons: 45, completedCourses: 0, totalCourses: 7 },
};

const COURSE: MasteryCelebration = {
  kind: "course",
  score: 0.875,
  lesson: { id: "acc-06-financial-ratios", title: "Financial Ratios", order: 6 },
  course: { slug: "accounting", code: "ACC-101", title: "Accounting", order: 1 },
  next: {
    lessonId: "stat-01-data-and-sampling",
    lessonTitle: "Data, Samples & Bias in Financial Markets",
    lessonOrder: 1,
    courseSlug: "statistics",
    courseCode: "STAT-102",
    courseTitle: "Statistics",
  },
  totals: { masteredLessons: 6, totalLessons: 45, completedCourses: 1, totalCourses: 7 },
};

// Totals unlike the real curriculum's, so a hard-coded 45 or 7 would show.
const JOURNEY: MasteryCelebration = {
  kind: "journey",
  score: 1,
  lesson: { id: "clc-05-decline-and-endgame", title: "Decline & the Endgame", order: 5 },
  course: { slug: "corporate-life-cycle", code: "CLC-501", title: "The Corporate Life Cycle", order: 7 },
  next: null,
  totals: { masteredLessons: 12, totalLessons: 12, completedCourses: 3, totalCourses: 3 },
};

function renderModal(celebration: MasteryCelebration | null) {
  const onContinue = vi.fn();
  const onClose = vi.fn();
  const view = render(<CourseCompletionModal celebration={celebration} onContinue={onContinue} onClose={onClose} />);
  return { ...view, onContinue, onClose };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("CourseCompletionModal", () => {
  it("renders nothing without a celebration", () => {
    const { container } = renderModal(null);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByTestId("course-completion-modal")).toBeNull();
  });

  it("celebrates a mastered lesson with its score, the lesson it unlocked and Next Lesson →", () => {
    const { onContinue, onClose } = renderModal(LESSON);

    const modal = screen.getByTestId("course-completion-modal");
    expect(modal.tagName).toBe("DIALOG");
    expect(modal).toHaveAttribute("data-kind", "lesson");
    expect(screen.getByRole("dialog", { name: 'You mastered "The Income Statement"' })).toBe(modal);
    expect(modal).toHaveAccessibleDescription("Lesson 2 of Accounting is done.");

    // 0.916 rounds to 92%.
    expect(within(modal).getByTestId("completion-score")).toHaveTextContent(/^92%$/);
    expect(within(modal).getByTestId("completion-next")).toHaveTextContent("Unlocked next");
    expect(within(modal).getByTestId("completion-next")).toHaveTextContent("Lesson 3: The Balance Sheet");
    expect(within(modal).getByTestId("completion-totals")).toHaveTextContent(
      "2 of 45 lessons mastered · 0 of 7 courses complete",
    );

    const primary = within(modal).getByTestId("completion-continue");
    expect(primary.tagName).toBe("BUTTON");
    expect(primary).toHaveTextContent(/^Next Lesson →$/);
    fireEvent.click(primary);
    expect(onContinue).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("graduates a course: Accounting Complete! Next up: Statistics, and a button that starts the next course", () => {
    const { onContinue } = renderModal(COURSE);

    const modal = screen.getByTestId("course-completion-modal");
    expect(modal).toHaveAttribute("data-kind", "course");
    expect(within(modal).getByRole("heading")).toHaveTextContent(/^Accounting Complete! Next up: Statistics$/);
    expect(modal).toHaveAccessibleName("Accounting Complete! Next up: Statistics");
    // 0.875 rounds up to 88%.
    expect(within(modal).getByTestId("completion-score")).toHaveTextContent(/^88%$/);
    expect(modal).toHaveTextContent("Course 1 · Accounting · Lesson 6");
    expect(modal).not.toHaveTextContent("ACC-101");
    expect(within(modal).getByTestId("completion-next")).toHaveTextContent("Unlocked: Statistics");
    expect(within(modal).getByTestId("completion-next")).toHaveTextContent(
      "Lesson 1: Data, Samples & Bias in Financial Markets",
    );

    const primary = within(modal).getByTestId("completion-continue");
    expect(primary).toHaveTextContent(/^Start Statistics →$/);
    fireEvent.click(primary);
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it("celebrates the whole journey with totals taken from the celebration, and leads back to the journey", () => {
    const { onContinue } = renderModal(JOURNEY);

    const modal = screen.getByTestId("course-completion-modal");
    expect(modal).toHaveAttribute("data-kind", "journey");
    expect(modal).toHaveAccessibleName("All 3 classes complete!");
    expect(modal).toHaveTextContent("3-Class Complete");
    expect(within(modal).getByTestId("completion-score")).toHaveTextContent(/^100%$/);
    const totals = within(modal).getByTestId("completion-totals");
    expect(totals).toHaveTextContent(/12 of 12\s*lessons mastered/);
    expect(totals).toHaveTextContent(/3 of 3\s*courses complete/);
    expect(modal).not.toHaveTextContent("45");
    expect(within(modal).queryByTestId("completion-next")).toBeNull();

    const primary = within(modal).getByTestId("completion-continue");
    expect(primary).toHaveTextContent(/^Back to your journey$/);
    fireEvent.click(primary);
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it("falls back to the journey when a lesson or a course has nothing after it", () => {
    const first = renderModal({ ...LESSON, next: null });
    expect(screen.getByTestId("completion-continue")).toHaveTextContent(/^Back to your journey$/);
    expect(screen.queryByTestId("completion-next")).toBeNull();
    expect(screen.getByTestId("completion-totals")).toHaveTextContent(/2 of 45\s*lessons mastered/);
    fireEvent.click(screen.getByTestId("completion-continue"));
    expect(first.onContinue).toHaveBeenCalledTimes(1);
    first.unmount();

    const second = renderModal({ ...COURSE, next: null });
    expect(screen.getByRole("heading")).toHaveTextContent(/^Accounting Complete!$/);
    expect(screen.getByTestId("completion-continue")).toHaveTextContent(/^Back to your journey$/);
    fireEvent.click(screen.getByTestId("completion-continue"));
    expect(second.onContinue).toHaveBeenCalledTimes(1);
  });

  it("closes from the close button, Escape and the backdrop, and from nothing inside it", () => {
    const { onClose, onContinue } = renderModal(LESSON);
    const modal = screen.getByTestId("course-completion-modal");

    fireEvent.click(within(modal).getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);

    // A press on the backdrop reaches the dialog itself, outside its box; one on its content does not close it.
    fireEvent.click(within(modal).getByRole("heading"));
    fireEvent.click(modal, { clientX: 0, clientY: 0 });
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.click(modal, { clientX: 4000, clientY: 4000 });
    expect(onClose).toHaveBeenCalledTimes(3);
    expect(onContinue).not.toHaveBeenCalled();
  });

  it("takes focus when it opens, keeps Tab inside, and gives focus back when it closes", () => {
    function Studio() {
      const [celebration, setCelebration] = useState<MasteryCelebration | null>(null);
      return (
        <>
          <button type="button" onClick={() => setCelebration(LESSON)}>
            Submit Lesson Test
          </button>
          <CourseCompletionModal
            celebration={celebration}
            onContinue={() => setCelebration(null)}
            onClose={() => setCelebration(null)}
          />
        </>
      );
    }
    render(<Studio />);
    const opener = screen.getByRole("button", { name: "Submit Lesson Test" });
    opener.focus();
    fireEvent.click(opener);

    const modal = screen.getByTestId("course-completion-modal");
    expect(modal).toHaveAttribute("open");
    // jsdom has no showModal(): the dialog says it is modal itself.
    expect(modal).toHaveAttribute("aria-modal", "true");
    const primary = within(modal).getByTestId("completion-continue");
    const close = within(modal).getByRole("button", { name: "Close" });
    expect(primary).toHaveFocus();

    // Tab from the last control wraps to the first, Shift+Tab from the first to the last.
    fireEvent.keyDown(primary, { key: "Tab" });
    expect(close).toHaveFocus();
    fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
    expect(primary).toHaveFocus();
    // Focus that got out is brought back in.
    opener.focus();
    fireEvent.keyDown(opener, { key: "Tab" });
    expect(close).toHaveFocus();

    fireEvent.keyDown(close, { key: "Escape" });
    expect(screen.queryByTestId("course-completion-modal")).toBeNull();
    expect(opener).toHaveFocus();
  });

  it("opens a new celebration again, on its own primary button", () => {
    const { rerender } = render(<CourseCompletionModal celebration={LESSON} onContinue={vi.fn()} onClose={vi.fn()} />);
    screen.getByRole("button", { name: "Close" }).focus();
    rerender(<CourseCompletionModal celebration={COURSE} onContinue={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByTestId("course-completion-modal")).toHaveAttribute("data-kind", "course");
    expect(screen.getByTestId("completion-continue")).toHaveFocus();
  });

  describe("where the browser has showModal()", () => {
    // jsdom 31 implements neither showModal() nor close(): these stand in for the browser's, to show which path runs.
    const proto = HTMLDialogElement.prototype as unknown as Record<string, unknown>;

    afterEach(() => {
      delete proto.showModal;
      delete proto.close;
    });

    it("opens as a native modal and leaves the focus trap and Escape to the browser", () => {
      const showModal = vi.fn(function (this: HTMLDialogElement) {
        this.setAttribute("open", "");
      });
      const close = vi.fn(function (this: HTMLDialogElement) {
        this.removeAttribute("open");
      });
      proto.showModal = showModal;
      proto.close = close;

      const { onClose, unmount } = renderModal(LESSON);
      const modal = screen.getByTestId("course-completion-modal");
      expect(showModal).toHaveBeenCalledTimes(1);
      expect(modal).toHaveAttribute("closedby", "any");
      // A native modal needs no aria-modal, and no key handling of ours.
      expect(modal).not.toHaveAttribute("aria-modal");
      expect(screen.getByTestId("completion-continue")).toHaveFocus();
      fireEvent.keyDown(screen.getByTestId("completion-continue"), { key: "Escape" });
      expect(onClose).not.toHaveBeenCalled();

      // Escape and the backdrop arrive as `cancel`: refused, and passed on as onClose.
      const cancel = new Event("cancel", { cancelable: true });
      fireEvent(modal, cancel);
      expect(cancel.defaultPrevented).toBe(true);
      expect(onClose).toHaveBeenCalledTimes(1);

      // A `close` event for a dialog that is open again is stale; one for a dialog the browser closed is not.
      fireEvent(modal, new Event("close"));
      expect(onClose).toHaveBeenCalledTimes(1);
      modal.removeAttribute("open");
      fireEvent(modal, new Event("close"));
      expect(onClose).toHaveBeenCalledTimes(2);

      // Unmounting closes an open dialog, which is what returns focus in a browser.
      modal.setAttribute("open", "");
      unmount();
      expect(close).toHaveBeenCalledTimes(1);
    });
  });
});
