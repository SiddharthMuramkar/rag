import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ALL_WIDGET_SCHEMAS,
  BFF_ASSET_PREFIX,
  CALCULATOR_PRESET_NAMES,
  ValuationCalculatorSchema,
  WIDGET_NAMES,
} from "@/lib/a2ui/schemas";
import { findLesson } from "@/lib/curriculum/curriculum";
import { computeStatementBridge } from "@/lib/finance/calculators";
import { metadata as widgetsPageMetadata } from "@/app/widgets/page";
import { WidgetPlayground } from "./widgets-gallery/WidgetPlayground";
import {
  CALCULATOR_PRESET_LIST,
  CALCULATOR_PRESET_SAMPLES,
  WIDGET_GALLERY_ITEMS,
  WIDGET_SAMPLE_PROPS,
} from "./widgets-gallery/widgetSamples";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("widgetSamples catalog invariants", () => {
  it("covers all 17 WIDGET_NAMES with exact 1:1 set equality and strict Zod validity", () => {
    expect(WIDGET_NAMES).toHaveLength(17);
    expect(WIDGET_GALLERY_ITEMS).toHaveLength(17);

    const galleryNames = new Set(WIDGET_GALLERY_ITEMS.map((item) => item.name));
    const schemaNames = new Set(WIDGET_NAMES);
    expect(galleryNames).toEqual(schemaNames);

    for (const item of WIDGET_GALLERY_ITEMS) {
      const parsed = ALL_WIDGET_SCHEMAS[item.name].safeParse(item.props);
      expect(parsed.success, `${item.name} failed schema validation`).toBe(true);
      expect(item.sampleLessonHref).toMatch(/^\/learn\/[a-z0-9-]+\?lesson=[a-z0-9-]+$/);
      expect(findLesson(item.sampleLessonId)).not.toBeNull();
    }
  });

  it("covers all 9 ValuationCalculator presets and keeps SlideDeckViewer image-request free", () => {
    expect(CALCULATOR_PRESET_NAMES).toHaveLength(9);
    expect(CALCULATOR_PRESET_LIST).toHaveLength(9);

    const presetSet = new Set(CALCULATOR_PRESET_LIST.map((entry) => entry.preset));
    expect(presetSet).toEqual(new Set(CALCULATOR_PRESET_NAMES));

    for (const preset of CALCULATOR_PRESET_NAMES) {
      const parsed = ValuationCalculatorSchema.safeParse(
        CALCULATOR_PRESET_SAMPLES[preset].props,
      );
      expect(parsed.success, `preset ${preset} failed schema validation`).toBe(true);
    }

    const deck = WIDGET_SAMPLE_PROPS.SlideDeckViewer;
    expect(deck.assetUrl).toBe("");
    expect(deck.slides?.length).toBeGreaterThan(1);
    for (const slide of deck.slides ?? []) {
      expect(slide.assetUrl.startsWith(BFF_ASSET_PREFIX)).toBe(false);
    }

    const bridge = computeStatementBridge(
      WIDGET_SAMPLE_PROPS.FinancialStatementBridge.steps,
    );
    expect(bridge.consistent).toBe(true);

    // ConceptBreakdownMap analogy numbers align with node snippets (9.5% equity, 5.5% debt)
    expect(WIDGET_SAMPLE_PROPS.ConceptBreakdownMap.plainEnglishAnalogy).toContain(
      "expecting a 9.5% return",
    );
    expect(WIDGET_SAMPLE_PROPS.ConceptBreakdownMap.plainEnglishAnalogy).toContain(
      "at 5.5% interest",
    );

    // FormulaBreakdownCard usage description accurately states 6 classes + dynamic fallback
    const formulaItem = WIDGET_GALLERY_ITEMS.find(
      (item) => item.name === "FormulaBreakdownCard",
    );
    expect(formulaItem?.whenTutorMountsIt).toContain(
      "Mounted across 6 classes (and dynamically via AdaptiveConfusionCapability in any class)",
    );

    // Explicit route metadata title avoids reliance on root layout template
    expect(widgetsPageMetadata.title).toBe(
      "17 Live A2UI Financial Widgets · Diversified",
    );
  });
});

describe("WidgetPlayground", () => {
  it("mounts all 17 live widgets cleanly with zero fetch calls and zero BFF asset requests", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    render(<WidgetPlayground />);

    const gallery = within(screen.getByTestId("widget-gallery"));
    for (const name of WIDGET_NAMES) {
      const card = gallery.getByTestId(`widget-card-${name}`);
      expect(card).toBeInTheDocument();
      expect(card.querySelector(`[data-widget="${name}"]`)).not.toBeNull();
    }

    // SlideDeckViewer must not mount any <img> requesting /api/rag/api/assets/...
    const images = Array.from(document.querySelectorAll("img"));
    for (const img of images) {
      expect(img.getAttribute("src") ?? "").not.toContain(BFF_ASSET_PREFIX);
    }

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("filters the live gallery by family tabs and keyword search", () => {
    render(<WidgetPlayground />);

    const gallery = within(screen.getByTestId("widget-gallery"));
    const tablist = within(
      gallery.getByRole("tablist", { name: "Filter widgets by family" }),
    );

    expect(gallery.getAllByTestId(/^widget-card-/)).toHaveLength(17);

    fireEvent.click(tablist.getByRole("tab", { name: /Beginner Visuals/i }));
    expect(gallery.getAllByTestId(/^widget-card-/)).toHaveLength(3);

    fireEvent.click(tablist.getByRole("tab", { name: /Study & Mastery/i }));
    expect(gallery.getAllByTestId(/^widget-card-/)).toHaveLength(3);

    fireEvent.click(tablist.getByRole("tab", { name: /Charts & Bridges/i }));
    expect(gallery.getAllByTestId(/^widget-card-/)).toHaveLength(4);

    fireEvent.click(tablist.getByRole("tab", { name: /Grounded Evidence/i }));
    expect(gallery.getAllByTestId(/^widget-card-/)).toHaveLength(4);

    fireEvent.click(tablist.getByRole("tab", { name: /All 17/i }));
    expect(gallery.getAllByTestId(/^widget-card-/)).toHaveLength(17);

    const searchInput = gallery.getByLabelText("Filter widgets");
    fireEvent.change(searchInput, { target: { value: "SlideDeck" } });
    expect(gallery.getAllByTestId(/^widget-card-/)).toHaveLength(1);
    expect(gallery.getByTestId("widget-card-SlideDeckViewer")).toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: "WACC" } });
    const waccMatches = gallery.getAllByTestId(/^widget-card-/);
    expect(waccMatches.length).toBeGreaterThanOrEqual(3);
    expect(gallery.getByTestId("widget-card-ValuationCalculator")).toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: "zzz-no-such-widget" } });
    expect(gallery.queryAllByTestId(/^widget-card-/)).toHaveLength(0);
    fireEvent.click(gallery.getByRole("button", { name: "Reset filters" }));
    expect(gallery.getAllByTestId(/^widget-card-/)).toHaveLength(17);
  });

  it("switches through all 9 ValuationCalculator presets in the workbench and recalculates live", () => {
    render(<WidgetPlayground />);

    const workbench = within(screen.getByTestId("widget-workbench"));

    for (const preset of CALCULATOR_PRESET_NAMES) {
      const tab = workbench.getByTestId(`preset-tab-${preset}`);
      fireEvent.click(tab);
      expect(tab).toHaveAttribute("aria-selected", "true");

      const sample = CALCULATOR_PRESET_SAMPLES[preset].props;
      const highlightOutput =
        sample.outputs.find((out) => out.highlight) ?? sample.outputs[0];
      const outputNode = workbench.getByTestId(`output-${highlightOutput.key}`);
      expect(outputNode.textContent).not.toContain("not defined");

      const firstInput = sample.inputs[0];
      const beforeText = outputNode.textContent;
      const slider = workbench.getByLabelText(firstInput.label);
      const nextVal =
        firstInput.value + firstInput.step <= firstInput.max
          ? firstInput.value + firstInput.step
          : firstInput.value - firstInput.step;
      fireEvent.change(slider, { target: { value: String(nextVal) } });

      expect(outputNode.textContent).not.toBe(beforeText);
    }
  });

  it("captures widget actions into the live mock tutor telemetry strip with contextual reactions", () => {
    render(<WidgetPlayground />);

    const workbench = within(screen.getByTestId("widget-workbench"));
    const gallery = within(screen.getByTestId("widget-gallery"));
    const telemetry = within(screen.getByTestId("mock-tutor-telemetry"));

    // 1. Move a ValuationCalculator slider and click "Share with Tutor"
    const debtSlider = workbench.getByLabelText("Debt Weight (D / V)");
    fireEvent.change(debtSlider, { target: { value: "40" } });
    fireEvent.click(workbench.getByRole("button", { name: /Share with Tutor/i }));

    expect(telemetry.getByText("report_widget_interaction")).toBeInTheDocument();
    expect(telemetry.getByText(/Debt Weight/i)).toBeInTheDocument();
    expect(telemetry.getByTestId("mock-tutor-reaction")).toHaveTextContent(
      /deterministic engine recomputed/i,
    );

    // 2. Click a ConceptBreakdownMap node in the gallery and share it
    const mapCard = within(gallery.getByTestId("widget-card-ConceptBreakdownMap"));
    fireEvent.click(mapCard.getByRole("button", { name: /Market-Value Weights/i }));
    fireEvent.click(mapCard.getByRole("button", { name: /Share with Tutor/i }));

    expect(telemetry.getByTestId("mock-tutor-summary")).toHaveTextContent(
      /Market-Value Weights/i,
    );
    expect(telemetry.getByTestId("mock-tutor-reaction")).toHaveTextContent(
      /concept map/i,
    );

    // 3. Answer ConceptQuizCard (auto-emits report_widget_interaction)
    const quizCard = within(gallery.getByTestId("widget-card-ConceptQuizCard"));
    fireEvent.click(
      quizCard.getByRole("button", { name: /Current market value of equity/i }),
    );
    expect(telemetry.getByText(/got it right/i)).toBeInTheDocument();

    // 4. Inspect a SourceCitationCard chunk
    const citationCard = within(gallery.getByTestId("widget-card-SourceCitationCard"));
    fireEvent.click(citationCard.getByRole("button", { name: /Inspect/i }));
    expect(telemetry.getByText("inspect_chunk")).toBeInTheDocument();

    // 5. Clear log resets telemetry cleanly
    fireEvent.click(telemetry.getByRole("button", { name: /Clear log/i }));
    expect(telemetry.getByText(/0 events captured/i)).toBeInTheDocument();
  });

  it("grades LessonAssessmentCard client-side with score ring, rationales, and zero fetch calls", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    render(<WidgetPlayground />);

    const gallery = within(screen.getByTestId("widget-gallery"));
    const telemetry = within(screen.getByTestId("mock-tutor-telemetry"));
    const assessmentCard = within(
      gallery.getByTestId("widget-card-LessonAssessmentCard"),
    );

    // Answer all 3 questions accurately (2 MCQs + 1 numeric)
    fireEvent.click(
      assessmentCard.getByRole("radio", {
        name: /Market values reflect what it costs today/i,
      }),
    );
    fireEvent.change(
      assessmentCard.getByRole("spinbutton", { name: /Answer to question 2/i }),
      { target: { value: "10" } },
    );
    fireEvent.click(
      assessmentCard.getByRole("radio", {
        name: /0% while operating losses shelter taxable income/i,
      }),
    );

    fireEvent.click(
      assessmentCard.getByRole("button", { name: /Submit Lesson Test/i }),
    );

    expect(
      assessmentCard.getByText(/Mastery reached: 3 of 3 right \(100%\)/i),
    ).toBeInTheDocument();
    expect(
      assessmentCard.getByText(/CAPM Cost of Equity = Risk-Free Rate/i),
    ).toBeInTheDocument();
    expect(
      assessmentCard.getByRole("button", { name: /Continue to Next Lesson/i }),
    ).toBeInTheDocument();

    expect(telemetry.getByText("submit_lesson_assessment")).toBeInTheDocument();
    expect(telemetry.getByTestId("mock-tutor-summary")).toHaveTextContent(/100%/);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Gallery exposes its own "Reset test" button once graded
    expect(
      assessmentCard.getByRole("button", { name: /Reset test/i }),
    ).toBeInTheDocument();

    // Focusing LessonAssessmentCard in Workbench must NOT inherit Gallery's graded result
    fireEvent.click(
      assessmentCard.getByRole("button", { name: /Focus in Workbench/i }),
    );
    const workbench = within(screen.getByTestId("widget-workbench"));
    expect(
      workbench.queryByRole("button", { name: /Reset test/i }),
    ).not.toBeInTheDocument();
    expect(
      workbench.queryByText(/Mastery reached/i),
    ).not.toBeInTheDocument();
    expect(
      workbench.getByRole("button", { name: /Submit Lesson Test/i }),
    ).toBeInTheDocument();

    // Submit a 1/3 (33%) attempt in Workbench to verify remediation buttons and Retake test
    fireEvent.click(
      workbench.getByRole("radio", {
        name: /Accounting standards prohibit reporting book debt/i,
      }),
    );
    fireEvent.change(
      workbench.getByRole("spinbutton", { name: /Answer to question 2/i }),
      { target: { value: "10" } },
    );
    fireEvent.click(
      workbench.getByRole("radio", {
        name: /The full 25% marginal corporate tax rate right away/i,
      }),
    );
    fireEvent.click(
      workbench.getByRole("button", { name: /Submit Lesson Test/i }),
    );

    expect(
      workbench.getByText(/Not yet: 1 of 3 right \(33%\)/i),
    ).toBeInTheDocument();
    expect(
      workbench.getByRole("button", { name: /Retake test/i }),
    ).toBeInTheDocument();

    // Gallery retains its independent 100% result until reset via Gallery's "Reset test"
    expect(
      assessmentCard.getByText(/Mastery reached: 3 of 3 right \(100%\)/i),
    ).toBeInTheDocument();
    fireEvent.click(
      assessmentCard.getByRole("button", { name: /Reset test/i }),
    );
    expect(
      assessmentCard.queryByText(/Mastery reached/i),
    ).not.toBeInTheDocument();
    expect(
      assessmentCard.getByRole("button", { name: /Submit Lesson Test/i }),
    ).toBeInTheDocument();
    // Resetting Gallery must not clear Workbench's graded result
    expect(
      workbench.getByText(/Not yet: 1 of 3 right \(33%\)/i),
    ).toBeInTheDocument();

    // Clicking "Retake test" in Workbench resets only Workbench
    fireEvent.click(workbench.getByRole("button", { name: /Retake test/i }));
    expect(
      workbench.queryByText(/Not yet: 1 of 3 right \(33%\)/i),
    ).not.toBeInTheDocument();
    expect(
      workbench.getByRole("button", { name: /Submit Lesson Test/i }),
    ).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("shares DistributionChart interaction without React duplicate-key warnings and deduplicates telemetry chips", () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    render(<WidgetPlayground />);

    const gallery = within(screen.getByTestId("widget-gallery"));
    const distCard = within(gallery.getByTestId("widget-card-DistributionChart"));
    const meanSlider = distCard.getByLabelText("Mean");
    fireEvent.change(meanSlider, { target: { value: "11.5" } });
    fireEvent.click(distCard.getByRole("button", { name: /Share with Tutor/i }));

    expect(consoleErrorSpy).not.toHaveBeenCalled();

    const telemetry = within(screen.getByTestId("mock-tutor-telemetry"));
    const chips = telemetry.getAllByTestId("telemetry-chip");
    expect(chips.length).toBeGreaterThanOrEqual(4);

    const normalizedLabels = chips.map((chip) => {
      const text = chip.textContent ?? "";
      return text.split(":")[0]?.trim().toLowerCase();
    });
    expect(new Set(normalizedLabels).size).toBe(normalizedLabels.length);
    expect(normalizedLabels).toContain("mean");
    expect(normalizedLabels).toContain("stddev");
    expect(normalizedLabels).toContain("median");
  });

  it("supports WAI-ARIA keyboard navigation and tabpanel wiring on both tablists", () => {
    render(<WidgetPlayground />);

    const workbench = within(screen.getByTestId("widget-workbench"));
    const presetTablist = within(
      workbench.getByRole("tablist", { name: "Calculator presets" }),
    );
    const presetTabs = presetTablist.getAllByRole("tab");
    const presetPanel = workbench.getByRole("tabpanel");

    expect(presetTabs).toHaveLength(CALCULATOR_PRESET_NAMES.length);
    expect(presetTabs[0]).toHaveAttribute("aria-selected", "true");
    expect(presetTabs[0]).toHaveAttribute("tabindex", "0");
    expect(presetTabs[0]).toHaveAttribute("aria-controls", presetPanel.id);
    expect(presetTabs[1]).toHaveAttribute("tabindex", "-1");
    expect(presetPanel).toHaveAttribute("aria-labelledby", presetTabs[0].id);

    presetTabs[0].focus();
    fireEvent.keyDown(presetTabs[0], { key: "ArrowRight" });
    expect(presetTabs[1]).toHaveAttribute("aria-selected", "true");
    expect(presetTabs[1]).toHaveAttribute("tabindex", "0");
    expect(presetTabs[1]).toHaveFocus();
    expect(presetPanel).toHaveAttribute("aria-labelledby", presetTabs[1].id);

    fireEvent.keyDown(presetTabs[1], { key: "End" });
    const lastPresetTab = presetTabs[presetTabs.length - 1];
    expect(lastPresetTab).toHaveAttribute("aria-selected", "true");
    expect(lastPresetTab).toHaveFocus();
    expect(presetPanel).toHaveAttribute("aria-labelledby", lastPresetTab.id);

    fireEvent.keyDown(lastPresetTab, { key: "Home" });
    expect(presetTabs[0]).toHaveAttribute("aria-selected", "true");
    expect(presetTabs[0]).toHaveFocus();
    expect(presetPanel).toHaveAttribute("aria-labelledby", presetTabs[0].id);

    fireEvent.keyDown(presetTabs[0], { key: "ArrowLeft" });
    expect(lastPresetTab).toHaveAttribute("aria-selected", "true");
    expect(lastPresetTab).toHaveFocus();

    const gallery = within(screen.getByTestId("widget-gallery"));
    const familyTablist = within(
      gallery.getByRole("tablist", { name: "Filter widgets by family" }),
    );
    const familyTabs = familyTablist.getAllByRole("tab");
    const familyPanel = gallery.getByRole("tabpanel");

    expect(familyTabs).toHaveLength(6);
    expect(familyTabs[0]).toHaveAttribute("aria-selected", "true");
    expect(familyTabs[0]).toHaveAttribute("tabindex", "0");
    expect(familyTabs[0]).toHaveAttribute("aria-controls", familyPanel.id);
    expect(familyTabs[1]).toHaveAttribute("tabindex", "-1");
    expect(familyPanel).toHaveAttribute("aria-labelledby", familyTabs[0].id);

    familyTabs[0].focus();
    fireEvent.keyDown(familyTabs[0], { key: "ArrowRight" });
    expect(familyTabs[1]).toHaveAttribute("aria-selected", "true");
    expect(familyTabs[1]).toHaveFocus();
    expect(familyPanel).toHaveAttribute("aria-labelledby", familyTabs[1].id);
    expect(within(familyPanel).getAllByTestId(/^widget-card-/)).toHaveLength(3);

    fireEvent.keyDown(familyTabs[1], { key: "End" });
    const lastFamilyTab = familyTabs[familyTabs.length - 1];
    expect(lastFamilyTab).toHaveAttribute("aria-selected", "true");
    expect(lastFamilyTab).toHaveFocus();
    expect(familyPanel).toHaveAttribute("aria-labelledby", lastFamilyTab.id);
    expect(within(familyPanel).getAllByTestId(/^widget-card-/)).toHaveLength(4);

    fireEvent.keyDown(lastFamilyTab, { key: "Home" });
    expect(familyTabs[0]).toHaveAttribute("aria-selected", "true");
    expect(familyTabs[0]).toHaveFocus();
    expect(familyPanel).toHaveAttribute("aria-labelledby", familyTabs[0].id);
    expect(within(familyPanel).getAllByTestId(/^widget-card-/)).toHaveLength(17);

    fireEvent.keyDown(familyTabs[0], { key: "ArrowLeft" });
    expect(lastFamilyTab).toHaveAttribute("aria-selected", "true");
    expect(lastFamilyTab).toHaveFocus();
  });

  it("respects prefers-reduced-motion when focusing a gallery card in workbench and keeps honest copy and search focus styles", () => {
    const originalScrollIntoView = Element.prototype.scrollIntoView;
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    const matchMediaMock = vi.fn().mockReturnValue({
      matches: true,
      media: "(prefers-reduced-motion: reduce)",
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    });
    vi.stubGlobal("matchMedia", matchMediaMock);

    try {
      render(<WidgetPlayground />);

      const gallery = within(screen.getByTestId("widget-gallery"));
      const searchInput = gallery.getByLabelText("Filter widgets");
      expect(searchInput.className).not.toContain("focus:outline-none");
      expect(searchInput.className).toContain("focus-visible:ring-2");

      const distCard = within(gallery.getByTestId("widget-card-DistributionChart"));
      fireEvent.click(
        distCard.getByRole("button", { name: /Focus in Workbench/i }),
      );
      expect(scrollIntoViewMock).toHaveBeenCalledWith({
        behavior: "auto",
        block: "start",
      });

      expect(screen.getByText(/PedagogyHooksCapability/i)).toBeInTheDocument();
      expect(screen.getByText(/Logfire/i)).toBeInTheDocument();
      expect(screen.queryByText(/ObservabilityCapability/i)).not.toBeInTheDocument();
    } finally {
      Element.prototype.scrollIntoView = originalScrollIntoView;
      vi.unstubAllGlobals();
    }
  });
});
