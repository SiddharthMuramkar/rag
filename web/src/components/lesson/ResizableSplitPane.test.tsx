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
  it("renders both panes, a thin separator and never any ratio text", () => {
    const { container, handle } = renderSplit();
    expect(screen.getByText("Conversation text")).toBeInTheDocument();
    expect(screen.getByText("Picture area")).toBeInTheDocument();
    expect(handle).toHaveAttribute("aria-valuenow", String(SPLIT_DEFAULT));
    expect(handle.textContent).toBe("");
    expect(container.textContent ?? "").not.toMatch(/\d+\s*%|\d{2}\/\d{2}/);
    assertNoJargon(container);
  });

  it("moves with arrow keys, jumps with Home/End and resets with Enter", () => {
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
      ({ left: 0, width: 1000, top: 0, height: 600, right: 1000, bottom: 600, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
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

  it("anchors the footer to the right pane and hides it when the left visual pane is maximized", () => {
    const { container, rerender } = render(
      <ResizableSplitPane
        left={<p>Picture area</p>}
        right={<p>Conversation text</p>}
        footer={<button type="button">Continue</button>}
        footerPane="right"
        maximize="split"
      />,
    );
    const footer = container.querySelector<HTMLElement>('[data-pane="footer"]');
    expect(footer).not.toBeNull();
    expect(footer?.className).toContain("lg:right-5");
    expect(footer?.className).not.toContain("lg:hidden");

    rerender(
      <ResizableSplitPane
        left={<p>Picture area</p>}
        right={<p>Conversation text</p>}
        footer={<button type="button">Continue</button>}
        footerPane="right"
        maximize="left"
      />,
    );
    expect(container.querySelector('[data-pane="footer"]')?.className).toContain("lg:hidden");
    expect(container.querySelector('section[data-pane="right"]')?.className).toContain("lg:hidden");
    expect(container.querySelector('section[data-pane="left"]')?.className).toContain("lg:flex-1");
  });

  it("orders Lesson first and Visual second on mobile when flipped, keeping footer on Lesson tab", () => {
    const onChange = vi.fn();
    const { container, rerender } = render(
      <ResizableSplitPane
        left={<p>Picture area</p>}
        right={<p>Conversation text</p>}
        footer={<button type="button">Continue</button>}
        footerPane="right"
        mobileActivePane="right"
        onMobilePaneChange={onChange}
        leftTabLabel="Visual"
        rightTabLabel="Lesson"
        leftHasContent
      />,
    );
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Lesson", "Visual"]);
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    expect(tabs[1]).toHaveAttribute("aria-selected", "false");
    expect(container.querySelector('section[data-pane="left"]')?.classList.contains("hidden")).toBe(true);
    expect(container.querySelector('section[data-pane="right"]')?.classList.contains("hidden")).toBe(false);
    expect(container.querySelector('[data-pane="footer"]')?.classList.contains("hidden")).toBe(false);

    fireEvent.keyDown(tabs[0]!, { key: "End" });
    expect(onChange).toHaveBeenCalledWith("left");

    rerender(
      <ResizableSplitPane
        left={<p>Picture area</p>}
        right={<p>Conversation text</p>}
        footer={<button type="button">Continue</button>}
        footerPane="right"
        mobileActivePane="left"
        onMobilePaneChange={onChange}
        leftTabLabel="Visual"
        rightTabLabel="Lesson"
        leftHasContent
      />,
    );
    expect(container.querySelector('[data-pane="footer"]')?.classList.contains("hidden")).toBe(true);
    assertNoJargon(container);
  });
});
