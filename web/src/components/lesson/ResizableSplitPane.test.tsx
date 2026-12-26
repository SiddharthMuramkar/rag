import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertNoJargon } from "@/test/assertNoJargon";
import {
  ResizableSplitPane,
  SPLIT_DEFAULT,
  SPLIT_MAX,
  SPLIT_MIN,
  SPLIT_RESET,
  SPLIT_STORAGE_KEY,
  clampRatio,
  readStoredRatio,
} from "./ResizableSplitPane";

beforeEach(() => window.localStorage.clear());
afterEach(() => window.localStorage.clear());

function renderSplit() {
  const utils = render(
    <ResizableSplitPane
      left={<p>Picture area</p>}
      right={<p>Conversation text</p>}
      footer={<button type="button">Continue</button>}
    />,
  );
  const handle = screen.getByRole("separator");
  return { ...utils, handle };
}

const now = (handle: HTMLElement) => Number(handle.getAttribute("aria-valuenow"));

describe("ResizableSplitPane", () => {
  it("renders both panes, a thin separator, never any ratio text, and never mobile tabs", () => {
    const { container, handle } = renderSplit();
    expect(screen.getByText("Conversation text")).toBeInTheDocument();
    expect(screen.getByText("Picture area")).toBeInTheDocument();
    expect(handle).toHaveAttribute("aria-valuenow", String(SPLIT_DEFAULT));
    expect(handle.textContent).toBe("");
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(container.textContent ?? "").not.toMatch(/\d+\s*%|\d{2}\/\d{2}/);
    assertNoJargon(container);
  });

  it("moves with arrow keys, jumps with Home/End and resets with Enter or Space", () => {
    const { handle } = renderSplit();
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(now(handle)).toBe(SPLIT_DEFAULT + 2);
    fireEvent.keyDown(handle, { key: "ArrowLeft", shiftKey: true });
    expect(now(handle)).toBe(SPLIT_DEFAULT + 2 - 10);
    fireEvent.keyDown(handle, { key: "Home" });
    expect(now(handle)).toBe(SPLIT_MIN);
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(now(handle)).toBe(SPLIT_MIN);
    fireEvent.keyDown(handle, { key: "End" });
    expect(now(handle)).toBe(SPLIT_MAX);
    fireEvent.keyDown(handle, { key: "Enter" });
    expect(now(handle)).toBe(SPLIT_RESET);
    fireEvent.keyDown(handle, { key: "Home" });
    fireEvent.keyDown(handle, { key: " " });
    expect(now(handle)).toBe(SPLIT_RESET);
  });

  it("resets on double-click", () => {
    const { handle } = renderSplit();
    fireEvent.keyDown(handle, { key: "End" });
    fireEvent.doubleClick(handle);
    expect(now(handle)).toBe(SPLIT_RESET);
  });

  it("follows a pointer drag across the container", () => {
    const { handle, container } = renderSplit();
    const root = container.firstElementChild as HTMLElement;
    root.getBoundingClientRect = () =>
      ({
        left: 0,
        width: 1000,
        top: 0,
        height: 600,
        right: 1000,
        bottom: 600,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 480, detail: 1 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 600 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 600 });
    expect(now(handle)).toBe(60);
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 300 });
    expect(now(handle)).toBe(60);
  });

  it("saves the width and reads it back after mount", () => {
    const first = renderSplit();
    fireEvent.keyDown(first.handle, { key: "End" });
    expect(window.localStorage.getItem(SPLIT_STORAGE_KEY)).toBe(String(SPLIT_MAX));
    first.unmount();

    window.localStorage.setItem(SPLIT_STORAGE_KEY, "62");
    const second = renderSplit();
    expect(now(second.handle)).toBe(62);
  });

  it("clamps stored and computed values", () => {
    window.localStorage.setItem(SPLIT_STORAGE_KEY, "99");
    expect(readStoredRatio()).toBe(SPLIT_MAX);
    window.localStorage.setItem(SPLIT_STORAGE_KEY, "not a number");
    expect(readStoredRatio()).toBeNull();
    expect(clampRatio(10)).toBe(SPLIT_MIN);
    expect(clampRatio(Number.NaN)).toBe(SPLIT_DEFAULT);
  });

  it("still moves for this visit when the browser refuses to store the width", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const { handle } = renderSplit();
    fireEvent.keyDown(handle, { key: "End" });
    expect(now(handle)).toBe(SPLIT_MAX);
    setItem.mockRestore();
    fireEvent.keyDown(handle, { key: "Enter" });
    expect(now(handle)).toBe(SPLIT_RESET);
    expect(window.localStorage.getItem(SPLIT_STORAGE_KEY)).toBe(String(SPLIT_RESET));
  });

  it("docks the footer inside the right pane and hides right pane, handle, and footer when left is maximized", () => {
    const { container, rerender } = render(
      <ResizableSplitPane
        left={<p>Picture area</p>}
        right={<p>Conversation text</p>}
        footer={<button type="button">Continue</button>}
        footerPane="right"
        maximize="split"
      />,
    );
    const rightPane = container.querySelector<HTMLElement>('section[data-pane="right"]');
    const footer = container.querySelector<HTMLElement>('[data-pane="footer"]');
    expect(rightPane).not.toBeNull();
    expect(footer).not.toBeNull();
    expect(rightPane?.contains(footer!)).toBe(true);
    expect(footer?.className).not.toContain("min-[900px]:hidden");

    rerender(
      <ResizableSplitPane
        left={<p>Picture area</p>}
        right={<p>Conversation text</p>}
        footer={<button type="button">Continue</button>}
        footerPane="right"
        maximize="left"
      />,
    );
    expect(container.querySelector('[data-pane="footer"]')?.className).toContain("min-[900px]:hidden");
    expect(container.querySelector('section[data-pane="right"]')?.className).toContain("min-[900px]:hidden!");
    expect(container.querySelector('[data-testid="split-handle"]')?.className).toContain("min-[900px]:hidden");
    expect(container.querySelector('section[data-pane="left"]')?.className).toContain("min-[900px]:flex-1");

    rerender(
      <ResizableSplitPane
        left={<p>Picture area</p>}
        right={<p>Conversation text</p>}
        footer={<button type="button">Continue</button>}
        footerPane="right"
        maximize="right"
      />,
    );
    expect(container.querySelector('section[data-pane="left"]')?.className).toContain("min-[900px]:hidden!");
    expect(container.querySelector('section[data-pane="right"]')?.className).not.toContain("min-[900px]:hidden!");
    expect(container.querySelector('[data-pane="footer"]')?.className).not.toContain("min-[900px]:hidden");
  });

  it("preserves single-column phone order (lead -> picture -> words -> footer) with zero mobile tabs", () => {
    const { container } = render(
      <ResizableSplitPane
        lead={<div className="pl-lead">Opening title and story</div>}
        left={<p>Interactive picture</p>}
        right={<p>Question and replies</p>}
        footer={<button type="button">Continue</button>}
        leftSurface="none"
        rightRegionLabel={null}
      />,
    );
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();

    const rightPane = container.querySelector<HTMLElement>('section[data-pane="right"]');
    const leftPane = container.querySelector<HTMLElement>('section[data-pane="left"]');
    const leadWrap = screen.getByText("Opening title and story").parentElement;
    const wordsWrap = screen.getByText("Question and replies").parentElement;
    const footer = container.querySelector<HTMLElement>('[data-pane="footer"]');

    expect(rightPane?.className).toContain("max-[899px]:contents");
    expect(rightPane?.className).toContain("max-[899px]:before:hidden");
    expect(leadWrap?.className).toContain("max-[899px]:order-1");
    expect(leftPane?.className).toContain("max-[899px]:order-2");
    expect(wordsWrap?.className).toContain("max-[899px]:order-3");
    expect(footer?.className).toContain("max-[899px]:order-4");
    assertNoJargon(container);
  });
});
