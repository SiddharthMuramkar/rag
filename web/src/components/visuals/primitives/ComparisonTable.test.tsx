import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { VisualSurfaceSnapshot } from "@/generated/visuals";
import { assertNoJargon } from "@/test/assertNoJargon";
import { VISUAL_CATALOG_ID } from "../catalog";
import { VisualRenderer } from "../VisualRenderer";

function makeFilingTableSnapshot(): VisualSurfaceSnapshot {
  return {
    surface_id: "surf.filing-table",
    catalog_id: VISUAL_CATALOG_ID,
    mode: "lab",
    title: "Income and cash flow statements",
    components: [
      {
        component: "VisualStage",
        id: "stage-root",
        title: "Income and cash flow statements",
        subtitle: "Inspect how reported earnings connect to operating cash flow",
        mode: "lab",
        children: ["tbl-filing"],
      },
      {
        component: "ComparisonTable",
        id: "tbl-filing",
        title: "FY2025 SEC Filing Excerpt",
        columns: ["Line item", "FY2024 ($M)", "FY2025 ($M)"],
        rows: [
          {
            row_id: "net-income",
            label: "Net Income",
            cells: [
              { "@path": "/computed/ni_2024" },
              { "@path": "/computed/ni_2025" },
            ],
            taggable: true,
            highlight: { "@path": "/annotations/ni_note" },
          },
          {
            row_id: "capex",
            label: "CapEx",
            cells: [
              { "@path": "/computed/capex_2024" },
              { "@path": "/computed/capex_2025" },
            ],
            taggable: true,
            highlight: null,
          },
          {
            row_id: "ocf",
            label: "Operating Cash Flow (OCF)",
            cells: [
              { "@path": "/computed/ocf_2024" },
              { "@path": "/computed/ocf_2025" },
            ],
            taggable: false,
            highlight: { "@path": "/annotations/ocf_flag" },
          },
        ],
        flow_links: [
          {
            from_row_id: "net-income",
            to_row_id: "ocf",
            label: "Starting line for cash from operations",
          },
        ],
      },
    ],
    data_model: [
      { path: "/computed/ni_2024", value: 120 },
      { path: "/computed/ni_2025", value: 150 },
      { path: "/computed/capex_2024", value: -35 },
      { path: "/computed/capex_2025", value: -42 },
      { path: "/computed/ocf_2024", value: 145 },
      { path: "/computed/ocf_2025", value: 188 },
      { path: "/annotations/ni_note", value: "Flows directly into the cash flow statement" },
      { path: "/annotations/ocf_flag", value: true },
      { path: "/inputs/tagged_rows", value: [] },
    ],
  };
}

describe("ComparisonTable primitive", () => {
  it("renders headers, computed cells, annotations, Abbrev expansions, and passes jargon guard", () => {
    const { container } = render(
      <VisualRenderer snapshot={makeFilingTableSnapshot()} />,
    );

    expect(screen.getByRole("heading", { level: 4 })).toHaveTextContent(
      /FY2025 SEC Filing Excerpt/,
    );
    const table = screen.getByRole("table");
    expect(table).toBeInTheDocument();
    expect(within(table).getByText("150")).toBeInTheDocument();
    expect(within(table).getByText("-42")).toBeInTheDocument();
    expect(within(table).getByText("188")).toBeInTheDocument();

    // Annotation text & highlighted row marker
    expect(
      within(table).getByText("Flows directly into the cash flow statement"),
    ).toBeInTheDocument();
    const rows = within(table).getAllByRole("row");
    // header + 3 body rows
    expect(rows).toHaveLength(4);
    expect(rows[1]).toHaveAttribute("data-highlighted", "true");
    expect(rows[3]).toHaveAttribute("data-highlighted", "true");

    // Plain-English auto-abbreviation expansion on CapEx and OCF
    expect(within(table).getByText("CapEx").closest("abbr")).toHaveAttribute(
      "aria-label",
      expect.stringContaining("Capital Expenditures"),
    );
    expect(within(table).getByText("OCF").closest("abbr")).toHaveAttribute(
      "aria-label",
      expect.stringContaining("Operating Cash Flow"),
    );

    assertNoJargon(container);
  });

  it("supports clickable/taggable Filing Table rows updating /inputs/tagged_rows and disables tagging when non-interactive", () => {
    const onInputChange = vi.fn();
    const { container, rerender } = render(
      <VisualRenderer
        snapshot={makeFilingTableSnapshot()}
        onInputChange={onInputChange}
      />,
    );

    const markNetIncome = screen.getByRole("button", {
      name: /Mark Net Income/i,
    });
    expect(markNetIncome).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(markNetIncome);
    expect(onInputChange).toHaveBeenLastCalledWith(
      "/inputs/tagged_rows",
      ["net-income"],
      expect.anything(),
    );
    expect(
      screen.getByRole("button", { name: /Remove mark from Net Income/i }),
    ).toHaveAttribute("aria-pressed", "true");

    // Tag second row -> accumulates
    const markCapex = screen.getByRole("button", { name: /Mark CapEx/i });
    fireEvent.click(markCapex);
    expect(onInputChange).toHaveBeenLastCalledWith(
      "/inputs/tagged_rows",
      ["net-income", "capex"],
      expect.anything(),
    );
    expect(screen.getByText("2 marked")).toBeInTheDocument();

    // Unmark first row -> removes cleanly
    fireEvent.click(
      screen.getByRole("button", { name: /Remove mark from Net Income/i }),
    );
    expect(onInputChange).toHaveBeenLastCalledWith(
      "/inputs/tagged_rows",
      ["capex"],
      expect.anything(),
    );

    // Non-taggable row does not render a mark button
    const table = screen.getByRole("table");
    const ocfRow = within(table).getByText(/Operating Cash Flow/).closest("tr");
    expect(ocfRow).not.toBeNull();
    expect(
      within(ocfRow!).queryByRole("button", { name: /Mark/i }),
    ).toBeNull();

    assertNoJargon(container);

    // Non-interactive static mode disables tagging buttons
    rerender(
      <VisualRenderer
        snapshot={makeFilingTableSnapshot()}
        interactive={false}
        onInputChange={onInputChange}
      />,
    );
    const disabledBtn = screen.getByRole("button", { name: /Mark Net Income/i });
    expect(disabledBtn).toBeDisabled();
  });

  it("highlights connected cross-statement rows when activating a flow link", () => {
    const { container } = render(
      <VisualRenderer snapshot={makeFilingTableSnapshot()} />,
    );

    const flowButton = screen.getByRole("button", {
      name: /Starting line for cash from operations/i,
    });
    expect(flowButton).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(flowButton);
    expect(flowButton).toHaveAttribute("aria-pressed", "true");

    const rows = screen.getAllByRole("row");
    expect(rows[1]).toHaveAttribute("data-flow-active", "source");
    expect(rows[3]).toHaveAttribute("data-flow-active", "target");
    expect(rows[2]).not.toHaveAttribute("data-flow-active");

    assertNoJargon(container);
  });
});
