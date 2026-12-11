import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import HowItWorksPage, { metadata } from "@/app/how-it-works/page";
import { ArchitectureStackSection } from "./ArchitectureStackSection";
import { GoldenLoopWalkthrough } from "./GoldenLoopWalkthrough";
import { PrimitivesShowcase } from "./PrimitivesShowcase";

describe("GoldenLoopWalkthrough", () => {
  it("renders all 5 steps and switches live SSE wire event payload previews on click and keyboard", () => {
    render(<GoldenLoopWalkthrough />);

    const region = within(
      screen.getByRole("region", { name: "Golden learner loop walkthrough" }),
    );
    const tablist = within(
      region.getByRole("tablist", { name: "Lesson turn walkthrough steps" }),
    );

    const step1 = tablist.getByRole("tab", { name: /01 · Auto-Welcome/i });
    const step2 = tablist.getByRole("tab", { name: /02 · Live Streaming & KaTeX/i });
    const step3 = tablist.getByRole("tab", { name: /03 · Interactive Experiment/i });
    const step4 = tablist.getByRole("tab", { name: /04 · Confusion-Breaker Swap/i });
    const step5 = tablist.getByRole("tab", { name: /05 · Graded Mastery & Remediation/i });

    expect(region.getByText("5 wire stages inside a lesson turn")).toBeInTheDocument();
    expect(tablist.getAllByRole("tab")).toHaveLength(5);
    expect(step1).toHaveAttribute("aria-selected", "true");

    const panel = region.getByRole("tabpanel");
    expect(panel.className).toContain("scoped-obsidian");
    expect(panel).toHaveTextContent(/POST \/api\/course\/lessons\/\{lesson_id\}\/turn/);
    expect(panel).toHaveTextContent(/"action": "welcome_lesson"/);
    expect(panel).toHaveTextContent(/"surfaceId": "widgets-surface"/);
    expect(panel).toHaveTextContent(/"component": "ValuationCalculator"/);
    expect(panel).toHaveTextContent(/Step 01 \/ 05/);

    // Step 02: Live Streaming & KaTeX
    fireEvent.click(step2);
    expect(step2).toHaveAttribute("aria-selected", "true");
    expect(panel).toHaveTextContent(/answer_delta/);
    expect(panel).toHaveTextContent(/"used_indices": \[0, 1\]/);
    expect(panel).toHaveTextContent(/"chunks": \[/);
    expect(panel).toHaveTextContent(/"surfaceId": "sources-surface"/);
    expect(panel).toHaveTextContent(/Step 02 \/ 05/);

    // Step 03: Interactive Experiment
    fireEvent.click(step3);
    expect(step3).toHaveAttribute("aria-selected", "true");
    expect(panel).toHaveTextContent(/"action": "widget_interaction"/);
    expect(panel).toHaveTextContent(/"widget_state"/);
    expect(panel).toHaveTextContent(/report_widget_interaction/);
    expect(panel).toHaveTextContent(/"surfaceId": "widgets-surface"/);
    expect(panel).toHaveTextContent(/Step 03 \/ 05/);

    // Step 04: Confusion-Breaker Swap
    fireEvent.click(step4);
    expect(step4).toHaveAttribute("aria-selected", "true");
    expect(panel).toHaveTextContent(/adaptive_widget/);
    expect(panel).toHaveTextContent(/"action": "still_confused"/);
    expect(panel).toHaveTextContent(/request_simpler_widget/);
    expect(panel).toHaveTextContent(/"widget": "ConceptBreakdownMap"/);
    expect(panel).toHaveTextContent(/"surfaceId": "widgets-surface"/);
    expect(panel).toHaveTextContent(/AdaptiveConfusionCapability/);
    expect(panel).toHaveTextContent(/Step 04 \/ 05/);

    // Step 05: Graded Mastery & Remediation via ArrowDown keyboard navigation
    step4.focus();
    fireEvent.keyDown(step4, { key: "ArrowDown" });
    expect(step5).toHaveAttribute("aria-selected", "true");
    expect(step5).toHaveFocus();
    expect(panel).toHaveTextContent(/"surfaceId": "widgets-surface"/);
    expect(panel).toHaveTextContent(/"component": "LessonAssessmentCard"/);
    expect(panel).toHaveTextContent(/"pass_threshold": 0\.75/);
    expect(panel).toHaveTextContent(/neon-postgres/);
    expect(panel).toHaveTextContent(/Step 05 \/ 05/);
  });
});

describe("PrimitivesShowcase (v2 audit fixes + 3-way capabilities)", () => {
  it("expands stages, switches all 3 Stage 03 capability modes, interacts with DAG nodes, and eliminates all legacy v1 bugs", () => {
    const { container } = render(<PrimitivesShowcase />);

    const primitives = within(
      screen.getByRole("region", { name: "How Diversified's grounded RAG pipeline works" }),
    );

    // Reconciled 4 pipeline stages · 6-node DAG wording
    expect(primitives.getByText(/4 pipeline stages · 6-node DAG/i)).toBeInTheDocument();

    // Stage 01: Unified 7-course retrieval stats + zero CF-301 across all 3 query presets
    expect(primitives.getAllByText(/10,503 chunks/i).length).toBeGreaterThanOrEqual(1);
    expect(primitives.getAllByText(/2,772/i).length).toBeGreaterThanOrEqual(1);
    expect(primitives.getAllByText(/559/i).length).toBeGreaterThanOrEqual(1);

    const queryGroup = within(
      primitives.getByRole("group", { name: "Sample finance retrieval queries" }),
    );
    for (const label of ["WACC weights", "Country risk", "FCFF vs FCFE"]) {
      fireEvent.click(queryGroup.getByRole("button", { name: label }));
      expect(container.textContent).not.toContain("CF-301");
      expect(container.textContent).not.toContain("CF-202");
      expect(container.textContent).not.toContain("valuation-online");
    }

    // Stage 02: Neural reranking uses useId() panel ID and zero CF-301
    const rerankBtn = primitives.getByRole("button", { name: /Neural reranking/i });
    fireEvent.click(rerankBtn);
    expect(rerankBtn).toHaveAttribute("aria-expanded", "true");
    expect(container.textContent).not.toContain("CF-301");
    const droppedToggle = primitives.getByRole("button", { name: /Show dropped candidates/i });
    const droppedPanelId = droppedToggle.getAttribute("aria-controls");
    expect(droppedPanelId).toBeTruthy();
    expect(droppedPanelId).not.toBe("rerank-dropped-panel");
    expect(document.getElementById(droppedPanelId!)).not.toBeNull();

    // Stage 03: 3-way interactive demo switcher
    const groundingBtn = primitives.getByRole("button", { name: /Strict grounding/i });
    fireEvent.click(groundingBtn);
    expect(groundingBtn).toHaveAttribute("aria-expanded", "true");

    const modeGroup = within(
      primitives.getByRole("group", { name: "Grounding mode comparison" }),
    );
    const onSyllabusBtn = modeGroup.getByRole("button", { name: /On-Syllabus Teaching/i });
    const confusionBtn = modeGroup.getByRole("button", { name: /Confusion-Breaker Swap/i });
    const offSyllabusBtn = modeGroup.getByRole("button", {
      name: /Off-Syllabus Honest Refusal/i,
    });

    // Mode 1 (default): On-Syllabus Teaching — clean prose, ZERO [1]/[2], sources-surface cards
    expect(onSyllabusBtn).toHaveAttribute("aria-pressed", "true");
    expect(primitives.getByText("Grounded Tutor Response")).toBeInTheDocument();
    expect(primitives.getByText(/GroundingGuardrailCapability · Pass/i)).toBeInTheDocument();
    expect(primitives.getByText("Valuation · Session 04 · Slide 18")).toBeInTheDocument();
    expect(primitives.getByText(/sources-surface · Verified Damodaran Corpus/i)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\[1\]|\[2\]/);

    // Mode 2: Confusion-Breaker Swap
    fireEvent.click(confusionBtn);
    expect(confusionBtn).toHaveAttribute("aria-pressed", "true");
    expect(primitives.getByText(/I don't understand/i)).toBeInTheDocument();
    expect(primitives.getByText(/AdaptiveConfusionCapability · Fired/i)).toBeInTheDocument();
    expect(
      primitives.getByText(/AdaptiveWidgetDirective\(widget="ConceptBreakdownMap"\)/i),
    ).toBeInTheDocument();
    expect(primitives.getByText("Today's Market Price")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\[1\]|\[2\]/);
    expect(container.textContent).toContain("PedagogyHooksCapability");
    expect(container.textContent).not.toContain("ObservabilityCapability");

    // Mode 3: Off-Syllabus Honest Refusal
    fireEvent.click(offSyllabusBtn);
    expect(offSyllabusBtn).toHaveAttribute("aria-pressed", "true");
    expect(primitives.getByText(/Honest Refusal · Out of Corpus/i)).toBeInTheDocument();
    expect(
      primitives.getByText(/No indexed course material covers live stock price predictions\./i),
    ).toBeInTheDocument();

    // Stage 04: A2UI widget composer uses "preset": "wacc"
    const widgetsBtn = primitives.getByRole("button", { name: /A2UI widget composer/i });
    fireEvent.click(widgetsBtn);
    expect(container.textContent).toContain('"preset": "wacc"');

    // Stage 05: End-to-end chain SVG DAG (6 nodes) — zero nested interactive/focusable SVG children
    const chainBtn = primitives.getByRole("button", { name: /End-to-end chain/i });
    fireEvent.click(chainBtn);
    const diagram = primitives.getByRole("img", { name: "Finance RAG workflow chain diagram" });
    expect(diagram).toBeInTheDocument();
    expect(diagram.querySelectorAll('[tabindex], [role="button"]')).toHaveLength(0);

    const nodeControls = within(primitives.getByRole("group", { name: "Inspect pipeline nodes" }));
    expect(nodeControls.getAllByRole("button")).toHaveLength(6);

    // Check Student Query node uses canonical "valuation", 1024-dim llama-text-embed-v2, candidates: 50
    fireEvent.click(nodeControls.getByRole("button", { name: "Student Query" }));
    expect(primitives.getByText(/"course": "valuation"/)).toBeInTheDocument();
    expect(primitives.getByText(/"candidates": 50/)).toBeInTheDocument();
    expect(primitives.getByText(/llama-text-embed-v2\[1024\]/)).toBeInTheDocument();
    expect(container.textContent).not.toContain("1536");
    expect(container.textContent).not.toContain("valuation-online");

    // Check Dense Vector & BM25 Lexical contracts
    fireEvent.click(nodeControls.getByRole("button", { name: "Dense Vector" }));
    expect(primitives.getByText(/float32\[1024\] \(llama-text-embed-v2\)/)).toBeInTheDocument();
    fireEvent.click(nodeControls.getByRole("button", { name: "BM25 Lexical" }));
    expect(primitives.getByText(/pinecone-sparse-english-v0 \| Okapi BM25 terms/)).toBeInTheDocument();
    expect(primitives.getByText(/"sparseModel": "pinecone-sparse-english-v0"/)).toBeInTheDocument();

    // Check Grounded Tutor node uses surfaceId and zero inline [1]/[2] citation brackets
    fireEvent.click(nodeControls.getByRole("button", { name: "Grounded Tutor" }));
    expect(primitives.getByText(/"surfaceId": "sources-surface"/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\[1\]|\[2\]/);

    // Click an SVG node directly
    fireEvent.click(within(diagram).getByText("A2UI Widgets"));
    expect(nodeControls.getByRole("button", { name: "A2UI Widgets" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(primitives.getByText(/"surfaceId": "widgets-surface"/)).toBeInTheDocument();
    expect(primitives.getByText(/"preset": "wacc"/)).toBeInTheDocument();
  });

  it("assigns unique useId()-scoped accordion IDs across multiple mounted instances", () => {
    render(
      <>
        <PrimitivesShowcase sectionId="showcase-a" />
        <PrimitivesShowcase sectionId="showcase-b" />
      </>,
    );

    const triggers = screen.getAllByRole("button", { name: /Hybrid retrieval/i });
    expect(triggers).toHaveLength(2);
    expect(triggers[0].id).not.toBe(triggers[1].id);
    expect(triggers[0].getAttribute("aria-controls")).not.toBe(
      triggers[1].getAttribute("aria-controls"),
    );
  });
});

describe("ArchitectureStackSection", () => {
  it("switches all 3 stack layers and displays all 4 engineering guarantees and accurate corpus metrics", () => {
    render(<ArchitectureStackSection />);

    const region = within(
      screen.getByRole("region", {
        name: "System architecture stack and engineering guarantees",
      }),
    );

    const tablistEl = region.getByRole("tablist", { name: "Architecture stack layers" });
    const tablist = within(tablistEl);
    expect(tablistEl.children).toHaveLength(3);
    expect(tablist.queryByText(/Honest product boundary/i)).not.toBeInTheDocument();
    expect(region.getByText(/Honest product boundary/i)).toBeInTheDocument();
    const corpusTab = tablist.getByRole("tab", { name: /01 · Corpus Archive/i });
    const engineTab = tablist.getByRole("tab", { name: /02 · Adaptive AI Engine/i });
    const studioTab = tablist.getByRole("tab", {
      name: /03 · Interactive Studio & Persistence/i,
    });

    // Layer 01: Corpus Archive (default)
    expect(corpusTab).toHaveAttribute("aria-selected", "true");
    const corpusPanel = document.getElementById(corpusTab.getAttribute("aria-controls")!)!;
    expect(corpusPanel).toHaveTextContent("10,503");
    expect(corpusPanel).toHaveTextContent("2,772");
    expect(corpusPanel).toHaveTextContent("559");
    expect(corpusPanel).toHaveTextContent("7 Unified Damodaran Classes");

    // Layer 02: Adaptive AI Engine
    fireEvent.click(engineTab);
    expect(engineTab).toHaveAttribute("aria-selected", "true");
    const enginePanel = document.getElementById(engineTab.getAttribute("aria-controls")!)!;
    expect(enginePanel).toHaveTextContent("Pydantic AI 2.80");
    expect(enginePanel).toHaveTextContent("GroundingGuardrailCapability");
    expect(enginePanel).toHaveTextContent("PedagogyHooksCapability");
    expect(enginePanel).toHaveTextContent("AdaptiveConfusionCapability");
    expect(enginePanel).not.toHaveTextContent("ObservabilityCapability");
    expect(enginePanel).toHaveTextContent("Hybrid RRF Reranker");

    // Layer 03: Interactive Studio & Persistence
    fireEvent.click(studioTab);
    expect(studioTab).toHaveAttribute("aria-selected", "true");
    const studioPanel = document.getElementById(studioTab.getAttribute("aria-controls")!)!;
    expect(studioPanel).toHaveTextContent("Next.js 16");
    expect(studioPanel).toHaveTextContent("17 Pure-SVG A2UI v1.0 Widgets");
    expect(studioPanel).toHaveTextContent("WorkOS AuthKit");
    expect(studioPanel).toHaveTextContent("Neon Postgres / SQLite");

    // All 4 Engineering & Pedagogy Guarantees
    expect(region.getByRole("heading", { name: "Zero Hallucinated Advice" })).toBeInTheDocument();
    expect(
      region.getByRole("heading", { name: "Deterministic Pure-SVG Math" }),
    ).toBeInTheDocument();
    expect(
      region.getByRole("heading", { name: "Primary-Source Traceability" }),
    ).toBeInTheDocument();
    expect(region.getByRole("heading", { name: "Persistent Cloud Mastery" })).toBeInTheDocument();
    expect(region.getAllByText(/calculators\.ts/i).length).toBeGreaterThanOrEqual(1);
    expect(region.getAllByText(/sources-surface/i).length).toBeGreaterThanOrEqual(1);
  });
});

describe("HowItWorksPage (/how-it-works)", () => {
  it("exports metadata and renders the full page composition with hero stats and all three sections", () => {
    expect(metadata.title).toBe("How It Works — Adaptive Pedagogy & Grounding · Diversified");

    render(<HowItWorksPage />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /Grounded teaching,\s*engineered to adapt\./i,
      }),
    ).toBeInTheDocument();

    const hero = within(screen.getByRole("region", { name: "How it works overview" }));
    expect(hero.getByText("10,503")).toBeInTheDocument();
    expect(hero.getByText("Grounded Chunks")).toBeInTheDocument();
    expect(hero.getByText("2,772")).toBeInTheDocument();
    expect(hero.getByText("Slide Renders")).toBeInTheDocument();
    expect(hero.getByText("559")).toBeInTheDocument();
    expect(hero.getByText("Damodaran Exams")).toBeInTheDocument();
    expect(hero.getByText("AI Capabilities")).toBeInTheDocument();
    expect(hero.getByRole("link", { name: "Open Lesson Studio" })).toHaveAttribute("href", "/learn");
    expect(hero.getByRole("link", { name: "Test all 17 live widgets" })).toHaveAttribute(
      "href",
      "/widgets",
    );

    expect(
      screen.getByRole("region", { name: "Golden learner loop walkthrough" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "How Diversified's grounded RAG pipeline works" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("region", {
        name: "System architecture stack and engineering guarantees",
      }),
    ).toBeInTheDocument();
  });
});
