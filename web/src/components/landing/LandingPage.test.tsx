import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { installCourseBackend, journeyOf } from "@/components/studio/journeyFixture";
import { COURSE_MODULES, getTotalUnitCount } from "@/lib/curriculum/curriculum";
import { resetProgressMemoryCache } from "@/lib/curriculum/useCourseProgress";
import { courseEntryHref, lessonHref } from "./CurriculumBoard";
import { LandingPage } from "./LandingPage";

function mockFacetsFetch() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(() =>
    Promise.resolve(new Response(null, { status: 503 })),
  );
}

/** The curriculum section: the 7-class journey board. */
function board() {
  return within(screen.getByRole("region", { name: /One path, in order\./ }));
}

afterEach(() => {
  document.body.style.overflow = "";
  document.documentElement.classList.remove("dark");
  document.documentElement.removeAttribute("data-theme");
  window.localStorage.clear();
  // The board syncs with the course server: forget the journey and the sync between tests.
  resetProgressMemoryCache();
  vi.restoreAllMocks();
});

describe("LandingPage", () => {
  it("renders hero headline, Studio CTA, live WACC calculator with Reset, and interactive preview tabs", () => {
    mockFacetsFetch();

    render(<LandingPage />);

    const headline = screen.getByRole("heading", {
      level: 1,
      name: /Master finance,\s*interactively\./i,
    });
    expect(headline).toBeInTheDocument();
    // Sized from the column (cqi), capped so "Master finance," stays on one line.
    expect(headline.className).toContain("clamp(3.25rem,15cqi,7.5rem)");
    expect(screen.getByRole("main")).toHaveAttribute("tabindex", "-1");
    // The course-first frame: 7 classes, 45 lessons, one path, in order (the counts are the curriculum's).
    expect(getTotalUnitCount()).toBe(45);
    expect(
      screen.getByText(`7 classes · ${getTotalUnitCount()} lessons · one path, in order`),
    ).toBeInTheDocument();
    const hero = within(screen.getByRole("region", { name: "Diversified overview" }));
    expect(
      hero.getByText(/One guided path through 7 Damodaran classes, from Accounting to The Corporate Life Cycle/),
    ).toBeInTheDocument();
    expect(hero.getByRole("link", { name: "See the 7-class path" })).toHaveAttribute("href", "#curriculum");

    // WACC calculator tab is default, live-recomputes when slider moves, and resets cleanly
    const heroPreview = within(
      screen.getByRole("region", { name: "Interactive Diversified Studio preview" }),
    );
    const waccValue = heroPreview.getByTestId("preview-wacc-value");
    const initialWacc = waccValue.textContent;
    const debtWeightSlider = heroPreview.getByLabelText("Debt Weight");

    fireEvent.change(debtWeightSlider, { target: { value: "60" } });
    expect(waccValue.textContent).not.toBe(initialWacc);

    fireEvent.click(heroPreview.getByRole("button", { name: "Reset" }));
    expect(waccValue.textContent).toBe(initialWacc);
    expect(debtWeightSlider).toHaveValue("25");

    // Switch preview tab to Corporate Life Cycle
    const previewTabs = within(screen.getByRole("tablist", { name: "Preview lessons" }));
    fireEvent.click(previewTabs.getByRole("tab", { name: /Corporate Life Cycle/i }));
    expect(screen.getByText("Financing & Value Levers by Stage")).toBeInTheDocument();

    // Switch preview tab to Post-Class Quiz and grade an option
    fireEvent.click(previewTabs.getByRole("tab", { name: /Post-Class Quiz/i }));
    fireEvent.click(screen.getByRole("button", { name: /Market value of equity/i }));
    expect(screen.getByText(/Correct\./)).toBeInTheDocument();
  });

  it("frames the curriculum as one 7-class path, and with no backend links every lesson and claims no lock", async () => {
    mockFacetsFetch();

    render(<LandingPage />);

    // Two lines of one heading (jsdom reads them without the line break's space).
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: new RegExp(`^7 classes, ${getTotalUnitCount()} lessons\\.\\s*One path, in order\\.$`),
      }),
    ).toBeInTheDocument();
    // The track tabs are gone: one list, in the order the classes are taken.
    expect(screen.queryByRole("tablist", { name: "Curriculum tracks" })).not.toBeInTheDocument();
    const list = board().getByRole("list", { name: "Courses in order" });
    expect(within(list).getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual([
      "Accounting",
      "Statistics",
      "Foundations of Finance",
      "Corporate Finance",
      "Valuation",
      "Investment Philosophies",
      "The Corporate Life Cycle",
    ]);
    const cards = within(list).getAllByTestId(/^journey-course-/);
    expect(cards).toHaveLength(7);
    for (const [index, course] of COURSE_MODULES.entries()) {
      expect(cards[index]).toHaveAttribute("data-testid", `journey-course-${course.slug}`);
      expect(within(cards[index]).getByText(`0${index + 1}`)).toBeInTheDocument();
      expect(within(cards[index]).getByText(course.code)).toBeInTheDocument();
      expect(within(cards[index]).getByRole("progressbar", { name: `${course.title} progress` })).toHaveAttribute(
        "aria-valuetext",
        `0 of ${course.units.length} lessons mastered`,
      );
    }
    expect(board().getByRole("link", { name: "Open the journey map" })).toHaveAttribute("href", "/learn");

    // The course server did not answer (503): the static list, where nothing is said to be locked.
    await waitFor(() => expect(list).toHaveAttribute("aria-busy", "false"));
    expect(list).toHaveAttribute("data-journey", "static");
    expect(list).not.toHaveTextContent("Locked");
    for (const card of cards) {
      expect(card).not.toHaveAttribute("data-locked");
    }
    expect(screen.queryByTestId("unlock-all-toggle")).not.toBeInTheDocument();

    // Every lesson links straight into Lesson Flow.
    expect(within(list).getAllByTestId(/^journey-lesson-/)).toHaveLength(getTotalUnitCount());
    const lessons = within(screen.getByRole("list", { name: "Valuation lessons" }));
    expect(lessons.getAllByRole("link")).toHaveLength(8);
    expect(lessons.getByRole("link", { name: /Free Cash Flows/i }).getAttribute("href")).toBe(
      "/learn/valuation?lesson=val-03-free-cash-flows-reinvestment",
    );
  });

  it("shows the learner's journey on the board: what is open, what is locked and why", async () => {
    installCourseBackend({ journey: () => journeyOf({ mastered: [COURSE_MODULES[0].units[0].id] }) });

    render(<LandingPage />);

    const list = board().getByRole("list", { name: "Courses in order" });
    await waitFor(() => expect(list).toHaveAttribute("data-journey", "ready"));
    const [first, second, third] = COURSE_MODULES[0].units;

    const accounting = within(list).getByTestId("journey-course-accounting");
    expect(accounting).toHaveAttribute("data-locked", "false");
    expect(accounting).toHaveTextContent(`1 of ${COURSE_MODULES[0].units.length} lessons mastered`);
    expect(within(accounting).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    expect(within(list).getByTestId(`journey-lesson-${first.id}`)).toHaveAttribute("data-mastered", "true");
    expect(
      within(within(list).getByTestId(`journey-lesson-${second.id}`)).getByRole("link", { name: /Next up/ }),
    ).toHaveAttribute("href", `/learn/accounting?lesson=${second.id}`);

    // A locked lesson is not a link and says what to pass; a locked course says what to complete.
    const locked = within(list).getByTestId(`journey-lesson-${third.id}`);
    expect(locked).toHaveAttribute("data-locked", "true");
    expect(within(locked).queryByRole("link")).not.toBeInTheDocument();
    expect(locked).toHaveTextContent(`Pass '${second.title}' (>= 75%) or enable Unlock All to start this lesson.`);
    const statistics = within(list).getByTestId("journey-course-statistics");
    expect(statistics).toHaveAttribute("data-locked", "true");
    expect(statistics).toHaveTextContent("Complete 'Accounting' or enable Unlock All to start this course.");
    expect(within(statistics).queryAllByRole("link")).toHaveLength(0);
    expect(within(list).getAllByRole("link")).toHaveLength(2);
  });

  it("has one Unlock All switch, which opens all 7 classes and 45 lessons from the server's answer", async () => {
    const calls = installCourseBackend({
      journey: () => journeyOf(),
      preferences: (body) => journeyOf({ unlockAll: body.unlock_all_mode === true }),
    });

    render(<LandingPage />);

    const toggle = await screen.findByRole("switch", { name: "Unlock All / Jump Ahead" });
    expect(screen.getAllByTestId("unlock-all-toggle")).toEqual([toggle]);
    expect(toggle).toHaveAttribute("aria-checked", "false");

    fireEvent.click(toggle);
    const list = board().getByRole("list", { name: "Courses in order" });
    await waitFor(() =>
      expect(within(list).getByTestId("journey-course-corporate-life-cycle")).toHaveAttribute("data-locked", "false"),
    );
    expect(calls.filter((call) => call.path === "/preferences")).toMatchObject([
      { method: "POST", body: { unlock_all_mode: true } },
    ]);
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(within(list).getAllByTestId(/^journey-course-/).every((card) => card.dataset.locked === "false")).toBe(true);
    const rows = within(list).getAllByTestId(/^journey-lesson-/);
    expect(rows).toHaveLength(getTotalUnitCount());
    expect(rows.every((row) => row.dataset.locked === "false")).toBe(true);
    expect(within(list).getAllByRole("link")).toHaveLength(getTotalUnitCount());
  });

  it("keeps the board's link helpers: a lesson's Lesson Flow URL and a course's first lesson not yet mastered", () => {
    const valuation = COURSE_MODULES.find((course) => course.slug === "valuation")!;
    expect(lessonHref("valuation", "val-03-free-cash-flows-reinvestment")).toBe(
      "/learn/valuation?lesson=val-03-free-cash-flows-reinvestment",
    );
    expect(courseEntryHref(valuation, () => false)).toBe(
      "/learn/valuation?lesson=val-01-intrinsic-value-narrative-numbers",
    );
    expect(courseEntryHref(valuation, (lessonId) => lessonId === valuation.units[0].id)).toBe(
      lessonHref("valuation", valuation.units[1].id),
    );
    // Everything mastered: back to the first lesson.
    expect(courseEntryHref(valuation, () => true)).toBe(lessonHref("valuation", valuation.units[0].id));
  });

  it("renders vertical brand marks and expanding Studio CTA links to /learn", () => {
    mockFacetsFetch();

    const { container } = render(<LandingPage />);

    const verticalMarks = container.querySelectorAll('[data-orientation="vertical"]');
    expect(verticalMarks.length).toBeGreaterThan(0);
    expect(
      container.querySelector('[data-brand-mark="vertical-app-mark"][data-orientation="vertical"]'),
    ).toBeInTheDocument();
    expect(
      container.querySelector('[data-brand-mark="closing-app-mark"][data-orientation="vertical"]'),
    ).toBeInTheDocument();

    const startLearningLinks = screen.getAllByRole("link", { name: "Start learning" });
    expect(startLearningLinks.length).toBeGreaterThanOrEqual(2);
    for (const link of startLearningLinks) {
      expect(link).toHaveAttribute("href", "/learn");
    }

    const heroSection = within(screen.getByRole("region", { name: "Diversified overview" }));
    const heroPrimaryCta = heroSection.getByRole("link", { name: "Start learning" });
    expect(heroPrimaryCta).toHaveAttribute("href", "/learn");
    expect(heroPrimaryCta.className).toContain("rex-cta-primary");

    // The closing band leads to the same journey, and its secondary link to the 7-class path on this page.
    const closing = within(screen.getByRole("region", { name: "Start learning call to action" }));
    const closingCta = closing.getByRole("link", { name: "Start your journey" });
    expect(closingCta).toHaveAttribute("href", "/learn");
    expect(closingCta.className).toContain("rex-cta-primary-mirror");
    expect(closing.getByRole("link", { name: "See the 7-class path" })).toHaveAttribute("href", "#curriculum");
    expect(screen.getByRole("link", { name: "Your 7-Class Journey" })).toHaveAttribute("href", "/learn");
    expect(screen.getByText(`7 Classes · ${getTotalUnitCount()} Lessons`)).toBeInTheDocument();
  });

  it("switches hero preview via the glass studio dock and resizes panes via keyboard split handle", () => {
    mockFacetsFetch();

    render(<LandingPage />);

    const heroPreview = within(
      screen.getByRole("region", { name: "Interactive Diversified Studio preview" }),
    );
    const previewTabs = within(heroPreview.getByRole("tablist", { name: "Preview lessons" }));
    const dock = within(heroPreview.getByRole("toolbar", { name: "Quick studio preview dock" }));

    const waccDockBtn = dock.getByRole("button", { name: "Switch preview to WACC Calculator" });
    const lifecycleDockBtn = dock.getByRole("button", {
      name: "Switch preview to Corporate Life Cycle",
    });
    const quizDockBtn = dock.getByRole("button", { name: "Switch preview to Post-Class Quiz" });

    // Default dock state and widget stage
    expect(waccDockBtn).toHaveAttribute("aria-pressed", "true");
    expect(lifecycleDockBtn).toHaveAttribute("aria-pressed", "false");
    expect(quizDockBtn).toHaveAttribute("aria-pressed", "false");
    expect(
      heroPreview.getByRole("heading", { level: 3, name: "Cost of Capital & Implied Value" }),
    ).toBeInTheDocument();

    // Switch to Corporate Life Cycle via dock
    fireEvent.click(lifecycleDockBtn);
    expect(lifecycleDockBtn).toHaveAttribute("aria-pressed", "true");
    expect(waccDockBtn).toHaveAttribute("aria-pressed", "false");
    expect(previewTabs.getByRole("tab", { name: /Corporate Life Cycle/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(
      heroPreview.getByRole("heading", { level: 3, name: "Financing & Value Levers by Stage" }),
    ).toBeInTheDocument();
    expect(
      dock.getByRole("link", { name: "Launch Corporate Life Cycle in full Studio" }),
    ).toHaveAttribute("href", "/learn/corporate-life-cycle");

    // Switch to Post-Class Quiz via dock
    fireEvent.click(quizDockBtn);
    expect(quizDockBtn).toHaveAttribute("aria-pressed", "true");
    expect(lifecycleDockBtn).toHaveAttribute("aria-pressed", "false");
    expect(previewTabs.getByRole("tab", { name: /Post-Class Quiz/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(
      heroPreview.getByRole("heading", {
        level: 3,
        name: /Which capital weights should be used when computing a firm's WACC\?/i,
      }),
    ).toBeInTheDocument();

    // Switch back to WACC Calculator via dock
    fireEvent.click(waccDockBtn);
    expect(waccDockBtn).toHaveAttribute("aria-pressed", "true");
    expect(quizDockBtn).toHaveAttribute("aria-pressed", "false");
    expect(
      heroPreview.getByRole("heading", { level: 3, name: "Cost of Capital & Implied Value" }),
    ).toBeInTheDocument();

    // Keyboard arrow keys and Enter reset on split handle separator
    const splitHandle = heroPreview.getByRole("separator", { name: "Resize preview panes" });
    expect(splitHandle).toHaveAttribute("aria-valuenow", "48");
    expect(splitHandle).toHaveAttribute("aria-valuemin", "32");
    expect(splitHandle).toHaveAttribute("aria-valuemax", "68");

    fireEvent.keyDown(splitHandle, { key: "ArrowRight" });
    expect(splitHandle).toHaveAttribute("aria-valuenow", "52");

    fireEvent.keyDown(splitHandle, { key: "ArrowRight" });
    expect(splitHandle).toHaveAttribute("aria-valuenow", "56");

    fireEvent.keyDown(splitHandle, { key: "ArrowLeft" });
    expect(splitHandle).toHaveAttribute("aria-valuenow", "52");

    fireEvent.keyDown(splitHandle, { key: "ArrowLeft" });
    fireEvent.keyDown(splitHandle, { key: "ArrowLeft" });
    expect(splitHandle).toHaveAttribute("aria-valuenow", "44");

    fireEvent.keyDown(splitHandle, { key: "Enter" });
    expect(splitHandle).toHaveAttribute("aria-valuenow", "48");
  });

  it("toggles PrimitivesShowcase single-open accordion and shows off-syllabus honest refusal", () => {
    mockFacetsFetch();

    render(<LandingPage />);

    const primitives = within(
      screen.getByRole("region", { name: "How Diversified's grounded RAG pipeline works" }),
    );

    const hybridBtn = primitives.getByRole("button", { name: /Hybrid retrieval/i });
    const rerankBtn = primitives.getByRole("button", { name: /Neural reranking/i });
    const groundingBtn = primitives.getByRole("button", { name: /Strict grounding/i });
    const widgetsBtn = primitives.getByRole("button", { name: /A2UI widget composer/i });
    const chainBtn = primitives.getByRole("button", { name: /End-to-end chain/i });
    const allAccordionBtns = [hybridBtn, rerankBtn, groundingBtn, widgetsBtn, chainBtn];

    function expectSingleOpen(openBtn: HTMLElement) {
      for (const btn of allAccordionBtns) {
        expect(btn).toHaveAttribute("aria-expanded", btn === openBtn ? "true" : "false");
      }
    }

    // Default open row
    expectSingleOpen(hybridBtn);

    // Neural reranking
    fireEvent.click(rerankBtn);
    expectSingleOpen(rerankBtn);
    expect(
      primitives.getByText(/Cross-encoder top-N pass · illustrative cutoff/i),
    ).toBeInTheDocument();

    // Strict grounding + off-syllabus honest refusal
    fireEvent.click(groundingBtn);
    expectSingleOpen(groundingBtn);
    expect(primitives.getByText("Grounded Tutor Response")).toBeInTheDocument();
    expect(primitives.queryByText(/Honest Refusal · Out of Corpus/i)).not.toBeInTheDocument();

    const groundingGroup = within(
      primitives.getByRole("group", { name: "Grounding mode comparison" }),
    );
    const offSyllabusBtn = groundingGroup.getByRole("button", { name: /Off-syllabus query/i });
    fireEvent.click(offSyllabusBtn);
    expect(offSyllabusBtn).toHaveAttribute("aria-pressed", "true");
    expect(primitives.getByText(/Honest Refusal · Out of Corpus/i)).toBeInTheDocument();
    expect(
      primitives.getByText(/No indexed course material covers live stock price predictions\./i),
    ).toBeInTheDocument();

    // A2UI widget composer: illustrative JSON sample is valid JSON without false schema badges
    fireEvent.click(widgetsBtn);
    expectSingleOpen(widgetsBtn);
    expect(primitives.getByText("Live Widget Output")).toBeInTheDocument();
    expect(primitives.getByText("Illustrative inputs")).toBeInTheDocument();
    expect(primitives.getByText("JSON sample")).toBeInTheDocument();
    expect(primitives.queryByText("Zod validated")).not.toBeInTheDocument();
    expect(primitives.queryByText("schema ok")).not.toBeInTheDocument();
    const jsonCodeEl = primitives.getByText(/"ValuationCalculator"/).closest("code");
    expect(jsonCodeEl).not.toBeNull();
    expect(JSON.parse(jsonCodeEl!.textContent ?? "")).toMatchObject({
      type: "ValuationCalculator",
      model: "wacc",
    });

    // End-to-end chain
    fireEvent.click(chainBtn);
    expectSingleOpen(chainBtn);
    expect(
      primitives.getByRole("img", { name: "Finance RAG workflow chain diagram" }),
    ).toBeInTheDocument();
  });

  it("switches PrimitivesShowcase to Workflow chain SVG and updates telemetry inspector on node click", () => {
    mockFacetsFetch();

    render(<LandingPage />);

    const primitives = within(
      screen.getByRole("region", { name: "How Diversified's grounded RAG pipeline works" }),
    );

    const viewToggle = within(
      primitives.getByRole("group", { name: "Pipeline visualization view" }),
    );
    const workflowChainBtn = viewToggle.getByRole("button", { name: "Workflow chain" });
    expect(workflowChainBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(workflowChainBtn);
    expect(workflowChainBtn).toHaveAttribute("aria-pressed", "true");

    const diagram = primitives.getByRole("img", { name: "Finance RAG workflow chain diagram" });
    expect(diagram).toBeInTheDocument();
    expect(diagram.tagName.toLowerCase()).toBe("svg");

    const nodeControls = within(primitives.getByRole("group", { name: "Inspect pipeline nodes" }));
    expect(nodeControls.getByRole("button", { name: "Neural Rerank" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(primitives.getByText("03 · Precision Gate")).toBeInTheDocument();
    expect(primitives.getByText("mergedCandidates: ScoredChunk[]")).toBeInTheDocument();

    // Click A2UI Widgets node control
    const a2uiNodeBtn = nodeControls.getByRole("button", { name: "A2UI Widgets" });
    fireEvent.click(a2uiNodeBtn);
    expect(a2uiNodeBtn).toHaveAttribute("aria-pressed", "true");
    expect(nodeControls.getByRole("button", { name: "Neural Rerank" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(primitives.getByText("04b · Studio UI")).toBeInTheDocument();
    expect(
      primitives.getByText("tutorAnswer + trace.used_indices + damodaran_catalog"),
    ).toBeInTheDocument();
    expect(primitives.getByText("A2UISurfaceUpdate (widgets-surface)")).toBeInTheDocument();

    // Click an SVG pipeline node directly
    fireEvent.click(within(diagram).getByText("BM25 Lexical"));
    expect(nodeControls.getByRole("button", { name: "BM25 Lexical" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(primitives.getByText("02b · Lexical")).toBeInTheDocument();
    expect(primitives.getByText("lexicalTerms: string[]")).toBeInTheDocument();
  });

  it("switches ArchitecturePairRow segmented tabs with live widget feedback and toggles 3-layer stack", () => {
    mockFacetsFetch();

    render(<LandingPage />);

    const architecture = within(
      screen.getByRole("region", {
        name: "Interactive widgets and grounded corpus architecture",
      }),
    );
    const widgetTabs = within(architecture.getByRole("tablist", { name: "A2UI widget families" }));

    // Default Calculators tab + accurate debt tax shield formula across presets
    expect(widgetTabs.getByRole("tab", { name: "Calculators" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const presetGroup = within(
      architecture.getByRole("group", { name: "Beta and leverage profile presets" }),
    );
    expect(architecture.getByText("Tax shield −0.27%")).toBeInTheDocument();

    fireEvent.click(presetGroup.getByRole("button", { name: "Mature 0.85β" }));
    expect(architecture.getByText("Tax shield −0.39%")).toBeInTheDocument();

    fireEvent.click(presetGroup.getByRole("button", { name: "Growth 1.35β" }));
    expect(architecture.getByText("Tax shield −0.16%")).toBeInTheDocument();

    fireEvent.click(presetGroup.getByRole("button", { name: "Market 1.00β" }));
    expect(architecture.getByText("Tax shield −0.27%")).toBeInTheDocument();

    // Switch to Matrices and select a non-base sensitivity cell
    fireEvent.click(widgetTabs.getByRole("tab", { name: "Matrices" }));
    expect(widgetTabs.getByRole("tab", { name: "Matrices" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const matrixTable = architecture.getByRole("table", {
      name: "Enterprise Value sensitivity by WACC and terminal growth",
    });
    expect(matrixTable).toBeInTheDocument();

    const targetCell = within(matrixTable).getByRole("button", {
      name: "WACC 7.5%, terminal growth 2.5%, Enterprise Value $2,400M",
    });
    fireEvent.click(targetCell);
    expect(targetCell).toHaveAttribute("aria-pressed", "true");
    const matrixFeedback = architecture.getByText(/Selected: WACC 7\.5% · g 2\.5%/);
    expect(matrixFeedback).toHaveTextContent("$2,400M");
    expect(matrixFeedback).toHaveTextContent("(+20.0% vs base)");

    // Switch to Formulas and inspect another variable
    fireEvent.click(widgetTabs.getByRole("tab", { name: "Formulas" }));
    expect(widgetTabs.getByRole("tab", { name: "Formulas" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(
      architecture.getByText("FCFF₁ · Next-Year Free Cash Flow to the Firm"),
    ).toBeInTheDocument();
    const formulaGroup = within(
      architecture.getByRole("group", { name: "Inspect formula variables" }),
    );
    const gVarBtn = formulaGroup.getByRole("button", { name: "g" });
    fireEvent.click(gVarBtn);
    expect(gVarBtn).toHaveAttribute("aria-pressed", "true");
    expect(architecture.getByText("g · Stable Perpetual Growth Rate")).toBeInTheDocument();

    // Switch to Quizzes, grade an option, and restore focus to option 0 on Reset
    fireEvent.click(widgetTabs.getByRole("tab", { name: "Quizzes" }));
    expect(widgetTabs.getByRole("tab", { name: "Quizzes" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const correctQuizBtn = architecture.getByRole("button", {
      name: "Yes — convert lease commitments to debt",
    });
    fireEvent.click(correctQuizBtn);
    expect(correctQuizBtn).toHaveAttribute("aria-pressed", "true");
    expect(
      architecture.getByText(/Correct — operating leases are contractual debt commitments/i),
    ).toBeInTheDocument();

    const quizResetBtn = architecture.getByRole("button", { name: "Reset" });
    quizResetBtn.focus();
    fireEvent.click(quizResetBtn);
    expect(correctQuizBtn).toHaveAttribute("aria-pressed", "false");
    expect(correctQuizBtn).toHaveFocus();

    // Switch back to Calculators
    fireEvent.click(widgetTabs.getByRole("tab", { name: "Calculators" }));
    expect(widgetTabs.getByRole("tab", { name: "Calculators" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(
      architecture.getByRole("group", { name: "Beta and leverage profile presets" }),
    ).toBeInTheDocument();

    // Toggle 3-layer corpus stack
    const expandStackBtn = architecture.getByRole("button", { name: "Expand layers" });
    expect(expandStackBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(expandStackBtn);
    const stackLayersBtn = architecture.getByRole("button", { name: "Stack layers" });
    expect(stackLayersBtn).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(stackLayersBtn);
    expect(architecture.getByRole("button", { name: "Expand layers" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("shows 3-decimal WACC precision near WACC <= g boundary, keeps all aria-controls panels mounted, and handles pointer drag + quiz reset focus", () => {
    mockFacetsFetch();

    const { container } = render(<LandingPage />);

    const heroRegion = screen.getByRole("region", {
      name: "Interactive Diversified Studio preview",
    });
    const heroPreview = within(heroRegion);

    // All 3 HeroStudioPreview aria-controls panel IDs remain mounted in the DOM
    const heroTabs = within(
      heroPreview.getByRole("tablist", { name: "Preview lessons" }),
    ).getAllByRole("tab");
    expect(heroTabs).toHaveLength(3);
    for (const tabEl of heroTabs) {
      const panelId = tabEl.getAttribute("aria-controls");
      expect(panelId).toBeTruthy();
      const panel = document.getElementById(panelId!);
      expect(panel).not.toBeNull();
      expect(panel).toHaveAttribute("role", "tabpanel");
      expect(panel!.hidden).toBe(tabEl.getAttribute("aria-selected") !== "true");
    }

    // All 4 ArchitecturePairRow aria-controls panel IDs remain mounted in the DOM
    const architectureRegion = screen.getByRole("region", {
      name: "Interactive widgets and grounded corpus architecture",
    });
    const widgetTabEls = within(
      within(architectureRegion).getByRole("tablist", { name: "A2UI widget families" }),
    ).getAllByRole("tab");
    expect(widgetTabEls).toHaveLength(4);
    for (const tabEl of widgetTabEls) {
      const panelId = tabEl.getAttribute("aria-controls");
      expect(panelId).toBeTruthy();
      const panel = document.getElementById(panelId!);
      expect(panel).not.toBeNull();
      expect(panel).toHaveAttribute("role", "tabpanel");
      expect(panel!.hidden).toBe(tabEl.getAttribute("aria-selected") !== "true");
    }

    // Precision near WACC <= g boundary: Ke=5.0, Kd=2.2, D/V=70%, Tax=35% => WACC=2.501% (+0.001%)
    fireEvent.change(heroPreview.getByLabelText("Cost of Equity"), { target: { value: "5" } });
    fireEvent.change(heroPreview.getByLabelText("Pre-tax Cost of Debt"), {
      target: { value: "2.2" },
    });
    fireEvent.change(heroPreview.getByLabelText("Debt Weight"), { target: { value: "70" } });
    fireEvent.change(heroPreview.getByLabelText("Marginal Tax Rate"), { target: { value: "35" } });

    expect(heroPreview.getByTestId("preview-wacc-value")).toHaveTextContent("2.501%");
    expect(heroPreview.getByText(/WACC − g = \+0\.001%/)).toBeInTheDocument();
    expect(heroPreview.getByText("$12,000,000M")).toBeInTheDocument();

    // Crossing below g at Tax=36% => WACC=2.486% (-0.014%) shows WACC <= g
    fireEvent.change(heroPreview.getByLabelText("Marginal Tax Rate"), { target: { value: "36" } });
    expect(heroPreview.getByTestId("preview-wacc-value")).toHaveTextContent("2.486%");
    expect(heroPreview.getByText(/WACC − g = -0\.014%/)).toBeInTheDocument();
    expect(heroPreview.getByText("WACC ≤ g")).toBeInTheDocument();

    // Pointer drag updates only on pointerMove (not pointerDown) and double-click resets to 48
    const activePanel = container.querySelector<HTMLElement>("#preview-panel-wacc")!;
    vi.spyOn(activePanel, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 1000,
      bottom: 500,
      width: 1000,
      height: 500,
      toJSON: () => ({}),
    });
    const splitHandle = heroPreview.getByRole("separator", { name: "Resize preview panes" });
    const releaseSpy = vi.fn();
    splitHandle.setPointerCapture = vi.fn();
    splitHandle.releasePointerCapture = releaseSpy;

    fireEvent.pointerDown(splitHandle, { pointerId: 1, clientX: 600, detail: 1 });
    expect(splitHandle).toHaveAttribute("aria-valuenow", "48");

    fireEvent.pointerMove(splitHandle, { pointerId: 1, clientX: 600 });
    expect(splitHandle).toHaveAttribute("aria-valuenow", "60");

    fireEvent.pointerUp(splitHandle, { pointerId: 1 });
    expect(releaseSpy).toHaveBeenCalledWith(1);

    fireEvent.doubleClick(splitHandle);
    expect(splitHandle).toHaveAttribute("aria-valuenow", "48");

    // Hero quiz keeps live status region mounted pre-selection and Try again restores focus to option 0
    fireEvent.click(heroPreview.getByRole("tab", { name: /Post-Class Quiz/i }));
    const quizStatus = heroPreview.getByRole("status");
    expect(quizStatus).toHaveAttribute("aria-live", "polite");
    expect(quizStatus).toHaveTextContent(/Click an option above/i);
    const firstOptionBtn = heroPreview.getByRole("button", {
      name: /Book value of equity and book value of debt/i,
    });
    const secondOptionBtn = heroPreview.getByRole("button", {
      name: /Market value of equity/i,
    });
    fireEvent.click(secondOptionBtn);
    expect(quizStatus).toHaveTextContent(/Correct\./i);
    const tryAgainBtn = heroPreview.getByRole("button", { name: "Try again" });
    tryAgainBtn.focus();
    fireEvent.click(tryAgainBtn);
    expect(firstOptionBtn).toHaveFocus();
    expect(quizStatus).toHaveTextContent(/Click an option above/i);
  });

  it("opens SiteHeader modal sheet with inert background, restores focus on Dismiss/Escape, and closes on md matchMedia change", () => {
    mockFacetsFetch();

    let mediaChangeListener: ((event: MediaQueryListEvent) => void) | null = null;
    const mockMql = {
      matches: false,
      media: "(min-width: 48rem)",
      onchange: null,
      addEventListener: vi.fn((type: string, cb: (event: MediaQueryListEvent) => void) => {
        if (type === "change") mediaChangeListener = cb;
      }),
      removeEventListener: vi.fn((type: string, cb: (event: MediaQueryListEvent) => void) => {
        if (type === "change" && mediaChangeListener === cb) mediaChangeListener = null;
      }),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    };
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockReturnValue(mockMql);

    try {
      const { container } = render(<LandingPage />);

      const header = container.querySelector("header")!;
      const main = screen.getByRole("main");
      const openMenuBtn = screen.getByRole("button", { name: "Open navigation menu" });
      expect(openMenuBtn).toHaveAttribute("aria-expanded", "false");
      expect(openMenuBtn).toHaveAttribute("aria-controls", "mobile-nav-sheet");
      expect(screen.queryByRole("dialog", { name: "Mobile navigation" })).not.toBeInTheDocument();

      // Open mobile drawer
      fireEvent.click(openMenuBtn);

      const dialog = screen.getByRole("dialog", { name: "Mobile navigation" });
      expect(dialog).toBeInTheDocument();
      expect(dialog).toHaveAttribute("id", "mobile-nav-sheet");
      expect(dialog).toHaveAttribute("aria-modal", "true");
      expect(document.body.style.overflow).toBe("hidden");
      expect(header).toHaveAttribute("inert");
      expect(header).toHaveAttribute("aria-hidden", "true");
      expect(main).toHaveAttribute("inert");
      expect(main).toHaveAttribute("aria-hidden", "true");
      expect(window.matchMedia).toHaveBeenCalledWith("(min-width: 48rem)");
      expect(within(dialog).getByRole("link", { name: "Start learning" })).toHaveAttribute(
        "href",
        "/learn",
      );

      // Focus starts on first focusable and wraps cleanly at both Tab / Shift+Tab boundaries
      const dismissBtn = within(dialog).getByRole("button", { name: "Dismiss menu" });
      const lastSheetLink = within(dialog).getByRole("link", { name: "Start learning" });
      expect(dismissBtn).toHaveFocus();
      fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
      expect(lastSheetLink).toHaveFocus();
      fireEvent.keyDown(window, { key: "Tab" });
      expect(dismissBtn).toHaveFocus();

      // Close via Escape removes inert and restores focus to opener
      fireEvent.keyDown(window, { key: "Escape" });

      expect(screen.queryByRole("dialog", { name: "Mobile navigation" })).not.toBeInTheDocument();
      expect(document.getElementById("mobile-nav-sheet")).toBeNull();
      expect(document.body.style.overflow).toBe("");
      expect(header).not.toHaveAttribute("inert");
      expect(header).not.toHaveAttribute("aria-hidden");
      expect(main).not.toHaveAttribute("inert");
      expect(main).not.toHaveAttribute("aria-hidden");

      const closedMenuBtn = screen.getByRole("button", { name: "Open navigation menu" });
      expect(closedMenuBtn).toHaveAttribute("aria-expanded", "false");
      expect(closedMenuBtn).toHaveFocus();

      // Re-open and close via in-sheet Dismiss menu button
      fireEvent.click(closedMenuBtn);
      const reopenedDialog = screen.getByRole("dialog", { name: "Mobile navigation" });
      fireEvent.click(within(reopenedDialog).getByRole("button", { name: "Dismiss menu" }));
      expect(screen.queryByRole("dialog", { name: "Mobile navigation" })).not.toBeInTheDocument();
      expect(header).not.toHaveAttribute("inert");
      expect(closedMenuBtn).toHaveFocus();

      // Re-open and dismiss via Tailwind md matchMedia change event -> hands focus to desktop nav
      fireEvent.click(closedMenuBtn);
      expect(screen.getByRole("dialog", { name: "Mobile navigation" })).toBeInTheDocument();
      expect(mediaChangeListener).not.toBeNull();
      act(() => {
        mediaChangeListener!({ matches: true } as MediaQueryListEvent);
      });
      expect(screen.queryByRole("dialog", { name: "Mobile navigation" })).not.toBeInTheDocument();
      expect(header).not.toHaveAttribute("inert");
      expect(main).not.toHaveAttribute("inert");
      const desktopNav = screen.getByRole("navigation", { name: "Primary" });
      const firstDesktopLink = within(desktopNav).getAllByRole("link")[0];
      expect(firstDesktopLink).toHaveFocus();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});

