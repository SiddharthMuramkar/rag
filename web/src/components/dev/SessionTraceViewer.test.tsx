import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DISABLED_AUTH_STATE, DiversifiedAuthContext } from "@/components/auth/authContext";
import type { DevCallsResponse, DevSessionTraceResponse } from "@/generated/api";
import { SessionTraceViewer } from "./SessionTraceViewer";

const MOCK_SUMMARY = {
  total_calls: 2,
  error_count: 1,
  fallback_count: 1,
  fallback_rate: 0.5,
  avg_ttft_ms: 320,
  p50_ttft_ms: 160,
  p90_ttft_ms: 480,
  p90_latency_ms: 910,
  total_input_tokens: 1000,
  total_cached_input_tokens: 750,
  cache_hit_rate: 0.75,
  turn2plus_sample_count: 1,
  turn2plus_input_tokens: 200,
  turn2plus_cached_input_tokens: 150,
  turn2plus_cache_hit_rate: 0.75,
  reset_count: 1,
  reset_rate: 0.5,
  usage_limit_breach_count: 0,
  unlogged_fallback_count: 0,
  by_call_site: [],
  gates_status: "fail" as const,
  gates_passed: false,
  gate_checks: [],
};

const MOCK_CALLS: DevCallsResponse = {
  summary: MOCK_SUMMARY,
  model_calls: [
    {
      call_id: "mcall.demo1",
      call_site: "tutor",
      model_id: "DeepSeek-V4.1-Flash-ultra",
      prompt_version: "tutor_v2",
      input_tokens: 800,
      output_tokens: 85,
      latency_ms: 540,
      first_attempt_valid: true,
      error: null,
      session_id: "session.1_00_preview",
      provider: "lithosai",
      reasoning_effort: "none",
      cached_input_tokens: 600,
      ttft_ms: 160,
      fallback_used: false,
      created_at: "2026-12-16T08:00:00Z",
    },
    {
      call_id: "mcall.demo2",
      call_site: "tutor_deep",
      model_id: "DeepSeek-V4.1-Flash-fast",
      prompt_version: "tutor_v2",
      input_tokens: 200,
      output_tokens: 40,
      latency_ms: 910,
      first_attempt_valid: false,
      error: "ModelHTTPError: 503",
      session_id: "session.1_00_preview",
      provider: "lithosai",
      reasoning_effort: "low",
      cached_input_tokens: 150,
      ttft_ms: 480,
      fallback_used: true,
      created_at: "2026-12-16T08:01:00Z",
    },
  ],
  retrieval_calls: [],
};

const MOCK_TRACE: DevSessionTraceResponse = {
  session_id: "session.1_00_preview",
  user_id: "offline-learner",
  progress: null,
  summary: MOCK_SUMMARY,
  turns: [],
  model_calls: MOCK_CALLS.model_calls,
  retrieval_calls: [],
  widget_events: [],
  remediation_paths: [],
  mastery_evidence: [],
  timeline: [
    {
      timestamp: "2026-12-16T08:00:00Z",
      kind: "model_call",
      ref_id: "mcall.demo1",
      summary:
        "tutor · lithosai:DeepSeek-V4.1-Flash-ultra (tutor_v2) · effort=none · ttft=160ms · cached=600/800 · valid_1st=True · ok",
    },
  ],
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SessionTraceViewer (/dev/traces)", () => {
  it("loads chronological session timeline, telemetry KPIs, and SQL model_calls table", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/dev/calls")) {
        return new Response(JSON.stringify(MOCK_CALLS), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify(MOCK_TRACE), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    render(
      <DiversifiedAuthContext.Provider value={DISABLED_AUTH_STATE}>
        <SessionTraceViewer />
      </DiversifiedAuthContext.Provider>,
    );

    const modelMatches = await screen.findAllByText(/DeepSeek-V4\.1-Flash-ultra/);
    expect(modelMatches.length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("lithosai").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("tutor_deep")).toBeInTheDocument();
    expect(screen.getByText("mcall.demo1")).toBeInTheDocument();

    // Telemetry summary strip: TTFT, cache-hit rate, fallback health
    const kpiStrip = screen.getByTestId("traces-telemetry-summary");
    expect(kpiStrip).toHaveTextContent("320ms");
    expect(kpiStrip).toHaveTextContent("480ms");
    expect(kpiStrip).toHaveTextContent("75.0%");
    expect(kpiStrip).toHaveTextContent("1 / 2");
    expect(kpiStrip).toHaveTextContent("1 error");

    // Table columns: provider, reasoning effort, cached tokens, TTFT, fallback
    expect(screen.getByRole("columnheader", { name: "Provider" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Reasoning" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "TTFT" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Fallback" })).toBeInTheDocument();
    expect(screen.getByText("800/600/85")).toBeInTheDocument();
    expect(screen.getByText("160ms")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    fireEvent.change(screen.getByLabelText("Session"), {
      target: { value: "session.1_06_financial_ratios" },
    });
    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining("session.1_06_financial_ratios/trace"),
        expect.anything(),
      );
    });
  });

  it("displays a visible alert when /api/dev/calls returns an error", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("err", { status: 500 }));

    render(
      <DiversifiedAuthContext.Provider value={DISABLED_AUTH_STATE}>
        <SessionTraceViewer />
      </DiversifiedAuthContext.Provider>,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(/HTTP 500/i);
  });
});
