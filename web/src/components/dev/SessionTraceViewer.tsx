"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { AuthNavControl } from "@/components/auth/AuthNavControl";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import type { DevCallsResponse, DevSessionTraceResponse, DevTracesSummary } from "@/generated/api";
import { COURSE_CATALOG } from "@/lib/curriculum/courseCatalog";

const LESSON_IDS = COURSE_CATALOG.flatMap((course) => course.lessons.map((lesson) => lesson.id));

/** "3 question, 3 model_call": how many of each kind of event there were. */
function countKinds(timeline: DevSessionTraceResponse["timeline"]): string {
  const counts = new Map<string, number>();
  for (const { kind } of timeline) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  return [...counts].map(([kind, count]) => `${count} ${kind}`).join(", ");
}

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
      <div className="lg-glass-card p-4">
        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
          TTFT (avg / p90)
        </p>
        <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-[var(--ink)]">
          {summary.avg_ttft_ms != null ? `${summary.avg_ttft_ms}ms` : "—"}
          <span className="ml-2 text-[13px] font-normal text-[var(--muted)]">
            p90 {summary.p90_ttft_ms != null ? `${summary.p90_ttft_ms}ms` : "—"}
          </span>
        </p>
        <p className="mt-1 font-mono text-[11.5px] tabular-nums text-[var(--muted)]">
          Across {summary.total_calls} recent model {summary.total_calls === 1 ? "call" : "calls"}
        </p>
      </div>

      <div className="lg-glass-card p-4">
        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
          Prompt cache hit rate
        </p>
        <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-[var(--ink)]">
          {formatPercent(summary.cache_hit_rate)}
        </p>
        <p className="mt-1 font-mono text-[11.5px] tabular-nums text-[var(--muted)]">
          {summary.total_cached_input_tokens.toLocaleString()} /{" "}
          {summary.total_input_tokens.toLocaleString()} input tokens cached
        </p>
      </div>

      <div
        className={
          healthy
            ? "lg-glass-card p-4"
            : "rounded-[16px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] p-4 shadow-sm"
        }
      >
        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
          Fallback health
        </p>
        <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-[var(--ink)]">
          {summary.fallback_count} / {summary.total_calls}
          <span className="ml-2 text-[13px] font-normal text-[var(--muted)]">
            ({formatPercent(summary.fallback_rate)})
          </span>
        </p>
        <p
          className={
            summary.error_count > 0
              ? "mt-1 font-mono text-[11.5px] font-medium tabular-nums text-[var(--fin-risk-ink)]"
              : "mt-1 font-mono text-[11.5px] tabular-nums text-[var(--muted)]"
          }
        >
          {summary.error_count} {summary.error_count === 1 ? "error" : "errors"}
        </p>
      </div>
    </section>
  );
}

export function SessionTraceViewer({ children }: { children?: ReactNode } = {}) {
  const [selectedSession, setSelectedSession] = useState<string>(LESSON_IDS[0]);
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
    <div className="flex min-h-dvh flex-col bg-[var(--canvas)] text-[var(--ink)]">
      <header className="lg-glass-bar sticky top-0 z-40 min-h-[56px] w-full">
        <div className="mx-auto flex min-h-[56px] w-full max-w-[1160px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-2">
          <div className="flex items-center gap-3">
            <Link href="/" className="inline-flex items-center">
              <DiversifiedLogo compact />
            </Link>
            <span className="rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--ink-2)]">
              /dev/traces
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/"
              className="lg-btn-glass px-3 py-1 text-[12px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)]"
            >
              Curriculum
            </Link>
            <Link
              href="/dev/retrieval"
              className="lg-btn-glass px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)] hover:text-[var(--ink)]"
            >
              /dev/retrieval
            </Link>
            <Link
              href="/dev/pictures"
              className="lg-btn-glass px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)] hover:text-[var(--ink)]"
            >
              /dev/pictures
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
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--rule)] pb-5">
          <div className="space-y-1">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">
              Maintainer observability
            </p>
            <h1 className="font-display text-[28px] font-semibold tracking-[-0.025em] text-[var(--ink)]">
              Session traces &amp; model call logs
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="trace-session-select" className="font-mono text-[12px] text-[var(--muted)]">
              Session
            </label>
            <select
              id="trace-session-select"
              value={selectedSession}
              onChange={(e) => setSelectedSession(e.target.value)}
              className="lg-glass-input max-w-full px-3 py-1.5 font-mono text-[12px] text-[var(--ink)] outline-none"
            >
              {LESSON_IDS.map((sid) => (
                <option key={sid} value={sid} className="bg-[var(--paper)] text-[var(--ink)]">
                  {sid}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setReloadTick((n) => n + 1)}
              className="lg-btn-glass px-3.5 py-1.5 font-mono text-[11.5px] font-medium text-[var(--ink)]"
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
          <p className="text-[14px] text-[var(--ink-2)]">Loading the lesson’s events and the model calls…</p>
        ) : (
          <>
            {calls?.summary ? <TelemetrySummaryStrip summary={calls.summary} /> : null}

            <section className="lg-glass-card space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-[18px] font-semibold text-[var(--ink)]">
                  Chronological trace — {trace?.session_id}
                </h2>
                <span className="font-mono text-[11.5px] tabular-nums text-[var(--muted)]">
                  {countKinds(trace?.timeline ?? [])}
                </span>
              </div>

              {!trace || trace.timeline.length === 0 ? (
                <p className="font-mono text-[12.5px] text-[var(--muted)]">
                  Nothing has happened in this lesson yet for you. Open it and ask the tutor something.
                </p>
              ) : (
                <ol className="space-y-2">
                  {trace.timeline.map((item) => (
                    <li
                      key={`${item.kind}-${item.ref_id}`}
                      className="flex flex-wrap items-baseline gap-2.5 rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] px-3.5 py-2.5 font-mono text-[12px] transition-colors hover:bg-[var(--wash)]"
                    >
                      <span className="rounded-md border border-[var(--fin-equity-border)] bg-[var(--blue-wash)] px-2 py-0.5 text-[11px] font-semibold uppercase text-[var(--blue-deep)]">
                        {item.kind}
                      </span>
                      <span className="break-words text-[var(--ink)]">{item.summary}</span>
                      <span className="ml-auto text-[11px] text-[var(--muted)]">{item.ref_id}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section className="lg-glass-card space-y-3 p-5">
              <h2 className="font-display text-[18px] font-semibold text-[var(--ink)]">
                Recent model_calls ({calls?.model_calls.length ?? 0})
              </h2>
              {!calls || calls.model_calls.length === 0 ? (
                <p className="font-mono text-[12.5px] text-[var(--muted)]">No model calls logged yet.</p>
              ) : (
                <div className="studio-scroll overflow-x-auto rounded-[12px] border border-[var(--rule)] bg-[var(--paper)]">
                  <table className="w-full border-collapse text-left font-mono text-[12px]">
                    <thead className="bg-[var(--pane)]">
                      <tr className="border-b border-[var(--rule)] text-[11px] uppercase tracking-[0.04em] text-[var(--muted)]">
                        <th className="whitespace-nowrap px-3 py-2.5">Site</th>
                        <th className="whitespace-nowrap px-3 py-2.5">Provider</th>
                        <th className="whitespace-nowrap px-3 py-2.5">Model</th>
                        <th className="whitespace-nowrap px-3 py-2.5">Reasoning</th>
                        <th className="whitespace-nowrap px-3 py-2.5">Prompt</th>
                        <th className="whitespace-nowrap px-3 py-2.5">Tokens (in/cached/out)</th>
                        <th className="whitespace-nowrap px-3 py-2.5">TTFT</th>
                        <th className="whitespace-nowrap px-3 py-2.5">Latency</th>
                        <th className="whitespace-nowrap px-3 py-2.5">Fallback</th>
                        <th className="whitespace-nowrap px-3 py-2.5">1st Valid</th>
                        <th className="whitespace-nowrap px-3 py-2.5">Error</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--rule)] tabular-nums">
                      {calls.model_calls.map((mc) => (
                        <tr key={mc.call_id} className="transition-colors hover:bg-[var(--wash)]">
                          <td className="whitespace-nowrap px-3 py-2 font-medium text-[var(--ink)]">{mc.call_site}</td>
                          <td className="whitespace-nowrap px-3 py-2 text-[var(--ink-2)]">{mc.provider ?? "—"}</td>
                          <td className="whitespace-nowrap px-3 py-2 text-[var(--ink)]">{mc.model_id}</td>
                          <td className="whitespace-nowrap px-3 py-2 text-[var(--ink-2)]">{mc.reasoning_effort ?? "—"}</td>
                          <td className="whitespace-nowrap px-3 py-2 text-[var(--ink-2)]">{mc.prompt_version}</td>
                          <td className="whitespace-nowrap px-3 py-2 text-[var(--ink)]">
                            {mc.input_tokens}/{mc.cached_input_tokens}/{mc.output_tokens}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-[var(--ink)]">
                            {mc.ttft_ms != null ? `${mc.ttft_ms}ms` : "—"}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-[var(--ink)]">{mc.latency_ms}ms</td>
                          <td
                            className={`whitespace-nowrap px-3 py-2 ${
                              mc.fallback_used ? "font-semibold text-[var(--fin-debt-ink)]" : "text-[var(--ink-2)]"
                            }`}
                          >
                            {mc.fallback_used ? "yes" : "no"}
                          </td>
                          <td
                            className={`whitespace-nowrap px-3 py-2 ${
                              mc.first_attempt_valid ? "text-[var(--fin-cash-ink)]" : "font-semibold text-[var(--fin-risk-ink)]"
                            }`}
                          >
                            {mc.first_attempt_valid ? "yes" : "no"}
                          </td>
                          <td
                            className={`px-3 py-2 ${
                              mc.error ? "font-medium text-[var(--fin-risk-ink)]" : "text-[var(--muted)]"
                            }`}
                          >
                            {mc.error ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}

        {children}
      </main>
    </div>
  );
}
