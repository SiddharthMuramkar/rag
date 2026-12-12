import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LectureVideoCardProps } from "@/lib/a2ui/schemas";
import { _resetHapticThrottleForTests } from "@/lib/ios/haptics";
import {
  buildYouTubeEmbedUrl,
  formatTimestamp,
  LectureVideoCard,
  parseTimestampValue,
  parseYouTubeTimestamp,
  partLabel,
  resolveYouTubeVideoId,
} from "./LectureVideoCard";

const props: LectureVideoCardProps = {
  chunkId: "chunk-tr-88",
  videoId: "abc123XYZ",
  title: "Valuation: Discounted Cash Flow",
  sourceUrl: "https://www.youtube.com/watch?v=abc123XYZ&t=120",
  duration: "52:10",
  channel: "Aswath Damodaran",
  module: "valuation-mba-2025",
  moduleLabel: "Valuation MBA 2025",
  chunkNo: 2,
  chunkCount: 5,
  courses: ["Valuation", "Corporate Finance"],
};

describe("LectureVideoCard", () => {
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
  });

  it("shows title, channel, duration and the part label", () => {
    render(<LectureVideoCard {...props} />);
    expect(screen.getByRole("heading", { name: props.title })).toBeInTheDocument();
    expect(screen.getByText("Aswath Damodaran")).toBeInTheDocument();
    expect(screen.getAllByText("52:10").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId("lecture-part")).toHaveTextContent("Part 2 of 5");
  });

  it("lists courses as chips and links to the YouTube fallback with >=44px touch target", () => {
    render(<LectureVideoCard {...props} />);
    const courses = screen.getByRole("list", { name: "Courses" });
    expect(within(courses).getByText("Valuation")).toBeInTheDocument();
    expect(within(courses).getByText("Corporate Finance")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Open in YouTube/ });
    expect(link).toHaveAttribute("href", props.sourceUrl);
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link.className).toContain("min-h-[44px]");
  });

  it("renders a privacy-preserving 16:9 poster facade before tap and mounts youtube-nocookie iframe on tap with impact_light haptic", () => {
    const { container } = render(<LectureVideoCard {...props} />);
    expect(container.querySelector("iframe")).toBeNull();

    const poster = screen.getByTestId("lecture-poster");
    expect(poster).toHaveTextContent("Starts at 2:00");
    fireEvent.click(poster);

    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "haptics.trigger",
        payload: { pattern: "impact_light" },
      }),
    );

    const iframe = container.querySelector("iframe");
    expect(iframe).not.toBeNull();
    expect(iframe).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/abc123XYZ?playsinline=1&rel=0&modestbranding=1&start=120",
    );
    expect(iframe).toHaveAttribute(
      "allow",
      "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture",
    );
    expect(iframe).toHaveAttribute("allowfullscreen");

    // Closing the inline player returns to the poster facade
    fireEvent.click(screen.getByRole("button", { name: /Close player/ }));
    expect(container.querySelector("iframe")).toBeNull();
    expect(screen.getByTestId("lecture-poster")).toBeInTheDocument();
  });

  it("falls back cleanly when videoId and sourceUrl are empty", () => {
    render(<LectureVideoCard {...props} videoId="" sourceUrl="" />);
    expect(screen.queryByTestId("lecture-poster")).not.toBeInTheDocument();
    expect(screen.getByText("No video link")).toBeInTheDocument();
  });

  it("parses t= and start= YouTube timestamps in numeric, s, m/s, and h/m/s formats", () => {
    expect(parseTimestampValue("123")).toBe(123);
    expect(parseTimestampValue("123s")).toBe(123);
    expect(parseTimestampValue("1m30s")).toBe(90);
    expect(parseTimestampValue("1h2m3s")).toBe(3723);
    expect(parseTimestampValue("0")).toBeNull();
    expect(parseTimestampValue("invalid")).toBeNull();

    expect(parseYouTubeTimestamp("https://www.youtube.com/watch?v=abc123XYZ&t=1m30s")).toBe(90);
    expect(parseYouTubeTimestamp("https://youtu.be/abc123XYZ?start=45")).toBe(45);
    expect(parseYouTubeTimestamp("https://www.youtube.com/watch?v=abc123XYZ&t=1h2m3s")).toBe(3723);
    expect(parseYouTubeTimestamp("https://www.youtube.com/watch?v=abc123XYZ#t=75s")).toBe(75);
    expect(parseYouTubeTimestamp("javascript:alert(1)")).toBeNull();

    expect(formatTimestamp(90)).toBe("1:30");
    expect(formatTimestamp(3723)).toBe("1:02:03");
    expect(resolveYouTubeVideoId("", "https://youtu.be/dQw4w9WgXcQ?t=12")).toBe("dQw4w9WgXcQ");
    expect(buildYouTubeEmbedUrl("abc123XYZ", null)).toBe(
      "https://www.youtube-nocookie.com/embed/abc123XYZ?playsinline=1&rel=0&modestbranding=1",
    );
  });

  it("formats the part label with and without a total", () => {
    expect(partLabel(null, 5)).toBeNull();
    expect(partLabel(3, null)).toBe("Part 3");
    expect(partLabel(3, 5)).toBe("Part 3 of 5");
  });
});
