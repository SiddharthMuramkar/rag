import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FilterStrip } from "./FilterStrip";
import { FACETS } from "./test-fixtures";

const NO_FILTERS = { module: null, sourceKind: null };

describe("FilterStrip", () => {
  it("calls onChange with the module slug when a module pill is clicked", () => {
    const onChange = vi.fn();
    render(
      <FilterStrip facets={FACETS} facetsError={null} filters={NO_FILTERS} onChange={onChange} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Accounting 101/ }));
    expect(onChange).toHaveBeenCalledWith({ module: "accounting" });
  });

  it("clears the module when the selected pill is clicked again", () => {
    const onChange = vi.fn();
    render(
      <FilterStrip
        facets={FACETS}
        facetsError={null}
        filters={{ module: "accounting", sourceKind: null }}
        onChange={onChange}
      />,
    );
    const pill = screen.getByRole("button", { name: /Accounting 101/ });
    expect(pill).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(pill);
    expect(onChange).toHaveBeenCalledWith({ module: null });
  });

  it("calls onChange with the source kind for the segmented control", () => {
    const onChange = vi.fn();
    render(
      <FilterStrip facets={FACETS} facetsError={null} filters={NO_FILTERS} onChange={onChange} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Image" }));
    expect(onChange).toHaveBeenCalledWith({ sourceKind: "image" });
    fireEvent.click(screen.getByRole("button", { name: "Transcript" }));
    expect(onChange).toHaveBeenLastCalledWith({ sourceKind: "transcript" });
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(onChange).toHaveBeenLastCalledWith({ sourceKind: null });
  });

  it("narrows the module pills with the search box", () => {
    render(
      <FilterStrip facets={FACETS} facetsError={null} filters={NO_FILTERS} onChange={vi.fn()} />,
    );
    fireEvent.change(screen.getByRole("searchbox", { name: "Search modules" }), {
      target: { value: "valu" },
    });
    expect(screen.getByRole("button", { name: /Valuation \(Online\)/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Accounting 101/ })).toBeNull();
  });

  it("shows the facets error when set", () => {
    render(
      <FilterStrip
        facets={null}
        facetsError="Facets request failed (503)."
        filters={NO_FILTERS}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Facets request failed (503).");
  });
});
