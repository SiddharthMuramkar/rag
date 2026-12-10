import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getTotalUnitCount } from "@/lib/curriculum/curriculum";
import { LandingPage } from "./LandingPage";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("LandingPage", () => {
  it("renders hero headline, Studio CTA, and interactive preview tabs", () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ modules: [], source_kinds: ["slide", "transcript", "image"] }), {
        status: 200,
      }),
    );

    render(<LandingPage />);

    const headline = screen.getByRole("heading", {
      level: 1,
      name: /Master finance,\s*interactively\./i,
    });
    expect(headline).toBeInTheDocument();
    // Sized from the column (cqi), capped so "Master finance," stays on one line.
    expect(headline.className).toContain("clamp(3.25rem,15cqi,7.5rem)");
    expect(screen.getByRole("main")).toHaveAttribute("tabindex", "-1");
    expect(
      screen.getByText(`13 systematic courses · ${getTotalUnitCount()} guided units`),
    ).toBeInTheDocument();

    // WACC calculator tab is default and live-recomputes when slider moves
    const initialWacc = screen.getByTestId("preview-wacc-value").textContent;
    fireEvent.change(screen.getByLabelText("Debt Weight"), { target: { value: "60" } });
    expect(screen.getByTestId("preview-wacc-value").textContent).not.toBe(initialWacc);

    // Switch preview tab to Corporate Life Cycle
    const previewTabs = within(screen.getByRole("tablist", { name: "Preview lessons" }));
    fireEvent.click(previewTabs.getByRole("tab", { name: /Corporate Life Cycle/i }));
    expect(screen.getByText("Financing & Value Levers by Stage")).toBeInTheDocument();

    // Switch preview tab to Post-Class Quiz and grade an option
    fireEvent.click(previewTabs.getByRole("tab", { name: /Post-Class Quiz/i }));
    fireEvent.click(screen.getByRole("button", { name: /Market value of equity/i }));
    expect(screen.getByText(/Correct\./)).toBeInTheDocument();
  });

  it("switches CurriculumBoard tabs across all 3 tracks and links into /learn/[slug]", () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ modules: [], source_kinds: ["slide", "transcript", "image"] }), {
        status: 200,
      }),
    );

    render(<LandingPage />);

    const trackTabs = within(screen.getByRole("tablist", { name: "Curriculum tracks" }));

    // Foundations default
    expect(screen.getByRole("heading", { name: "Accounting 101" })).toBeInTheDocument();

    // Switch to Corporate Finance
    fireEvent.click(trackTabs.getByRole("tab", { name: /Corporate Finance/i }));
    expect(screen.getByRole("heading", { name: "Corporate Finance (Online)" })).toBeInTheDocument();

    // Switch to Valuation & Investing
    fireEvent.click(trackTabs.getByRole("tab", { name: /Valuation & Investing/i }));
    expect(screen.getByRole("heading", { name: "Valuation (Online)" })).toBeInTheDocument();

    const links = screen
      .getAllByRole("link", { name: /Start course|Continue course/i })
      .map((el) => el.getAttribute("href"));
    expect(links).toContain("/learn/valuation-online?lesson=val-online-01-dcf-wacc");

    // Every lesson links straight into Lesson Flow.
    const lessons = within(screen.getByRole("list", { name: "Valuation (Online) lessons" }));
    expect(lessons.getAllByRole("link")).toHaveLength(4);
    expect(lessons.getByRole("link", { name: /Cash Flows/i }).getAttribute("href")).toBe(
      "/learn/valuation-online?lesson=val-online-02-cash-flows",
    );
  });
});
