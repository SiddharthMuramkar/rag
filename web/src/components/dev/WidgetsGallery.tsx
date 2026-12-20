"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AuthNavControl } from "@/components/auth/AuthNavControl";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { WidgetRenderer } from "@/components/widgets/WidgetRenderer";
import { VisualsShowcase } from "./VisualsShowcase";
import type { DevWidgetsFixturesResponse, WidgetEventListResponse } from "@/generated/api";
import type { WidgetEvent, WidgetMount } from "@/generated/domain";

const INVALID_PROPS_DEMO_MOUNT: WidgetMount = {
  widget: "WaccAssembler",
  props: {
    title: "Broken WACC Mount Example",
    explanation: "Deliberately invalid props to verify visible error cards.",
    company_label: "Coca-Cola (KO)",
    risk_free_rate_pct: 4.25,
    beta: 0.65,
    equity_risk_premium_pct: 4.23,
    pre_tax_cost_of_debt_pct: 5.1,
    tax_rate_pct: 25.0,
    debt_weight_pct: 150.0,
  },
  anchor: "inline",
  interactive: true,
  report_events: false,
};

const UNKNOWN_WIDGET_DEMO_MOUNT: WidgetMount = {
  widget: "UnregisteredFutureWidget",
  props: {},
  anchor: "inline",
  interactive: true,
  report_events: false,
};

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as { detail?: unknown; message?: unknown };
    if (typeof payload.message === "string" && payload.message.trim()) return payload.message;
    if (typeof payload.detail === "string" && payload.detail.trim()) return payload.detail;
  } catch {
    // Fall back to status code.
  }
  return `Request failed with HTTP ${response.status}`;
}

function formatJsonValue(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value);
}

export function WidgetsGallery() {
  const [fixtures, setFixtures] = useState<DevWidgetsFixturesResponse | null>(null);
  const [fixturesError, setFixturesError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [events, setEvents] = useState<WidgetEvent[]>([]);
  const [eventsError, setEventsError] = useState<string | null>(null);

  const refreshEvents = useCallback(async (sessionId: string) => {
    try {
      const response = await fetch(
        `/api/bff/api/widgets/events?session_id=${encodeURIComponent(sessionId)}&limit=20`,
        { cache: "no-store" },
      );
      if (!response.ok) {
        setEventsError(await readErrorMessage(response));
        return;
      }
      const data = (await response.json()) as WidgetEventListResponse;
      setEvents(data.events);
      setEventsError(null);
    } catch (err) {
      setEventsError(err instanceof Error ? err.message : "Failed to load widget events.");
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      const [fixturesOutcome, eventsOutcome] = await Promise.allSettled([
        fetch("/api/bff/api/dev/widgets/fixtures", { cache: "no-store" }),
        fetch("/api/bff/api/widgets/events?session_id=session.dev_widgets&limit=20", {
          cache: "no-store",
        }),
      ]);
      if (!active) return;

      if (fixturesOutcome.status === "fulfilled") {
        if (fixturesOutcome.value.ok) {
          const data = (await fixturesOutcome.value.json()) as DevWidgetsFixturesResponse;
          if (!active) return;
          setFixtures(data);
          setFixturesError(null);
        } else {
          const msg = await readErrorMessage(fixturesOutcome.value);
          if (!active) return;
          setFixturesError(msg);
        }
      } else {
        setFixturesError(
          fixturesOutcome.reason instanceof Error
            ? fixturesOutcome.reason.message
            : "Failed to load widget fixtures.",
        );
      }

      if (eventsOutcome.status === "fulfilled") {
        if (eventsOutcome.value.ok) {
          const data = (await eventsOutcome.value.json()) as WidgetEventListResponse;
          if (!active) return;
          setEvents(data.events);
          setEventsError(null);
        } else {
          const msg = await readErrorMessage(eventsOutcome.value);
          if (!active) return;
          setEventsError(msg);
        }
      } else {
        setEventsError(
          eventsOutcome.reason instanceof Error
            ? eventsOutcome.reason.message
            : "Failed to load widget events.",
        );
      }

      setLoading(false);
    }

    void loadInitial();
    return () => {
      active = false;
    };
  }, []);

  const handleEventRecorded = useCallback((event: WidgetEvent) => {
    setEvents((prev) => [
      event,
      ...prev.filter((item) => item.event_id !== event.event_id),
    ].slice(0, 20));
  }, []);

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <header className="lg-glass-bar sticky top-0 z-40 h-[56px] w-full">
        <div className="mx-auto flex h-full w-full max-w-[1160px] items-center justify-between gap-2 px-3 sm:gap-4 sm:px-5">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link href="/" className="inline-flex shrink-0 items-center">
              <DiversifiedLogo compact />
            </Link>
            <span className="hidden truncate font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--muted)] sm:inline">
              /dev/widgets
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <Link
              href="/"
              className="hidden rounded-full border border-[var(--rule)] px-3 py-1 text-[12px] text-[var(--ink-2)] hover:bg-[var(--pane)] sm:inline-flex"
            >
              Curriculum
            </Link>
            <Link
              href="/dev/retrieval"
              className="hidden rounded-full border border-[var(--rule)] px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)] hover:border-[var(--blue)] hover:text-[var(--blue)] md:inline-flex"
            >
              /dev/retrieval
            </Link>
            <ThemeToggle />
            <AuthNavControl variant="header" />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex w-full min-w-0 max-w-[1160px] flex-1 flex-col gap-10 px-3 py-8 outline-none sm:px-5"
      >
        <section className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--rule)] pb-6">
          <div className="max-w-[740px] space-y-2">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">
              Maintainer Widget Gallery (§6.2)
            </p>
            <h1 className="font-display text-[28px] font-semibold tracking-[-0.025em]">
              Registered Teaching Widgets
            </h1>
            <p className="text-[14px] leading-[1.55] text-[var(--ink-2)]">
              Every registered widget rendered in one scroll with canonical real-company and
              market-rate fixtures. Move any control to emit a typed{" "}
              <span className="font-mono">WidgetEvent</span> validated server-side and persisted to
              SQL <span className="font-mono">widget_events</span>.
            </p>
          </div>

          {fixtures ? (
            <nav aria-label="Jump to widget" className="flex flex-wrap gap-1.5">
              <a
                href="#visual-primitives"
                className="rounded-full border border-[var(--fin-equity-border)] bg-[var(--fin-equity-bg)] px-3 py-1 font-mono text-[11.5px] text-[var(--fin-equity-ink)] hover:border-[var(--blue)]"
              >
                v2 Primitives (10)
              </a>
              {fixtures.widgets.map((item) => (
                <a
                  key={item.spec.name}
                  href={`#widget-${item.spec.name}`}
                  className="rounded-full border border-[var(--rule)] bg-[var(--pane)] px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
                >
                  {item.spec.name}
                </a>
              ))}
              <a
                href="#widget-events-log"
                className="rounded-full border border-[var(--rule)] bg-[var(--pane)] px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
              >
                Events ({events.length})
              </a>
            </nav>
          ) : null}
        </section>

        <VisualsShowcase />

        {loading ? (
          <p className="font-mono text-[13px] text-[var(--muted)]">
            Loading widget registry fixtures...
          </p>
        ) : fixturesError ? (
          <div
            role="alert"
            className="rounded-[14px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] p-4 text-[13.5px] text-[var(--fin-risk-ink)]"
          >
            Failed to load widget fixtures: {fixturesError}
          </div>
        ) : fixtures ? (
          <div className="space-y-10">
            {fixtures.widgets.map((item) => (
              <article
                key={item.spec.name}
                id={`widget-${item.spec.name}`}
                className="scroll-mt-20 space-y-3"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h2 className="font-mono text-[14px] font-semibold text-[var(--ink)]">
                      {item.spec.name}
                    </h2>
                    <p className="text-[13px] text-[var(--ink-2)]">{item.spec.teaches}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {item.concept_ids.map((cid) => (
                      <span
                        key={cid}
                        className="rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2.5 py-0.5 font-mono text-[10.5px] text-[var(--muted)]"
                      >
                        {cid}
                      </span>
                    ))}
                  </div>
                </div>

                <WidgetRenderer
                  mount={item.fixture_mount}
                  sessionId={fixtures.default_session_id}
                  beatId={fixtures.default_beat_id}
                  onEventRecorded={handleEventRecorded}
                />
              </article>
            ))}
          </div>
        ) : null}

        {/* Invalid-mount error boundary & validation showcase (§6.2, §15) */}
        <section
          aria-labelledby="invalid-mount-heading"
          className="space-y-4 border-t border-[var(--rule)] pt-8"
        >
          <div>
            <h2
              id="invalid-mount-heading"
              className="font-display text-[20px] font-semibold tracking-[-0.02em]"
            >
              Invalid Mount Safety Check
            </h2>
            <p className="mt-1 text-[13.5px] text-[var(--ink-2)]">
              Schema-violating props and unregistered widget names always render a visible, named
              error card — never a blank space or silent skip.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <WidgetRenderer mount={INVALID_PROPS_DEMO_MOUNT} />
            <WidgetRenderer mount={UNKNOWN_WIDGET_DEMO_MOUNT} />
          </div>
        </section>

        {/* Live persisted SQL widget_events feed */}
        <section
          id="widget-events-log"
          aria-labelledby="widget-events-heading"
          className="scroll-mt-20 space-y-4 border-t border-[var(--rule)] pt-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2
                id="widget-events-heading"
                className="font-display text-[20px] font-semibold tracking-[-0.02em]"
              >
                Persisted Widget Events (SQL <span className="font-mono text-[17px]">widget_events</span>)
              </h2>
              <p className="mt-1 text-[13.5px] text-[var(--ink-2)]">
                Typed interactions captured from controls above and stored server-side for the
                tutor&apos;s next turn (§6.5).
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                void refreshEvents(fixtures?.default_session_id ?? "session.dev_widgets");
              }}
              className="fin-btn-secondary rounded-full px-3.5 py-1.5 font-mono text-[12px]"
            >
              Refresh SQL log
            </button>
          </div>

          {eventsError ? (
            <p
              role="alert"
              className="rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-3.5 py-2.5 font-mono text-[12px] text-[var(--fin-risk-ink)]"
            >
              {eventsError}
            </p>
          ) : events.length === 0 ? (
            <p className="rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] px-4 py-3 text-[13px] text-[var(--muted)]">
              No widget interactions recorded yet. Move any slider or click a statement row above to
              record a typed server-side event.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-[14px] border border-[var(--rule)]">
              <table className="w-full border-collapse text-left text-[12.5px]">
                <thead>
                  <tr className="border-b border-[var(--rule)] bg-[var(--pane)] font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                    <th className="px-3.5 py-2">Widget</th>
                    <th className="px-3.5 py-2">Control</th>
                    <th className="px-3.5 py-2">Old → New</th>
                    <th className="px-3.5 py-2">Output Snapshot</th>
                    <th className="px-3.5 py-2">Recorded</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((evt) => (
                    <tr key={evt.event_id} className="border-t border-[var(--rule)]">
                      <td className="px-3.5 py-2 font-mono font-medium text-[var(--ink)]">
                        {evt.widget}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[var(--fin-equity-ink)]">
                        {evt.control}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-[var(--ink-2)]">
                        {formatJsonValue(evt.old_value)} → {formatJsonValue(evt.new_value)}
                      </td>
                      <td className="max-w-[360px] truncate px-3.5 py-2 font-mono text-[11.5px] text-[var(--muted)]">
                        {JSON.stringify(evt.output_snapshot)}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2 font-mono text-[11px] text-[var(--muted)]">
                        {evt.recorded_at}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
