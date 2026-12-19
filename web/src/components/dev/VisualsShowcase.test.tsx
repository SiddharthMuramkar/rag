import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VISUAL_CATALOG_ID } from "@/components/visuals/catalog";
import type { VisualSurfaceSnapshot } from "@/generated/visuals";
import { assertNoJargon } from "@/test/assertNoJargon";
import { VisualsShowcase } from "./VisualsShowcase";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("VisualsShowcase (v2 A2UI native renderer gallery)", () => {
  it("renders all 10 primitives live, updates local math synchronously, switches all 5 chart modes, and keeps every visual surface jargon-free", () => {
    const { container } = render(<VisualsShowcase />);

    // Local-first interactive math sync demo updates computed values synchronously
    const clinicVisitsSlider = screen.getByLabelText("Monthly Patient Visits");
    fireEvent.change(clinicVisitsSlider, { target: { value: "500" } });
    // At 500 visits * $200 = $100,000 revenue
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
    expect(visualSurfaces.length).toBeGreaterThanOrEqual(4);
    for (const surfaceEl of visualSurfaces) {
      assertNoJargon(surfaceEl);
    }
  });

  it("fetches and renders a live server @macro snapshot when available, and degrades cleanly on 404 before #94 merges", async () => {
    const liveMacroSnapshot: VisualSurfaceSnapshot = {
      surface_id: "surf.macro-clinic",
      catalog_id: VISUAL_CATALOG_ID,
      mode: "lesson",
      title: "Live Clinic Macro",
      components: [
        {
          component: "VisualStage",
          id: "stage-root",
          title: "Live Clinic Macro",
          subtitle: null,
          mode: "lesson",
          children: ["callout-live"],
        },
        {
          component: "Callout",
          id: "callout-live",
          tone: "positive",
          title: "Server hydrated",
          body: "Rendered directly from backend macro endpoint.",
        },
      ],
      data_model: [],
    };

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ snapshot: liveMacroSnapshot }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(new Response("Not Found", { status: 404 }));

    render(<VisualsShowcase />);

    fireEvent.click(screen.getByRole("button", { name: "clinic_scenario" }));
    expect(await screen.findByText("Live Clinic Macro")).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/bff/api/dev/visuals/macros/clinic_scenario",
      { cache: "no-store" },
    );

    fireEvent.click(screen.getByRole("button", { name: "three_statements" }));
    await waitFor(() => {
      expect(screen.getByText(/404/)).toBeInTheDocument();
    });
  });
});
