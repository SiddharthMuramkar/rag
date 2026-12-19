import { Activity } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { VisualEnvelope, VisualSurfaceSnapshot } from "@/generated/visuals";
import { assertNoJargon } from "@/test/assertNoJargon";
import { VisualRenderer } from "./VisualRenderer";

const SAMPLE_SNAPSHOT: VisualSurfaceSnapshot = {
  surface_id: "surf.clinic_overview",
  catalog_id: "diversified.v2",
  mode: "lesson",
  title: "Operating Profit (EBIT) vs Cash",
  components: [
    {
      component: "VisualStage",
      id: "stage.root",
      title: "Operating Profit (EBIT) vs Cash",
      subtitle: "Compare OCF and profit side by side",
      mode: "lesson",
      children: ["kpi.summary", "note.dynamic", "note.static"],
    },
    {
      component: "MetricStrip",
      id: "kpi.summary",
      items: [
        {
          label: "EBIT",
          value: { "@path": "/computed/ebit" },
          delta: { "@path": "/computed/ebit_delta" },
          unit: "$",
          tone: "info",
        },
        {
          label: "OCF",
          value: { "@path": "/computed/ocf" },
          delta: null,
          unit: "$",
          tone: "positive",
        },
      ],
    },
    {
      component: "Callout",
      id: "note.dynamic",
      tone: "warning",
      title: "Watch Receivables",
      body: { "@path": "/annotations/cash_gap_note" },
    },
    {
      component: "Callout",
      id: "note.static",
      tone: "neutral",
      title: null,
      body: "Cash moves when customers pay, not when invoices go out.",
    },
  ],
  data_model: [
    { path: "/computed/ebit", value: 420 },
    { path: "/computed/ebit_delta", value: 35 },
    { path: "/computed/ocf", value: 290 },
    { path: "/annotations/cash_gap_note", value: "AR grew by $130 while invoices waited." },
  ],
};

describe("VisualRenderer core (VisualStage, MetricStrip, Callout, wire envelopes)", () => {
  it("renders a validated snapshot with /computed/* values, /annotations/* callouts, auto-Abbrev, and zero jargon", () => {
    const { container } = render(<VisualRenderer snapshot={SAMPLE_SNAPSHOT} />);

    expect(screen.getByRole("heading", { name: /Operating Profit/ })).toBeInTheDocument();
    expect(screen.getByText("$420")).toBeInTheDocument();
    expect(screen.getByText("+$35")).toBeInTheDocument();
    expect(screen.getByText("$290")).toBeInTheDocument();
    expect(screen.getByText("Watch Receivables")).toBeInTheDocument();
    expect(screen.getByText(/invoices waited/)).toBeInTheDocument();

    // Finance abbreviations automatically render as <abbr> with plain-English aria-label
    const abbrs = container.querySelectorAll("abbr");
    expect(abbrs.length).toBeGreaterThanOrEqual(3);
    expect(
      Array.from(abbrs).some((el) => el.textContent === "AR" && el.getAttribute("aria-label")?.includes("Accounts Receivable")),
    ).toBe(true);

    assertNoJargon(container);
  });

  it("reduces A2UI v1.0 wire envelopes progressively and unmounts cleanly on deleteSurface", () => {
    const envelopes: VisualEnvelope[] = [
      {
        kind: "createSurface",
        surface_id: "surf.stream_1",
        catalog_id: "diversified.v2",
        mode: "lesson",
        title: "Clinic Cash Check",
      },
      {
        kind: "updateComponents",
        surface_id: "surf.stream_1",
        components: [
          {
            component: "VisualStage",
            id: "stage.root",
            title: "Clinic Cash Check",
            subtitle: null,
            mode: "lesson",
            children: ["kpi.cash"],
          },
          {
            component: "MetricStrip",
            id: "kpi.cash",
            items: [
              {
                label: "Cash Collected",
                value: { "@path": "/computed/cash" },
                delta: null,
                unit: "$",
                tone: "positive",
              },
            ],
          },
        ],
      },
      {
        kind: "updateDataModel",
        surface_id: "surf.stream_1",
        entries: [{ path: "/computed/cash", value: 180 }],
      },
    ];

    const { container, rerender } = render(<VisualRenderer envelopes={envelopes} />);
    expect(screen.getByText("$180")).toBeInTheDocument();
    assertNoJargon(container);

    // Patching data model updates the value without re-sending components
    rerender(
      <VisualRenderer
        envelopes={[
          ...envelopes,
          {
            kind: "updateDataModel",
            surface_id: "surf.stream_1",
            entries: [{ path: "/computed/cash", value: 250 }],
          },
        ]}
      />,
    );
    expect(screen.getByText("$250")).toBeInTheDocument();

    // deleteSurface cleanly removes the rendered surface
    rerender(
      <VisualRenderer
        envelopes={[
          ...envelopes,
          { kind: "deleteSurface", surface_id: "surf.stream_1" },
        ]}
      />,
    );
    expect(screen.queryByText("$250")).not.toBeInTheDocument();
  });

  it("renders a calm, jargon-free error card when schema or composition rules fail", () => {
    const brokenRaw = {
      surface_id: "surf.invalid_1",
      title: "Broken",
      mode: "lesson",
      components: [
        {
          component: "VisualStage",
          id: "stage.root",
          title: "Broken",
          children: ["kpi.bad"],
        },
        {
          component: "MetricStrip",
          id: "kpi.bad",
          items: [{ label: "Profit", value: 999 }], // raw literal number forbidden!
        },
      ],
      data_model: [],
    };

    const { container } = render(
      <VisualRenderer snapshot={brokenRaw as unknown as VisualSurfaceSnapshot} />,
    );
    const alert = screen.getByRole("alert");
    expect(alert).toHaveAttribute("data-visual-error", "VALIDATION_FAILED");
    assertNoJargon(container);
  });

  it("preserves rendered visual cleanly across React 19 Activity hidden/visible transitions", () => {
    const { rerender, container } = render(
      <Activity mode="visible">
        <VisualRenderer snapshot={SAMPLE_SNAPSHOT} />
      </Activity>,
    );
    expect(screen.getByText("$420")).toBeInTheDocument();

    rerender(
      <Activity mode="hidden">
        <VisualRenderer snapshot={SAMPLE_SNAPSHOT} />
      </Activity>,
    );

    rerender(
      <Activity mode="visible">
        <VisualRenderer snapshot={SAMPLE_SNAPSHOT} />
      </Activity>,
    );
    expect(screen.getByText("$420")).toBeInTheDocument();
    assertNoJargon(container);
  });
});
