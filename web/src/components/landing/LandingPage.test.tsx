import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WIDGET_NAMES } from "@/lib/a2ui/schemas";
import { COURSE_MODULES, getTotalUnitCount } from "@/lib/curriculum/curriculum";
import { LandingPage } from "./LandingPage";

afterEach(() => {
  document.body.style.overflow = "";
  document.documentElement.classList.remove("dark");
  document.documentElement.removeAttribute("data-theme");
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("LandingPage", () => {
  it("renders hero headline, honest v2 counts, dedicated-route CTAs, capability rail, and no legacy copy", () => {
    render(<LandingPage />);

    const headline = screen.getByRole("heading", {
      level: 1,
      name: /Master finance,\s*interactively\./i,
    });
    expect(headline).toBeInTheDocument();
    expect(headline.className).toContain("clamp(3.25rem,15cqi,7.5rem)");
    expect(screen.getByRole("main")).toHaveAttribute("tabindex", "-1");

    expect(COURSE_MODULES).toHaveLength(7);
    expect(getTotalUnitCount()).toBe(45);
    expect(WIDGET_NAMES).toHaveLength(17);

    const hero = within(screen.getByRole("region", { name: "Diversified overview" }));
    expect(
      hero.getByRole("link", { name: "7 classes · 45 lessons · one path" }),
    ).toHaveAttribute("href", "/curriculum");
    expect(hero.getByText("Pydantic AI + 17 Live A2UI Labs")).toBeInTheDocument();
    expect(
      hero.getByText(
        /One patient, sequential path through 7 Damodaran classes, from Accounting to The Corporate Life Cycle: a grounded adaptive tutor on the left, 17 live pure-SVG labs on the right/,
      ),
    ).toBeInTheDocument();

    const primaryCta = hero.getByRole("link", { name: "Start learning" });
    expect(primaryCta).toHaveAttribute("href", "/learn");
    expect(primaryCta.className).toContain("rex-cta-primary");

    const secondaryCta = hero.getByRole("link", { name: "Explore the 7-class syllabus" });
    expect(secondaryCta).toHaveAttribute("href", "/curriculum");

    expect(hero.getByText("7 classes · 45 lessons · one path, in order")).toBeInTheDocument();
    expect(
      hero.getByText(/Cloud progress synced via WorkOS\./),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Local progress saved\./i)).not.toBeInTheDocument();

    // Capability Quick-Jump Pill Rail links cleanly to real routes with zero '#' hashes
    const capabilityNav = within(
      hero.getByRole("navigation", { name: "Core studio capabilities" }),
    );
    const capabilityLinks = capabilityNav.getAllByRole("link");
    expect(capabilityLinks.map((link) => link.getAttribute("href"))).toEqual([
      "/curriculum",
      "/how-it-works",
      "/widgets",
      "/learn/accounting",
      "/learn/valuation",
      "/learn/corporate-life-cycle",
    ]);
    for (const link of capabilityLinks) {
      expect(link.getAttribute("href")).not.toContain("#");
    }
  });

  it("mounts HeroStudioPreview with live WACC slider/reset, preview tabs, and split-pane handle", () => {
    render(<LandingPage />);

    const heroPreview = within(
      screen.getByRole("region", { name: "Interactive Diversified Studio preview" }),
    );
    const waccValue = heroPreview.getByTestId("preview-wacc-value");
    expect(waccValue).toHaveTextContent("7.91%");

    const debtWeightSlider = heroPreview.getByLabelText("Debt Weight");
    expect(debtWeightSlider).toHaveValue("25");

    fireEvent.change(debtWeightSlider, { target: { value: "60" } });
    expect(waccValue.textContent).not.toBe("7.91%");

    fireEvent.click(heroPreview.getByRole("button", { name: "Reset" }));
    expect(waccValue).toHaveTextContent("7.91%");
    expect(debtWeightSlider).toHaveValue("25");

    const previewTabs = within(
      heroPreview.getByRole("tablist", { name: "Preview lessons" }),
    );
    fireEvent.click(previewTabs.getByRole("tab", { name: /Corporate Life Cycle/i }));
    expect(heroPreview.getByText("Financing & Value Levers by Stage")).toBeInTheDocument();

    fireEvent.click(previewTabs.getByRole("tab", { name: /(?:Mastery|Post-Class) Quiz/i }));
    fireEvent.click(heroPreview.getByRole("button", { name: /Market value of equity/i }));
    expect(heroPreview.getByText(/Correct\./)).toBeInTheDocument();

    const splitHandle = heroPreview.getByRole("separator", { name: "Resize preview panes" });
    expect(splitHandle).toHaveAttribute("aria-valuenow", "48");
  });

  it("renders ProductManifesto What It Is / Isn't lists and toggles Grounded Teaching vs Honest Refusal", () => {
    render(<LandingPage />);

    const manifesto = within(
      screen.getByRole("region", {
        name: "What Diversified is — and what it refuses to be.",
      }),
    );

    const isCard = within(manifesto.getByRole("article", { name: "What Diversified is" }));
    expect(isCard.getByText("A sequential 7-class finance course")).toBeInTheDocument();
    expect(
      isCard.getByText(
        /45 lessons from Accounting \(ACC-101\) to The Corporate Life Cycle \(CLC-501\)/,
      ),
    ).toBeInTheDocument();
    expect(isCard.getByText("An adaptive visual tutor")).toBeInTheDocument();
    expect(isCard.getByText(/ConceptBreakdownMap/)).toBeInTheDocument();
    expect(isCard.getByText("17 live pure-SVG financial laboratories")).toBeInTheDocument();
    expect(isCard.getByText("Graded Mastery Tests & cloud sync")).toBeInTheDocument();
    expect(isCard.getByText(/WorkOS \+ Neon Postgres/)).toBeInTheDocument();

    const isntCard = within(manifesto.getByRole("article", { name: "What Diversified isn't" }));
    expect(isntCard.getByText("Not a hallucinating generic chatbot")).toBeInTheDocument();
    expect(isntCard.getByText(/10,503 chunks, 2,772 lecture slides, and 559 real exam items/)).toBeInTheDocument();
    expect(isntCard.getByText("Not investment advice or stock tips")).toBeInTheDocument();
    expect(isntCard.getByText("Not a passive 200-hour video dump")).toBeInTheDocument();
    expect(isntCard.getByText("Not a disconnected formula wiki")).toBeInTheDocument();

    // Interactive Honesty Test Strip: defaults to Grounded Teaching
    const promptGroup = within(
      manifesto.getByRole("group", { name: "Try the guardrail prompts" }),
    );
    const groundedBtn = promptGroup.getByRole("button", {
      name: /Why does market value beat book value in WACC\?/i,
    });
    const refusalBtn = promptGroup.getByRole("button", {
      name: /Should I buy NVDA call options before earnings\?/i,
    });
    expect(groundedBtn).toHaveAttribute("aria-pressed", "true");
    expect(refusalBtn).toHaveAttribute("aria-pressed", "false");

    const guardrailOutput = manifesto.getByRole("status");
    expect(guardrailOutput).toHaveTextContent("Grounded Teaching");
    expect(guardrailOutput).toHaveTextContent("VAL-301 · Slide 18");
    expect(guardrailOutput).toHaveTextContent("Valuation · Session 04 · Cost of Capital");
    expect(guardrailOutput.textContent).not.toMatch(/\[\d+\]/);

    // Switch to Honest Refusal · Out of Corpus
    fireEvent.click(refusalBtn);
    expect(refusalBtn).toHaveAttribute("aria-pressed", "true");
    expect(groundedBtn).toHaveAttribute("aria-pressed", "false");
    expect(guardrailOutput).toHaveTextContent("Honest Refusal · Out of Corpus");
    expect(guardrailOutput).toHaveTextContent(/never provides live trade recommendations/i);
    expect(
      within(guardrailOutput).getByRole("link", { name: /Learn how grounding works/i }),
    ).toHaveAttribute("href", "/how-it-works");

    // Switch back cleanly
    fireEvent.click(groundedBtn);
    expect(groundedBtn).toHaveAttribute("aria-pressed", "true");
    expect(guardrailOutput).toHaveTextContent("Grounded Teaching");
  });

  it("renders all 4 GoldenLoopStrip stages and links to /how-it-works", () => {
    render(<LandingPage />);

    const loop = within(
      screen.getByRole("region", {
        name: "Four steps from blank screen to verified mastery.",
      }),
    );

    expect(loop.getByText("01 · Auto-Welcome")).toBeInTheDocument();
    expect(loop.getByText("02 · Experiment Live")).toBeInTheDocument();
    expect(loop.getByText("03 · Break Confusion")).toBeInTheDocument();
    expect(loop.getByText("04 · Pass & Unlock")).toBeInTheDocument();
    expect(
      loop.getByRole("link", { name: /See how the adaptive loop works/i }),
    ).toHaveAttribute("href", "/how-it-works");
  });

  it("renders ProductPillarsBento funnels and updates course, capability, and live micro-widget previews", () => {
    render(<LandingPage />);

    const bento = within(
      screen.getByRole("region", {
        name: "Inspect the syllabus, engine, and labs in depth.",
      }),
    );

    // Funnel links to all 4 dedicated pages
    expect(
      bento.getByRole("link", { name: /Explore the full syllabus/i }),
    ).toHaveAttribute("href", "/curriculum");
    expect(
      bento.getByRole("link", { name: /Inspect the architecture/i }),
    ).toHaveAttribute("href", "/how-it-works");
    expect(
      bento.getByRole("link", { name: /Launch all 17 interactive labs/i }),
    ).toHaveAttribute("href", "/widgets");
    expect(bento.getByRole("link", { name: /Open Lesson Studio/i })).toHaveAttribute(
      "href",
      "/learn",
    );
    expect(bento.getByRole("link", { name: /Enter Studio/i })).toHaveAttribute("href", "/learn");

    // Card 1: 01->07 curriculum course ribbon preview
    expect(bento.getByText("7 Classes · 45 Lessons · 169 Steps · ~22 hrs")).toBeInTheDocument();
    const courseGroup = within(bento.getByRole("group", { name: "Preview curriculum courses" }));
    const accBtn = courseGroup.getByRole("button", { name: "01 ACC-101" });
    const valBtn = courseGroup.getByRole("button", { name: "05 VAL-301" });
    const clcBtn = courseGroup.getByRole("button", { name: "07 CLC-501" });
    expect(accBtn).toHaveAttribute("aria-pressed", "true");
    expect(bento.getByText("6 lessons · 3 hrs")).toBeInTheDocument();

    fireEvent.click(valBtn);
    expect(valBtn).toHaveAttribute("aria-pressed", "true");
    expect(accBtn).toHaveAttribute("aria-pressed", "false");
    expect(bento.getByText("05 · VAL-301")).toBeInTheDocument();
    expect(bento.getByText("8 lessons · 4 hrs")).toBeInTheDocument();

    fireEvent.click(clcBtn);
    expect(clcBtn).toHaveAttribute("aria-pressed", "true");
    expect(bento.getByText("07 · CLC-501")).toBeInTheDocument();
    expect(bento.getByText("The Corporate Life Cycle")).toBeInTheDocument();

    // Card 2: Pydantic AI 3 Capabilities + corpus stats
    expect(bento.getByText("10,503")).toBeInTheDocument();
    expect(bento.getByText("2,772")).toBeInTheDocument();
    expect(bento.getByText("559")).toBeInTheDocument();
    const capGroup = within(bento.getByRole("group", { name: "Preview Pydantic AI capabilities" }));
    fireEvent.click(capGroup.getByRole("button", { name: "Adaptive Confusion-Breaker" }));
    expect(bento.getByText("AdaptiveConfusionCapability")).toBeInTheDocument();
    fireEvent.click(capGroup.getByRole("button", { name: "Pedagogy Hooks" }));
    expect(bento.getByText("PedagogyHooksCapability")).toBeInTheDocument();
    expect(bento.queryByText("ObservabilityCapability")).not.toBeInTheDocument();

    // Card 3: Live micro-widget previews (WACC, Rule of 72, Fat Tails)
    const widgetGroup = within(bento.getByRole("group", { name: "Preview live A2UI widgets" }));
    expect(bento.getByTestId("bento-wacc-value")).toHaveTextContent("7.91%");
    const debtPresets = within(bento.getByRole("group", { name: "WACC debt weight presets" }));
    fireEvent.click(debtPresets.getByRole("button", { name: "40% D" }));
    expect(bento.getByTestId("bento-wacc-value")).toHaveTextContent("7.14%");

    fireEvent.click(widgetGroup.getByRole("button", { name: "Rule of 72" }));
    expect(bento.getByTestId("bento-rule72-value")).toHaveTextContent("9.0 yrs");
    const ratePresets = within(
      bento.getByRole("group", { name: "Rule of 72 annual return rates" }),
    );
    fireEvent.click(ratePresets.getByRole("button", { name: "12%" }));
    expect(bento.getByTestId("bento-rule72-value")).toHaveTextContent("6.0 yrs");

    fireEvent.click(widgetGroup.getByRole("button", { name: "Fat Tails" }));
    expect(bento.getByTestId("bento-fattails-value")).toHaveTextContent("~110× likelier");
  });

  it("renders brand marks, obsidian closing CTA, and canonical SiteFooter routes", () => {
    const { container } = render(<LandingPage />);

    expect(
      container.querySelector('[data-brand-mark="vertical-app-mark"][data-orientation="vertical"]'),
    ).toBeInTheDocument();
    expect(
      container.querySelector('[data-brand-mark="closing-app-mark"][data-orientation="vertical"]'),
    ).toBeInTheDocument();

    const closing = within(screen.getByRole("region", { name: "Start learning call to action" }));
    expect(closing.getByText("Zero setup · Cloud-synced mastery")).toBeInTheDocument();
    const closingSecondary = closing.getByRole("link", { name: "Explore all 17 widgets" });
    expect(closingSecondary).toHaveAttribute("href", "/widgets");
    const closingPrimary = closing.getByRole("link", { name: "Start Course 1: Accounting" });
    expect(closingPrimary).toHaveAttribute("href", "/learn");
    expect(closingPrimary.className).toContain("rex-cta-primary-mirror");

    const footer = within(screen.getByRole("contentinfo"));
    expect(footer.getByRole("link", { name: "Curriculum" })).toHaveAttribute("href", "/curriculum");
    expect(footer.getByRole("link", { name: "How it works" })).toHaveAttribute(
      "href",
      "/how-it-works",
    );
    expect(footer.getByRole("link", { name: "17 Live Widgets" })).toHaveAttribute(
      "href",
      "/widgets",
    );
    expect(footer.getByRole("link", { name: "Open Lesson Studio" })).toHaveAttribute(
      "href",
      "/learn",
    );
    expect(footer.getByRole("link", { name: "Accounting" })).toHaveAttribute(
      "href",
      "/learn/accounting",
    );
    expect(footer.getByRole("link", { name: "Statistics" })).toHaveAttribute(
      "href",
      "/learn/statistics",
    );
    expect(footer.queryByText("Accounting 101")).not.toBeInTheDocument();
    expect(footer.queryByText("Statistics 101")).not.toBeInTheDocument();
    expect(footer.getByText("7 Classes · 45 Lessons · 17 Widgets")).toBeInTheDocument();
  });

  it("toggles ThemeToggle between light and dark mode cleanly", () => {
    render(<LandingPage />);

    const themeBtn = screen.getByRole("button", { name: "Dark mode" });
    expect(themeBtn).toHaveAttribute("aria-pressed", "false");
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    fireEvent.click(themeBtn);
    expect(themeBtn).toHaveAttribute("aria-pressed", "true");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");

    fireEvent.click(themeBtn);
    expect(themeBtn).toHaveAttribute("aria-pressed", "false");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.getAttribute("data-theme")).toBeNull();
  });

  it("wires SiteHeader primary routes and handles mobile drawer focus trap, inert background, and resize dismissal", () => {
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

      // Verify desktop SiteHeader primary nav route links
      const desktopNav = within(screen.getByRole("navigation", { name: "Primary" }));
      expect(desktopNav.getByRole("link", { name: "Curriculum" })).toHaveAttribute(
        "href",
        "/curriculum",
      );
      expect(desktopNav.getByRole("link", { name: "How it works" })).toHaveAttribute(
        "href",
        "/how-it-works",
      );
      expect(desktopNav.getByRole("link", { name: "Widgets" })).toHaveAttribute("href", "/widgets");
      expect(desktopNav.getByRole("link", { name: "Studio" })).toHaveAttribute("href", "/learn");

      const header = container.querySelector("header")!;
      const main = screen.getByRole("main");
      const footer = screen.getByRole("contentinfo");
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
      expect(footer).toHaveAttribute("inert");
      expect(footer).toHaveAttribute("aria-hidden", "true");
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
      expect(footer).not.toHaveAttribute("inert");
      expect(footer).not.toHaveAttribute("aria-hidden");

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
      const firstDesktopLink = desktopNav.getAllByRole("link")[0];
      expect(firstDesktopLink).toHaveFocus();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});
