import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FilterStrip } from "./FilterStrip";
import { FACETS } from "./test-fixtures";

const NO_FILTERS = { module: null, sourceKind: null };

describe("FilterStrip", () => {
  it("calls onChange with the course slug using plain-English course names", () => {
    const onChange = vi.fn();
    render(
      <FilterStrip facets={FACETS} facetsError={null} filters={NO_FILTERS} onChange={onChange} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Accounting" }));
    expect(onChange).toHaveBeenCalledWith({ module: "accounting" });
  });

  it("clears the course filter when the selected pill is clicked again", () => {
    const onChange = vi.fn();
    render(
      <FilterStrip
        facets={FACETS}
        facetsError={null}
        filters={{ module: "accounting", sourceKind: null }}
        onChange={onChange}
      />,
    );
    const pill = screen.getByRole("button", { name: "Accounting" });
    expect(pill).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(pill);
    expect(onChange).toHaveBeenCalledWith({ module: null });
  });

  it("calls onChange with the material type for the segmented control", () => {
    const onChange = vi.fn();
    render(
      <FilterStrip facets={FACETS} facetsError={null} filters={NO_FILTERS} onChange={onChange} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Visuals" }));
    expect(onChange).toHaveBeenCalledWith({ sourceKind: "image" });
    fireEvent.click(screen.getByRole("button", { name: "Lectures" }));
    expect(onChange).toHaveBeenLastCalledWith({ sourceKind: "transcript" });
    fireEvent.click(screen.getByRole("button", { name: "Slides" }));
    expect(onChange).toHaveBeenLastCalledWith({ sourceKind: "slide" });
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(onChange).toHaveBeenLastCalledWith({ sourceKind: null });
  });

  it("renders direct course pills inside a floating .lg-glass-popover without a search box and offers Clear filters when active", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <FilterStrip facets={FACETS} facetsError={null} filters={NO_FILTERS} onChange={onChange} />,
    );
    const region = screen.getByRole("region", { name: "Topic filters" });
    expect(region.className).toContain("lg-glass-popover");
    expect(screen.getByRole("group", { name: "Material type" }).className).toContain(
      "lg-glass-segment",
    );
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull();
    expect(screen.getByRole("button", { name: "Accounting" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Valuation/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Investment Philosophies" })).toBeInTheDocument();

    rerender(
      <FilterStrip
        facets={FACETS}
        facetsError={null}
        filters={{ module: "valuation", sourceKind: "slide" }}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(onChange).toHaveBeenCalledWith({ module: null, sourceKind: null });
  });

  it("shows a calm plain-English alert when facets fail to load", () => {
    render(
      <FilterStrip
        facets={null}
        facetsError="Facets request failed (503)."
        filters={NO_FILTERS}
        onChange={vi.fn()}
      />,
    );
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load the course list right now.");
    expect(alert.textContent).not.toContain("503");
  });
});
