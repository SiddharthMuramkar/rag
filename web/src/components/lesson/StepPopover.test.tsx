import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { stepOf } from "@/copy/strings";
import { LADDER, STEPS } from "@/copy/lesson";
import { assertNoJargon } from "@/test/assertNoJargon";
import { BEATS, V2_RUNGS } from "./lessonFixtures";
import { StepPopover, stepStatus } from "./StepPopover";

// Four steps: 1 done, 2 visited (not done), 3 current, 4 not reached yet.
const FOUR_BEATS = [
  ...BEATS,
  { ...BEATS[0]!, beat_id: "beat.1_02_04_margins", order: 4, title: "Reading margins" },
];

function setup(busy = false) {
  const onJump = vi.fn();
  const utils = render(
    <StepPopover
      beats={FOUR_BEATS}
      currentBeatId="beat.1_02_03_net_income"
      completedBeatIds={["beat.1_02_01_revenue"]}
      visitedBeatIds={["beat.1_02_01_revenue", "beat.1_02_02_expenses", "beat.1_02_03_net_income"]}
      busy={busy}
      onJump={onJump}
    />,
  );
  const pill = screen.getByTestId("step-pill");
  return { ...utils, pill, onJump };
}

function stepButton(status: string): HTMLButtonElement {
  const popover = screen.getByTestId("step-popover");
  const button = popover.querySelector<HTMLButtonElement>(`button[data-step-status="${status}"]`);
  if (!button) throw new Error(`no ${status} step`);
  return button;
}

describe("stepStatus", () => {
  it("orders current > done > visited > available > future", () => {
    const done = new Set(["a"]);
    const seen = new Set(["a", "b"]);
    expect(stepStatus("a", "a", done, seen)).toBe("current");
    expect(stepStatus("a", "c", done, seen)).toBe("done");
    expect(stepStatus("b", "c", done, seen)).toBe("visited");
    expect(stepStatus("d", "c", done, seen)).toBe("future");
    const doneFirst = new Set([FOUR_BEATS[0]!.beat_id]);
    const seenFirst = new Set([FOUR_BEATS[0]!.beat_id]);
    expect(stepStatus(FOUR_BEATS[1]!.beat_id, FOUR_BEATS[0]!.beat_id, doneFirst, seenFirst, FOUR_BEATS)).toBe("available");
    expect(stepStatus(FOUR_BEATS[2]!.beat_id, FOUR_BEATS[0]!.beat_id, doneFirst, seenFirst, FOUR_BEATS)).toBe("future");
    expect(stepStatus(FOUR_BEATS[1]!.beat_id, FOUR_BEATS[0]!.beat_id, doneFirst, seenFirst, FOUR_BEATS, true)).toBe("future");
  });
});

describe("StepPopover", () => {
  it("shows a 'Step 3 of 4' pill without duplicate badge text and opens the list of step titles", () => {
    const { pill } = setup();
    expect(pill.textContent?.trim()).toBe(stepOf(3, 4));
    expect(pill).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(pill);
    expect(pill).toHaveAttribute("aria-expanded", "true");
    const dialog = screen.getByRole("dialog", { name: STEPS.listLabel });
    expect(within(dialog).getByText("Where revenue comes from")).toBeInTheDocument();
    expect(within(dialog).getByText("Reading margins")).toBeInTheDocument();
    assertNoJargon(document.body);
  });

  it("marks done steps with a check and the current step as now", () => {
    const { pill } = setup();
    fireEvent.click(pill);
    expect(stepButton("done").querySelector('[data-step-marker="done"]')).not.toBeNull();
    expect(stepButton("current")).toHaveAttribute("aria-current", "step");
    expect(stepButton("current")).toHaveTextContent(STEPS.now);
  });

  it("jumps to visited steps, never to future ones, and returns focus to the pill", () => {
    const { pill, onJump } = setup();
    fireEvent.click(pill);
    expect(stepButton("future")).toBeDisabled();
    fireEvent.click(stepButton("future"));
    expect(onJump).not.toHaveBeenCalled();

    fireEvent.click(stepButton("visited"));
    expect(onJump).toHaveBeenCalledWith("beat.1_02_02_expenses");
    expect(screen.queryByTestId("step-popover")).not.toBeInTheDocument();
    expect(pill).toHaveFocus();
  });

  it("does not jump when the current step is chosen", () => {
    const { pill, onJump } = setup();
    fireEvent.click(pill);
    fireEvent.click(stepButton("current"));
    expect(onJump).not.toHaveBeenCalled();
    expect(pill).toHaveFocus();
  });

  it("closes on Escape with focus back on the pill", () => {
    const { pill } = setup();
    fireEvent.click(pill);
    expect(stepButton("current")).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("step-popover")).not.toBeInTheDocument();
    expect(pill).toHaveFocus();
  });

  it("disables every step while the tutor is replying", () => {
    const { pill } = setup(true);
    fireEvent.click(pill);
    expect(stepButton("done")).toBeDisabled();
    expect(stepButton("visited")).toBeDisabled();
  });

  it("unlocks the immediate next step once the current step is done and shows a done marker on the current step", () => {
    const onJump = vi.fn();
    render(
      <StepPopover
        beats={FOUR_BEATS}
        currentBeatId="beat.1_02_01_revenue"
        completedBeatIds={["beat.1_02_01_revenue"]}
        visitedBeatIds={["beat.1_02_01_revenue"]}
        busy={false}
        onJump={onJump}
      />,
    );
    fireEvent.click(screen.getByTestId("step-pill"));
    const current = stepButton("current");
    expect(current.querySelector('[data-step-marker="done"]')).not.toBeNull();
    expect(current).toHaveTextContent(`${STEPS.done} · ${STEPS.now}`);
    const next = stepButton("available");
    expect(next).not.toBeDisabled();
    fireEvent.click(next);
    expect(onJump).toHaveBeenCalledWith("beat.1_02_02_expenses");
  });

  it("supports v2_ladder rungs with free jump ahead/revisit, Jump to wrap-up, and early Short test", () => {
    const onJumpRung = vi.fn();
    const onJumpWrapUp = vi.fn();
    const onStartTest = vi.fn();

    render(
      <StepPopover
        beats={[]}
        rungs={V2_RUNGS}
        activeRung={1}
        currentBeatId="rung_1"
        completedBeatIds={[]}
        visitedBeatIds={[]}
        hasTest
        readyForAssessment={false}
        allowEarlyTest
        onJump={vi.fn()}
        onJumpRung={onJumpRung}
        onJumpWrapUp={onJumpWrapUp}
        onStartTest={onStartTest}
      />,
    );

    const pill = screen.getByTestId("step-pill");
    expect(pill.textContent?.trim()).toBe(stepOf(1, 3));
    fireEvent.click(pill);

    // Every rung is clickable — learner can jump ahead to step 3 directly.
    const step3 = screen.getByRole("button", { name: /Coca-Cola FY2019 income statement/i });
    expect(step3).not.toBeDisabled();
    fireEvent.click(step3);
    expect(onJumpRung).toHaveBeenCalledWith(3);

    // Re-open to verify Jump to wrap-up and early Short test (even when readyForAssessment=false).
    fireEvent.click(pill);
    const wrapUp = screen.getByTestId("step-popover-wrap-up");
    expect(wrapUp).toHaveTextContent(LADDER.jumpWrapUp);
    fireEvent.click(wrapUp);
    expect(onJumpWrapUp).toHaveBeenCalledTimes(1);

    fireEvent.click(pill);
    const shortTest = screen.getByTestId("step-popover-test-action");
    expect(shortTest).not.toBeDisabled();
    fireEvent.click(shortTest);
    expect(onStartTest).toHaveBeenCalledTimes(1);
    assertNoJargon(document.body);
  });
});
