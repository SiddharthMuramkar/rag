import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SourceCitationCardProps } from "@/lib/a2ui/schemas";
import { _resetHapticThrottleForTests } from "@/lib/ios/haptics";
import { pageRangeLabel, SourceCitationCard } from "./SourceCitationCard";

const props: SourceCitationCardProps = {
  chunkId: "chunk-slide-22",
  sourceKind: "slide",
  module: "corporate-finance-mba-2025",
  moduleLabel: "Corporate Finance MBA 2025",
  docType: "slides",
  title: "Session 10 - Dividends",
  heading: "Dividend policy",
  session: "10",
  sourceUrl: "https://example.edu/session10.pdf",
  pageStart: 4,
  pageEnd: 6,
  videoId: "",
  duration: "",
  excerptPreview: "Companies pay dividends when cash exceeds investment needs.",
  usedByAnswer: true,
};

describe("SourceCitationCard", () => {
  let postMessage: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    _resetHapticThrottleForTests();
    postMessage = vi.fn();
    Object.defineProperty(window, "webkit", {
      configurable: true,
      writable: true,
      value: { messageHandlers: { diversifiedBridge: { postMessage } } },
    });
  });

  afterEach(() => {
    Reflect.deleteProperty(window as unknown as Record<string, unknown>, "webkit");
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders editorial citation details with data-chunk-id on root and zero raw chunkId or Used by answer clutter", () => {
    const { container } = render(<SourceCitationCard {...props} />);
    expect(container.querySelector('[data-chunk-id="chunk-slide-22"]')).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Session 10 - Dividends" })).toBeInTheDocument();
    expect(screen.queryByText("Used by answer")).toBeNull();
    expect(screen.queryByText("chunk-slide-22")).toBeNull();
    expect(screen.getByText("pp. 4–6")).toBeInTheDocument();
    expect(screen.getByText("Slide")).toBeInTheDocument();
    expect(screen.getByText(props.excerptPreview)).toBeInTheDocument();
  });

  it("opens the source in a new tab with rel noopener noreferrer and 44px mobile touch target", () => {
    render(<SourceCitationCard {...props} />);
    const link = screen.getByRole("link", { name: /Open source/ });
    expect(link).toHaveAttribute("href", props.sourceUrl);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link.className).toContain("min-h-[44px]");
  });

  it("Inspect calls onAction with inspect_chunk and the chunk id and has 44px mobile touch target", () => {
    const onAction = vi.fn();
    render(<SourceCitationCard {...props} onAction={onAction} />);
    const inspect = screen.getByRole("button", { name: "Inspect" });
    expect(inspect.className).toContain("min-h-[44px]");
    fireEvent.click(inspect);
    expect(onAction).toHaveBeenCalledWith("inspect_chunk", { chunkId: "chunk-slide-22" });
  });

  it("uses ResizeObserver scrollHeight > clientHeight + 1 to show expand toggle on clamped short excerpts", () => {
    let scrollH = 80;
    let clientH = 80;
    const callbacks: Array<() => void> = [];
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(() => scrollH);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => clientH);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: () => void) {
          callbacks.push(cb);
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );

    render(<SourceCitationCard {...props} />);
    expect(screen.queryByRole("button", { name: /Show full excerpt/ })).not.toBeInTheDocument();

    // Narrow mobile sheet clamps the 60-char excerpt to 4 lines (scrollHeight > clientHeight + 1)
    scrollH = 120;
    clientH = 84;
    act(() => {
      for (const cb of callbacks) cb();
    });

    const toggle = screen.getByRole("button", { name: /Show full excerpt/ });
    expect(toggle.className).toContain("min-h-[44px]");
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(toggle);
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ method: "haptics.trigger", payload: { pattern: "selection" } }),
    );
    const collapse = screen.getByRole("button", { name: /Show less/ });
    expect(collapse).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(collapse);
    expect(screen.getByRole("button", { name: /Show full excerpt/ })).toBeInTheDocument();
  });

  it("uses >170-char fallback in jsdom when layout height is 0", () => {
    const mediumExcerpt = "A".repeat(185);
    render(<SourceCitationCard {...props} excerptPreview={mediumExcerpt} />);
    const toggle = screen.getByRole("button", { name: /Show full excerpt/ });
    expect(toggle).toBeInTheDocument();
    expect(toggle.className).toContain("min-h-[44px]");
  });

  it("hides the used badge and drops an unsafe link", () => {
    render(<SourceCitationCard {...props} usedByAnswer={false} sourceUrl="javascript:void(0)" />);
    expect(screen.queryByText("Used by answer")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("formats page ranges", () => {
    expect(pageRangeLabel(null, null)).toBeNull();
    expect(pageRangeLabel(7, null)).toBe("p. 7");
    expect(pageRangeLabel(7, 7)).toBe("p. 7");
    expect(pageRangeLabel(7, 9)).toBe("pp. 7–9");
  });
});
