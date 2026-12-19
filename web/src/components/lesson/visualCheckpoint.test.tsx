import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LessonVisualStateResponse } from "@/generated/api";
import type { VisualSurfaceSnapshot } from "@/generated/visuals";
import {
  ACCRUAL_V2_SNAPSHOT,
  CLINIC_V2_SNAPSHOT,
  FIXTURE_SESSION_ID,
} from "./lessonFixtures";
import {
  diffInputEntries,
  extractInputMap,
  parsePersistedVisualState,
  pushVisualHistory,
  resolveSurfaceMathSync,
} from "./visualState";
import { useVisualCheckpoint } from "./useVisualCheckpoint";

const bffGet = vi.fn();
const bffPost = vi.fn();

vi.mock("@/lib/bff", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bff")>();
  return {
    ...actual,
    bffGet: (...args: unknown[]) => bffGet(...args),
    bffPost: (...args: unknown[]) => bffPost(...args),
  };
});

beforeEach(() => {
  vi.useRealTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  bffGet.mockReset();
  bffPost.mockReset();
});

describe("visualState helpers", () => {
  it("parses valid persisted visual_state and ignores empty or legacy objects", () => {
    expect(parsePersistedVisualState({})).toEqual({ activeSurface: null, history: [] });
    expect(parsePersistedVisualState(null)).toEqual({ activeSurface: null, history: [] });

    const parsed = parsePersistedVisualState({
      active_surface: CLINIC_V2_SNAPSHOT,
      history: [ACCRUAL_V2_SNAPSHOT, { bad: true }],
    });
    expect(parsed.activeSurface?.surface_id).toBe("surf.clinic_scenario");
    expect(parsed.history).toHaveLength(1);
    expect(parsed.history[0]?.surface_id).toBe("surf.accrual_vs_cash");
  });

  it("pushes previous surface into capped visual history without consecutive duplicates", () => {
    const h1 = pushVisualHistory([], CLINIC_V2_SNAPSHOT, ACCRUAL_V2_SNAPSHOT);
    expect(h1).toHaveLength(1);
    expect(h1[0]?.surface_id).toBe("surf.clinic_scenario");

    // Same incoming surface should not push a duplicate
    const h2 = pushVisualHistory(h1, ACCRUAL_V2_SNAPSHOT, ACCRUAL_V2_SNAPSHOT);
    expect(h2).toHaveLength(1);
  });

  it("extracts /inputs/* maps and computes changed-input deltas", () => {
    const base = extractInputMap(CLINIC_V2_SNAPSHOT);
    const updated = { ...base, "/inputs/billed_invoice": 35000, "/inputs/collect_invoice": true };
    const deltas = diffInputEntries(base, updated);
    expect(deltas).toEqual([
      { path: "/inputs/billed_invoice", value: 35000 },
      { path: "/inputs/collect_invoice", value: true },
    ]);
  });

  it("resolves synchronous 60 fps local math calculator for surf.clinic_scenario", () => {
    const sync = resolveSurfaceMathSync(CLINIC_V2_SNAPSHOT);
    expect(sync.localCalculator).toBeTypeOf("function");

    const dataModel = new Map(CLINIC_V2_SNAPSHOT.data_model.map((e) => [e.path, e.value]));
    const inputs = { ...extractInputMap(CLINIC_V2_SNAPSHOT), "/inputs/collect_invoice": true };
    const computed = sync.localCalculator!(inputs, dataModel, CLINIC_V2_SNAPSHOT.surface_id);
    expect(computed).not.toBeNull();
    const byPath = new Map(computed!.map((e) => [e.path, e.value]));
    // Collecting the $20,000 invoice raises Ending Cash from $83,000 to $103,000 and drops AR to $0
    expect(byPath.get("/computed/ending_cash")).toBe(103000);
    expect(byPath.get("/computed/accounts_receivable")).toBe(0);
    expect(byPath.get("/computed/net_income")).toBe(18000);
    expect(byPath.get("/computed/bs_balanced")).toBe(true);
  });
});

describe("useVisualCheckpoint", () => {
  it("hydrates saved visual state via GET /visual-state on mount without LLM calls when progress has no inline snapshot", async () => {
    const response: LessonVisualStateResponse = {
      session_id: FIXTURE_SESSION_ID,
      active_rung: 1,
      snapshot: CLINIC_V2_SNAPSHOT,
      history: [ACCRUAL_V2_SNAPSHOT],
      updated_at: "2026-12-19T10:00:00Z",
    };
    bffGet.mockResolvedValueOnce(response);

    const { result } = renderHook(() =>
      useVisualCheckpoint({
        sessionId: FIXTURE_SESSION_ID,
        enabled: true,
        activeRung: 1,
        persistedVisualState: {},
        pendingSurface: null,
      }),
    );

    await waitFor(() => expect(result.current.activeSurface?.surface_id).toBe("surf.clinic_scenario"));
    expect(bffGet).toHaveBeenCalledWith(
      `/api/lesson/${encodeURIComponent(FIXTURE_SESSION_ID)}/visual-state`,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(result.current.history).toHaveLength(1);
    expect(bffPost).not.toHaveBeenCalled();
  });

  it("never calls visual-state endpoints when disabled (v1_beats lessons)", () => {
    renderHook(() =>
      useVisualCheckpoint({
        sessionId: FIXTURE_SESSION_ID,
        enabled: false,
        activeRung: 1,
        persistedVisualState: {},
        pendingSurface: null,
      }),
    );
    expect(bffGet).not.toHaveBeenCalled();
    expect(bffPost).not.toHaveBeenCalled();
  });

  it("debounces checkpoints by ~500 ms on rapid input changes and tracks changed-input deltas", async () => {
    vi.useFakeTimers();
    bffPost.mockResolvedValue({
      session_id: FIXTURE_SESSION_ID,
      active_rung: 1,
      snapshot: CLINIC_V2_SNAPSHOT,
      history: [],
      updated_at: "2026-12-19T10:01:00Z",
    });

    const { result } = renderHook(() =>
      useVisualCheckpoint({
        sessionId: FIXTURE_SESSION_ID,
        enabled: true,
        activeRung: 1,
        persistedVisualState: { active_surface: CLINIC_V2_SNAPSHOT, history: [] },
        pendingSurface: null,
        checkpointDelayMs: 500,
      }),
    );

    const updated1: VisualSurfaceSnapshot = {
      ...CLINIC_V2_SNAPSHOT,
      data_model: CLINIC_V2_SNAPSHOT.data_model.map((entry) =>
        entry.path === "/inputs/billed_invoice" ? { ...entry, value: 30000 } : entry,
      ),
    };
    const updated2: VisualSurfaceSnapshot = {
      ...CLINIC_V2_SNAPSHOT,
      data_model: CLINIC_V2_SNAPSHOT.data_model.map((entry) =>
        entry.path === "/inputs/billed_invoice" ? { ...entry, value: 35000 } : entry,
      ),
    };

    act(() => {
      result.current.handleInputChange("/inputs/billed_invoice", 30000, updated1);
    });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(bffPost).not.toHaveBeenCalled();

    act(() => {
      result.current.handleInputChange("/inputs/billed_invoice", 35000, updated2);
    });
    act(() => {
      vi.advanceTimersByTime(499);
    });
    expect(bffPost).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(1);
    });

    expect(bffPost).toHaveBeenCalledTimes(1);
    expect(bffPost).toHaveBeenCalledWith(
      `/api/lesson/${encodeURIComponent(FIXTURE_SESSION_ID)}/visual-state`,
      expect.objectContaining({
        snapshot: updated2,
        active_rung: 1,
        history: [],
      }),
    );

    // Dirty input delta is ready to attach automatically on the next Tutor message
    const ctx = result.current.consumeTurnVisualContext();
    expect(ctx).not.toBeNull();
    expect(ctx?.send_data_model).toBe(true);
    expect(ctx?.changed_inputs).toEqual([{ path: "/inputs/billed_invoice", value: 35000 }]);
  });

  it("flushes pending checkpoint immediately via keepalive fetch on unmount or <Activity> hide", () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const { result, unmount } = renderHook(() =>
      useVisualCheckpoint({
        sessionId: FIXTURE_SESSION_ID,
        enabled: true,
        activeRung: 1,
        persistedVisualState: { active_surface: CLINIC_V2_SNAPSHOT, history: [] },
        pendingSurface: null,
        checkpointDelayMs: 500,
      }),
    );

    const updated: VisualSurfaceSnapshot = {
      ...CLINIC_V2_SNAPSHOT,
      data_model: CLINIC_V2_SNAPSHOT.data_model.map((entry) =>
        entry.path === "/inputs/collect_invoice" ? { ...entry, value: true } : entry,
      ),
    };

    act(() => {
      result.current.handleInputChange("/inputs/collect_invoice", true, updated);
    });
    expect(fetchMock).not.toHaveBeenCalled();

    unmount();

    expect(fetchMock).toHaveBeenCalledWith(
      `/api/bff/api/lesson/${encodeURIComponent(FIXTURE_SESSION_ID)}/visual-state`,
      expect.objectContaining({
        method: "POST",
        keepalive: true,
      }),
    );
  });

  it("returns a Promise from flushCheckpoint that settles only after the checkpoint request completes", async () => {
    const deferred = Promise.withResolvers<Response>();
    const fetchMock = vi.fn(() => deferred.promise);
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() =>
      useVisualCheckpoint({
        sessionId: FIXTURE_SESSION_ID,
        enabled: true,
        activeRung: 1,
        persistedVisualState: { active_surface: CLINIC_V2_SNAPSHOT, history: [] },
        pendingSurface: null,
        checkpointDelayMs: 500,
      }),
    );

    const updated: VisualSurfaceSnapshot = {
      ...CLINIC_V2_SNAPSHOT,
      data_model: CLINIC_V2_SNAPSHOT.data_model.map((entry) =>
        entry.path === "/inputs/collect_invoice" ? { ...entry, value: true } : entry,
      ),
    };

    act(() => {
      result.current.handleInputChange("/inputs/collect_invoice", true, updated);
    });

    let settled = false;
    const flushPromise = Promise.resolve(result.current.flushCheckpoint()).then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(settled).toBe(false);

    deferred.resolve(new Response("{}", { status: 200 }));
    await flushPromise;
    expect(settled).toBe(true);
  });
});
