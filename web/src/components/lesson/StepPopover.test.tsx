import { fireEvent, render, screen, within } from "@testing-library/react";
import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { LADDER, STEPS } from "@/copy/glass/lesson";
import type { Place } from "@/lib/lessonMemory";
import { assertNoJargon } from "@/test/assertNoJargon";
import {
  pageStatus,
  stepDisplayTitle,
  StepPopover,
  type StepPopoverPage,
  type StepPopoverProps,
} from "./StepPopover";

const THREE_PAGES: StepPopoverPage[] = [
  {
    place: 1,
    label: "Go to step 1: Where revenue comes from",
    title: "Where revenue comes from",
    done: true,
  },
  {
    place: 2,
    label: "Go to step 2: Expenses and accrual timing",
    title: "Expenses and accrual timing",
    done: false,
  },
  {
    place: 3,
    label: "Go to step 3: Net income vs. bank cash",
    title: "Net income vs. bank cash",
    done: false,
  },
];

const FOUR_PAGES_WITH_DECISION: StepPopoverPage[] = [
  ...THREE_PAGES,
  {
    place: 4,
    label: "Go to step 4: Make your call",
    title: "Make your call",
    done: false,
  },
];

interface HarnessProps extends Omit<StepPopoverProps, "open" | "onClose" | "anchorRef"> {
  initialOpen?: boolean;
  onCloseSpy?: () => void;
  anchorRect?: Partial<DOMRect>;
}

function Harness({
  initialOpen = false,
  onCloseSpy,
  anchorRect,
  ...popoverProps
}: HarnessProps) {
  const [open, setOpen] = useState(initialOpen);
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <div>
      <button
        ref={(node) => {
          triggerRef.current = node;
          if (node && anchorRect) {
            node.getBoundingClientRect = () =>
              ({
                top: 10,
                left: 500,
                right: 620,
                bottom: 42,
                width: 120,
                height: 32,
                x: 500,
                y: 10,
                toJSON: () => ({}),
                ...anchorRect,
              }) as DOMRect;
          }
        }}
        type="button"
        data-testid="step-pill"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
      >
        Step {popoverProps.at} of {popoverProps.pages.length}
      </button>
      <button type="button" data-testid="outside-button">
        Outside
      </button>
      <StepPopover
        {...popoverProps}
        open={open}
        anchorRef={triggerRef}
        onClose={() => {
          setOpen(false);
          onCloseSpy?.();
        }}
      />
    </div>
  );
}

function stepButtonByPlace(place: Place): HTMLButtonElement {
  const popover = screen.getByTestId("step-popover");
  const button = popover.querySelector<HTMLButtonElement>(`button[data-step-place="${place}"]`);
  if (!button) throw new Error(`no step button for place ${place}`);
  return button;
}

describe("pageStatus", () => {
  it("orders current > done > future > available", () => {
    expect(pageStatus({ place: 1, label: "S1", done: true }, 1)).toBe("current");
    expect(pageStatus({ place: 1, label: "S1", done: true }, 2)).toBe("done");
    expect(pageStatus({ place: 3, label: "S3", done: false, disabled: true }, 2)).toBe("future");
    expect(pageStatus({ place: 3, label: "S3", done: false }, 2)).toBe("available");
  });
});

describe("stepDisplayTitle", () => {
  it("prefers explicit title, strips Go to step prefix from label, and keeps plain labels", () => {
    expect(
      stepDisplayTitle({
        place: 1,
        label: "Go to step 1: Full label",
        title: "Short title",
        done: false,
      }),
    ).toBe("Short title");
    expect(
      stepDisplayTitle({
        place: 2,
        label: "Go to step 2: Opening day at the clinic",
        done: false,
      }),
    ).toBe("Opening day at the clinic");
    expect(stepDisplayTitle({ place: 4, label: "Wrap-up", done: false })).toBe("Wrap-up");
  });
});

describe("StepPopover", () => {
  it("renders nothing when closed or when pages is empty", () => {
    const { rerender } = render(
      <StepPopover open={false} onClose={vi.fn()} pages={THREE_PAGES} at={1} onGo={vi.fn()} />,
    );
    expect(screen.queryByTestId("step-popover")).not.toBeInTheDocument();

    rerender(<StepPopover open onClose={vi.fn()} pages={[]} at={1} onGo={vi.fn()} />);
    expect(screen.queryByTestId("step-popover")).not.toBeInTheDocument();
  });

  it("renders Liquid Glass popover with step titles, completion checkmarks, active indicator, and zero jargon", () => {
    render(
      <Harness
        initialOpen
        pages={THREE_PAGES}
        at={2}
        lessonTitle="Income Statements"
        onGo={vi.fn()}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: STEPS.listLabel });
    expect(dialog).toHaveClass("lg-glass-popover");
    expect(within(dialog).getByText("1 of 3")).toBeInTheDocument();
    expect(within(dialog).getByText("Income Statements")).toBeInTheDocument();

    const step1 = stepButtonByPlace(1);
    expect(step1).toHaveAttribute("data-step-status", "done");
    expect(step1.querySelector('[data-step-marker="done"]')).not.toBeNull();
    expect(step1).toHaveTextContent("Where revenue comes from");

    const step2 = stepButtonByPlace(2);
    expect(step2).toHaveAttribute("data-step-status", "current");
    expect(step2).toHaveAttribute("aria-current", "step");
    expect(step2).toHaveClass("lg-glass-tile-active");
    expect(step2.querySelector('[data-step-marker="current"]')).not.toBeNull();
    expect(step2).toHaveTextContent(STEPS.now);

    const step3 = stepButtonByPlace(3);
    expect(step3).toHaveAttribute("data-step-status", "available");
    expect(step3.querySelector('[data-step-marker="number"]')).toHaveTextContent("3");

    assertNoJargon(document.body);
  });

  it("derives readable step titles from RoomHeader labels when title is omitted and allows course prose", () => {
    const labelOnlyPages: StepPopoverPage[] = [
      { place: 1, label: "Go to step 1: Can it beat the hurdle rate?", done: true },
      { place: 2, label: "Go to step 2: Cost of capital", done: false },
      { place: 3, label: "Go to step 3: Value added", done: false },
    ];
    render(<Harness initialOpen pages={labelOnlyPages} at={1} onGo={vi.fn()} />);

    const step1 = stepButtonByPlace(1);
    expect(step1).toHaveTextContent("Can it beat the hurdle rate?");
    expect(step1.querySelector('[data-step-marker="done"]')).not.toBeNull();
    expect(step1).toHaveTextContent(`${STEPS.done} · ${STEPS.now}`);
    assertNoJargon(document.body);
  });

  it("navigates to another step, closes, and restores focus to the anchor", () => {
    const onGo = vi.fn();
    const onCloseSpy = vi.fn();
    render(<Harness pages={THREE_PAGES} at={2} onGo={onGo} onCloseSpy={onCloseSpy} />);

    const pill = screen.getByTestId("step-pill");
    fireEvent.click(pill);
    expect(stepButtonByPlace(2)).toHaveFocus();

    fireEvent.click(stepButtonByPlace(3));
    expect(onGo).toHaveBeenCalledWith(3);
    expect(onCloseSpy).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("step-popover")).not.toBeInTheDocument();
    expect(pill).toHaveFocus();
  });

  it("does not call onGo when the active step is clicked, and returns focus to the anchor", () => {
    const onGo = vi.fn();
    render(<Harness pages={THREE_PAGES} at={2} onGo={onGo} />);

    const pill = screen.getByTestId("step-pill");
    fireEvent.click(pill);
    fireEvent.click(stepButtonByPlace(2));
    expect(onGo).not.toHaveBeenCalled();
    expect(screen.queryByTestId("step-popover")).not.toBeInTheDocument();
    expect(pill).toHaveFocus();
  });

  it("supports keyboard navigation (Escape closes, ArrowDown/ArrowUp/Home/End move focus, Tab closes)", () => {
    render(<Harness pages={THREE_PAGES} at={1} onGo={vi.fn()} />);

    const pill = screen.getByTestId("step-pill");
    fireEvent.click(pill);
    const popover = screen.getByTestId("step-popover");
    expect(stepButtonByPlace(1)).toHaveFocus();

    fireEvent.keyDown(popover, { key: "ArrowDown" });
    expect(stepButtonByPlace(2)).toHaveFocus();

    fireEvent.keyDown(popover, { key: "ArrowDown" });
    expect(stepButtonByPlace(3)).toHaveFocus();

    // Wraps from end back to start.
    fireEvent.keyDown(popover, { key: "ArrowDown" });
    expect(stepButtonByPlace(1)).toHaveFocus();

    // Wraps from start back to end.
    fireEvent.keyDown(popover, { key: "ArrowUp" });
    expect(stepButtonByPlace(3)).toHaveFocus();

    fireEvent.keyDown(popover, { key: "Home" });
    expect(stepButtonByPlace(1)).toHaveFocus();

    fireEvent.keyDown(popover, { key: "End" });
    expect(stepButtonByPlace(3)).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("step-popover")).not.toBeInTheDocument();
    expect(pill).toHaveFocus();

    // Re-open and close via Tab.
    fireEvent.click(pill);
    fireEvent.keyDown(screen.getByTestId("step-popover"), { key: "Tab" });
    expect(screen.queryByTestId("step-popover")).not.toBeInTheDocument();
  });

  it("closes on pointerdown outside but stays open when pressing inside or on the anchor", () => {
    render(<Harness initialOpen pages={THREE_PAGES} at={2} onGo={vi.fn()} />);

    fireEvent.pointerDown(screen.getByTestId("step-popover"));
    expect(screen.getByTestId("step-popover")).toBeInTheDocument();

    fireEvent.pointerDown(screen.getByTestId("step-pill"));
    expect(screen.getByTestId("step-popover")).toBeInTheDocument();

    fireEvent.pointerDown(screen.getByTestId("outside-button"));
    expect(screen.queryByTestId("step-popover")).not.toBeInTheDocument();
  });

  it("supports a 4th wrap-up/decision entry in pages as well as optional onJumpWrapUp footer", () => {
    const onGo = vi.fn();
    const { unmount } = render(
      <Harness initialOpen pages={FOUR_PAGES_WITH_DECISION} at={2} onGo={onGo} />,
    );

    const decisionBtn = stepButtonByPlace(4);
    expect(decisionBtn).toHaveTextContent("Make your call");
    expect(decisionBtn.querySelector('[data-step-marker="wrap-up"]')).not.toBeNull();
    expect(screen.queryByTestId("step-popover-wrap-up")).not.toBeInTheDocument();

    fireEvent.click(decisionBtn);
    expect(onGo).toHaveBeenCalledWith(4);
    unmount();

    const onJumpWrapUp = vi.fn();
    render(
      <Harness
        initialOpen
        pages={THREE_PAGES}
        at={2}
        onGo={vi.fn()}
        onJumpWrapUp={onJumpWrapUp}
      />,
    );

    const wrapUpBtn = screen.getByTestId("step-popover-wrap-up");
    expect(wrapUpBtn).toHaveTextContent(LADDER.jumpWrapUp);
    fireEvent.click(wrapUpBtn);
    expect(onJumpWrapUp).toHaveBeenCalledTimes(1);
    assertNoJargon(document.body);
  });

  it("skips disabled steps during keyboard nav and disables all actions while busy", () => {
    const onGo = vi.fn();
    const withLocked: StepPopoverPage[] = [
      THREE_PAGES[0]!,
      THREE_PAGES[1]!,
      { ...THREE_PAGES[2]!, disabled: true },
    ];
    const { unmount } = render(<Harness initialOpen pages={withLocked} at={1} onGo={onGo} />);

    const lockedBtn = stepButtonByPlace(3);
    expect(lockedBtn).toHaveAttribute("data-step-status", "future");
    expect(lockedBtn).toBeDisabled();
    fireEvent.click(lockedBtn);
    expect(onGo).not.toHaveBeenCalled();

    const popover = screen.getByTestId("step-popover");
    fireEvent.keyDown(popover, { key: "ArrowDown" });
    expect(stepButtonByPlace(2)).toHaveFocus();
    fireEvent.keyDown(popover, { key: "ArrowDown" });
    expect(stepButtonByPlace(1)).toHaveFocus();
    unmount();

    render(<Harness initialOpen pages={THREE_PAGES} at={2} busy onGo={onGo} />);
    expect(stepButtonByPlace(1)).toBeDisabled();
    expect(stepButtonByPlace(2)).toBeDisabled();
    expect(stepButtonByPlace(3)).toBeDisabled();
  });

  it("positions itself below the anchor element and focuses first step when at wrap-up (place 4)", () => {
    const allDone = THREE_PAGES.map((p) => ({ ...p, done: true }));
    render(
      <Harness
        initialOpen
        pages={allDone}
        at={4}
        onGo={vi.fn()}
        anchorRect={{ top: 12, bottom: 64, left: 600, right: 720, width: 120, height: 52 }}
      />,
    );

    const popover = screen.getByTestId("step-popover");
    const wrapper = popover.parentElement as HTMLElement;
    expect(wrapper.style.top).toBe("72px");
    expect(stepButtonByPlace(1)).toHaveFocus();
  });
});
