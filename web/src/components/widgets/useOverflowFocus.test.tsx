// The overflow-only tab stop: a scroller is a named, focusable group while its content is wider than it is, and
// an ordinary element otherwise. jsdom lays nothing out, so the widths and the ResizeObserver are stubbed.

import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useOverflowFocus } from "./useOverflowFocus";

let contentWidth = 0;
const PANE_WIDTH = 300;
const observers: { callback: () => void; targets: Element[]; connected: boolean }[] = [];

function stubLayout({ observer = true }: { observer?: boolean } = {}) {
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(() => contentWidth);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => PANE_WIDTH);
  if (!observer) return;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      private readonly entry: (typeof observers)[number];
      constructor(callback: () => void) {
        this.entry = { callback, targets: [], connected: true };
        observers.push(this.entry);
      }
      observe(target: Element) {
        this.entry.targets.push(target);
      }
      unobserve() {}
      disconnect() {
        this.entry.connected = false;
      }
    },
  );
}

/** What a browser does when a watched element changes size. */
function fireResize() {
  act(() => {
    for (const entry of observers) if (entry.connected) entry.callback();
  });
}

function Scroller({ label = "Wide table", contentKey }: { label?: string; contentKey?: string }) {
  const { ref, focusProps, overflowing } = useOverflowFocus(label || undefined, contentKey);
  return (
    <div ref={ref} {...focusProps} data-testid="scroller" data-overflowing={overflowing}>
      <table data-testid="content" />
    </div>
  );
}

afterEach(() => {
  observers.length = 0;
  contentWidth = 0;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("useOverflowFocus", () => {
  it("adds no tab stop, role or name to a scroller with nothing to scroll", () => {
    contentWidth = PANE_WIDTH;
    stubLayout();
    render(<Scroller />);
    const scroller = screen.getByTestId("scroller");
    expect(scroller).not.toHaveAttribute("tabindex");
    expect(scroller).not.toHaveAttribute("role");
    expect(scroller).not.toHaveAttribute("aria-label");
    // A pixel of sub-pixel rounding is not an overflow.
    contentWidth = PANE_WIDTH + 1;
    fireResize();
    expect(scroller).not.toHaveAttribute("tabindex");
  });

  it("makes an overflowing scroller a named, focusable group, and watches it and its content", () => {
    contentWidth = 900;
    stubLayout();
    render(<Scroller />);
    const scroller = screen.getByTestId("scroller");
    expect(scroller).toHaveAttribute("tabindex", "0");
    expect(scroller).toHaveAttribute("role", "group");
    expect(scroller).toHaveAccessibleName("Wide table");
    const watched = observers.filter((entry) => entry.connected).flatMap((entry) => entry.targets);
    expect(watched).toContain(scroller);
    expect(watched).toContain(screen.getByTestId("content"));
  });

  it("follows the layout: the stop comes when the pane narrows and goes when it widens", () => {
    contentWidth = PANE_WIDTH;
    stubLayout();
    render(<Scroller />);
    const scroller = screen.getByTestId("scroller");
    contentWidth = 900;
    fireResize();
    expect(scroller).toHaveAttribute("tabindex", "0");
    contentWidth = PANE_WIDTH;
    fireResize();
    expect(scroller).not.toHaveAttribute("tabindex");
    expect(scroller).not.toHaveAttribute("role");
  });

  it("never takes the tab stop from under the focus: it goes when the focus leaves", () => {
    contentWidth = 900;
    stubLayout();
    render(
      <>
        <Scroller />
        <button type="button">Elsewhere</button>
      </>,
    );
    const scroller = screen.getByTestId("scroller");
    act(() => scroller.focus());
    expect(scroller).toHaveFocus();
    contentWidth = PANE_WIDTH;
    fireResize();
    expect(scroller).toHaveAttribute("tabindex", "0");
    expect(scroller).toHaveFocus();
    act(() => screen.getByRole("button", { name: "Elsewhere" }).focus());
    expect(scroller).not.toHaveAttribute("tabindex");
  });

  it("watches again when its content is replaced, and stops watching when it unmounts", () => {
    contentWidth = 900;
    stubLayout();
    const { rerender, unmount } = render(<Scroller contentKey="a" />);
    expect(observers.filter((entry) => entry.connected)).toHaveLength(1);
    rerender(<Scroller contentKey="b" />);
    expect(observers).toHaveLength(2);
    expect(observers.filter((entry) => entry.connected)).toHaveLength(1);
    unmount();
    expect(observers.filter((entry) => entry.connected)).toHaveLength(0);
  });

  it("stays an ordinary scroller without a label, however wide its content", () => {
    contentWidth = 900;
    stubLayout();
    render(<Scroller label="" />);
    const scroller = screen.getByTestId("scroller");
    expect(scroller).toHaveAttribute("data-overflowing", "true");
    expect(scroller).not.toHaveAttribute("tabindex");
    expect(scroller).not.toHaveAttribute("role");
  });

  it("works without a ResizeObserver: measured when mounted, and again when the window resizes", () => {
    contentWidth = 900;
    stubLayout({ observer: false });
    vi.stubGlobal("ResizeObserver", undefined);
    const { unmount } = render(<Scroller />);
    const scroller = screen.getByTestId("scroller");
    expect(scroller).toHaveAttribute("tabindex", "0");
    contentWidth = PANE_WIDTH;
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(scroller).not.toHaveAttribute("tabindex");
    const removed = vi.spyOn(window, "removeEventListener");
    unmount();
    expect(removed).toHaveBeenCalledWith("resize", expect.any(Function));
  });
});
