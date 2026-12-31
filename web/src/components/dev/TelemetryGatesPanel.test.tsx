import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DevCallsResponse, DevTracesSummary } from "@/generated/api";
import { TelemetryGatesPanel } from "./TelemetryGatesPanel";

const PASSING_SUMMARY: DevTracesSummary = {
  total_calls: 4,
  error_count: 0,
  fallback_count: 0,
  fallback_rate: 0,
  avg_ttft_ms: 820,
  p50_ttft_ms: 750,
  p90_ttft_ms: 2100,
  p90_latency_ms: 5800,
  total_input_tokens: 4000,
  total_cached_input_tokens: 2700,
  cache_hit_rate: 0.675,
  turn2plus_sample_count: 3,
  turn2plus_input_tokens: 3000,
  turn2plus_cached_input_tokens: 2700,
  turn2plus_cache_hit_rate: 0.9,
  reset_count: 0,
  reset_rate: 0,
  usage_limit_breach_count: 0,
  unlogged_fallback_count: 0,
  by_call_site: [
    {
      call_site: "tutor",
      total_calls: 3,
      error_count: 0,
      fallback_count: 0,
      reset_count: 0,
      usage_limit_breach_count: 0,
      avg_ttft_ms: 700,
      p50_ttft_ms: 750,
      p90_ttft_ms: 1100,
      p90_latency_ms: 2600,
      total_input_tokens: 3000,
      total_cached_input_tokens: 1800,
      cache_hit_rate: 0.6,
    },
    {
      call_site: "tutor_deep",
      total_calls: 1,
      error_count: 0,
      fallback_count: 0,
      reset_count: 0,
      usage_limit_breach_count: 0,
      avg_ttft_ms: 2100,
      p50_ttft_ms: 2100,
      p90_ttft_ms: 2100,
      p90_latency_ms: 5800,
      total_input_tokens: 1000,
      total_cached_input_tokens: 900,
      cache_hit_rate: 0.9,
    },
  ],
  gates_status: "pass",
  gates_passed: true,
  gate_checks: [
    {
      gate_id: "routine_p50_ttft",
      label: "Routine tutor p50 TTFT",
      target: "<= 1200ms",
      actual_display: "750ms",
      status: "pass",
      detail: "Across 3 calls.",
    },
    {
      gate_id: "turn2plus_cache_hit",
      label: "Turn-2+ prefix cache hit",
      target: ">= 85%",
      actual_display: "90.0%",
      status: "pass",
      detail: "2,700 / 3,000 tokens across 3 Turn-2+ calls (Turn 1 excluded).",
    },
    {
      gate_id: "unlogged_fallbacks",
      label: "Unlogged fallbacks",
      target: "0",
      actual_display: "0",
      status: "pass",
      detail: "0 unlogged fallback(s) vs configured primary models.",
    },
  ],
  breakdown: null,
};

const FAILING_SUMMARY: DevTracesSummary = {
  ...PASSING_SUMMARY,
  error_count: 1,
  fallback_count: 1,
  fallback_rate: 0.25,
  turn2plus_cache_hit_rate: 0.62,
  reset_count: 1,
  reset_rate: 0.25,
  usage_limit_breach_count: 1,
  unlogged_fallback_count: 1,
  gates_status: "fail",
  gates_passed: false,
  gate_checks: [
    {
      gate_id: "routine_p90_ttft",
      label: "Routine tutor p90 TTFT",
      target: "<= 2200ms",
      actual_display: "2650ms",
      status: "fail",
      detail: "Across 3 calls.",
    },
    {
      gate_id: "usage_limit_breaches",
      label: "UsageLimits breaches",
      target: "0",
      actual_display: "1",
      status: "fail",
      detail: "1 UsageLimits breach(es) across 4 model calls.",
    },
    {
      gate_id: "unlogged_fallbacks",
      label: "Unlogged fallbacks",
      target: "0",
      actual_display: "1",
      status: "fail",
      detail: "1 unlogged fallback(s) vs configured primary models.",
    },
  ],
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("TelemetryGatesPanel (/dev/traces)", () => {
  it("fetches /api/dev/calls?limit=200 and renders passing gates, Turn-2+ cache hit, and per-call_site table", async () => {
    const payload: DevCallsResponse = {
      summary: PASSING_SUMMARY,
      model_calls: [],
      retrieval_calls: [],
    };
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    render(<TelemetryGatesPanel />);

    expect(await screen.findByTestId("telemetry-gates-panel")).toBeInTheDocument();
    expect(screen.getByTestId("telemetry-gates-status")).toHaveTextContent("PASS");
    expect(screen.getAllByText(/Turn 1 excluded/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("90.0%").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("tutor")).toBeInTheDocument();
    expect(screen.getByText("tutor_deep")).toBeInTheDocument();
    expect(screen.getByText("2600ms")).toBeInTheDocument();
    expect(screen.getByText("5800ms")).toBeInTheDocument();
    expect(screen.getByTestId("telemetry-fallbacks-card")).toHaveTextContent("0 unlogged fallbacks");
    expect(screen.getByTestId("telemetry-fallbacks-card").className).not.toContain("--fin-risk-border");
    expect(screen.getByText("Unlogged fallbacks")).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith("/api/bff/api/dev/calls?limit=200", { cache: "no-store" });

    fireEvent.click(screen.getByRole("button", { name: "Refresh gates" }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });
  });

  it("highlights SLA failures, reset rate, fallbacks, and UsageLimits breaches", () => {
    render(<TelemetryGatesPanel initialSummary={FAILING_SUMMARY} />);

    expect(screen.getByTestId("telemetry-gates-status")).toHaveTextContent("FAIL");
    expect(screen.getByText("2650ms")).toBeInTheDocument();
    expect(screen.getByText("25.0%")).toBeInTheDocument();
    expect(screen.getByTestId("telemetry-fallbacks-card")).toHaveTextContent("1 unlogged fallback");
    expect(screen.getByTestId("telemetry-fallbacks-card").className).toContain("--fin-risk-border");
    expect(screen.getByTestId("telemetry-usage-breaches")).toHaveTextContent("1");
  });

  it("renders an alert when /api/dev/calls fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("boom", { status: 503 }));

    render(<TelemetryGatesPanel />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/HTTP 503/i);
  });
});
