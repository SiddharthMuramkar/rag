import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarkdownAnswer } from "./MarkdownAnswer";

describe("MarkdownAnswer", () => {
  it("renders GFM emphasis and opens links in a new tab with safe rel", () => {
    render(<MarkdownAnswer text="See the **slides** at [course page](https://example.edu/course)." />);
    expect(screen.getByText("slides").tagName).toBe("STRONG");
    const link = screen.getByRole("link", { name: "course page" });
    expect(link).toHaveAttribute("href", "https://example.edu/course");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("shows currency amounts as text and does not turn them into math", () => {
    const { container } = render(
      <MarkdownAnswer text="Equity rose from $9,585.00 to $15,524 in the example." />,
    );
    expect(container.querySelector(".katex")).toBeNull();
    expect(container.textContent).toContain("$9,585.00");
    expect(container.textContent).toContain("$15,524");
  });

  it("renders inline and display math through KaTeX", () => {
    const { container } = render(
      <MarkdownAnswer text={"Beta is $\\beta$ and\n\n$$\nWACC = (1-D)k_e + Dk_d(1-t)\n$$"} />,
    );
    expect(container.querySelectorAll(".katex").length).toBeGreaterThanOrEqual(2);
    expect(container.querySelector(".katex-display")).not.toBeNull();
  });

  it("removes <u> tags and does not render raw HTML", () => {
    const { container } = render(
      <MarkdownAnswer text={"<u>Underlined</u> idea <script>alert(1)</script>"} />,
    );
    expect(container.querySelector("u")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(container.textContent).toContain("Underlined idea");
  });

  it("drops javascript: link targets", () => {
    const { container } = render(<MarkdownAnswer text="[click](javascript:alert(1))" />);
    expect(container.querySelector('a[href^="javascript:"]')).toBeNull();
  });

  it("wraps GFM tables and pre blocks in horizontally scrollable overscroll-contained containers", () => {
    const { container } = render(
      <MarkdownAnswer
        text={"| Year | Value |\n| --- | --- |\n| 1 | $2 |\n\n```\nconst wacc = 0.085;\n```"}
      />,
    );
    const table = container.querySelector("table");
    expect(table).not.toBeNull();
    expect(table?.parentElement).toHaveClass("overflow-x-auto", "overscroll-x-contain");
    expect(screen.getByRole("columnheader", { name: "Year" })).toBeInTheDocument();

    const pre = container.querySelector("pre");
    expect(pre).not.toBeNull();
    expect(pre).toHaveClass("overflow-x-auto", "overscroll-x-contain");
  });

  it("renders readable 14px mobile size for sm prose and breakable inline code", () => {
    const { container } = render(
      <MarkdownAnswer size="sm" text="Check `VERY_LONG_CONTINUOUS_IDENTIFIER_FOR_MOBILE`." />,
    );
    const root = container.querySelector("[data-markdown-answer]");
    expect(root?.className).toContain("text-[14px]");
    expect(root?.className).toContain("[&_code]:wrap-anywhere");
  });

  it("renders no img for an external image and shows its alt text instead", () => {
    const { container } = render(
      <MarkdownAnswer text="Chart: ![revenue chart](https://tracker.example.com/pixel.png)" />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector('img[src="https://tracker.example.com/pixel.png"]')).toBeNull();
    expect(container.textContent).toContain("revenue chart");
  });

  it("renders a tap-to-lightbox portal modal for BFF images and closes on button or Escape", () => {
    const { container } = render(
      <MarkdownAnswer text="![Slide 3](/api/rag/api/assets/course/slides/session3.png)" />,
    );
    const image = container.querySelector("img");
    expect(image).not.toBeNull();
    expect(image).toHaveAttribute("src", "/api/rag/api/assets/course/slides/session3.png");
    expect(image).toHaveAttribute("alt", "Slide 3");

    // Tap to open portal lightbox
    const expandButton = screen.getByRole("button", { name: "Expand Slide 3" });
    fireEvent.click(expandButton);

    const dialog = screen.getByTestId("markdown-image-lightbox");
    expect(dialog).toHaveAttribute("role", "dialog");
    expect(within(dialog).getByRole("img", { name: "Slide 3" })).toHaveAttribute(
      "src",
      "/api/rag/api/assets/course/slides/session3.png",
    );
    const closeButton = within(dialog).getByRole("button", { name: "Close image preview" });
    expect(closeButton.className).toContain("min-h-[44px]");
    expect(closeButton.className).toContain("min-w-[44px]");

    // Close via button
    fireEvent.click(closeButton);
    expect(screen.queryByTestId("markdown-image-lightbox")).not.toBeInTheDocument();

    // Reopen and close via Escape
    fireEvent.click(expandButton);
    expect(screen.getByTestId("markdown-image-lightbox")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("markdown-image-lightbox")).not.toBeInTheDocument();
  });

  it("drops links that the safe href check rejects, keeping their text", () => {
    const { container } = render(
      <MarkdownAnswer text="Ask [the team](mailto:team@example.com) or read [the course](/course/1)." />,
    );
    expect(container.querySelectorAll("a")).toHaveLength(1);
    expect(container.querySelector('a[href^="mailto:"]')).toBeNull();
    expect(container.textContent).toContain("the team");
    expect(screen.getByRole("link", { name: "the course" })).toHaveAttribute("href", "/course/1");
  });
});
