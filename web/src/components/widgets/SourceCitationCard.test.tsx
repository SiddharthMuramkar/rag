import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SourceCitationCardProps } from "@/lib/a2ui/schemas";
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

  it("opens the source in a new tab with rel noopener noreferrer", () => {
    render(<SourceCitationCard {...props} />);
    const link = screen.getByRole("link", { name: /Open source/ });
    expect(link).toHaveAttribute("href", props.sourceUrl);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("Inspect calls onAction with inspect_chunk and the chunk id", () => {
    const onAction = vi.fn();
    render(<SourceCitationCard {...props} onAction={onAction} />);
    fireEvent.click(screen.getByRole("button", { name: "Inspect" }));
    expect(onAction).toHaveBeenCalledWith("inspect_chunk", { chunkId: "chunk-slide-22" });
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
