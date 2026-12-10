import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getTotalUnitCount } from "@/lib/curriculum/curriculum";
import { LandingPage } from "./LandingPage";

function mockFacetsFetch() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(() =>
    Promise.resolve(new Response(null, { status: 503 })),
  );
}

afterEach(() => {
  document.body.style.overflow = "";
  document.documentElement.classList.remove("dark");
  document.documentElement.removeAttribute("data-theme");
  window.localStorage.clear();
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
    expect(
      screen.getByText(`13 systematic courses · ${getTotalUnitCount()} guided units`),
    ).toBeInTheDocument();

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

  it("switches CurriculumBoard tabs across all 3 tracks and links into /learn/[slug]", () => {
    mockFacetsFetch();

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

    const closingCta = screen.getByRole("link", { name: "Enter Lesson Studio" });
    expect(closingCta).toHaveAttribute("href", "/learn");
    expect(closingCta.className).toContain("rex-cta-primary-mirror");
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
    expect(primitives.getByText(/Cross-encoder pass · threshold/i)).toBeInTheDocument();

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

    // A2UI widget composer
    fireEvent.click(widgetsBtn);
    expectSingleOpen(widgetsBtn);
    expect(primitives.getByText("Live Widget Output")).toBeInTheDocument();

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
    expect(primitives.getByText("groundedFacts + damodaran_catalog")).toBeInTheDocument();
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

    // Default Calculators tab
    expect(widgetTabs.getByRole("tab", { name: "Calculators" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(
      architecture.getByRole("group", { name: "Beta and leverage profile presets" }),
    ).toBeInTheDocument();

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

    // Switch to Quizzes and grade an option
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

  it("opens SiteHeader mobile navigation drawer and closes it cleanly on Escape", () => {
    mockFacetsFetch();

    render(<LandingPage />);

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
    expect(screen.getByRole("button", { name: "Close navigation menu" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(within(dialog).getByRole("link", { name: "Start learning" })).toHaveAttribute(
      "href",
      "/learn",
    );

    // Close via Escape
    fireEvent.keyDown(window, { key: "Escape" });

    expect(screen.queryByRole("dialog", { name: "Mobile navigation" })).not.toBeInTheDocument();
    expect(document.getElementById("mobile-nav-sheet")).toBeNull();
    expect(document.body.style.overflow).toBe("");

    const closedMenuBtn = screen.getByRole("button", { name: "Open navigation menu" });
    expect(closedMenuBtn).toHaveAttribute("aria-expanded", "false");
    expect(closedMenuBtn).toHaveFocus();
  });
});

