import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { LectureVideoCardProps } from "@/lib/a2ui/schemas";
import { LectureVideoCard, partLabel } from "./LectureVideoCard";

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
  it("shows title, channel, duration and the part label", () => {
    render(<LectureVideoCard {...props} />);
    expect(screen.getByRole("heading", { name: props.title })).toBeInTheDocument();
    expect(screen.getByText("Aswath Damodaran")).toBeInTheDocument();
    expect(screen.getByText("52:10")).toBeInTheDocument();
    expect(screen.getByTestId("lecture-part")).toHaveTextContent("Part 2 of 5");
  });

  it("lists courses as chips and links to the watch URL", () => {
    render(<LectureVideoCard {...props} />);
    const courses = screen.getByRole("list", { name: "Courses" });
    expect(within(courses).getByText("Valuation")).toBeInTheDocument();
    expect(within(courses).getByText("Corporate Finance")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Watch lecture/ });
    expect(link).toHaveAttribute("href", props.sourceUrl);
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("formats the part label with and without a total", () => {
    expect(partLabel(null, 5)).toBeNull();
    expect(partLabel(3, null)).toBe("Part 3");
    expect(partLabel(3, 5)).toBe("Part 3 of 5");
  });
});
