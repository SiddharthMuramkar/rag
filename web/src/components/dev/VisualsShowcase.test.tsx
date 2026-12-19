import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { INITIAL_MACRO_NAMES, VISUAL_CATALOG_ID } from "@/components/visuals/catalog";
import type {
  DevVisualMacroPreview,
  DevVisualMacrosResponse,
} from "@/generated/api";
import type { VisualSurfaceSnapshot } from "@/generated/visuals";
import { assertNoJargon } from "@/test/assertNoJargon";
import { buildMacroPreviewParams } from "./macroPreviewParams";
import { VisualsShowcase } from "./VisualsShowcase";

function makeMacroPreview(
  name: (typeof INITIAL_MACRO_NAMES)[number],
  options: {
    mode?: "lesson" | "lab";
    title?: string;
    collectInvoice?: boolean;
    cashValue?: number;
  } = {},
): DevVisualMacroPreview {
  const mode = options.mode ?? (name === "lab_workspace" ? "lab" : "lesson");
  const title = options.title ?? `Server Preview ${name.replace(/_/g, " ")}`;
  const surfaceId = `surf.${name}`;

  if (name === "clinic_scenario") {
    const collected = options.collectInvoice ?? false;
    const endingCash = options.cashValue ?? (collected ? 103000 : 83000);
    const snapshot: VisualSurfaceSnapshot = {
      surface_id: surfaceId,
      catalog_id: VISUAL_CATALOG_ID,
      mode: "lesson",
      title,
      components: [
        {
          component: "VisualStage",
          id: "stage_clinic",
          title,
          subtitle: "Server-computed clinic scenario",
          mode: "lesson",
          children: ["metrics_clinic", "ctrl_clinic"],
        },
        {
          component: "MetricStrip",
          id: "metrics_clinic",
          items: [
            {
              label: "Ending Cash",
              value: { "@path": "/computed/ending_cash" },
              delta: null,
              unit: "$",
              tone: "positive",
            },
          ],
        },
        {
          component: "ControlGroup",
          id: "ctrl_clinic",
          title: "Test Month-1 Events",
          controls: [
            {
              control_id: "ctrl.collect_invoice",
              control_kind: "toggle",
              label: "Collect Billed Invoice Now",
              binding: { "@path": "/inputs/collect_invoice" },
              min_value: null,
              max_value: null,
              step: null,
              unit: null,
              options: [],
            },
          ],
        },
      ],
      data_model: [
        { path: "/inputs/cash_sales", value: 10000 },
        { path: "/inputs/collect_invoice", value: collected },
        { path: "/computed/ending_cash", value: endingCash },
      ],
    };

    return {
      name,
      title,
      summary: "Interactive neighborhood clinic scenario.",
      mode: "lesson",
      concept_ids: ["concept.cash_flows_vs_earnings"],
      default_params: { cash_sales: 10000, collect_invoice: false },
      pending_hooks: [],
      snapshot,
      envelopes: [
        {
          kind: "createSurface",
          surface_id: surfaceId,
          catalog_id: VISUAL_CATALOG_ID,
          mode: "lesson",
          title,
        },
        {
          kind: "updateComponents",
          surface_id: surfaceId,
          components: snapshot.components,
        },
        {
          kind: "updateDataModel",
          surface_id: surfaceId,
          entries: snapshot.data_model,
        },
      ],
    };
  }

  const snapshot: VisualSurfaceSnapshot = {
    surface_id: surfaceId,
    catalog_id: VISUAL_CATALOG_ID,
    mode,
    title,
    components: [
      {
        component: "VisualStage",
        id: `stage_${name}`,
        title,
        subtitle: null,
        mode,
        children: [`callout_${name}`],
      },
      {
        component: "Callout",
        id: `callout_${name}`,
        tone: "positive",
        title: "Deterministic Check",
        body: "Computed cleanly on the server.",
      },
    ],
    data_model: [],
  };

  return {
    name,
    title,
    summary: `Summary for ${name}.`,
    mode,
    concept_ids: ["concept.income_statement"],
    default_params: {},
    pending_hooks: [],
    snapshot,
    envelopes: [
      {
        kind: "createSurface",
        surface_id: surfaceId,
        catalog_id: VISUAL_CATALOG_ID,
        mode,
        title,
      },
      {
        kind: "updateComponents",
        surface_id: surfaceId,
        components: snapshot.components,
      },
    ],
  };
}

function makeCatalogResponse(): DevVisualMacrosResponse {
  return {
    catalog_id: VISUAL_CATALOG_ID,
    primitives: [
      {
        name: "VisualStage",
        is_root: true,
        allowed_parents: [],
        allowed_children: ["MetricStrip", "Callout"],
        summary: "Root focal stage.",
      },
      {
        name: "MetricStrip",
        is_root: false,
        allowed_parents: ["VisualStage"],
        allowed_children: [],
        summary: "KPI strip.",
      },
    ],
    cognitive_caps: [
      { mode: "lesson", max_stage_blocks: 4, max_controls: 3, recommended_controls: 2 },
      { mode: "lab", max_stage_blocks: 6, max_controls: 6, recommended_controls: 4 },
      { mode: "assessment", max_stage_blocks: 4, max_controls: 3, recommended_controls: 2 },
    ],
    macros: INITIAL_MACRO_NAMES.map((name) => makeMacroPreview(name)),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("buildMacroPreviewParams", () => {
  it("whitelists default_params keys, packs ConceptSorter assignments, and resets preset-linked defaults", () => {
    const sorterPreview: DevVisualMacroPreview = {
      name: "statement_sorter",
      title: "Statement Sorter",
      summary: "Sort items.",
      mode: "lesson",
      concept_ids: [],
      default_params: { preset: "KO", assignments: {} },
      pending_hooks: [],
      snapshot: {
        surface_id: "surf.statement_sorter",
        catalog_id: VISUAL_CATALOG_ID,
        mode: "lesson",
        title: "Statement Sorter",
        components: [
          {
            component: "VisualStage",
            id: "stage_sorter",
            title: "Statement Sorter",
            subtitle: null,
            mode: "lesson",
            children: ["board_sorter"],
          },
          {
            component: "ConceptSorter",
            id: "board_sorter",
            prompt: "Sort lines",
            buckets: ["Income Statement", "Balance Sheet"],
            cards: [
              {
                card_id: "card.revenues",
                label: "Revenues",
                binding: { "@path": "/inputs/card_revenues" },
              },
            ],
          },
        ],
        data_model: [
          { path: "/inputs/preset", value: "KO" },
          { path: "/inputs/card_revenues", value: "Income Statement" },
          { path: "/inputs/unrecognized_extra", value: 999 },
        ],
      },
      envelopes: [],
    };

    expect(
      buildMacroPreviewParams(
        sorterPreview,
        sorterPreview.snapshot,
        "/inputs/card_revenues",
      ),
    ).toEqual({
      preset: "KO",
      assignments: { "card.revenues": "Income Statement" },
    });

    const switchedPresetSnapshot: VisualSurfaceSnapshot = {
      ...sorterPreview.snapshot,
      data_model: [
        { path: "/inputs/preset", value: "NFLX" },
        { path: "/inputs/card_revenues", value: "Income Statement" },
      ],
    };
    expect(
      buildMacroPreviewParams(
        sorterPreview,
        switchedPresetSnapshot,
        "/inputs/preset",
      ),
    ).toEqual({
      preset: "NFLX",
      assignments: {},
    });

    const labPreview: DevVisualMacroPreview = {
      ...makeMacroPreview("lab_workspace"),
      default_params: {
        lab_id: "lab_1_1",
        company: "COST",
        scenario_preset: "Base Filing",
        revenue_shock_pct: null,
      },
    };
    const labPresetChanged: VisualSurfaceSnapshot = {
      ...labPreview.snapshot,
      data_model: [
        { path: "/inputs/lab_id", value: "lab_1_1" },
        { path: "/inputs/company", value: "COST" },
        { path: "/inputs/scenario_preset", value: "Downside -20%" },
        { path: "/inputs/revenue_shock_pct", value: 0 },
      ],
    };
    expect(
      buildMacroPreviewParams(
        labPreview,
        labPresetChanged,
        "/inputs/scenario_preset",
      ),
    ).toEqual({
      lab_id: "lab_1_1",
      company: "COST",
      scenario_preset: "Downside -20%",
      revenue_shock_pct: null,
    });
  });
});

describe("VisualsShowcase (v2 A2UI native renderer gallery + live #94 server macros)", () => {
  it("renders all 10 primitives live, updates local math synchronously, switches all 5 chart modes, and keeps every visual surface jargon-free", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(makeCatalogResponse()), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const { container } = render(<VisualsShowcase />);
    expect(
      await screen.findByText("Server Preview clinic scenario"),
    ).toBeInTheDocument();

    // Local-first interactive math sync demo updates computed values synchronously
    const clinicVisitsSlider = screen.getByLabelText("Monthly Patient Visits");
    fireEvent.change(clinicVisitsSlider, { target: { value: "500" } });
    expect(screen.getAllByText("$100,000").length).toBeGreaterThanOrEqual(1);

    // Chart mode switcher covers all 5 pure SVG modes
    for (const modeLabel of [
      "Waterfall",
      "Diverging",
      "Timeline",
      "Line curve",
      "Grouped",
    ]) {
      fireEvent.click(screen.getByRole("button", { name: modeLabel }));
      expect(
        screen.getByRole("button", { name: modeLabel }),
      ).toHaveAttribute("aria-pressed", "true");
    }

    // DecisionPrompt emits a live VisualAction displayed in maintainer log
    fireEvent.click(screen.getByRole("radio", { name: "Expand now" }));
    fireEvent.change(
      screen.getByLabelText(/What evidence would change your mind/i),
      { target: { value: "If cash conversion drops below 80%." } },
    );
    fireEvent.click(screen.getByRole("button", { name: /Commit decision/i }));
    expect(screen.getByText(/commit_decision/)).toBeInTheDocument();

    // Invalid surface safety card is visible
    expect(
      container.querySelector("[data-visual-error='VALIDATION_FAILED']"),
    ).not.toBeNull();

    // Every learner-facing visual surface passes strict banned-jargon checks
    const visualSurfaces = container.querySelectorAll<HTMLElement>(
      "[data-visual-surface-id]",
    );
    expect(visualSurfaces.length).toBeGreaterThanOrEqual(5);
    for (const surfaceEl of visualSurfaces) {
      assertNoJargon(surfaceEl);
    }
  });

  it("loads GET /api/dev/visuals/macros, toggles Snapshot vs Wire Envelopes and All 7 view, and live re-previews via POST /preview", async () => {
    const catalog = makeCatalogResponse();
    const updatedClinic = makeMacroPreview("clinic_scenario", {
      title: "Server Preview clinic scenario",
      collectInvoice: true,
      cashValue: 103000,
    });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input, init) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url === "/api/bff/api/dev/visuals/macros" && (!init?.method || init.method === "GET")) {
          return new Response(JSON.stringify(catalog), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        if (
          url === "/api/bff/api/dev/visuals/macros/clinic_scenario/preview" &&
          init?.method === "POST"
        ) {
          return new Response(JSON.stringify(updatedClinic), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response("Not Found", { status: 404 });
      });

    render(<VisualsShowcase previewDebounceMs={10} />);

    // Initial GET catalog hydrates clinic_scenario immediately
    expect(await screen.findByText("$83,000")).toBeInTheDocument();
    expect(screen.getByText(/diversified\.v2/)).toBeInTheDocument();

    // Toggle a control inside the live server macro -> debounced POST /preview updates server math
    fireEvent.click(
      screen.getByRole("switch", { name: "Collect Billed Invoice Now" }),
    );
    expect(await screen.findByText("$103,000")).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/bff/api/dev/visuals/macros/clinic_scenario/preview",
      expect.objectContaining({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          params: { cash_sales: 10000, collect_invoice: true },
        }),
      }),
    );

    // Toggle Wire Envelopes mode -> renders through A2UI envelopes seamlessly
    fireEvent.click(screen.getByRole("button", { name: "Wire Envelopes" }));
    expect(screen.getByRole("button", { name: "Wire Envelopes" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("$103,000")).toBeInTheDocument();

    // Switch to another macro (lab_workspace) and then All 7 view
    fireEvent.click(screen.getByRole("button", { name: "lab_workspace" }));
    expect(screen.getByText("Server Preview lab workspace")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /All 7/i }));
    for (const name of INITIAL_MACRO_NAMES) {
      expect(
        screen.getByText(`Server Preview ${name.replace(/_/g, " ")}`),
      ).toBeInTheDocument();
    }
  });

  it("degrades cleanly on 404 and structured 422 errors using role=status without breaking gallery alerts", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("Not Found", { status: 404 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            detail: {
              error: "invalid_macro_params",
              issues: ["unsupported company 'ZZZ'"],
              message: "unsupported company 'ZZZ'",
            },
          }),
          { status: 422, headers: { "content-type": "application/json" } },
        ),
      );

    render(<VisualsShowcase />);

    // Initial catalog load 404 displays status message (not alert)
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/404/);
    });

    // Clicking a macro button falls back to POST /{name}/preview and surfaces 422 issues cleanly
    fireEvent.click(screen.getByRole("button", { name: "three_statements" }));
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(
        /unsupported company 'ZZZ'/,
      );
    });
  });
});
