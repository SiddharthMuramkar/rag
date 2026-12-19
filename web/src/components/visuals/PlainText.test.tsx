import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { assertNoJargon } from "@/test/assertNoJargon";
import { PlainAbbrev, PlainText } from "./PlainText";

describe("PlainText and PlainAbbrev", () => {
  it("automatically wraps finance abbreviations with accessible plain-English tooltips", () => {
    const { container } = render(
      <p>
        <PlainText text="Compare OCF and ROIC using the 10-K filing." />
      </p>,
    );

    const ocf = screen.getByText("OCF");
    expect(ocf.tagName).toBe("ABBR");
    expect(ocf).toHaveAttribute("aria-label", expect.stringContaining("Operating Cash Flow"));

    // Hover opens tooltip
    fireEvent.mouseEnter(ocf.parentElement!);
    const tooltip = screen.getByRole("tooltip");
    expect(tooltip).toHaveTextContent(/Operating Cash Flow/);

    // Escape closes tooltip
    fireEvent.keyDown(ocf, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    // Keyboard Enter toggles tooltip
    fireEvent.keyDown(ocf, { key: "Enter" });
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    fireEvent.keyDown(ocf, { key: " " });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    assertNoJargon(container);
  });

  it("supports custom expansion overrides on PlainAbbrev without leaking jargon", () => {
    const { container } = render(
      <PlainAbbrev term="FCF" expansion="Operating cash minus capital spending" />,
    );
    const chip = screen.getByText("FCF");
    fireEvent.focus(chip);
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      "Operating cash minus capital spending",
    );
    fireEvent.blur(chip);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    assertNoJargon(container);
  });
});
