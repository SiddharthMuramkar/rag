import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as howItWorksPageModule from "@/app/how-it-works/page";
import HowItWorksPage, { metadata } from "@/app/how-it-works/page";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";
import { NAV } from "@/copy/glass/strings";
import {
  ACCOUNTING_OVERVIEW_HREF,
  BETA_VALUATOR_HREF,
  COURSE_STATS,
  CURRICULUM_HREF,
  FIRST_LESSON_HREF,
  lessonHref,
} from "@/lib/curriculum/courseCatalog";
import { loadLesson } from "@/lib/lessons";
import { assertNoJargon } from "@/test/assertNoJargon";
import { ClinicPaymentDemo, type ClinicShowcaseItem } from "./ClinicPaymentDemo";

vi.mock("next/navigation", () => ({
  usePathname: () => "/how-it-works",
}));

const GUEST: DiversifiedAuthState = { enabled: true, loading: false, user: null };

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(prefers-reduced-motion: reduce)",
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ClinicPaymentDemo", () => {
  it("mounts the real clinic profit-vs-cash SceneView, toggles bank cash while keeping profit at $18,000, and has zero jargon", async () => {
    const lesson = await loadLesson("1_01_financial_statements_overview");
    expect(lesson).not.toBeNull();
    const clinicScene = lesson!.steps[0].scene;

    const { container } = render(<ClinicPaymentDemo scene={clinicScene} />);
    assertNoJargon(container);

    const figure = screen.getByRole("figure", { name: clinicScene.title });
    expect(figure).toBeInTheDocument();
    expect(figure).toHaveAttribute("data-kind", "bridge");
    expect(screen.getByText("Neighborhood Clinic · Month 1")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open this full lesson" })).toHaveAttribute(
      "href",
      ACCOUNTING_OVERVIEW_HREF,
    );

    const paidSwitch = within(figure).getByRole("switch", {
      name: "Every patient pays on the day",
    });
    expect(paidSwitch).toHaveAttribute("aria-checked", "false");
    expect(figure).toHaveTextContent("$83,000");
    expect(figure).toHaveTextContent("$18,000");
    expect(figure.querySelector(".scene-task")).toHaveAttribute("data-done", "false");

    fireEvent.click(paidSwitch);
    expect(paidSwitch).toHaveAttribute("aria-checked", "true");
    expect(figure).toHaveTextContent("Bills paid today");
    expect(figure).toHaveTextContent("You still made $18,000");
    expect(figure.querySelector(".scene-task")).toHaveAttribute("data-done", "true");
    await waitFor(() => {
      expect(figure).toHaveTextContent("$103,000");
    });
    assertNoJargon(container);

    fireEvent.click(paidSwitch);
    expect(paidSwitch).toHaveAttribute("aria-checked", "false");
    expect(figure).toHaveTextContent("Waiting for $20,000");
    await waitFor(() => {
      expect(figure).toHaveTextContent("$83,000");
    });
  });

  it("renders a working fallback clinic SceneView when called without props", async () => {
    const { container } = render(<ClinicPaymentDemo />);
    assertNoJargon(container);

    const figure = screen.getByRole("figure", {
      name: "Follow the clinic's money for a month",
    });
    const paidSwitch = within(figure).getByRole("switch", {
      name: "Every patient pays on the day",
    });
    expect(paidSwitch).toHaveAttribute("aria-checked", "false");
    expect(figure).toHaveTextContent("$83,000");

    fireEvent.click(paidSwitch);
    expect(paidSwitch).toHaveAttribute("aria-checked", "true");
    expect(figure).toHaveTextContent("Bills paid today");
    await waitFor(() => {
      expect(figure).toHaveTextContent("$103,000");
    });
    assertNoJargon(container);
  });

  it("switches cleanly between companion clinic scenes with click and keyboard navigation", async () => {
    const lesson = await loadLesson("1_01_financial_statements_overview");
    expect(lesson).not.toBeNull();
    const [invoiceStep, statementsStep] = lesson!.steps;

    const extraScenes: readonly ClinicShowcaseItem[] = [
      {
        id: "clinic-three-pages",
        label: "Three financial pages",
        badge: "Neighborhood Clinic · Same Month",
        description: ["See the same month on all three financial statements."],
        scene: statementsStep.scene,
        lessonHref: lessonHref(lesson!.session_id, statementsStep.step),
        lessonLabel: "Try this step in the lesson",
      },
    ];

    const { container } = render(
      <ClinicPaymentDemo scene={invoiceStep.scene} extraScenes={extraScenes} />,
    );
    assertNoJargon(container);

    const cashTab = screen.getByRole("tab", { name: "Cash vs. profit" });
    const pagesTab = screen.getByRole("tab", { name: "Three financial pages" });
    expect(cashTab).toHaveAttribute("aria-selected", "true");
    expect(pagesTab).toHaveAttribute("aria-selected", "false");

    fireEvent.keyDown(cashTab, { key: "ArrowRight" });
    expect(pagesTab).toHaveAttribute("aria-selected", "true");
    expect(cashTab).toHaveAttribute("aria-selected", "false");

    const receiptFigure = screen.getByRole("figure", { name: statementsStep.scene.title });
    expect(receiptFigure).toHaveAttribute("data-kind", "receipt");
    const cashFlowRadio = within(receiptFigure).getByRole("radio", { name: "Where cash went" });
    fireEvent.click(cashFlowRadio);
    expect(cashFlowRadio).toHaveAttribute("aria-checked", "true");
    expect(receiptFigure).toHaveTextContent("down $17,000");
    assertNoJargon(container);

    fireEvent.click(cashTab);
    expect(cashTab).toHaveAttribute("aria-selected", "true");
    expect(
      screen.getByRole("figure", { name: invoiceStep.scene.title }),
    ).toBeInTheDocument();
  });
});

describe("HowItWorksPage (/how-it-works)", () => {
  it("exports canonical SEO metadata and zero Next.js cacheComponents segment exports", () => {
    expect(metadata.alternates?.canonical).toBe("/how-it-works");
    expect(metadata.title).toContain("How It Works");
    expect(String(metadata.description)).not.toMatch(/\b(136|681|Studio)\b/);
    expect("runtime" in howItWorksPageModule).toBe(false);
    expect("dynamic" in howItWorksPageModule).toBe(false);
  });

  it("renders the Liquid Glass shell, real SceneView walkthrough pictures, true counts, and zero banned jargon", async () => {
    const pageElement = await HowItWorksPage();
    const { container } = render(
      <DiversifiedAuthContext.Provider value={GUEST}>{pageElement}</DiversifiedAuthContext.Provider>,
    );

    const header = screen.getByRole("banner");
    expect(header).toHaveClass("rex-glass-nav", "lg-glass-bar");
    expect(
      within(screen.getByRole("navigation", { name: "Primary" })).getByRole("link", {
        name: NAV.howItWorks,
      }),
    ).toHaveAttribute("aria-current", "page");

    const hero = screen.getByRole("region", { name: "How It Works overview" });
    expect(hero).toHaveClass("rex-pane");
    expect(
      within(hero).getByRole("heading", {
        level: 1,
        name: /Your clinic made a profit\..*Where did the cash go\?/,
      }),
    ).toBeInTheDocument();
    expect(
      within(hero).getByRole("link", { name: "Start Course 1: Accounting" }),
    ).toHaveAttribute("href", FIRST_LESSON_HREF);
    expect(within(hero).getByRole("link", { name: "Browse All 7 Courses" })).toHaveAttribute(
      "href",
      CURRICULUM_HREF,
    );

    // Live clinic invoice SceneView + companion three-pages tab.
    const invoiceSection = screen.getByRole("region", { name: "Try the invoice" });
    expect(invoiceSection).toHaveClass("rex-pane");
    expect(
      within(invoiceSection).getByRole("switch", { name: "Every patient pays on the day" }),
    ).toBeInTheDocument();
    expect(
      within(invoiceSection).getByRole("tab", { name: "Three financial pages" }),
    ).toBeInTheDocument();

    // Live clinic valuation SceneView with interactive safe-rate slider.
    const valuationSection = screen.getByRole("region", {
      name: "Work out what the clinic could be worth",
    });
    expect(valuationSection).toHaveClass("rex-pane");
    expect(
      within(valuationSection).getByRole("link", { name: "Open the valuation workbench" }),
    ).toHaveAttribute("href", BETA_VALUATOR_HREF);
    const rateSlider = within(valuationSection).getByRole("slider", { name: "The safe rate" });
    expect(valuationSection).toHaveTextContent("$900,000 is fair.");
    fireEvent.change(rateSlider, { target: { value: "0.06" } });
    expect(valuationSection).toHaveTextContent("$750,000");

    // Closing obsidian Liquid Glass band with true current counts.
    const closing = screen.getByRole("region", {
      name: /Learn finance by doing\..*One plain-English step at a time\./,
    });
    expect(closing).toHaveClass("rex-pane", "scoped-obsidian");
    expect(closing).toHaveTextContent(`${COURSE_STATS.lessons} guided lessons of ${COURSE_STATS.stepsPerLesson} steps`);
    expect(closing).toHaveTextContent(`${COURSE_STATS.pictures} interactive pictures across ${COURSE_STATS.pictureKinds} kinds`);
    expect(closing).toHaveTextContent(`${COURSE_STATS.tests} five-question short tests`);
    expect(closing).toHaveTextContent(`${COURSE_STATS.questions} questions`);
    expect(closing).toHaveTextContent(`${COURSE_STATS.professorQuestions}`);
    expect(closing).toHaveTextContent(`${COURSE_STATS.courses} connected courses`);

    expect(screen.getByRole("contentinfo")).toBeInTheDocument();

    // Guard against stale counts, retired Studio copy, forbidden links, gamification, and pricing claims.
    const fullText = container.textContent ?? "";
    expect(fullText).not.toMatch(/\b(136|681)\b/);
    expect(fullText).not.toMatch(/\bStudio\b/);
    expect(fullText).not.toMatch(/\b(streaks?|badges?|leaderboards?|countdown)\b/i);
    expect(container.querySelector('a[href^="/dev"]')).toBeNull();
    expect(container.querySelector('a[href="/map"], a[href^="/map/"]')).toBeNull();

    const chromeOnly = container.cloneNode(true) as HTMLElement;
    chromeOnly.querySelectorAll("[data-course-content], script, style").forEach((el) => el.remove());
    expect(chromeOnly.textContent ?? "").not.toMatch(/\bfree\b|pricing|subscri|per month|\/mo\b/i);

    assertNoJargon(container);
  });
});
