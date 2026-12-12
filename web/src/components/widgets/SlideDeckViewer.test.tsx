import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SlideDeckViewerProps, SlideFrame } from "@/lib/a2ui/schemas";
import { _resetHapticThrottleForTests } from "@/lib/ios/haptics";
import { SlideDeckViewer } from "./SlideDeckViewer";

const props: SlideDeckViewerProps = {
  chunkId: "slide-0010",
  imagePath: "assets/03-Foundations-of-Finance/slides/session10.pdf-0010.png",
  assetUrl: "/api/rag/api/assets/03-Foundations-of-Finance/slides/session10.pdf-0010.png",
  page: 10,
  module: "foundations-of-finance",
  moduleLabel: "Foundations of Finance",
  sourceId: "src-42",
  imageDescription: "Table of bond ratings by coverage ratio.",
  sourceUrl: "https://example.edu/session10.pdf",
};

describe("SlideDeckViewer", () => {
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
    vi.restoreAllMocks();
  });

  it("renders the slide image with the asset URL, 60dvh cap, data-slide-canvas, and always-accessible Open PDF", () => {
    const { container } = render(<SlideDeckViewer {...props} />);
    const image = screen.getByRole("img");
    expect(image).toHaveAttribute("src", props.assetUrl);
    expect(image).toHaveAttribute("alt", "Slide 10 from Foundations of Finance");
    expect(image.className).toContain("max-h-[min(60dvh,520px)]");
    expect(container.querySelector("[data-slide-canvas]")).toBeInTheDocument();
    expect(screen.queryByTestId("slide-placeholder")).not.toBeInTheDocument();
    const pdfLink = screen.getByRole("link", { name: /Open PDF/ });
    expect(pdfLink).toHaveAttribute("href", props.sourceUrl);
    expect(pdfLink.className).toContain("min-h-[44px]");
  });

  it("shows the placeholder with page, slide notes and PDF link when the image fails, keeping chunkId only on data-chunk-id", () => {
    const { container } = render(<SlideDeckViewer {...props} />);
    fireEvent.error(screen.getByRole("img"));

    expect(container.querySelector('[data-chunk-id="slide-0010"]')).toBeInTheDocument();
    const placeholder = screen.getByTestId("slide-placeholder");
    expect(within(placeholder).queryByText("slide-0010")).toBeNull();
    expect(within(placeholder).getByText("10")).toBeInTheDocument();
    expect(within(placeholder).getByText(props.imageDescription)).toBeInTheDocument();
    const link = within(placeholder).getByRole("link", { name: /Open PDF/ });
    expect(link).toHaveAttribute("href", "https://example.edu/session10.pdf");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("resets the error when assetUrl changes", () => {
    const { rerender } = render(<SlideDeckViewer {...props} />);
    fireEvent.error(screen.getByRole("img"));
    expect(screen.getByTestId("slide-placeholder")).toBeInTheDocument();

    rerender(<SlideDeckViewer {...props} assetUrl="/api/rag/api/assets/03/slides/other.png" />);
    expect(screen.queryByTestId("slide-placeholder")).not.toBeInTheDocument();
    expect(screen.getByRole("img")).toHaveAttribute("src", "/api/rag/api/assets/03/slides/other.png");
  });

  it("shows the placeholder straight away when there is no asset URL", () => {
    render(<SlideDeckViewer {...props} assetUrl="" />);
    expect(screen.getByTestId("slide-placeholder")).toBeInTheDocument();
  });

  it("renders no img for an off-origin asset URL and shows the placeholder", () => {
    const offOrigin = "https://tracker.example.com/slide.png";
    const { container } = render(<SlideDeckViewer {...props} assetUrl={offOrigin} />);
    expect(container.querySelector(`img[src="${offOrigin}"]`)).toBeNull();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByTestId("slide-placeholder")).toBeInTheDocument();
    expect(container.querySelector('[data-chunk-id="slide-0010"]')).toBeInTheDocument();
    expect(within(screen.getByTestId("slide-placeholder")).queryByText("slide-0010")).toBeNull();
  });

  it("shows a text note instead of a link when the source URL is unsafe", () => {
    render(<SlideDeckViewer {...props} sourceUrl="javascript:alert(1)" />);
    fireEvent.error(screen.getByRole("img"));
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("No PDF link for this slide.")).toBeInTheDocument();
  });

  describe("with a deck of slides", () => {
    const frame = (page: number, caption = ""): SlideFrame => ({
      imagePath: `assets/03-Foundations-of-Finance/slides/session10.pdf-00${page}.png`,
      assetUrl: `/api/rag/api/assets/03-Foundations-of-Finance/slides/session10.pdf-00${page}.png`,
      page,
      caption,
    });
    const slides = [frame(10, "Bond ratings by coverage ratio."), frame(11, "Spreads by rating."), frame(12), frame(13)];
    const deckProps: SlideDeckViewerProps = { ...props, slides };

    it("shows the first slide with a counter and a thumbnail per slide", () => {
      render(<SlideDeckViewer {...deckProps} />);
      expect(screen.getByRole("img", { name: "Slide 10 from Foundations of Finance" })).toHaveAttribute(
        "src",
        slides[0].assetUrl,
      );
      expect(screen.getByTestId("slide-counter")).toHaveTextContent("Slide 1 of 4");
      const thumbnails = within(screen.getByTestId("slide-thumbnails")).getAllByRole("button");
      expect(thumbnails.map((button) => button.getAttribute("aria-label"))).toEqual([
        "Show slide 1, page 10",
        "Show slide 2, page 11",
        "Show slide 3, page 12",
        "Show slide 4, page 13",
      ]);
      expect(thumbnails[0]).toHaveAttribute("aria-current", "true");
      expect(screen.getAllByRole("img")).toHaveLength(1); // thumbnails are decorative: their buttons are labelled
      expect(screen.getByRole("button", { name: "Previous slide" })).toBeDisabled();
    });

    it("moves to a slide when its thumbnail is clicked and triggers selection haptic", () => {
      render(<SlideDeckViewer {...deckProps} />);
      fireEvent.click(screen.getByRole("button", { name: "Show slide 3, page 12" }));

      expect(screen.getByRole("img", { name: "Slide 12 from Foundations of Finance" })).toHaveAttribute(
        "src",
        slides[2].assetUrl,
      );
      expect(screen.getByTestId("slide-counter")).toHaveTextContent("Slide 3 of 4");
      expect(screen.getByRole("button", { name: "Show slide 3, page 12" })).toHaveAttribute("aria-current", "true");
      expect(screen.getByRole("button", { name: "Show slide 1, page 10" })).not.toHaveAttribute("aria-current");
      expect(postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ method: "haptics.trigger", payload: { pattern: "selection" } }),
      );
    });

    it("navigates on horizontal touch swipe exceeding threshold and ignores vertical gestures", () => {
      const { container } = render(<SlideDeckViewer {...deckProps} />);
      const canvas = container.querySelector("[data-slide-canvas]") as HTMLElement;

      // Vertical scroll gesture should NOT switch slide
      fireEvent.touchStart(canvas, { touches: [{ clientX: 200, clientY: 100 }] });
      fireEvent.touchEnd(canvas, { changedTouches: [{ clientX: 190, clientY: 180 }] });
      expect(screen.getByTestId("slide-counter")).toHaveTextContent("Slide 1 of 4");

      // Left swipe (dx = -80) advances to slide 2
      fireEvent.touchStart(canvas, { touches: [{ clientX: 240, clientY: 100 }] });
      fireEvent.touchEnd(canvas, { changedTouches: [{ clientX: 160, clientY: 105 }] });
      expect(screen.getByTestId("slide-counter")).toHaveTextContent("Slide 2 of 4");

      // Right swipe (dx = +80) goes back to slide 1
      fireEvent.touchStart(canvas, { touches: [{ clientX: 120, clientY: 100 }] });
      fireEvent.touchEnd(canvas, { changedTouches: [{ clientX: 200, clientY: 102 }] });
      expect(screen.getByTestId("slide-counter")).toHaveTextContent("Slide 1 of 4");
    });

    it("opens React Portal fullscreen lightbox with double-tap zoom, pinch zoom, pan, notes drawer, and safe-area close", () => {
      render(<SlideDeckViewer {...deckProps} />);

      fireEvent.click(screen.getByRole("button", { name: "Open slide fullscreen" }));
      const lightbox = screen.getByTestId("slide-lightbox");
      expect(lightbox).toHaveAttribute("role", "dialog");
      expect(within(lightbox).getByTestId("lightbox-slide-counter")).toHaveTextContent("Slide 1 of 4");

      const closeBtn = within(lightbox).getByRole("button", { name: "Close fullscreen slide" });
      expect(closeBtn.className).toContain("min-h-[44px]");
      expect(closeBtn.className).toContain("min-w-[44px]");

      // Double-click toggles 1x <-> 2.2x zoom
      const stage = within(lightbox).getByTestId("slide-lightbox-stage");
      fireEvent.doubleClick(stage);
      expect(within(lightbox).getByTestId("lightbox-zoom-level")).toHaveTextContent("220%");

      // Pan while zoomed
      fireEvent.touchStart(stage, { touches: [{ clientX: 100, clientY: 100 }] });
      fireEvent.touchMove(stage, { touches: [{ clientX: 140, clientY: 120 }] });
      fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 140, clientY: 120 }] });

      // Double-click resets zoom to 1x
      fireEvent.doubleClick(stage);
      expect(within(lightbox).queryByTestId("lightbox-zoom-level")).not.toBeInTheDocument();

      // 2-finger pinch zoom from 100px to 200px => 200%
      fireEvent.touchStart(stage, {
        touches: [
          { clientX: 100, clientY: 100 },
          { clientX: 200, clientY: 100 },
        ],
      });
      fireEvent.touchMove(stage, {
        touches: [
          { clientX: 50, clientY: 100 },
          { clientX: 250, clientY: 100 },
        ],
      });
      fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 250, clientY: 100 }] });
      expect(within(lightbox).getByTestId("lightbox-zoom-level")).toHaveTextContent("200%");

      // Notes drawer inside lightbox
      fireEvent.click(within(lightbox).getByRole("button", { name: /Slide notes/ }));
      expect(within(lightbox).getByTestId("lightbox-slide-notes")).toHaveTextContent("Bond ratings by coverage ratio.");

      // Keyboard navigation inside lightbox resets zoom and switches slide
      fireEvent.keyDown(document, { key: "ArrowRight" });
      expect(within(lightbox).getByTestId("lightbox-slide-counter")).toHaveTextContent("Slide 2 of 4");
      expect(within(lightbox).queryByTestId("lightbox-zoom-level")).not.toBeInTheDocument();

      // Close via Escape
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByTestId("slide-lightbox")).not.toBeInTheDocument();
    });

    it("pages with the previous and next buttons and the arrow, Home and End keys", () => {
      render(<SlideDeckViewer {...deckProps} />);
      const next = screen.getByRole("button", { name: "Next slide" });
      fireEvent.click(next);
      expect(screen.getByTestId("slide-counter")).toHaveTextContent("Slide 2 of 4");

      fireEvent.keyDown(next, { key: "ArrowRight" });
      expect(screen.getByTestId("slide-counter")).toHaveTextContent("Slide 3 of 4");
      fireEvent.keyDown(next, { key: "End" });
      expect(screen.getByTestId("slide-counter")).toHaveTextContent("Slide 4 of 4");
      expect(next).toBeDisabled();
      fireEvent.keyDown(screen.getByRole("button", { name: "Previous slide" }), { key: "ArrowLeft" });
      expect(screen.getByTestId("slide-counter")).toHaveTextContent("Slide 3 of 4");
      fireEvent.keyDown(screen.getByRole("button", { name: "Previous slide" }), { key: "Home" });
      expect(screen.getByTestId("slide-counter")).toHaveTextContent("Slide 1 of 4");
    });

    it("keeps each slide's vision notes collapsed until asked for", () => {
      render(<SlideDeckViewer {...deckProps} />);
      const toggle = screen.getByRole("button", { name: /Show slide notes/ });
      const notes = screen.getByTestId("slide-notes");
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(toggle).toHaveAttribute("aria-controls", notes.id);
      expect(notes).not.toBeVisible();

      fireEvent.click(toggle);
      expect(toggle).toHaveAttribute("aria-expanded", "true");
      expect(notes).toBeVisible();
      expect(notes).toHaveTextContent("Bond ratings by coverage ratio.");

      fireEvent.click(screen.getByRole("button", { name: "Next slide" }));
      expect(screen.getByTestId("slide-notes")).toHaveTextContent("Spreads by rating.");
      fireEvent.click(screen.getByRole("button", { name: "Next slide" }));
      expect(screen.queryByTestId("slide-notes")).not.toBeInTheDocument(); // slide 12 has no notes
    });

    it("shows a failed slide as its placeholder and its thumbnail as its page", () => {
      const { container } = render(<SlideDeckViewer {...deckProps} />);
      const secondThumbnail = container.querySelector(`img[src="${slides[1].assetUrl}"]`);
      expect(secondThumbnail).not.toBeNull();
      fireEvent.error(secondThumbnail as Element);

      const button = screen.getByRole("button", { name: "Show slide 2, page 11" });
      expect(button).toHaveTextContent("p. 11");
      fireEvent.click(button);
      const placeholder = screen.getByTestId("slide-placeholder");
      expect(within(placeholder).getByText("11")).toBeInTheDocument();
      expect(within(placeholder).getByText("Spreads by rating.")).toBeInTheDocument();
      expect(screen.getByTestId("slide-counter")).toHaveTextContent("Slide 2 of 4"); // the deck still pages
    });

    it("never requests an off-origin slide in a deck", () => {
      const offOrigin = "https://tracker.example.com/slide.png";
      const mixed = [slides[0], { ...slides[1], assetUrl: offOrigin }];
      const { container } = render(<SlideDeckViewer {...props} slides={mixed} />);

      expect(container.querySelector(`img[src="${offOrigin}"]`)).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Show slide 2, page 11" }));
      expect(screen.getByTestId("slide-placeholder")).toBeInTheDocument();
    });

    it("starts a new deck at its first slide", () => {
      const { rerender } = render(<SlideDeckViewer {...deckProps} />);
      fireEvent.click(screen.getByRole("button", { name: "Show slide 4, page 13" }));
      expect(screen.getByTestId("slide-counter")).toHaveTextContent("Slide 4 of 4");

      rerender(<SlideDeckViewer {...deckProps} slides={[frame(20), frame(21)]} />);
      expect(screen.getByTestId("slide-counter")).toHaveTextContent("Slide 1 of 2");
      expect(screen.getByRole("img", { name: "Slide 20 from Foundations of Finance" })).toBeInTheDocument();
    });

    it("shows one slide without a deck's controls", () => {
      render(<SlideDeckViewer {...props} slides={[slides[0]]} />);
      expect(screen.queryByTestId("slide-counter")).not.toBeInTheDocument();
      expect(screen.queryByTestId("slide-thumbnails")).not.toBeInTheDocument();
      expect(screen.getByRole("img")).toHaveAttribute("src", props.assetUrl);
    });
  });
});
