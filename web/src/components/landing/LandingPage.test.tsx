import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WIDGET_NAMES } from "@/lib/a2ui/schemas";
import { COURSE_MODULES, getTotalUnitCount } from "@/lib/curriculum/curriculum";
import { LandingPage } from "./LandingPage";

const BANNED_MARKETING_JARGON = [
  /Pydantic AI/i,
  /\bA2UI\b/,
  /17 live (?:pure-SVG )?(?:labs|widgets)/i,
  /Grounded Chunks/i,
  /GroundingGuardrailCapability|AdaptiveConfusionCapability|PedagogyHooksCapability/,
  /WorkOS/i,
  /Neon Postgres/i,
  /WACC Engine/i,
  /Confusion-Breaker/i,
  /RAG Tutor/i,
  /\bACC-101\b|\bVAL-301\b|\bCLC-501\b/,
  /Open Lesson Studio/i,
];

afterEach(() => {
  document.body.style.overflow = "";
  document.documentElement.classList.remove("dark");
  document.documentElement.removeAttribute("data-theme");
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("LandingPage", () => {
  it("renders plain-English hero pitch, domain counts, /learn/accounting CTA, and zero engineering jargon", () => {
    const { container } = render(<LandingPage />);

    const headline = screen.getByRole("heading", {
      level: 1,
      name: /Understand money,\s*business, and value\./i,
    });
    expect(headline).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveAttribute("tabindex", "-1");

    // Underlying domain invariants remain intact
    expect(COURSE_MODULES).toHaveLength(7);
    expect(getTotalUnitCount()).toBe(45);
    expect(WIDGET_NAMES).toHaveLength(17);

    const hero = within(screen.getByRole("region", { name: "Diversified overview" }));
    expect(
      hero.getByRole("link", {
        name: /NYU Stern Finance · Made Interactive/i,
      }),
    ).toHaveAttribute("href", "/curriculum");

    const primaryCta = hero.getByRole("link", { name: "Start Course 1: Accounting" });
    expect(primaryCta).toHaveAttribute("href", "/learn/accounting");
    expect(primaryCta.className).toContain("lg-btn-ink");

    const secondaryCta = hero.getByRole("link", { name: "Browse the 7 courses" });
    expect(secondaryCta).toHaveAttribute("href", "/curriculum");

    expect(screen.getByRole("link", { name: /Try Lesson 1 free/i })).toHaveAttribute(
      "href",
      "/learn/accounting",
    );

    expect(hero.getByText("7 courses · 45 bite-sized lessons · ~25 min each")).toBeInTheDocument();

    // Zero '#' hash links or retired '/widgets' links anywhere on the homepage
    const allLinks = container.querySelectorAll<HTMLAnchorElement>("a[href]");
    for (const link of allLinks) {
      const href = link.getAttribute("href") ?? "";
      expect(href).not.toContain("#");
      expect(href).not.toBe("/widgets");
    }

    // Zero engineering jargon anywhere in visible text
    const bodyText = container.textContent ?? "";
    for (const pattern of BANNED_MARKETING_JARGON) {
      expect(bodyText).not.toMatch(pattern);
    }
  });

  it("mounts the 4-chapter HeroStoryShowcase with interactive sliders and exam check", () => {
    render(<LandingPage />);

    const tabs = within(screen.getByRole("tablist", { name: "Preview chapters" })).getAllByRole(
      "tab",
    );
    expect(tabs).toHaveLength(4);
    expect(
      screen.getByText(/Why can a profitable business still run out of cash\?/i),
    ).toBeInTheDocument();

    // Chapter 2: interactive sliders
    fireEvent.click(tabs[1]!);
    const rateSlider = screen.getByLabelText("Annual return");
    fireEvent.change(rateSlider, { target: { value: "10" } });
    expect(rateSlider).toHaveValue("10");

    // Chapter 4: real exam check
    fireEvent.click(tabs[3]!);
    fireEvent.click(
      screen.getByRole("button", {
        name: /The Income Statement records the \$50,000 sale, while Cash waits until January\./i,
      }),
    );
    expect(screen.getByText("Lesson complete — Next lesson unlocked")).toBeInTheDocument();
  });

  it("renders everyday skills, 3-column comparison vs ChatGPT/YouTube, and interactive Honesty Demo", () => {
    render(<LandingPage />);

    // Pane 2: Why learn finance & everyday skills + "Is this for me?" reassurance
    const whySection = within(
      screen.getByRole("region", {
        name: /Finance isn't just for Wall Street\. It's how the world around you works\./i,
      }),
    );
    expect(whySection.getByText("Read company reports with confidence")).toBeInTheDocument();
    expect(whySection.getByText("Know what a business is actually worth")).toBeInTheDocument();
    expect(whySection.getByText("Weigh risk, debt, and long-term choices")).toBeInTheDocument();
    expect(
      whySection.getByText("Choose an investing approach backed by evidence"),
    ).toBeInTheDocument();
    expect(whySection.getByText(/Zero math or finance prerequisites required/i)).toBeInTheDocument();
    expect(whySection.getByRole("link", { name: "Try Lesson 1" })).toHaveAttribute(
      "href",
      "/learn/accounting",
    );

    // Pane 3: ProductManifesto scannable comparison table + Honesty Demo toggle
    const manifesto = within(
      screen.getByRole("region", {
        name: /Not a generic chatbot\. Not 200 hours of passive videos\./i,
      }),
    );
    expect(manifesto.getByText("Generic AI Chat")).toBeInTheDocument();
    expect(manifesto.getByText("YouTube + Notes")).toBeInTheDocument();
    expect(manifesto.getByText("Diversified")).toBeInTheDocument();
    expect(manifesto.getByText("Trusted accuracy")).toBeInTheDocument();
    expect(manifesto.getByText("Clear step-by-step order")).toBeInTheDocument();
    expect(manifesto.getByText("Hands-on visuals")).toBeInTheDocument();
    expect(manifesto.getByText("Real exam checks")).toBeInTheDocument();
    expect(manifesto.getByText("Time to fluency")).toBeInTheDocument();

    const promptGroup = within(manifesto.getByRole("group", { name: "Compare tutor answers" }));
    const courseBtn = promptGroup.getByRole("button", {
      name: /Why can't we just use balance sheet numbers to value a company\?/i,
    });
    const stockTipBtn = promptGroup.getByRole("button", {
      name: /Should I buy Nvidia before earnings\?/i,
    });
    expect(courseBtn).toHaveAttribute("aria-pressed", "true");
    expect(stockTipBtn).toHaveAttribute("aria-pressed", "false");

    const honestyOutput = manifesto.getByRole("status");
    expect(honestyOutput).toHaveTextContent("Grounded in NYU Stern lectures");
    expect(honestyOutput).toHaveTextContent(/A balance sheet is a history book/i);
    expect(honestyOutput.textContent).not.toMatch(/\[\d+\]/);

    // Toggle to stock tip refusal
    fireEvent.click(stockTipBtn);
    expect(stockTipBtn).toHaveAttribute("aria-pressed", "true");
    expect(courseBtn).toHaveAttribute("aria-pressed", "false");
    expect(honestyOutput).toHaveTextContent("Principled boundary · No stock tips");
    expect(honestyOutput).toHaveTextContent(/I don't give stock tips/i);
    expect(
      within(honestyOutput).getByRole("link", { name: /See how lessons work/i }),
    ).toHaveAttribute("href", "/how-it-works");

    // Toggle back cleanly
    fireEvent.click(courseBtn);
    expect(courseBtn).toHaveAttribute("aria-pressed", "true");
    expect(honestyOutput).toHaveTextContent("Grounded in NYU Stern lectures");
  });

  it("renders GoldenLoopStrip, 7-course plain-English roadmap, graduation competencies, and honest value CTA", () => {
    const { container } = render(<LandingPage />);

    // Pane 4: GoldenLoopStrip
    const loop = within(
      screen.getByRole("region", {
        name: /Active learning from minute one\. Tested at every step\./i,
      }),
    );
    expect(loop.getByText("Start with a real story")).toBeInTheDocument();
    expect(loop.getByText("Explore hands-on")).toBeInTheDocument();
    expect(loop.getByText("Slow down anytime")).toBeInTheDocument();
    expect(loop.getByText("Pass real NYU Stern checks")).toBeInTheDocument();
    expect(
      loop.getByRole("link", { name: /See inside a 25-minute lesson/i }),
    ).toHaveAttribute("href", "/how-it-works");

    // Pane 5: 7-course plain-English roadmap & graduation competencies
    const roadmap = within(
      screen.getByRole("region", {
        name: /Seven courses, in order\. From day one to real fluency\./i,
      }),
    );
    for (const course of COURSE_MODULES) {
      expect(roadmap.getByRole("heading", { level: 3, name: course.title })).toBeInTheDocument();
      const expectedLabel =
        course.order === COURSE_MODULES.length
          ? `Course ${course.order} · Capstone`
          : `Course ${course.order}`;
      expect(roadmap.getByText(expectedLabel)).toBeInTheDocument();
    }
    const competencies = within(
      roadmap.getByRole("complementary", {
        name: /What you will be able to do after completing all 7 courses/i,
      }),
    );
    expect(competencies.getAllByRole("listitem")).toHaveLength(5);

    // Pane 6: Transparent value & closing CTA + brand marks
    expect(
      container.querySelector('[data-brand-mark="vertical-app-mark"][data-orientation="vertical"]'),
    ).toBeInTheDocument();
    expect(
      container.querySelector('[data-brand-mark="closing-app-mark"][data-orientation="vertical"]'),
    ).toBeInTheDocument();

    const valueSection = within(screen.getByRole("region", { name: "Value and getting started" }));
    expect(
      valueSection.getByText(/Free to start · Sign in with Google\./i),
    ).toBeInTheDocument();
    expect(
      valueSection.getByRole("link", { name: /Free to start · Sign in with Google/i }),
    ).toHaveAttribute("href", "/learn");

    const closingHeading = valueSection.getByRole("heading", {
      level: 2,
      name: /Start Lesson 1 today\.\s*No finance background required\./i,
    });
    expect(closingHeading.className).toContain("leading-[1.06]");
    const closingLineOne = within(closingHeading).getByText("Start Lesson 1 today.");
    expect(closingLineOne.className).toContain("text-[var(--ink)]");
    const closingGradientLine = within(closingHeading).getByText("No finance background required.");
    expect(closingGradientLine.className).toContain("bg-clip-text");
    expect(closingGradientLine.className).toContain("pb-[0.14em]");
    expect(closingGradientLine.className).toContain("-mb-[0.14em]");

    const closingPrimary = valueSection.getByRole("link", { name: "Start Course 1: Accounting" });
    expect(closingPrimary).toHaveAttribute("href", "/learn/accounting");
    expect(closingPrimary.className).toContain("lg-btn-ink");
    expect(
      valueSection.getByRole("link", { name: "Browse the full curriculum" }),
    ).toHaveAttribute("href", "/curriculum");

    // Footer: plain courses, legal + Sign in links, zero /widgets or legacy labels
    const footer = within(screen.getByRole("contentinfo"));
    expect(footer.getByRole("link", { name: "Curriculum" })).toHaveAttribute("href", "/curriculum");
    expect(footer.getByRole("link", { name: "How It Works" })).toHaveAttribute(
      "href",
      "/how-it-works",
    );
    expect(footer.queryByRole("link", { name: "All Lessons" })).not.toBeInTheDocument();
    expect(footer.getByRole("link", { name: "Start Learning" })).toHaveAttribute("href", "/learn");
    expect(footer.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(footer.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
    expect(footer.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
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
    expect(footer.getByText("7 Courses · 45 Lessons")).toBeInTheDocument();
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
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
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
    window.matchMedia = vi.fn().mockImplementation((query: string) => {
      if (query === "(min-width: 48rem)") return mockMql;
      return {
        matches: false,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      };
    });

    try {
      const { container } = render(<LandingPage />);

      // Verify desktop SiteHeader primary nav route links (2 calm links only)
      const desktopNav = within(screen.getByRole("navigation", { name: "Primary" }));
      expect(desktopNav.getByRole("link", { name: "Curriculum" })).toHaveAttribute(
        "href",
        "/curriculum",
      );
      expect(desktopNav.getByRole("link", { name: "How It Works" })).toHaveAttribute(
        "href",
        "/how-it-works",
      );
      expect(desktopNav.getAllByRole("link")).toHaveLength(2);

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
      expect(within(dialog).getByRole("link", { name: "Start Learning" })).toHaveAttribute(
        "href",
        "/learn",
      );

      // Focus starts on first focusable and wraps cleanly at both Tab / Shift+Tab boundaries
      const firstFocusable = within(dialog).getByRole("link", { name: "Diversified home" });
      const lastSheetLink = within(dialog).getByRole("link", { name: "Start Learning" });
      expect(firstFocusable).toHaveFocus();
      fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
      expect(lastSheetLink).toHaveFocus();
      fireEvent.keyDown(window, { key: "Tab" });
      expect(firstFocusable).toHaveFocus();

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
