import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DataModelEntry, DataModelValue } from "@/generated/visuals";
import { useVisualMathSync, type LocalVisualCalculator } from "./useVisualMathSync";

describe("useVisualMathSync (local-first 60fps + debounced /api/finance/compute RPC)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("runs local calculators synchronously at 0 ms with zero network calls", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const onComputed = vi.fn();

    const localCalc: LocalVisualCalculator = (inputs) => {
      const revenue = Number(inputs["/inputs/revenue"] ?? 0);
      const cost = Number(inputs["/inputs/cost"] ?? 0);
      return [{ path: "/computed/profit", value: revenue - cost }];
    };

    const { result } = renderHook(() =>
      useVisualMathSync({
        surfaceId: "surf.clinic_local",
        localCalculator: localCalc,
        remoteCompute: { calculator: "simple_pnl" },
        onComputedEntries: onComputed,
      }),
    );

    const model = new Map<string, DataModelValue>([
      ["/inputs/revenue", 200],
      ["/inputs/cost", 125],
    ]);

    act(() => {
      result.current.recompute(model);
    });

    expect(onComputed).toHaveBeenCalledTimes(1);
    expect(onComputed).toHaveBeenCalledWith([{ path: "/computed/profit", value: 75 }]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("debounces rapid control updates into a single POST /api/bff/api/finance/compute call", async () => {
    const onComputed = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          operation: "revenue_stress",
          result: { stressed_ebit: 340 },
          computed_entries: [{ path: "/computed/stressed_ebit", value: 340 }],
          unit_scale: null,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const { result } = renderHook(() =>
      useVisualMathSync({
        surfaceId: "surf.lab_1_2",
        remoteCompute: {
          operation: "revenue_stress",
          baseParams: { revenue: 1000, variable_costs: 400, fixed_costs: 200 },
          debounceMs: 150,
        },
        onComputedEntries: onComputed,
      }),
    );

    // Three rapid slider ticks inside 150 ms collapse into one request
    act(() => {
      result.current.recompute(new Map([["/inputs/shock_pct", -5]]));
      vi.advanceTimersByTime(50);
      result.current.recompute(new Map([["/inputs/shock_pct", -10]]));
      vi.advanceTimersByTime(50);
      result.current.recompute(new Map([["/inputs/shock_pct", -20]]));
    });

    expect(fetchSpy).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(150);
      await Promise.resolve();
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("/api/bff/api/finance/compute");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      operation: "revenue_stress",
      params: { revenue: 1000, variable_costs: 400, fixed_costs: 200, shock_pct: -20 },
    });
    expect(onComputed).toHaveBeenCalledWith([{ path: "/computed/stressed_ebit", value: 340 }]);
  });

  it("supports flat computed object responses and cancels in-flight RPCs cleanly on unmount", async () => {
    const onComputed = vi.fn();
    let capturedSignal: AbortSignal | undefined;

    vi.spyOn(globalThis, "fetch").mockImplementation((_url, init) => {
      capturedSignal = init?.signal ?? undefined;
      return new Promise<Response>((resolve) => {
        setTimeout(() => {
          resolve(
            new Response(JSON.stringify({ computed: { coverage: 6.4 } }), {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
          );
        }, 100);
      });
    });

    const { result, unmount } = renderHook(() =>
      useVisualMathSync({
        surfaceId: "surf.lab_abort",
        remoteCompute: { calculator: "coverage", debounceMs: 50 },
        onComputedEntries: onComputed,
      }),
    );

    act(() => {
      result.current.recompute(new Map([["/inputs/rate", 5]]));
      vi.advanceTimersByTime(50);
    });

    expect(capturedSignal?.aborted).toBe(false);

    // Unmount (or React 19 <Activity mode="hidden"> effect cleanup) aborts in-flight fetch
    unmount();
    expect(capturedSignal?.aborted).toBe(true);
    expect(onComputed).not.toHaveBeenCalled();
  });

  it("maps flat { computed } server payloads into /computed/* entries and surfaces HTTP errors", async () => {
    const received: DataModelEntry[][] = [];
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ computed: { roic_pct: 21.6 } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ detail: "Calculator unavailable" }), {
          status: 500,
          headers: { "content-type": "application/json" },
        }),
      );

    const { result } = renderHook(() =>
      useVisualMathSync({
        surfaceId: "surf.lab_flat",
        remoteCompute: { calculator: "lease_adjust", debounceMs: 50 },
        onComputedEntries: (entries) => received.push(entries),
      }),
    );

    await act(async () => {
      result.current.recompute(new Map([["/inputs/include_leases", true]]));
      vi.advanceTimersByTime(50);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(received).toEqual([[{ path: "/computed/roic_pct", value: 21.6 }]]);
    expect(result.current.computeError).toBeNull();

    await act(async () => {
      result.current.recompute(new Map([["/inputs/include_leases", false]]));
      vi.advanceTimersByTime(50);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(result.current.computeError).toBe("Calculator unavailable");
  });
});
