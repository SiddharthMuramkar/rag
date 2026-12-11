import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { THEME_STORAGE_KEY } from "@/components/theme/themeScript";
import {
  COURSE_MODULES,
  COURSE_TRACKS,
  getCourseBySlug,
} from "@/lib/curriculum/curriculum";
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
    activeUnitCompleted: false,
    onToggleActiveUnitComplete: vi.fn(),
    onNextUnit: vi.fn(),
    hasNextUnit: false,
    onSelectCourse: vi.fn(),
    syllabusOpen: false,
    onToggleSyllabus: vi.fn(),
    filtersOpen: false,
    activeFilterCount: 0,
    onToggleFilters: vi.fn(),
    splitRatio: 50,
    maximize: "split",
    onSelectSplitPreset: vi.fn(),
    onReset: vi.fn(),
    ...overrides,
  };
}

function renderHeader(overrides: Partial<StudioHeaderProps> = {}) {
  const props = createDefaultProps(overrides);
  const view = render(<StudioHeader {...props} />);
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
  it("renders the brand return link to / with vertical Diversified bars", () => {
    renderHeader();

    const homeLink = screen.getByRole("link", { name: "Back to Diversified home" });
    expect(homeLink).toHaveAttribute("href", "/");
    expect(homeLink).toHaveTextContent("Diversified");

    const barsSvg = homeLink.querySelector('svg[data-orientation="vertical"]');
    expect(barsSvg).toBeInTheDocument();
    expect(barsSvg?.querySelectorAll("rect")).toHaveLength(3);
  });

  it("links back to the 7-class journey map at /learn", () => {
    renderHeader();

    const journeyLink = screen.getByRole("link", { name: "Your course journey" });
    expect(journeyLink).toHaveAttribute("href", "/learn");
    expect(journeyLink).toHaveTextContent("Journey");
  });

  it("reflects aria-expanded on the Course syllabus button and invokes onToggleSyllabus", () => {
    const { props, rerender } = renderHeader({ syllabusOpen: false });

    const syllabusButton = screen.getByRole("button", { name: "Course syllabus" });
    expect(syllabusButton).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(syllabusButton);
    expect(props.onToggleSyllabus).toHaveBeenCalledTimes(1);

    rerender(<StudioHeader {...props} syllabusOpen={true} />);
    expect(syllabusButton).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(syllabusButton);
    expect(props.onToggleSyllabus).toHaveBeenCalledTimes(2);
  });

  it("lists courses grouped by track and calls onSelectCourse with slug or null for All 7 courses", () => {
    const { course } = getValuationFixture();
    const { props, rerender } = renderHeader({ activeCourse: null });

    const select = screen.getByRole("combobox", { name: "Active course" });
    expect(select).toHaveValue("");

    const optgroups = Array.from(select.querySelectorAll("optgroup"));
    expect(optgroups.map((group) => group.label)).toEqual(
      COURSE_TRACKS.map((track) => `${track.code} · ${track.label}`),
    );

    const options = Array.from(select.querySelectorAll("option"));
    expect(options).toHaveLength(COURSE_MODULES.length + 1);
    expect(options[0]).toHaveAttribute("value", "");
    expect(options[0]).toHaveTextContent("All 7 courses");
    expect(options.slice(1).map((option) => option.value)).toEqual(
      COURSE_MODULES.map((courseItem) => courseItem.slug),
    );

    expect(within(select).getByRole("option", { name: "ACC-101 — Accounting" })).toHaveAttribute(
      "value",
      "accounting",
    );
    expect(
      within(select).getByRole("option", { name: "CF-201 — Corporate Finance" }),
    ).toHaveAttribute("value", "corporate-finance");
    expect(
      within(select).getByRole("option", { name: "VAL-301 — Valuation" }),
    ).toHaveAttribute("value", "valuation");

    fireEvent.change(select, { target: { value: course.slug } });
    expect(props.onSelectCourse).toHaveBeenCalledTimes(1);
    expect(props.onSelectCourse).toHaveBeenLastCalledWith(course.slug);

    rerender(<StudioHeader {...props} activeCourse={course} />);
    expect(select).toHaveValue(course.slug);

    fireEvent.change(select, { target: { value: "" } });
    expect(props.onSelectCourse).toHaveBeenCalledTimes(2);
    expect(props.onSelectCourse).toHaveBeenLastCalledWith(null);
  });

  it("omits the active unit progress pill unless both activeCourse and activeUnit are provided", () => {
    const { course, firstUnit } = getValuationFixture();
    const { props, rerender } = renderHeader({ activeCourse: null, activeUnit: null });

    expect(screen.queryByRole("button", { name: /Mark unit (in)?complete/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();

    rerender(<StudioHeader {...props} activeCourse={course} activeUnit={null} hasNextUnit={true} />);
    expect(screen.queryByRole("button", { name: /Mark unit (in)?complete/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();

    rerender(
      <StudioHeader {...props} activeCourse={null} activeUnit={firstUnit} hasNextUnit={true} />,
    );
    expect(screen.queryByRole("button", { name: /Mark unit (in)?complete/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
  });

  it("renders the active unit progress pill, toggles completion state, and conditionally shows Next", () => {
    const { course, firstUnit } = getValuationFixture();
    const { props, rerender } = renderHeader({
      activeCourse: course,
      activeUnit: firstUnit,
      activeUnitCompleted: false,
      hasNextUnit: true,
    });

    expect(screen.getByText(`01/${String(course.units.length).padStart(2, "0")}`)).toBeInTheDocument();
    expect(screen.getByText(firstUnit.title)).toBeInTheDocument();

    const completeButton = screen.getByRole("button", { name: "Mark unit complete" });
    expect(completeButton).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(completeButton);
    expect(props.onToggleActiveUnitComplete).toHaveBeenCalledTimes(1);

    const nextButton = screen.getByRole("button", { name: "Next" });
    fireEvent.click(nextButton);
    expect(props.onNextUnit).toHaveBeenCalledTimes(1);

    rerender(
      <StudioHeader
        {...props}
        activeCourse={course}
        activeUnit={firstUnit}
        activeUnitCompleted={true}
        hasNextUnit={false}
      />,
    );

    expect(screen.queryByRole("button", { name: "Mark unit complete" })).toBeNull();
    const incompleteButton = screen.getByRole("button", { name: "Mark unit incomplete" });
    expect(incompleteButton).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(incompleteButton);
    expect(props.onToggleActiveUnitComplete).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();

    // Also hides Next if onNextUnit callback is omitted even when hasNextUnit is true
    rerender(
      <StudioHeader
        {...props}
        activeCourse={course}
        activeUnit={firstUnit}
        hasNextUnit={true}
        onNextUnit={undefined}
      />,
    );
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
  });

  it("reflects active split preset aria-pressed state and calls onSelectSplitPreset", () => {
    const { props, rerender } = renderHeader({ splitRatio: 40, maximize: "split" });

    const group = within(screen.getByRole("group", { name: "Split ratio presets" }));
    const preset40 = group.getByRole("button", { name: "40/60" });
    const preset50 = group.getByRole("button", { name: "50/50" });
    const preset60 = group.getByRole("button", { name: "60/40" });

    expect(preset40).toHaveAttribute("aria-pressed", "true");
    expect(preset50).toHaveAttribute("aria-pressed", "false");
    expect(preset60).toHaveAttribute("aria-pressed", "false");

    // 48% falls within the ±2 tolerance of the 50/50 preset
    rerender(<StudioHeader {...props} splitRatio={48} maximize="split" />);
    expect(preset40).toHaveAttribute("aria-pressed", "false");
    expect(preset50).toHaveAttribute("aria-pressed", "true");
    expect(preset60).toHaveAttribute("aria-pressed", "false");

    rerender(<StudioHeader {...props} splitRatio={60} maximize="split" />);
    expect(preset40).toHaveAttribute("aria-pressed", "false");
    expect(preset50).toHaveAttribute("aria-pressed", "false");
    expect(preset60).toHaveAttribute("aria-pressed", "true");

    // Non-matching splitRatio outside ±2 tolerance leaves all presets unpressed
    rerender(<StudioHeader {...props} splitRatio={30} maximize="split" />);
    expect(preset40).toHaveAttribute("aria-pressed", "false");
    expect(preset50).toHaveAttribute("aria-pressed", "false");
    expect(preset60).toHaveAttribute("aria-pressed", "false");

    // None pressed when maximize !== "split"
    rerender(<StudioHeader {...props} splitRatio={50} maximize="left" />);
    expect(preset40).toHaveAttribute("aria-pressed", "false");
    expect(preset50).toHaveAttribute("aria-pressed", "false");
    expect(preset60).toHaveAttribute("aria-pressed", "false");

    rerender(<StudioHeader {...props} splitRatio={50} maximize="right" />);
    expect(preset40).toHaveAttribute("aria-pressed", "false");
    expect(preset50).toHaveAttribute("aria-pressed", "false");
    expect(preset60).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(preset40);
    fireEvent.click(preset50);
    fireEvent.click(preset60);
    expect(props.onSelectSplitPreset).toHaveBeenNthCalledWith(1, 40);
    expect(props.onSelectSplitPreset).toHaveBeenNthCalledWith(2, 50);
    expect(props.onSelectSplitPreset).toHaveBeenNthCalledWith(3, 60);
  });

  it("reflects Filters aria-expanded, shows activeFilterCount badge only when > 0, and calls onToggleFilters", () => {
    const { props, rerender } = renderHeader({ filtersOpen: false, activeFilterCount: 0 });

    const filtersButton = screen.getByRole("button", { name: "Filters" });
    expect(filtersButton).toHaveAttribute("aria-expanded", "false");
    expect(within(filtersButton).queryByText("0")).toBeNull();
    expect(filtersButton).toHaveTextContent(/^Filters$/);

    fireEvent.click(filtersButton);
    expect(props.onToggleFilters).toHaveBeenCalledTimes(1);

    rerender(<StudioHeader {...props} filtersOpen={true} activeFilterCount={3} />);
    expect(filtersButton).toHaveAttribute("aria-expanded", "true");
    expect(within(filtersButton).getByText("3")).toBeInTheDocument();

    fireEvent.click(filtersButton);
    expect(props.onToggleFilters).toHaveBeenCalledTimes(2);
  });

  it("calls onReset when New Session is clicked", () => {
    const { props } = renderHeader();

    const resetButton = screen.getByRole("button", { name: "New Session" });
    fireEvent.click(resetButton);
    expect(props.onReset).toHaveBeenCalledTimes(1);
  });

  it("renders the integrated ThemeToggle and toggles dark mode on click", () => {
    renderHeader();

    const themeToggle = screen.getByRole("button", { name: "Dark mode" });
    expect(themeToggle).toHaveAttribute("aria-pressed", "false");
    expect(document.documentElement).not.toHaveClass("dark");
    expect(document.documentElement).not.toHaveAttribute("data-theme");

    fireEvent.click(themeToggle);
    expect(themeToggle).toHaveAttribute("aria-pressed", "true");
    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");

    fireEvent.click(themeToggle);
    expect(themeToggle).toHaveAttribute("aria-pressed", "false");
    expect(document.documentElement).not.toHaveClass("dark");
    expect(document.documentElement).not.toHaveAttribute("data-theme");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  });
});
