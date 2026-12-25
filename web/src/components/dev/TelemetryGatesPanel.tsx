"use client";

import { useEffect, useState } from "react";
import type { DevCallsResponse, DevTracesSummary, TelemetryGateCheck } from "@/generated/api";

function formatPct(rate: number | null): string {
  return rate != null ? `${(rate * 100).toFixed(1)}%` : "—";
}

function formatMs(ms: number | null): string {
  return ms != null ? `${ms}ms` : "—";
}

function overallStatusStyle(status: DevTracesSummary["gates_status"]): { label: string; className: string } {
  if (status === "pass") {
    return {
      label: "PASS",
      className: "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]",
    };
  }
  if (status === "fail") {
    return {
      label: "FAIL",
      className: "border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] text-[var(--fin-risk-ink)]",
    };
  }
  return {
    label: "PENDING",
    className: "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-2)]",
  };
}

function gateCardStyle(status: TelemetryGateCheck["status"]): { label: string; card: string; pill: string } {
  if (status === "pass") {
    return {
      label: "PASS",
      card: "border-[var(--rule)] bg-[var(--paper)]",
      pill: "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]",
    };
  }
  if (status === "fail") {
    return {
      label: "FAIL",
      card: "border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)]",
      pill: "border-[var(--fin-risk-border)] bg-[var(--paper)] text-[var(--fin-risk-ink)]",
    };
  }
  return {
    label: "NO DATA",
    card: "border-[var(--rule)] bg-[var(--paper)]",
    pill: "border-[var(--rule)] bg-[var(--pane)] text-[var(--ink-2)]",
  };
}

export function TelemetryGatesPanel({ initialSummary }: { initialSummary?: DevTracesSummary | null }) {
  const [reloadTick, setReloadTick] = useState(0);
  const [loaded, setLoaded] = useState<{
    tick: number;
    summary: DevTracesSummary | null;
    error: string | null;
  } | null>(null);

  const shouldFetch = initialSummary === undefined || reloadTick > 0;
  const summary = shouldFetch ? (loaded?.tick === reloadTick ? loaded.summary : null) : (initialSummary ?? null);
  const error = shouldFetch && loaded?.tick === reloadTick ? loaded.error : null;
  const loading = shouldFetch && loaded?.tick !== reloadTick;

  useEffect(() => {
    if (!shouldFetch) return;
    let cancelled = false;
    async function loadSummary() {
      try {
        const res = await fetch("/api/bff/api/dev/calls?limit=200", { cache: "no-store" });
        if (!res.ok) throw new Error(`Failed to load telemetry gates (HTTP ${res.status}).`);
        const data = (await res.json()) as DevCallsResponse;
        if (!cancelled) {
          setLoaded({ tick: reloadTick, summary: data.summary, error: null });
        }
      } catch (err) {
        if (!cancelled) {
          setLoaded({
            tick: reloadTick,
            summary: null,
            error: err instanceof Error ? err.message : "Failed to load telemetry gates.",
          });
        }
      }
    }
    void loadSummary();
    return () => {
      cancelled = true;
    };
  }, [shouldFetch, reloadTick]);

  const statusMeta = summary ? overallStatusStyle(summary.gates_status) : overallStatusStyle("pending");

  return (
    <section
      data-testid="telemetry-gates-panel"
      aria-label="Operational telemetry gates"
      className="lg-glass-card space-y-4 p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
            Operational SLA gates
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-[18px] font-semibold text-[var(--ink)]">
              Per-call-site latency, cache &amp; reliability
            </h2>
            <span
              data-testid="telemetry-gates-status"
              className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${statusMeta.className}`}
            >
              {statusMeta.label}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setReloadTick((n) => n + 1)}
          className="lg-btn-glass px-3.5 py-1.5 font-mono text-[11.5px] font-medium text-[var(--ink)]"
        >
          Refresh gates
        </button>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] p-3.5 font-mono text-[12px] text-[var(--fin-risk-ink)]"
        >
          {error}
        </p>
      ) : loading || !summary ? (
        <p className="font-mono text-[12.5px] text-[var(--muted)]">
          Aggregating operational telemetry gates across recent model_calls…
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-3.5">
              <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                Turn-2+ cache hit
              </p>
              <p className="mt-1 font-mono text-[19px] font-semibold tabular-nums text-[var(--ink)]">
                {formatPct(summary.turn2plus_cache_hit_rate)}
              </p>
              <p className="mt-1 font-mono text-[11px] tabular-nums text-[var(--muted)]">
                Turn 1 excluded · {summary.turn2plus_cached_input_tokens.toLocaleString()} /{" "}
                {summary.turn2plus_input_tokens.toLocaleString()} tokens ({summary.turn2plus_sample_count} calls)
              </p>
            </div>

            <div className="rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-3.5">
              <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                SSE event: reset rate
              </p>
              <p className="mt-1 font-mono text-[19px] font-semibold tabular-nums text-[var(--ink)]">
                {formatPct(summary.reset_rate)}
              </p>
              <p className="mt-1 font-mono text-[11px] tabular-nums text-[var(--muted)]">
                {summary.reset_count} retried streamed tutor {summary.reset_count === 1 ? "call" : "calls"} (target
                &lt;= 5%)
              </p>
            </div>

            <div
              data-testid="telemetry-fallbacks-card"
              className={
                summary.unlogged_fallback_count > 0
                  ? "rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] p-3.5"
                  : "rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-3.5"
              }
            >
              <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                Logged fallbacks
              </p>
              <p className="mt-1 font-mono text-[19px] font-semibold tabular-nums text-[var(--ink)]">
                {summary.fallback_count} / {summary.total_calls}
              </p>
              <p className="mt-1 font-mono text-[11px] tabular-nums text-[var(--muted)]">
                {formatPct(summary.fallback_rate)} fallback rate · {summary.error_count} errors ·{" "}
                {summary.unlogged_fallback_count} unlogged{" "}
                {summary.unlogged_fallback_count === 1 ? "fallback" : "fallbacks"}
              </p>
            </div>

            <div
              data-testid="telemetry-usage-breaches"
              className={
                summary.usage_limit_breach_count > 0
                  ? "rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] p-3.5"
                  : "rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-3.5"
              }
            >
              <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                UsageLimits breaches
              </p>
              <p className="mt-1 font-mono text-[19px] font-semibold tabular-nums text-[var(--ink)]">
                {summary.usage_limit_breach_count}
              </p>
              <p className="mt-1 font-mono text-[11px] text-[var(--muted)]">Target: 0 breaches (request_limit=4)</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {summary.gate_checks.map((gate) => {
              const style = gateCardStyle(gate.status);
              return (
                <div key={gate.gate_id} className={`rounded-[12px] border p-3 ${style.card}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-medium text-[var(--ink-2)]">{gate.label}</span>
                    <span className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${style.pill}`}>
                      {style.label}
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-[16px] font-semibold tabular-nums text-[var(--ink)]">
                    {gate.actual_display}
                    <span className="ml-2 text-[11px] font-normal text-[var(--muted)]">({gate.target})</span>
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-[var(--muted)]">{gate.detail}</p>
                </div>
              );
            })}
          </div>

          <div className="space-y-2">
            <h3 className="font-mono text-[12px] uppercase tracking-[0.08em] text-[var(--muted)]">
              Per-call-site breakdown ({summary.by_call_site.length})
            </h3>
            {summary.by_call_site.length === 0 ? (
              <p className="font-mono text-[12px] text-[var(--muted)]">No call-site metrics recorded yet.</p>
            ) : (
              <div className="studio-scroll overflow-x-auto rounded-[12px] border border-[var(--rule)] bg-[var(--paper)]">
                <table className="w-full border-collapse text-left font-mono text-[12px]">
                  <thead className="bg-[var(--pane)]">
                    <tr className="border-b border-[var(--rule)] text-[11px] uppercase tracking-[0.04em] text-[var(--muted)]">
                      <th className="whitespace-nowrap px-3 py-2.5">Call site</th>
                      <th className="whitespace-nowrap px-3 py-2.5">Calls</th>
                      <th className="whitespace-nowrap px-3 py-2.5">p50 TTFT</th>
                      <th className="whitespace-nowrap px-3 py-2.5">p90 TTFT</th>
                      <th className="whitespace-nowrap px-3 py-2.5">p90 Total</th>
                      <th className="whitespace-nowrap px-3 py-2.5">Cache hit</th>
                      <th className="whitespace-nowrap px-3 py-2.5">Fallbacks</th>
                      <th className="whitespace-nowrap px-3 py-2.5">Resets</th>
                      <th className="whitespace-nowrap px-3 py-2.5">Usage breaches</th>
                      <th className="whitespace-nowrap px-3 py-2.5">Errors</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--rule)] tabular-nums">
                    {summary.by_call_site.map((site) => (
                      <tr key={site.call_site} className="transition-colors hover:bg-[var(--wash)]">
                        <td className="whitespace-nowrap px-3 py-2 font-medium text-[var(--ink)]">{site.call_site}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-[var(--ink)]">{site.total_calls}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-[var(--ink)]">{formatMs(site.p50_ttft_ms)}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-[var(--ink)]">{formatMs(site.p90_ttft_ms)}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-[var(--ink)]">{formatMs(site.p90_latency_ms)}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-[var(--ink)]">{formatPct(site.cache_hit_rate)}</td>
                        <td
                          className={`whitespace-nowrap px-3 py-2 ${
                            site.fallback_count > 0 ? "font-semibold text-[var(--fin-debt-ink)]" : "text-[var(--ink-2)]"
                          }`}
                        >
                          {site.fallback_count}
                        </td>
                        <td
                          className={`whitespace-nowrap px-3 py-2 ${
                            site.reset_count > 0 ? "font-semibold text-[var(--fin-debt-ink)]" : "text-[var(--ink-2)]"
                          }`}
                        >
                          {site.reset_count}
                        </td>
                        <td
                          className={`whitespace-nowrap px-3 py-2 ${
                            site.usage_limit_breach_count > 0
                              ? "font-semibold text-[var(--fin-risk-ink)]"
                              : "text-[var(--ink-2)]"
                          }`}
                        >
                          {site.usage_limit_breach_count}
                        </td>
                        <td
                          className={`whitespace-nowrap px-3 py-2 ${
                            site.error_count > 0 ? "font-semibold text-[var(--fin-risk-ink)]" : "text-[var(--ink-2)]"
                          }`}
                        >
                          {site.error_count}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
