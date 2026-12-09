import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { SlideDeckViewerProps } from "@/lib/a2ui/schemas";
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
  it("renders the slide image with the asset URL", () => {
    render(<SlideDeckViewer {...props} />);
    const image = screen.getByRole("img");
    expect(image).toHaveAttribute("src", props.assetUrl);
    expect(image).toHaveAttribute("alt", "Slide 10 from Foundations of Finance");
    expect(screen.queryByTestId("slide-placeholder")).not.toBeInTheDocument();
  });

  it("shows the placeholder with chunk id, page and PDF link when the image fails", () => {
    render(<SlideDeckViewer {...props} />);
    fireEvent.error(screen.getByRole("img"));

    const placeholder = screen.getByTestId("slide-placeholder");
    expect(within(placeholder).getByText("slide-0010")).toBeInTheDocument();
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
    expect(within(screen.getByTestId("slide-placeholder")).getByText("slide-0010")).toBeInTheDocument();
  });

  it("shows a text note instead of a link when the source URL is unsafe", () => {
    render(<SlideDeckViewer {...props} sourceUrl="javascript:alert(1)" />);
    fireEvent.error(screen.getByRole("img"));
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("No PDF link for this slide.")).toBeInTheDocument();
  });
});
