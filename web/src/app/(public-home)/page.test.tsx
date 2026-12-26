import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HomePage, { metadata } from "./page";
import robots from "../robots";
import sitemap from "../sitemap";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";
import { LandingPage } from "@/components/landing/LandingPage";
import { ATTRIBUTION, DISCLAIMER, SITE_DESCRIPTION } from "@/copy/glass/landing";
import { PLAYER } from "@/copy/player";
import {
  BETA_VALUATOR_HREF,
  COURSE_CATALOG,
  COURSE_STATS,
  CURRICULUM_HREF,
  FIRST_LESSON_HREF,
  HOW_IT_WORKS_HREF,
  JOURNEY_HREF,
  PROGRESS_HREF,
  courseJourneyHref,
} from "@/lib/curriculum/courseCatalog";
import { loadLesson } from "@/lib/lessons";
import { assertNoJargon } from "@/test/assertNoJargon";
import { flipped, saidAt } from "@/test/pictureWords";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ refresh: vi.fn() }),
}));

const GUEST: DiversifiedAuthState = { enabled: true, loading: false, user: null };
const SIGNED_IN: DiversifiedAuthState = {
  enabled: true,
  loading: false,
  user: {
    id: "user_test",
    email: "learner@example.com",
    firstName: "Alex",
    lastName: "Learner",
  },
};

const fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));

beforeEach(() => {
  fetchSpy.mockClear();
  vi.stubGlobal("fetch", fetchSpy);
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function renderHome(auth: DiversifiedAuthState = GUEST) {
  return render(
    <DiversifiedAuthContext.Provider value={auth}>
      {await HomePage()}
    </DiversifiedAuthContext.Provider>,
  );
}

describe("HomePage (restored Liquid Glass storefront)", () => {
  it("renders without jargon, without banned links, and makes zero API fetches when signed out or signed in", async () => {
    const guestRender = await renderHome(GUEST);
    assertNoJargon(guestRender.container);

    const hrefs = Array.from(guestRender.container.querySelectorAll("a")).map(
      (anchor) => anchor.getAttribute("href") ?? "",
    );
    expect(
      hrefs.some(
        (href) =>
          href.startsWith("/dev") || href.startsWith("/map") || href.startsWith("/widgets"),
      ),
    ).toBe(false);
    expect(guestRender.container.textContent).not.toMatch(/\bStudio\b/);
    expect(guestRender.container.textContent).not.toMatch(/\b(136|681|730)\b/);
    expect(fetchSpy).not.toHaveBeenCalled();

    guestRender.unmount();

    const signedInRender = await renderHome(SIGNED_IN);
    assertNoJargon(signedInRender.container);
    expect(fetchSpy).not.toHaveBeenCalled();

    const primaryNav = screen.getByRole("navigation", { name: "Primary" });
    expect(within(primaryNav).getByRole("link", { name: "Progress" })).toHaveAttribute(
      "href",
      PROGRESS_HREF,
    );
    expect(within(primaryNav).queryByRole("link", { name: "History" })).toBeNull();
    expect(screen.getByRole("button", { name: "Account menu" })).toBeInTheDocument();
    expect(
      within(screen.getByRole("contentinfo")).queryByRole("link", { name: "Sign in" }),
    ).toBeNull();
  });

  it("composes the 6 .rex-pane landing bands inside <main>, plus header and footer panes", async () => {
    const { container } = await renderHome();
    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "main-content");

    const topLevelBands = container.querySelectorAll("main .rex-pane-stack > section");
    expect(topLevelBands).toHaveLength(6);

    const mainPanes = container.querySelectorAll("main .rex-pane");
    expect(mainPanes).toHaveLength(8);
    expect(container.querySelector("main .rex-pane.rex-wallpaper-hero")).not.toBeNull();
    expect(container.querySelector("main .rex-pane.scoped-obsidian")).not.toBeNull();
    expect(container.querySelector("footer .rex-pane")).not.toBeNull();
  });

  it("renders the hero pitch and interactive 4-chapter HeroStoryShowcase with real SceneView pictures and TryStep", async () => {
    const [accountingLesson, tvmLesson] = await Promise.all([
      loadLesson("session.1_01_financial_statements_overview"),
      loadLesson("session.3_06_time_value_of_money"),
    ]);
    expect(accountingLesson).not.toBeNull();
    expect(tvmLesson).not.toBeNull();
    const plainStep = accountingLesson!.steps[0]!;
    const practiceStep = accountingLesson!.steps[1]!;
    const modelStep = tvmLesson!.steps[2]!;

    const { container } = await renderHome();

    expect(
      screen.getByRole("link", { name: "Prof. Damodaran's Curriculum · Made Interactive" }),
    ).toHaveAttribute("href", HOW_IT_WORKS_HREF);
    expect(
      screen.getByRole("heading", { level: 1, name: /Understand money,\s*business, and value\./ }),
    ).toBeInTheDocument();

    const startCourseLinks = screen.getAllByRole("link", { name: /Start Course 1:\s*Accounting/ });
    expect(startCourseLinks).toHaveLength(2);
    for (const link of startCourseLinks) {
      expect(link).toHaveAttribute("href", FIRST_LESSON_HREF);
    }
    expect(screen.getByRole("link", { name: "Browse the 7 courses" })).toHaveAttribute(
      "href",
      CURRICULUM_HREF,
    );
    expect(
      screen.getByText("7 courses · 163 lessons of 3 steps · 163 short tests"),
    ).toBeInTheDocument();

    const tablist = screen.getByRole("tablist", { name: "Preview chapters" });
    const tabs = within(tablist).getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Plain English",
      "Live Models",
      "Simpler View",
      "Practice Check",
    ]);
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");

    const playbackBtn = screen.getByRole("button", {
      name: /(Pause|Resume) automatic story preview/,
    });
    const initialPaused = playbackBtn.getAttribute("aria-pressed") === "true";
    expect(playbackBtn).toHaveAccessibleName(
      initialPaused ? "Resume automatic story preview" : "Pause automatic story preview",
    );
    fireEvent.click(playbackBtn);
    expect(playbackBtn).toHaveAttribute("aria-pressed", String(!initialPaused));

    // Chapter 1 (Plain English): live Lesson 1 SceneView picture responds to switch
    const plainPanel = document.getElementById(tabs[0]!.getAttribute("aria-controls")!)!;
    const plainFig = within(plainPanel).getByRole("figure", { name: plainStep.scene.title });
    expect(plainFig).toHaveTextContent(saidAt(plainStep.scene));
    fireEvent.click(within(plainFig).getByRole("switch"));
    expect(plainFig).toHaveTextContent(saidAt(plainStep.scene, flipped(plainStep.scene)));
    expect(within(plainFig).getByText("Done")).toBeInTheDocument();

    // Chapter 2 (Live Models): real Time Value of Money SceneView responds to discount-rate slider
    fireEvent.click(tabs[1]!);
    expect(tabs[1]).toHaveAttribute("aria-selected", "true");
    const modelPanel = document.getElementById(tabs[1]!.getAttribute("aria-controls")!)!;
    const modelFig = within(modelPanel).getByRole("figure", { name: modelStep.scene.title });
    const rateSlider = within(modelFig).getByRole("slider", {
      name: /What a year of waiting costs/,
    });
    fireEvent.change(rateSlider, { target: { value: "0" } });
    expect(within(modelFig).getByText("Done")).toBeInTheDocument();

    // Chapter 3 (Simpler View): Coffee Shop analogy + real Lesson 1 simpler explanation
    fireEvent.click(tabs[2]!);
    expect(tabs[2]).toHaveAttribute("aria-selected", "true");
    const simplerPanel = document.getElementById(tabs[2]!.getAttribute("aria-controls")!)!;
    expect(
      within(simplerPanel).getByRole("heading", {
        level: 3,
        name: "The Neighborhood Coffee Shop Test",
      }),
    ).toBeInTheDocument();
    expect(within(simplerPanel).getByText(plainStep.simpler)).toBeInTheDocument();

    // Chapter 4 (Practice Check): live TryStep with SceneView, ClipButton/ClipFrame, and Question
    fireEvent.click(tabs[3]!);
    expect(tabs[3]).toHaveAttribute("aria-selected", "true");
    const practicePanel = document.getElementById(tabs[3]!.getAttribute("aria-controls")!)!;
    expect(
      within(practicePanel).getByRole("figure", { name: practiceStep.scene.title }),
    ).toBeInTheDocument();

    // Answer wrong first, then right — instant feedback, wrong choices disabled after solving
    const { choices } = practiceStep.question;
    const wrongIdx = choices.findIndex((c) => !c.correct);
    const rightIdx = choices.findIndex((c) => c.correct);
    const choiceButton = (index: number) =>
      within(practicePanel).getByRole("button", {
        name: new RegExp(choices[index]!.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
      });

    fireEvent.click(choiceButton(wrongIdx));
    expect(choiceButton(wrongIdx)).toHaveTextContent(choices[wrongIdx]!.reply);
    expect(choiceButton(rightIdx)).toBeEnabled();
    fireEvent.click(choiceButton(rightIdx));
    expect(choiceButton(rightIdx)).toHaveTextContent(choices[rightIdx]!.reply);
    expect(choiceButton(wrongIdx)).toHaveAttribute("aria-disabled", "true");

    // Clip toggles cleanly in place of SceneView and restores SceneView when closed
    const clip = practiceStep.clip!;
    expect(practicePanel.querySelector("iframe")).toBeNull();
    fireEvent.click(
      within(practicePanel).getByRole("button", { name: new RegExp(PLAYER.clip) }),
    );
    expect(practicePanel.querySelector("iframe")).toHaveAttribute(
      "src",
      expect.stringContaining(`${clip.video_id}?start=${clip.start}&end=${clip.end}`),
    );
    fireEvent.click(within(practicePanel).getByRole("button", { name: PLAYER.clipBack }));
    expect(practicePanel.querySelector("iframe")).toBeNull();
    expect(
      within(practicePanel).getByRole("figure", { name: practiceStep.scene.title }),
    ).toBeInTheDocument();

    const tryLessonLinks = screen.getAllByRole("link", { name: "Try Lesson 1" });
    expect(tryLessonLinks.length).toBeGreaterThanOrEqual(2);
    for (const link of tryLessonLinks) {
      expect(link).toHaveAttribute("href", FIRST_LESSON_HREF);
    }

    expect(fetchSpy).not.toHaveBeenCalled();
    assertNoJargon(container);
  });

  it("renders Why Learn Finance, ProductManifesto (#how-it-works) with HonestyDemo, and GoldenLoopStrip", async () => {
    const { container } = await renderHome();

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Finance isn't just for Wall Street. It's how the world around you works.",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Is this for me?")).toBeInTheDocument();

    const manifestoSection = container.querySelector("section#how-it-works");
    expect(manifestoSection).not.toBeNull();
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Not a generic chatbot. Not 200 hours of passive videos.",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Generic AI Chat")).toBeInTheDocument();
    expect(screen.getByText("YouTube + Notes")).toBeInTheDocument();
    expect(screen.getByText(/7 structured courses in clear sequence/)).toBeInTheDocument();
    expect(
      screen.getByText(/489 interactive pictures of 16 kinds \+ one-tap simpler view/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /163 five-question short tests \(815 questions, 271 of them Prof\. Damodaran's own\)/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/163 guided lessons of 3 steps with saved progress/),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", { level: 3, name: "The Honesty Promise" }),
    ).toBeInTheDocument();
    const promptGroup = screen.getByRole("group", { name: "Compare tutor answers" });
    const courseBtn = within(promptGroup).getByRole("button", { name: /Course question/ });
    const stockTipBtn = within(promptGroup).getByRole("button", { name: /Stock tip request/ });

    expect(courseBtn).toHaveAttribute("aria-pressed", "true");
    expect(stockTipBtn).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Grounded in Prof. Damodaran's lectures")).toBeInTheDocument();

    fireEvent.click(stockTipBtn);
    expect(stockTipBtn).toHaveAttribute("aria-pressed", "true");
    expect(courseBtn).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Principled boundary · No stock tips")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See how lessons work" })).toHaveAttribute(
      "href",
      HOW_IT_WORKS_HREF,
    );

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Active learning from minute one. Tested at every step.",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See inside a guided lesson" })).toHaveAttribute(
      "href",
      HOW_IT_WORKS_HREF,
    );
    for (const stepTitle of [
      "Start with a real story",
      "Explore hands-on",
      "Slow down anytime",
      "Pass Prof. Damodaran's practice checks",
    ]) {
      expect(screen.getByRole("heading", { level: 3, name: stepTitle })).toBeInTheDocument();
    }

    assertNoJargon(container);
  });

  it("renders the 7-course roadmap with 163 lessons, 163 short tests, capstone badge, and ClosingCtaBand", async () => {
    await renderHome();

    const roadmapHeading = screen.getByRole("heading", {
      level: 2,
      name: "Seven courses, in order. From day one to real fluency.",
    });
    const roadmapSection = roadmapHeading.closest("section");
    expect(roadmapSection).not.toBeNull();

    expect(
      within(roadmapSection!).getByRole("link", {
        name: `Explore all ${COURSE_STATS.lessons} lessons`,
      }),
    ).toHaveAttribute("href", CURRICULUM_HREF);

    const courseList = roadmapSection!.querySelector("ol");
    expect(courseList).not.toBeNull();
    const courseItems = within(courseList!).getAllByRole("listitem");
    expect(courseItems).toHaveLength(COURSE_CATALOG.length);

    let lessonsTotal = 0;
    let testsTotal = 0;
    COURSE_CATALOG.forEach((course, index) => {
      lessonsTotal += course.lessonCount;
      testsTotal += course.testCount;
      const card = courseItems[index]!;
      const cardLink = within(card).getByRole("link");
      expect(cardLink).toHaveAttribute("href", courseJourneyHref(course.slug));
      expect(
        within(card).getByRole("heading", { level: 3, name: course.title }),
      ).toBeInTheDocument();
      const expectedCount =
        course.testCount > 0
          ? `${course.lessonCount} lessons · ${course.testCount} tests`
          : `${course.lessonCount} lessons`;
      expect(within(card).getByText(expectedCount)).toBeInTheDocument();
    });
    expect(lessonsTotal).toBe(163);
    expect(testsTotal).toBe(163);
    expect(within(roadmapSection!).getByText("Course 7 · Capstone")).toBeInTheDocument();

    const competenciesAside = within(roadmapSection!).getByRole("complementary", {
      name: "What you will be able to do after completing all 7 courses",
    });
    expect(within(competenciesAside).getAllByRole("listitem")).toHaveLength(5);

    const closingSection = screen.getByRole("region", { name: "Getting started" });
    expect(closingSection).toHaveClass("scoped-obsidian");
    expect(
      within(closingSection).getByRole("link", { name: "Start from zero · Sign in with Google" }),
    ).toHaveAttribute("href", JOURNEY_HREF);
    expect(
      within(closingSection).getByRole("heading", {
        level: 2,
        name: /Start Lesson 1 today\.\s*No finance background required\./,
      }),
    ).toBeInTheDocument();
    expect(
      within(closingSection).getByText("All 7 structured finance courses in clear order"),
    ).toBeInTheDocument();
    expect(
      within(closingSection).getByText("163 guided lessons of 3 steps (489 interactive pictures)"),
    ).toBeInTheDocument();
    expect(
      within(closingSection).getByText(
        "163 five-question short tests (815 questions, 271 Prof. Damodaran's own)",
      ),
    ).toBeInTheDocument();
    expect(
      within(closingSection).getByRole("link", { name: "Browse the full curriculum" }),
    ).toHaveAttribute("href", CURRICULUM_HREF);
  });

  it("renders SiteHeader and SiteFooter navigation, curriculum stats, disclaimer, and legal links", async () => {
    await renderHome();

    const header = screen.getByRole("banner");
    const primaryNav = within(header).getByRole("navigation", { name: "Primary" });
    expect(within(primaryNav).getByRole("link", { name: "Curriculum" })).toHaveAttribute(
      "href",
      CURRICULUM_HREF,
    );
    expect(within(primaryNav).getByRole("link", { name: "How it works" })).toHaveAttribute(
      "href",
      HOW_IT_WORKS_HREF,
    );
    expect(within(header).getByRole("link", { name: "Start Learning" })).toHaveAttribute(
      "href",
      JOURNEY_HREF,
    );

    const footer = screen.getByRole("contentinfo");
    const footerNav = within(footer).getByRole("navigation", { name: "Footer" });
    expect(within(footerNav).getByRole("link", { name: "Full Curriculum" })).toHaveAttribute(
      "href",
      CURRICULUM_HREF,
    );
    expect(within(footerNav).getByRole("link", { name: "How It Works" })).toHaveAttribute(
      "href",
      HOW_IT_WORKS_HREF,
    );
    expect(within(footerNav).getByRole("link", { name: "Valuation Workbench" })).toHaveAttribute(
      "href",
      BETA_VALUATOR_HREF,
    );
    expect(within(footerNav).getByRole("link", { name: "All Lessons" })).toHaveAttribute(
      "href",
      JOURNEY_HREF,
    );
    expect(within(footer).getByText("7 Courses · 163 Lessons · 163 Tests")).toBeInTheDocument();
    expect(within(footer).getByText(`Diversified · ${DISCLAIMER}`)).toBeInTheDocument();
    expect(within(footer).getByText(ATTRIBUTION)).toBeInTheDocument();

    const legalNav = within(footer).getByRole("navigation", { name: "Account and legal" });
    expect(within(legalNav).getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(within(legalNav).getByRole("link", { name: "Privacy" })).toHaveAttribute(
      "href",
      "/privacy",
    );
    expect(within(legalNav).getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
  });

  it("exports canonical metadata, Course JSON-LD without offers, robots(), and sitemap()", async () => {
    expect(metadata.title).toBe("Diversified — Learn Finance, Step by Step");
    expect(metadata.description).toBe(SITE_DESCRIPTION);
    expect(metadata.alternates?.canonical).toBe("/");
    expect(metadata.robots).toEqual({ index: true, follow: true });

    const { container } = await renderHome();
    const ldScript = container.querySelector('script[type="application/ld+json"]');
    expect(ldScript).not.toBeNull();
    const parsed = JSON.parse(ldScript!.textContent ?? "{}") as {
      "@type"?: string;
      name?: string;
      description?: string;
      offers?: unknown;
      price?: unknown;
      hasCourseInstance?: { courseWorkload?: string };
      syllabusSections?: Array<{ name: string; url: string }>;
    };
    expect(parsed["@type"]).toBe("Course");
    expect(parsed.name).toBe("Diversified");
    expect(parsed.description).toBe(SITE_DESCRIPTION);
    expect(parsed.offers).toBeUndefined();
    expect(parsed.price).toBeUndefined();
    expect(parsed.hasCourseInstance?.courseWorkload).toBe(
      "7 courses, 163 lessons, 163 short tests",
    );
    expect(parsed.syllabusSections).toHaveLength(COURSE_CATALOG.length);
    expect(parsed.syllabusSections?.map((section) => section.url)).toEqual(
      COURSE_CATALOG.map((course) => `https://shipped-it.dev/curriculum#${course.slug}`),
    );

    const robotsConfig = robots();
    expect(robotsConfig.sitemap).toBe("https://shipped-it.dev/sitemap.xml");
    const rule = Array.isArray(robotsConfig.rules) ? robotsConfig.rules[0] : robotsConfig.rules;
    expect(rule?.allow).toEqual(["/", "/curriculum", "/how-it-works", "/privacy", "/terms"]);
    expect(rule?.disallow).toEqual(
      expect.arrayContaining([
        "/learn",
        "/progress",
        "/history",
        "/value",
        "/test",
        "/login",
        "/sign-in",
        "/sign-up",
        "/dev",
        "/api/",
        "/auth/",
      ]),
    );

    const entries = sitemap();
    expect(entries.map((entry) => entry.url)).toEqual([
      "https://shipped-it.dev/",
      "https://shipped-it.dev/curriculum",
      "https://shipped-it.dev/how-it-works",
      "https://shipped-it.dev/privacy",
      "https://shipped-it.dev/terms",
    ]);
  });

  it("renders LandingPage safely with fallback showcase content when mounted without lesson props", () => {
    const { container } = render(
      <DiversifiedAuthContext.Provider value={GUEST}>
        <LandingPage />
      </DiversifiedAuthContext.Provider>,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: /Understand money,\s*business, and value\./ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("tablist", { name: "Preview chapters" })).toBeInTheDocument();
    assertNoJargon(container);
  });
});
