import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import HowItWorksPage, { metadata } from "@/app/how-it-works/page";

const BANNED_JARGON = [
  /Grounded Chunks/i,
  /Slide Renders/i,
  /AI Capabilities/i,
  /Pydantic AI/i,
  /\bA2UI\b/,
  /GroundingGuardrailCapability|PedagogyHooksCapability|AdaptiveConfusionCapability/,
  /sources-surface|widgets-surface/,
  /WorkOS/i,
  /Neon Postgres/i,
  /10,503/,
  /Open Lesson Studio/i,
  /Test all 17 live widgets/i,
];

describe("HowItWorksPage (/how-it-works)", () => {
  it("exports plain-English metadata and renders all 4 human sections with zero engineering jargon", () => {
    expect(metadata.title).toBe("How It Works — Learn Finance Step by Step · Diversified");

    const { container } = render(<HowItWorksPage />);

    // Section 1: Plain-English Hero + 4 Calm Human Stats
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /A calmer way to\s*truly learn finance\./i,
      }),
    ).toBeInTheDocument();

    const hero = within(screen.getByRole("region", { name: "How It Works overview" }));
    expect(hero.getByText("Courses")).toBeInTheDocument();
    expect(hero.getByText("7")).toBeInTheDocument();
    expect(hero.getByText("Guided Lessons")).toBeInTheDocument();
    expect(hero.getByText("45")).toBeInTheDocument();
    expect(hero.getByText("Exam Questions")).toBeInTheDocument();
    expect(hero.getByText("559")).toBeInTheDocument();
    expect(hero.getByText("Course Grounding")).toBeInTheDocument();
    expect(hero.getByText("100%")).toBeInTheDocument();
    expect(hero.getByRole("link", { name: "Start Course 1: Accounting" })).toHaveAttribute(
      "href",
      "/learn/accounting",
    );
    expect(hero.getByRole("link", { name: "Browse the 7 courses" })).toHaveAttribute(
      "href",
      "/curriculum",
    );

    // Section 2: Inside One 25-Minute Lesson (4 beats)
    const walkthrough = within(
      screen.getByRole("region", {
        name: /Four calm beats from first question to real confidence\./i,
      }),
    );
    expect(walkthrough.getByText("Warm welcome & everyday hook")).toBeInTheDocument();
    expect(walkthrough.getByText("Interactive model you manipulate")).toBeInTheDocument();
    expect(
      walkthrough.getByText('Tap "I don\'t understand" for a simpler angle'),
    ).toBeInTheDocument();
    expect(walkthrough.getByText("Real exam check with instant feedback")).toBeInTheDocument();

    // Section 3: Deduplicated standalone Interactive Honesty Demo (without redundant self-link or comparison table)
    expect(screen.queryByText("Generic AI Chat")).toBeNull();
    const honesty = within(
      screen.getByRole("region", {
        name: "The Honesty Promise",
      }),
    );
    const promptGroup = within(honesty.getByRole("group", { name: "Compare tutor answers" }));
    const stockTipBtn = promptGroup.getByRole("button", {
      name: /Should I buy Nvidia before earnings\?/i,
    });
    const output = honesty.getByRole("status");
    expect(output).toHaveTextContent("Grounded in NYU Stern lectures");

    fireEvent.click(stockTipBtn);
    expect(output).toHaveTextContent("Principled boundary · No stock tips");
    expect(within(output).queryByRole("link", { name: /See how lessons work/i })).toBeNull();
    expect(output.textContent).not.toMatch(/\[\d+\]/);

    // Section 4: About Prof. Damodaran & NYU Stern + Shared ClosingCtaBand
    const about = within(
      screen.getByRole("region", {
        name: /Built on Prof\. Aswath Damodaran's NYU Stern teaching\./i,
      }),
    );
    expect(about.getByText(/Dean of Valuation/i)).toBeInTheDocument();
    expect(about.getByText(/Free to start · Sign in with Google\./i)).toBeInTheDocument();
    expect(about.getByRole("link", { name: "Start Course 1: Accounting" })).toHaveAttribute(
      "href",
      "/learn/accounting",
    );
    expect(about.getByRole("link", { name: "Explore all 45 lessons" })).toHaveAttribute(
      "href",
      "/curriculum",
    );

    // Zero banned jargon or /widgets links
    const fullText = container.textContent ?? "";
    for (const pattern of BANNED_JARGON) {
      expect(fullText).not.toMatch(pattern);
    }
    const allLinks = container.querySelectorAll<HTMLAnchorElement>("a[href]");
    for (const link of allLinks) {
      expect(link.getAttribute("href")).not.toBe("/widgets");
    }
  });
});
