import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { safeHref } from "@/lib/safeHref";
import { assertNoJargon } from "@/test/assertNoJargon";
import { MarkdownAnswer } from "./MarkdownAnswer";

describe("MarkdownAnswer", () => {
  it("renders GFM tables inside an overflow-x-auto wrapper alongside clean finance prose", () => {
    const markdown = [
      "## Financial Summary",
      "",
      "| Metric | Year 1 | Year 2 |",
      "| --- | ---: | ---: |",
      "| Revenue | $120 | $150 |",
      "| Cash flow | $40 | $65 |",
    ].join("\n");

    const { container } = render(<MarkdownAnswer text={markdown} />);

    expect(screen.getByRole("heading", { level: 2, name: "Financial Summary" })).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(table.parentElement).toHaveClass("overflow-x-auto");
    expect(screen.getByRole("columnheader", { name: "Metric" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "$120" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "$65" })).toBeInTheDocument();
    assertNoJargon(container);
  });

  it("renders inline and display KaTeX math while preserving currency dollars as plain text", () => {
    const currencyOnly = render(
      <MarkdownAnswer text="Equity went from $9,585.00 to $15,524 in a year." />,
    );
    expect(currencyOnly.container.querySelectorAll(".katex")).toHaveLength(0);
    expect(currencyOnly.container).toHaveTextContent(
      "Equity went from $9,585.00 to $15,524 in a year.",
    );
    currencyOnly.unmount();

    const mixed = [
      "Costs $5 and grows as $x^2$ with beta $\\beta$.",
      "",
      "$$",
      "WACC = (1-D)k_e + Dk_d(1-t)",
      "$$",
    ].join("\n");

    const { container } = render(<MarkdownAnswer text={mixed} />);
    expect(container.querySelectorAll(".katex").length).toBeGreaterThanOrEqual(3);
    expect(container.querySelector(".katex-display")).not.toBeNull();
    expect(container).toHaveTextContent("Costs $5 and grows as");
  });

  it("strips <u> tags and never renders raw HTML <script> elements", () => {
    const { container } = render(
      <MarkdownAnswer text="<u>Key takeaway</u> and <script>window.__xss = 1</script>." />,
    );

    expect(container.querySelector("u")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(container).toHaveTextContent("Key takeaway");
  });

  it("allows safe http(s) and same-origin links while stripping unsafe href protocols", () => {
    const markdown = [
      "[NYU Stern](https://pages.stern.nyu.edu/~adamodar/)",
      "[Curriculum](/curriculum)",
      "[Bad JS](javascript:alert(1))",
      "[Bad Data](data:text/plain;base64,SGVsbG8=)",
      "[Bad Proto](//evil.example.com/phish)",
      "[Bad Mail](mailto:test@example.com)",
    ].join(" · ");

    const { container } = render(<MarkdownAnswer text={markdown} />);

    const externalLink = screen.getByRole("link", { name: "NYU Stern" });
    expect(externalLink).toHaveAttribute("href", "https://pages.stern.nyu.edu/~adamodar/");
    expect(externalLink).toHaveAttribute("target", "_blank");
    expect(externalLink).toHaveAttribute("rel", "noopener noreferrer");

    const sameOriginLink = screen.getByRole("link", { name: "Curriculum" });
    expect(sameOriginLink).toHaveAttribute("href", "/curriculum");

    expect(screen.queryByRole("link", { name: "Bad JS" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Bad Data" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Bad Proto" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Bad Mail" })).toBeNull();
    expect(screen.getByText("Bad JS").tagName).toBe("SPAN");
    expect(screen.getByText("Bad Data").tagName).toBe("SPAN");
    expect(screen.getByText("Bad Proto").tagName).toBe("SPAN");
    expect(screen.getByText("Bad Mail").tagName).toBe("SPAN");
    expect(container.querySelectorAll("a")).toHaveLength(2);
  });

  it("only renders images served from the /api/bff/api/assets/ prefix and blocks path traversal", () => {
    const markdown = [
      "![Cash flow bridge](/api/bff/api/assets/01/bridge.png)",
      "![Legacy path](/api/rag/api/assets/01/old.png)",
      "![External tracker](https://evil.example.com/pixel.png)",
      "![](https://evil.example.com/empty-alt.png)",
      "![Dot traversal](/api/bff/api/assets/../../api/mastery)",
      "![Encoded traversal](/api/bff/api/assets/%2e%2e/%2e%2e/api/mastery)",
      "![Double slash](/api/bff/api/assets//evil.png)",
      "![Query string](/api/bff/api/assets/01/bridge.png?leak=1)",
    ].join("\n\n");

    const { container } = render(<MarkdownAnswer text={markdown} />);

    const images = container.querySelectorAll("img");
    expect(images).toHaveLength(1);
    expect(images[0]).toHaveAttribute("src", "/api/bff/api/assets/01/bridge.png");
    expect(images[0]).toHaveAttribute("alt", "Cash flow bridge");
    expect(images[0]).toHaveAttribute("loading", "lazy");

    expect(screen.getByText("Legacy path")).toBeInTheDocument();
    expect(screen.getByText("External tracker")).toBeInTheDocument();
    expect(screen.getByText("Dot traversal")).toBeInTheDocument();
    expect(screen.getByText("Encoded traversal")).toBeInTheDocument();
    expect(screen.getByText("Double slash")).toBeInTheDocument();
    expect(screen.getByText("Query string")).toBeInTheDocument();
  });

  it("applies size variants and custom className on the markdown container", () => {
    const { container } = render(
      <MarkdownAnswer text="Compact note." size="sm" className="custom-prose" />,
    );

    const root = container.querySelector("[data-markdown-answer]");
    expect(root).not.toBeNull();
    expect(root).toHaveClass("custom-prose", "text-[13.5px]");
  });
});

describe("safeHref", () => {
  it("accepts trimmed http(s) URLs and single-slash same-origin paths", () => {
    expect(safeHref("https://shipped-it.dev/curriculum")).toBe("https://shipped-it.dev/curriculum");
    expect(safeHref("  http://example.com/path?a=1  ")).toBe("http://example.com/path?a=1");
    expect(safeHref("/learn/session.1_00_preview")).toBe("/learn/session.1_00_preview");
    expect(safeHref(" /curriculum#valuation ")).toBe("/curriculum#valuation");
  });

  it("rejects empty values, dangerous protocols, protocol-relative paths, relative paths, and control chars", () => {
    const rejected = [
      "",
      "   ",
      "javascript:alert(1)",
      "JAVASCRIPT:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "mailto:hello@example.com",
      "vbscript:msgbox(1)",
      "//evil.example.com/login",
      "/\\evil.example.com",
      "relative/path",
      "https://example.com/\x00bad",
      "/learn/\x1fbad",
      "/learn/\x7fbad",
    ];

    for (const candidate of rejected) {
      expect(safeHref(candidate)).toBeUndefined();
    }
  });
});
