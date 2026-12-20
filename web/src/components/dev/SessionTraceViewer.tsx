"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AuthNavControl } from "@/components/auth/AuthNavControl";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import type { DevCallsResponse, DevSessionTraceResponse, DevTracesSummary } from "@/generated/api";

const SEEDED_SESSION_IDS = [
  "session.1_00_preview",
  "session.1_01_financial_statements_overview",
  "session.1_02_income_statements",
  "session.1_03_balance_sheets",
  "session.1_04_cashflow_statements",
  "session.1_05_accounting_inconsistencies",
  "session.1_06_financial_ratios",
] as const;

function formatPercent(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`;
}

function TelemetrySummaryStrip({ summary }: { summary: DevTracesSummary }) {
  const healthy = summary.fallback_count === 0 && summary.error_count === 0;
  return (
    <section
      data-testid="traces-telemetry-summary"
      className="grid grid-cols-1 gap-3 sm:grid-cols-3"
      aria-label="Inference telemetry summary"
    >
      <div className="rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-4">
        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
          TTFT (avg / p90)
        </p>
        <p className="mt-1 font-mono text-[20px] font-semibold">
          {summary.avg_ttft_ms != null ? `${summary.avg_ttft_ms}ms` : "—"}
          <span className="ml-2 text-[13px] font-normal text-[var(--muted)]">
            p90 {summary.p90_ttft_ms != null ? `${summary.p90_ttft_ms}ms` : "—"}
          </span>
        </p>
        <p className="mt-1 font-mono text-[11.5px] text-[var(--muted)]">
          Across {summary.total_calls} recent model {summary.total_calls === 1 ? "call" : "calls"}
        </p>
      </div>

      <div className="rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-4">
        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
          Prompt cache hit rate
        </p>
        <p className="mt-1 font-mono text-[20px] font-semibold">
          {formatPercent(summary.cache_hit_rate)}
        </p>
        <p className="mt-1 font-mono text-[11.5px] text-[var(--muted)]">
          {summary.total_cached_input_tokens.toLocaleString()} /{" "}
          {summary.total_input_tokens.toLocaleString()} input tokens cached
        </p>
      </div>

      <div
        className={
          healthy
            ? "rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-4"
            : "rounded-[14px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] p-4"
        }
      >
        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
          Fallback health
        </p>
        <p className="mt-1 font-mono text-[20px] font-semibold">
          {summary.fallback_count} / {summary.total_calls}
          <span className="ml-2 text-[13px] font-normal text-[var(--muted)]">
            ({formatPercent(summary.fallback_rate)})
          </span>
        </p>
        <p
          className={
            summary.error_count > 0
              ? "mt-1 font-mono text-[11.5px] text-[var(--fin-risk-ink)]"
              : "mt-1 font-mono text-[11.5px] text-[var(--muted)]"
          }
        >
          {summary.error_count} {summary.error_count === 1 ? "error" : "errors"}
        </p>
      </div>
    </section>
  );
}

export function SessionTraceViewer() {
  const [selectedSession, setSelectedSession] = useState<string>(SEEDED_SESSION_IDS[0]);
  const [reloadTick, setReloadTick] = useState(0);
  const [loaded, setLoaded] = useState<{
    key: string;
    calls: DevCallsResponse | null;
    trace: DevSessionTraceResponse | null;
    error: string | null;
  } | null>(null);

  const requestKey = `${selectedSession}:${reloadTick}`;
  const loading = loaded?.key !== requestKey;
  const calls = loaded?.key === requestKey ? loaded.calls : null;
  const trace = loaded?.key === requestKey ? loaded.trace : null;
  const error = loaded?.key === requestKey ? loaded.error : null;

  useEffect(() => {
    let cancelled = false;
    async function fetchTraces() {
      try {
        const [callsRes, traceRes] = await Promise.all([
          fetch("/api/bff/api/dev/calls?limit=30", { cache: "no-store" }),
          fetch(`/api/bff/api/dev/sessions/${encodeURIComponent(selectedSession)}/trace`, { cache: "no-store" }),
        ]);
        if (!callsRes.ok) throw new Error(`Failed to load /api/dev/calls (HTTP ${callsRes.status}).`);
        if (!traceRes.ok) throw new Error(`Failed to load session trace (HTTP ${traceRes.status}).`);
        const [callsJson, traceJson] = (await Promise.all([
          callsRes.json(),
          traceRes.json(),
        ])) as [DevCallsResponse, DevSessionTraceResponse];
        if (!cancelled) {
          setLoaded({ key: requestKey, calls: callsJson, trace: traceJson, error: null });
        }
      } catch (err) {
        if (!cancelled) {
          setLoaded({
            key: requestKey,
            calls: null,
            trace: null,
            error: err instanceof Error ? err.message : "Failed to load traces.",
          });
        }
      }
    }
    void fetchTraces();
    return () => {
      cancelled = true;
    };
  }, [selectedSession, requestKey]);

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <header className="lg-glass-bar sticky top-0 z-40 h-[56px] w-full">
        <div className="mx-auto flex h-full w-full max-w-[1160px] items-center justify-between gap-4 px-5">
          <Link href="/" className="inline-flex items-center">
            <DiversifiedLogo compact />
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/dev/retrieval"
              className="rounded-full border border-[var(--rule)] px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)]"
            >
              /dev/retrieval
            </Link>
            <Link
              href="/dev/widgets"
              className="rounded-full border border-[var(--rule)] px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)]"
            >
              /dev/widgets
            </Link>
            <ThemeToggle />
            <AuthNavControl variant="header" />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-[1160px] flex-1 flex-col gap-6 px-5 py-8 outline-none"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="font-mono text-[11.5px] uppercase tracking-[0.1em] text-[var(--muted)]">
              Maintainer observability (§12)
            </p>
            <h1 className="font-display text-[28px] font-semibold tracking-[-0.025em]">
              Session traces &amp; model call logs
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="trace-session-select" className="font-mono text-[12px] text-[var(--muted)]">
              Session
            </label>
            <select
              id="trace-session-select"
              value={selectedSession}
              onChange={(e) => setSelectedSession(e.target.value)}
              className="rounded-[10px] border border-[var(--rule)] bg-[var(--pane)] px-3 py-1.5 font-mono text-[12px]"
            >
              {SEEDED_SESSION_IDS.map((sid) => (
                <option key={sid} value={sid}>
                  {sid}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setReloadTick((n) => n + 1)}
              className="rounded-full border border-[var(--rule)] px-3 py-1.5 font-mono text-[11.5px] hover:border-[var(--blue)]"
            >
              Refresh
            </button>
          </div>
        </div>

        {error ? (
          <p
            role="alert"
            className="rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] p-4 font-mono text-[12.5px] text-[var(--fin-risk-ink)]"
          >
            {error}
          </p>
        ) : loading ? (
          <p className="text-[14px] text-[var(--ink-2)]">Loading session timeline and SQL call tables…</p>
        ) : (
          <>
            {calls?.summary ? <TelemetrySummaryStrip summary={calls.summary} /> : null}

            <section className="space-y-3 rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-[18px] font-semibold">
                  Chronological trace — {trace?.session_id}
                </h2>
                <span className="font-mono text-[11.5px] text-[var(--muted)]">
                  {trace?.turns.length ?? 0} turns · {trace?.remediation_paths.length ?? 0} remediation paths ·{" "}
                  {trace?.widget_events.length ?? 0} widget events
                </span>
              </div>

              {!trace || trace.timeline.length === 0 ? (
                <p className="font-mono text-[12.5px] text-[var(--muted)]">
                  No events recorded yet for this session. Start it from the curriculum page to populate traces.
                </p>
              ) : (
                <ol className="space-y-2">
                  {trace.timeline.map((item) => (
                    <li
                      key={`${item.kind}-${item.ref_id}`}
                      className="flex flex-wrap items-baseline gap-3 rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] px-3.5 py-2 font-mono text-[12px]"
                    >
                      <span className="rounded bg-[var(--pane)] px-2 py-0.5 text-[11px] uppercase text-[var(--blue)]">
                        {item.kind}
                      </span>
                      <span className="text-[var(--ink)]">{item.summary}</span>
                      <span className="ml-auto text-[11px] text-[var(--muted)]">{item.ref_id}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section className="space-y-3 rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] p-5">
              <h2 className="font-display text-[18px] font-semibold">
                Recent model_calls ({calls?.model_calls.length ?? 0})
              </h2>
              {!calls || calls.model_calls.length === 0 ? (
                <p className="font-mono text-[12.5px] text-[var(--muted)]">No model calls logged yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left font-mono text-[12px]">
                    <thead>
                      <tr className="border-b border-[var(--rule)] text-[var(--muted)]">
                        <th className="py-2 pr-3">Site</th>
                        <th className="py-2 pr-3">Provider</th>
                        <th className="py-2 pr-3">Model</th>
                        <th className="py-2 pr-3">Reasoning</th>
                        <th className="py-2 pr-3">Prompt</th>
                        <th className="py-2 pr-3">Tokens (in/cached/out)</th>
                        <th className="py-2 pr-3">TTFT</th>
                        <th className="py-2 pr-3">Latency</th>
                        <th className="py-2 pr-3">Fallback</th>
                        <th className="py-2 pr-3">1st Valid</th>
                        <th className="py-2">Error</th>
                      </tr>
                    </thead>
                    <tbody>
                      {calls.model_calls.map((mc) => (
                        <tr key={mc.call_id} className="border-b border-[var(--rule)]/60">
                          <td className="py-2 pr-3">{mc.call_site}</td>
                          <td className="py-2 pr-3">{mc.provider ?? "—"}</td>
                          <td className="py-2 pr-3">{mc.model_id}</td>
                          <td className="py-2 pr-3">{mc.reasoning_effort ?? "—"}</td>
                          <td className="py-2 pr-3">{mc.prompt_version}</td>
                          <td className="py-2 pr-3">
                            {mc.input_tokens}/{mc.cached_input_tokens}/{mc.output_tokens}
                          </td>
                          <td className="py-2 pr-3">
                            {mc.ttft_ms != null ? `${mc.ttft_ms}ms` : "—"}
                          </td>
                          <td className="py-2 pr-3">{mc.latency_ms}ms</td>
                          <td className="py-2 pr-3">{mc.fallback_used ? "yes" : "no"}</td>
                          <td className="py-2 pr-3">{mc.first_attempt_valid ? "yes" : "no"}</td>
                          <td className="py-2 text-[var(--fin-risk-ink)]">{mc.error ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
