import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DiversifiedAuthContext,
  type DiversifiedAuthState,
} from "@/components/auth/authContext";
import { THEME_STORAGE_KEY } from "@/components/theme/themeScript";
import { getCourseBySlug } from "@/lib/curriculum/curriculum";
import { StudioHeader } from "./StudioHeader";

type StudioHeaderProps = ComponentProps<typeof StudioHeader>;

function getValuationFixture() {
  const course = getCourseBySlug("valuation");
  if (!course) {
    throw new Error("Expected valuation course fixture in curriculum catalog");
  }
  const firstUnit = course.units[0];
  if (!firstUnit) {
    throw new Error("Expected valuation course fixture to contain units");
  }
  return { course, firstUnit };
}

function createDefaultProps(overrides: Partial<StudioHeaderProps> = {}): StudioHeaderProps {
  return {
    activeCourse: null,
    activeUnit: null,
    mode: "course",
    onSwitchMode: vi.fn(),
    syllabusOpen: false,
    onToggleSyllabus: vi.fn(),
    onReset: vi.fn(),
    hasTurns: false,
    unlockAllMode: false,
    onToggleUnlockAll: vi.fn(),
    ...overrides,
  };
}

function renderHeader(
  overrides: Partial<StudioHeaderProps> = {},
  auth?: DiversifiedAuthState,
) {
  const props = createDefaultProps(overrides);
  const content = <StudioHeader {...props} />;
  const view = render(
    auth ? (
      <DiversifiedAuthContext.Provider value={auth}>{content}</DiversifiedAuthContext.Provider>
    ) : (
      content
    ),
  );
  return { ...view, props };
}

afterEach(() => {
  document.documentElement.classList.remove("dark");
  document.documentElement.className = "";
  document.documentElement.removeAttribute("data-theme");
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("StudioHeader", () => {
  it("renders a calm 52px .lg-glass-bar header with Lessons link, clickable syllabus breadcrumb, and zero cluttered presets", () => {
    const { course, firstUnit } = getValuationFixture();
    const { container, props, rerender } = renderHeader({
      activeCourse: course,
      activeUnit: firstUnit,
      syllabusOpen: false,
    });

    const header = container.querySelector("header")!;
    expect(header.className).toContain("lg-glass-bar");
    expect(header.className).toContain("h-[52px]");

    const backLink = screen.getByRole("link", { name: "Back to lessons" });
    expect(backLink).toHaveAttribute("href", "/learn");
    expect(backLink).toHaveTextContent("Lessons");

    const breadcrumb = screen.getByTestId("lesson-breadcrumb-trigger");
    expect(breadcrumb.className).toContain("lg-glass-pill");
    expect(breadcrumb).toHaveAttribute("aria-expanded", "false");
    expect(breadcrumb).toHaveTextContent(`Valuation · Lesson 1: ${firstUnit.title}`);

    fireEvent.click(breadcrumb);
    expect(props.onToggleSyllabus).toHaveBeenCalledTimes(1);

    rerender(<StudioHeader {...props} syllabusOpen={true} />);
    expect(breadcrumb).toHaveAttribute("aria-expanded", "true");

    // Open Q&A mode updates breadcrumb cleanly
    rerender(<StudioHeader {...props} mode="qa" />);
    expect(breadcrumb).toHaveTextContent("Valuation · Open Q&A");

    // Removed cluttered top-bar chrome must stay absent
    expect(screen.queryByRole("button", { name: "40/60" })).toBeNull();
    expect(screen.queryByRole("button", { name: "50/50" })).toBeNull();
    expect(screen.queryByRole("button", { name: "60/40" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Filters" })).toBeNull();
    expect(screen.queryByRole("button", { name: "New Session" })).toBeNull();
  });

  it("renders ThemeToggle and Liquid Glass overflow menu in offline/signed-out mode with mode switch, Unlock all, and reset confirmation", () => {
    const { props, rerender } = renderHeader({ hasTurns: false, unlockAllMode: false });

    // Standalone ThemeToggle works cleanly
    const themeToggle = screen.getByRole("button", { name: "Dark mode" });
    fireEvent.click(themeToggle);
    expect(document.documentElement).toHaveClass("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    fireEvent.click(themeToggle);
    expect(document.documentElement).not.toHaveClass("dark");

    // Open ••• Liquid Glass overflow menu
    const moreBtn = screen.getByTestId("lesson-more-menu");
    expect(moreBtn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(moreBtn);

    const menu = screen.getByRole("menu", { name: "Lesson options" });
    expect(menu.className).toContain("lg-glass-sheet");

    // Switch mode -> calls onSwitchMode("qa")
    fireEvent.click(within(menu).getByRole("menuitem", { name: /Ask anything \(Open Q&A\)/i }));
    expect(props.onSwitchMode).toHaveBeenCalledWith("qa");

    // Reopen and toggle Unlock all lessons
    fireEvent.click(moreBtn);
    const unlockCheckbox = within(screen.getByRole("menu")).getByRole("menuitemcheckbox", {
      name: /Unlock all lessons/i,
    });
    expect(unlockCheckbox).toHaveAttribute("aria-checked", "false");
    fireEvent.click(unlockCheckbox);
    expect(props.onToggleUnlockAll).toHaveBeenCalledWith(true);

    // Restart lesson with hasTurns=false resets immediately without confirmation
    fireEvent.click(moreBtn);
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: /Restart lesson/i }));
    expect(props.onReset).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alertdialog")).toBeNull();

    // Restart lesson with hasTurns=true opens Liquid Glass alertdialog confirmation
    rerender(<StudioHeader {...props} hasTurns={true} />);
    fireEvent.click(moreBtn);
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: /Restart lesson/i }));

    const dialog = screen.getByRole("alertdialog");
    expect(dialog.className).toContain("lg-glass-sheet");
    expect(within(dialog).getByText("Restart this lesson?")).toBeInTheDocument();

    // Cancel closes without resetting
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(props.onReset).toHaveBeenCalledTimes(1);

    // Confirm triggers onReset
    fireEvent.click(moreBtn);
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: /Restart lesson/i }));
    const confirmDialog = screen.getByRole("alertdialog");
    fireEvent.click(within(confirmDialog).getByRole("button", { name: "Restart lesson" }));
    expect(props.onReset).toHaveBeenCalledTimes(2);
  });

  it("renders ONLY the quiet 30px signed-in avatar menu (hiding standalone ThemeToggle and •••) with all lesson actions inside", () => {
    const signOutAction = vi.fn();
    const { props } = renderHeader(
      {
        mode: "qa",
        unlockAllMode: true,
        exportProgressJson: () => "{}",
        importProgressJson: () => ({ ok: true, lessonCount: 1, completedCount: 0 }),
      },
      {
        enabled: true,
        loading: false,
        user: {
          id: "u-99",
          email: "maya@example.com",
          firstName: "Maya",
          lastName: "Patel",
        },
        signOutAction,
      },
    );

    // Signed-in chrome is ultra-quiet: no standalone ThemeToggle, no ••• button, no inline email/Sign out
    expect(screen.queryByRole("button", { name: "Dark mode" })).toBeNull();
    expect(screen.queryByTestId("lesson-more-menu")).toBeNull();
    expect(screen.queryByText("maya@example.com")).toBeNull();
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();

    const avatarBtn = screen.getByRole("button", { name: "Account menu" });
    expect(avatarBtn.className).toContain("h-[30px]");
    expect(avatarBtn.className).toContain("w-[30px]");

    fireEvent.click(avatarBtn);
    const menu = screen.getByRole("menu", { name: "Account menu" });
    expect(menu.className).toContain("lg-glass-popover");
    expect(within(menu).getByText("Maya Patel")).toBeInTheDocument();
    expect(within(menu).getByText("maya@example.com")).toBeInTheDocument();
    expect(within(menu).getByRole("menuitemradio", { name: "Light" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitemradio", { name: "Dark" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: /Back to guided lesson/i })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: /Clear conversation/i })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitemcheckbox", { name: /Unlock all lessons/i })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(within(menu).getByText("Local progress backup")).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "Sign out" })).toHaveAttribute(
      "type",
      "submit",
    );

    fireEvent.click(within(menu).getByRole("menuitem", { name: /Back to guided lesson/i }));
    expect(props.onSwitchMode).toHaveBeenCalledWith("course");
  });

  it("supports keyboard navigation and Escape focus restoration in the overflow menu", () => {
    renderHeader();
    const moreBtn = screen.getByTestId("lesson-more-menu");
    moreBtn.focus();

    fireEvent.keyDown(moreBtn, { key: "ArrowDown" });
    const menu = screen.getByRole("menu", { name: "Lesson options" });
    const firstItem = within(menu).getByRole("menuitem", { name: /Ask anything/i });
    const lastItem = within(menu).getByRole("menuitemcheckbox", { name: /Unlock all lessons/i });

    expect(firstItem).toHaveFocus();

    fireEvent.keyDown(menu, { key: "End" });
    expect(lastItem).toHaveFocus();

    fireEvent.keyDown(menu, { key: "Home" });
    expect(firstItem).toHaveFocus();

    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(moreBtn).toHaveFocus();
  });

  it("hosts the compact LessonStepPopover trigger in Lesson Flow and restores focus on Escape", () => {
    const { course, firstUnit } = getValuationFixture();
    const firstStepId = firstUnit.steps[0]?.id ?? null;
    const onSelectStep = vi.fn();
    renderHeader({
      activeCourse: course,
      activeUnit: firstUnit,
      mode: "course",
      stepProgress: {
        unit: firstUnit,
        view: {
          lesson_id: firstUnit.id,
          active_step_id: firstStepId,
          lesson_status: "in_progress",
          step_statuses: firstStepId ? { [firstStepId]: "active" } : {},
          can_advance: true,
          exam_unlocked: false,
          next_step_id: firstUnit.steps[1]?.id ?? null,
          guided_experiment: null,
          key_takeaway: null,
        },
        saved: null,
        activeStepId: firstStepId,
        objective: "Separate intrinsic value from price.",
        examOpen: false,
        busy: false,
        locked: false,
        cta: { kind: "next", label: "Next Concept →" },
        onSelectStep,
        onCta: vi.fn(),
        onOpenExam: vi.fn(),
      },
    });

    const trigger = screen.getByTestId("lesson-step-trigger");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveTextContent(`1 / ${firstUnit.steps.length}`);

    trigger.focus();
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    const dialog = screen.getByRole("dialog", { name: firstUnit.title });
    expect(dialog.className).toContain("lg-glass-popover");
    expect(within(dialog).getByRole("navigation", { name: "Lesson steps" })).toBeInTheDocument();

    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("uses IosBottomSheet on narrow mobile (<768px) for More menu, Q&A Filters, and Reset confirm, and keeps safe-area padding", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query.includes("max-width: 767px"),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
      })),
    );

    try {
      const { container } = renderHeader({
        hasTurns: true,
        mode: "qa",
        exportProgressJson: () => "{}",
        importProgressJson: () => ({ ok: true, lessonCount: 1, completedCount: 0 }),
        qaFilters: {
          facets: { modules: [], source_kinds: ["slide"] },
          facetsError: null,
          filters: { module: null, sourceKind: null },
          activeFilterCount: 0,
          onChange: vi.fn(),
          canReturnToLesson: true,
        },
      });

      const header = container.querySelector("header")!;
      expect(header.className).toContain("pt-[var(--safe-top)]");
      expect(header.className).toContain("pl-[max(12px,var(--safe-left))]");

      // Filters opens in IosBottomSheet
      fireEvent.click(screen.getByRole("button", { name: "Filters" }));
      const filtersSheet = screen.getByRole("dialog", { name: "Filter sources" });
      expect(filtersSheet.hasAttribute("data-ios-bottom-sheet")).toBe(true);
      fireEvent.click(screen.getByRole("button", { name: "Close Filter sources" }));

      // More menu opens in IosBottomSheet with ProgressExportControls as menu items
      fireEvent.click(screen.getByTestId("lesson-more-menu"));
      const optionsSheet = screen.getByRole("dialog", { name: "Lesson options" });
      expect(optionsSheet.hasAttribute("data-ios-bottom-sheet")).toBe(true);
      expect(within(optionsSheet).getByRole("button", { name: /Export progress/i })).toBeInTheDocument();

      // Clear conversation opens Reset confirm in IosBottomSheet alertdialog
      fireEvent.click(within(optionsSheet).getByRole("menuitem", { name: /Clear conversation/i }));
      const alertSheet = screen.getByRole("alertdialog", { name: "Clear this conversation?" });
      expect(alertSheet.hasAttribute("data-ios-bottom-sheet")).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
