import { fireEvent, render, screen, within } from "@testing-library/react";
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

  it("uses sticky row headers, 44pt cells, crosshair highlight, coordinate chips, and Grid|Explorer toggle for >4 cols", () => {
    const wide: SensitivityMatrixProps = {
      ...props,
      colValues: [1, 2, 3, 4, 5],
      cells: [
        [35, 40, 45, 50, 55],
        [28, 30, 33, 36, 40],
        [22, 25, 27, 29, 31],
      ],
      baseRowIdx: 1,
      baseColIdx: 2,
    };
    const { container } = render(<SensitivityMatrix {...wide} />);
    const rowHeader = screen.getAllByRole("rowheader")[0];
    expect(rowHeader.className).toContain("sticky");
    expect(rowHeader.className).toContain("left-0");

    const cellBtn = screen.getByRole("button", { name: /WACC \(%\) 9, Terminal growth \(%\) 1: Value per share \(\$\) 22/ });
    expect(cellBtn.className).toContain("min-h-[44px]");
    expect(cellBtn.className).toContain("min-w-[56px]");
    fireEvent.click(cellBtn);

    expect(container.querySelectorAll('[data-crosshair="true"]')).toHaveLength(2);
    const selection = screen.getByTestId("matrix-selection");
    expect(selection.querySelector('[data-coord="row"]')).toHaveTextContent("WACC 9%");
    expect(selection.querySelector('[data-coord="col"]')).toHaveTextContent("Terminal growth 1%");

    fireEvent.click(screen.getByRole("button", { name: "Explorer" }));
    expect(screen.getByTestId("matrix-explorer")).toBeInTheDocument();
  });
});
