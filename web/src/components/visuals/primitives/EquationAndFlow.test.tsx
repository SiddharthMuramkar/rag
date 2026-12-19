import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { VisualSurfaceSnapshot } from "@/generated/visuals";
import { assertNoJargon } from "@/test/assertNoJargon";
import { VisualRenderer } from "../VisualRenderer";

describe("EquationBar and FlowDiagram primitives", () => {
  it("renders EquationBar with /computed/* sides, proportional SVG bar, balanced pill, and auto-Abbrev", () => {
    const snapshot: VisualSurfaceSnapshot = {
      surface_id: "surf.eq_balance",
      catalog_id: "diversified.v2",
      mode: "lesson",
      title: "Balance Sheet Identity",
      components: [
        {
          component: "VisualStage",
          id: "stage.root",
          title: "Balance Sheet Identity",
          subtitle: null,
          mode: "lesson",
          children: ["eq.bs"],
        },
        {
          component: "EquationBar",
          id: "eq.bs",
          left_label: "Total Assets (PP&E + Cash)",
          left_value: { "@path": "/computed/assets" },
          operator: "=",
          right_terms: [
            { label: "Liabilities", value: { "@path": "/computed/liabilities" }, sign: "+" },
            { label: "Owners' Equity", value: { "@path": "/computed/equity" }, sign: "+" },
          ],
          balanced: { "@path": "/computed/is_balanced" },
        },
      ],
      data_model: [
        { path: "/computed/assets", value: 1000 },
        { path: "/computed/liabilities", value: 620 },
        { path: "/computed/equity", value: 380 },
        { path: "/computed/is_balanced", value: true },
      ],
    };

    const { container } = render(<VisualRenderer snapshot={snapshot} />);

    expect(screen.getByText("1,000")).toBeInTheDocument();
    expect(screen.getByText("620")).toBeInTheDocument();
    expect(screen.getByText("380")).toBeInTheDocument();
    expect(screen.getByText("Balances")).toBeInTheDocument();
    expect(container.querySelector("abbr")?.textContent).toBe("PP&E");
    expect(container.querySelector("svg")).not.toBeNull();
    assertNoJargon(container);
  });

  it("renders FlowDiagram with 2-5 causal nodes, optional /computed/* values, SVG edges, and zero jargon", () => {
    const snapshot: VisualSurfaceSnapshot = {
      surface_id: "surf.flow_cash",
      catalog_id: "diversified.v2",
      mode: "lesson",
      title: "From Patient Visit to Cash",
      components: [
        {
          component: "VisualStage",
          id: "stage.root",
          title: "From Patient Visit to Cash",
          subtitle: null,
          mode: "lesson",
          children: ["flow.clinic"],
        },
        {
          component: "FlowDiagram",
          id: "flow.clinic",
          nodes: [
            { node_id: "visit", label: "Service Delivered", value: { "@path": "/computed/revenue" } },
            { node_id: "ar", label: "AR Balance", value: { "@path": "/computed/receivables" } },
            { node_id: "cash", label: "OCF Collected", value: { "@path": "/computed/cash" } },
          ],
          edges: [
            { from_node_id: "visit", to_node_id: "ar", label: "Invoice sent" },
            { from_node_id: "ar", to_node_id: "cash", label: "Customer pays" },
          ],
        },
      ],
      data_model: [
        { path: "/computed/revenue", value: 150 },
        { path: "/computed/receivables", value: 0 },
        { path: "/computed/cash", value: 150 },
      ],
    };

    const { container } = render(<VisualRenderer snapshot={snapshot} />);

    expect(screen.getByText("Service Delivered")).toBeInTheDocument();
    expect(screen.getByText("Invoice sent")).toBeInTheDocument();
    expect(screen.getByText("Customer pays")).toBeInTheDocument();
    expect(container.querySelectorAll("svg").length).toBeGreaterThanOrEqual(1);
    const abbrTerms = Array.from(container.querySelectorAll("abbr")).map((el) => el.textContent);
    expect(abbrTerms).toContain("AR");
    expect(abbrTerms).toContain("OCF");
    assertNoJargon(container);
  });
});
