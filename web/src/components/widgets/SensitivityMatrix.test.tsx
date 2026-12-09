import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { SensitivityMatrixProps } from "@/lib/a2ui/schemas";
import { cellValue, intensityIndex, SensitivityMatrix } from "./SensitivityMatrix";

const props: SensitivityMatrixProps = {
  title: "Value per share vs WACC and growth",
  subtitle: "Gordon growth sensitivity",
  rowAxisLabel: "WACC",
  colAxisLabel: "Terminal growth",
  rowValues: [7, 8, 9],
  colValues: [2, 3],
  rowUnit: "%",
  colUnit: "%",
  metricLabel: "Value per share",
  metricUnit: "$",
  cells: [
    [40, 45],
    [30, 33],
    [25], // ragged: second cell missing
  ],
  baseRowIdx: 1,
  baseColIdx: 1,
  sourceChunkIds: ["chunk-dcf-3"],
};

describe("SensitivityMatrix", () => {
  it("renders axis labels, values and the metric caption", () => {
    render(<SensitivityMatrix {...props} />);
    expect(screen.getByRole("heading", { name: props.title })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /WACC \(%\)/ })).toBeInTheDocument();
    expect(screen.getByText("Value per share ($)")).toBeInTheDocument();
    expect(screen.getAllByRole("rowheader")).toHaveLength(3);
  });

  it("renders missing or ragged cells as an em dash without crashing", () => {
    render(<SensitivityMatrix {...props} />);
    const table = screen.getByRole("table");
    expect(within(table).getAllByText("—")).toHaveLength(1);
  });

  it("outlines the base cell", () => {
    const { container } = render(<SensitivityMatrix {...props} />);
    const base = container.querySelectorAll('td[data-base="true"]');
    expect(base).toHaveLength(1);
    expect(base[0]).toHaveTextContent("33");
  });

  it("shows an empty state when there are no grid values", () => {
    render(<SensitivityMatrix {...props} rowValues={[]} colValues={[]} cells={[]} />);
    expect(screen.getByText("No grid values to show.")).toBeInTheDocument();
  });

  it("cellValue rejects non-arrays and non-finite numbers", () => {
    expect(cellValue(undefined, 0, 0)).toBeNull();
    expect(cellValue([[1, Number.NaN]], 0, 1)).toBeNull();
    expect(cellValue([[1, "2"]], 0, 1)).toBeNull();
    expect(cellValue([[1, 2]], 0, 1)).toBe(2);
  });

  it("intensity maps min to the lightest step and max to the strongest", () => {
    expect(intensityIndex(10, 10, 20)).toBe(0);
    expect(intensityIndex(20, 10, 20)).toBe(4);
    expect(intensityIndex(5, 5, 5)).toBe(2);
  });
});
