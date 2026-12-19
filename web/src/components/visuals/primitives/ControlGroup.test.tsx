import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VisualSurfaceSnapshot } from "@/generated/visuals";
import { assertNoJargon } from "@/test/assertNoJargon";
import { VisualRenderer } from "../VisualRenderer";
import type { LocalVisualCalculator } from "../useVisualMathSync";

const CONTROLS_SNAPSHOT: VisualSurfaceSnapshot = {
  surface_id: "surf.controls_demo",
  catalog_id: "diversified.v2",
  mode: "lab",
  title: "Accounting Cleanup Controls",
  components: [
    {
      component: "VisualStage",
      id: "stage.root",
      title: "Accounting Cleanup Controls",
      subtitle: "Adjust assumptions to watch ROIC respond",
      mode: "lab",
      children: ["kpi.out", "ctrl.inputs"],
    },
    {
      component: "MetricStrip",
      id: "kpi.out",
      items: [
        {
          label: "Adjusted EBIT",
          value: { "@path": "/computed/adj_ebit" },
          delta: null,
          unit: "$M",
          tone: "info",
        },
        {
          label: "ROIC",
          value: { "@path": "/computed/roic_pct" },
          delta: null,
          unit: "%",
          tone: "positive",
        },
      ],
    },
    {
      component: "ControlGroup",
      id: "ctrl.inputs",
      title: "Assumptions",
      controls: [
        {
          control_id: "rev_shock",
          control_kind: "slider",
          label: "Revenue Change",
          binding: { "@path": "/inputs/revenue_change_pct" },
          min_value: -30,
          max_value: 20,
          step: 5,
          unit: "%",
          options: [],
        },
        {
          control_id: "cap_rd",
          control_kind: "toggle",
          label: "Capitalize R&D",
          binding: { "@path": "/inputs/capitalize_rd" },
          min_value: null,
          max_value: null,
          step: null,
          unit: null,
          options: [],
        },
        {
          control_id: "debt_basis",
          control_kind: "segmented",
          label: "Debt Basis",
          binding: { "@path": "/inputs/debt_basis" },
          min_value: null,
          max_value: null,
          step: null,
          unit: null,
          options: ["Bonds Only", "Include Leases"],
        },
        {
          control_id: "scenario_preset",
          control_kind: "preset",
          label: "Quick Case",
          binding: { "@path": "/inputs/preset" },
          min_value: null,
          max_value: null,
          step: null,
          unit: null,
          options: ["Reported", "Downturn"],
        },
      ],
    },
  ],
  data_model: [
    { path: "/inputs/revenue_change_pct", value: 0 },
    { path: "/inputs/capitalize_rd", value: false },
    { path: "/inputs/debt_basis", value: "Bonds Only" },
    { path: "/inputs/preset", value: "Reported" },
    { path: "/computed/adj_ebit", value: 500 },
    { path: "/computed/roic_pct", value: 25 },
  ],
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("ControlGroup primitive and live local-first math sync", () => {
  it("renders slider, toggle, segmented, and preset controls and recomputes locally at 0 ms with zero network calls", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const onInputChange = vi.fn();

    const localCalculator: LocalVisualCalculator = (inputs) => {
      const shock = Number(inputs["/inputs/revenue_change_pct"] ?? 0);
      const capRd = Boolean(inputs["/inputs/capitalize_rd"]);
      const basis = String(inputs["/inputs/debt_basis"] ?? "Bonds Only");
      const preset = String(inputs["/inputs/preset"] ?? "Reported");

      const ebit = Math.round(500 * (1 + shock / 100) + (capRd ? 80 : 0) - (preset === "Downturn" ? 100 : 0));
      const capital = basis === "Include Leases" ? 2500 : 2000;
      const roic = Number(((ebit / capital) * 100).toFixed(1));
      return [
        { path: "/computed/adj_ebit", value: ebit },
        { path: "/computed/roic_pct", value: roic },
      ];
    };

    const { container } = render(
      <VisualRenderer
        snapshot={CONTROLS_SNAPSHOT}
        localCalculator={localCalculator}
        onInputChange={onInputChange}
      />,
    );

    // Slider drag updates /inputs/* and /computed/* synchronously
    const slider = screen.getByRole("slider", { name: "Revenue Change" });
    fireEvent.change(slider, { target: { value: "-20" } });
    expect(screen.getByText("$400M")).toBeInTheDocument();
    expect(screen.getByText("20%")).toBeInTheDocument();

    // Toggle switch
    const toggle = screen.getByRole("switch", { name: /Capitalize R&D/ });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("$480M")).toBeInTheDocument();

    // Segmented control
    const includeLeases = screen.getByRole("radio", { name: "Include Leases" });
    fireEvent.click(includeLeases);
    expect(includeLeases).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("19.2%")).toBeInTheDocument();

    // Preset button
    const downturn = screen.getByRole("button", { name: "Downturn" });
    fireEvent.click(downturn);
    expect(downturn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("$380M")).toBeInTheDocument();

    // Zero network requests on any local tick, and latest snapshot carries computed values
    expect(fetchSpy).not.toHaveBeenCalled();
    const lastSnapshot = onInputChange.mock.calls.at(-1)?.[2];
    expect(lastSnapshot?.data_model).toContainEqual({ path: "/computed/adj_ebit", value: 380 });

    assertNoJargon(container);
  });

  it("disables all controls cleanly in read-only (interactive={false}) mode and supports debounced RPC fallback", async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ computed: { adj_ebit: 455, roic_pct: 22.8 } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const { rerender } = render(
      <VisualRenderer snapshot={CONTROLS_SNAPSHOT} interactive={false} />,
    );
    expect(screen.getByRole("slider", { name: "Revenue Change" })).toBeDisabled();
    expect(screen.getByRole("switch", { name: /Capitalize R&D/ })).toBeDisabled();

    rerender(
      <VisualRenderer
        snapshot={CONTROLS_SNAPSHOT}
        interactive={true}
        remoteCompute={{ calculator: "lab_cleanup", debounceMs: 150 }}
      />,
    );

    fireEvent.change(screen.getByRole("slider", { name: "Revenue Change" }), {
      target: { value: "-10" },
    });
    expect(fetchSpy).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(150);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText("$455M")).toBeInTheDocument();
  });
});
