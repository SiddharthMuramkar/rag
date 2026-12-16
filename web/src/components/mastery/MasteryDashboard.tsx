"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AuthNavControl } from "@/components/auth/AuthNavControl";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { WidgetRenderer } from "@/components/widgets/WidgetRenderer";
import type {
  ConceptMasteryDetailResponse,
  MasteryOverviewResponse,
} from "@/generated/api";
import type { AnyWidgetEvent, RegisteredWidgetName } from "@/generated/widgets";

const EVIDENCE_KIND_LABELS: Record<string, string> = {
  lesson_ack: "Lesson beat",
  beat_check: "Beat check",
  widget_event: "Widget interaction",
  assessment_item: "Isolated assessment",
};

function formatShortDate(iso: string | null): string {
  if (!iso) return "Not yet";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toISOString().slice(0, 10);
}

function initialSelectedConcept(overview: MasteryOverviewResponse): string | null {
  const rawProps = overview.concept_map_mount.props as { selected_concept_id?: unknown };
  if (typeof rawProps.selected_concept_id === "string" && rawProps.selected_concept_id) {
    return rawProps.selected_concept_id;
  }
  return overview.concepts[0]?.concept_id ?? null;
}

export function MasteryDashboard() {
  const [overview, setOverview] = useState<MasteryOverviewResponse | null>(null);
  const [loadedTick, setLoadedTick] = useState<number>(-1);
  const [reloadTick, setReloadTick] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);

  const [selectedConceptId, setSelectedConceptId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ConceptMasteryDetailResponse | null>(null);
  const [detailLoadedId, setDetailLoadedId] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  const loading = loadedTick !== reloadTick;
  const detailLoading = selectedConceptId !== null && detailLoadedId !== selectedConceptId;

  useEffect(() => {
    let cancelled = false;
    async function loadOverview() {
      try {
        const res = await fetch("/api/bff/api/mastery", { cache: "no-store" });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { detail?: string };
          throw new Error(
            typeof body.detail === "string"
              ? body.detail
              : `Could not load mastery overview (HTTP ${res.status}).`,
          );
        }
        const data = (await res.json()) as MasteryOverviewResponse;
        if (!cancelled) {
          setOverview(data);
          setError(null);
          setSelectedConceptId((prev) => prev ?? initialSelectedConcept(data));
          setLoadedTick(reloadTick);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load mastery overview.");
          setLoadedTick(reloadTick);
        }
      }
    }
    void loadOverview();
    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  useEffect(() => {
    if (!selectedConceptId) return;
    let cancelled = false;
    const conceptId = selectedConceptId;
    async function loadDetail() {
      try {
        const res = await fetch(`/api/bff/api/mastery/${encodeURIComponent(conceptId)}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { detail?: string };
          throw new Error(
            typeof body.detail === "string"
              ? body.detail
              : `Could not load concept evidence (HTTP ${res.status}).`,
          );
        }
        const data = (await res.json()) as ConceptMasteryDetailResponse;
        if (!cancelled) {
          setDetail(data);
          setDetailError(null);
          setDetailLoadedId(conceptId);
        }
      } catch (err) {
        if (!cancelled) {
          setDetail(null);
          setDetailError(err instanceof Error ? err.message : "Failed to load concept evidence.");
          setDetailLoadedId(conceptId);
        }
      }
    }
    void loadDetail();
    return () => {
      cancelled = true;
    };
  }, [selectedConceptId]);

  const handleMapEvent = useCallback((widget: RegisteredWidgetName, event: AnyWidgetEvent) => {
    if (
      widget === "ConceptMap" &&
      event.control === "select_concept" &&
      typeof event.new_value === "string"
    ) {
      setSelectedConceptId(event.new_value);
    }
  }, []);

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <header className="lg-glass-bar sticky top-0 z-40 h-[56px] w-full">
        <div className="mx-auto flex h-full w-full max-w-[1160px] items-center justify-between gap-4 px-5">
          <div className="flex items-center gap-3">
            <Link href="/" className="inline-flex items-center">
              <DiversifiedLogo compact />
            </Link>
            <span className="font-mono text-[12px] text-[var(--muted)]">/</span>
            <Link href="/" className="text-[13px] text-[var(--ink-2)] hover:text-[var(--ink)]">
              Curriculum
            </Link>
            <span className="font-mono text-[12px] text-[var(--muted)]">/</span>
            <span className="font-mono text-[12px] text-[var(--ink)]">Concept Map</span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/dev/widgets"
              className="rounded-full border border-[var(--rule)] px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
            >
              /dev/widgets
            </Link>
            <Link
              href="/dev/traces"
              className="rounded-full border border-[var(--rule)] px-3 py-1 font-mono text-[11.5px] text-[var(--ink-2)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
            >
              /dev/traces
            </Link>
            <ThemeToggle />
            <AuthNavControl variant="header" />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-[1160px] flex-1 flex-col gap-8 px-5 py-8 outline-none"
      >
        <section className="max-w-[780px] space-y-2">
          <p className="font-mono text-[11.5px] uppercase tracking-[0.12em] text-[var(--muted)]">
            Mastery & cross-track weave
          </p>
          <h1 className="font-display text-[clamp(26px,3.6vw,38px)] font-semibold leading-[1.12] tracking-[-0.025em]">
            One connected subject, backed by real evidence.
          </h1>
          <p className="text-[15px] leading-[1.6] text-[var(--ink-2)]">
            Solid mastery comes only from isolated assessments with no tutor. Older concepts drift
            naturally over time and resurface calmly in later lessons and tests — never as a penalty.
          </p>
        </section>

        {loading ? (
          <div className="rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] p-6 text-[14px] text-[var(--ink-2)]">
            Loading your concept map and evidence ledger…
          </div>
        ) : error && !overview ? (
          <div
            role="alert"
            className="max-w-[640px] space-y-3 rounded-[16px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] p-5 text-[var(--fin-risk-ink)]"
          >
            <p className="font-semibold">Concept map failed to load</p>
            <p className="font-mono text-[12.5px]">{error}</p>
            <button
              type="button"
              onClick={() => setReloadTick((n) => n + 1)}
              className="rounded-full border border-current px-3.5 py-1.5 text-[12.5px] font-medium"
            >
              Retry
            </button>
          </div>
        ) : overview ? (
          <>
            <section aria-label="Mastery summary" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-[14px] border border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] px-4 py-3.5 text-[var(--fin-cash-ink)]">
                <p className="font-mono text-[11px] uppercase tracking-[0.08em]">Solid (certified)</p>
                <p className="mt-1 font-display text-[28px] font-semibold">
                  {overview.summary.solid_count}
                  <span className="ml-1 font-mono text-[12px] font-normal opacity-80">
                    / {overview.summary.total_concepts}
                  </span>
                </p>
                <p className="mt-0.5 text-[12px] opacity-90">Proven on isolated assessments</p>
              </div>

              <div className="rounded-[14px] border border-[var(--fin-equity-border)] bg-[var(--fin-equity-bg)] px-4 py-3.5 text-[var(--fin-equity-ink)]">
                <p className="font-mono text-[11px] uppercase tracking-[0.08em]">
                  Working (in lessons)
                </p>
                <p className="mt-1 font-display text-[28px] font-semibold">
                  {overview.summary.working_count}
                </p>
                <p className="mt-0.5 text-[12px] opacity-90">Demonstrated in beats & widgets</p>
              </div>

              <div className="rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] px-4 py-3.5">
                <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                  Frontier ready
                </p>
                <p className="mt-1 font-display text-[28px] font-semibold text-[var(--ink)]">
                  {overview.summary.frontier_count}
                </p>
                <p className="mt-0.5 text-[12px] text-[var(--ink-2)]">
                  All prerequisites met — ready to learn
                </p>
              </div>

              <div className="rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] px-4 py-3.5">
                <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                  Due for refresh
                </p>
                <p className="mt-1 font-display text-[28px] font-semibold text-[var(--ink)]">
                  {overview.summary.due_for_refresh_count}
                </p>
                <p className="mt-0.5 text-[12px] text-[var(--ink-2)]">
                  Resurfaced calmly in upcoming lessons & tests
                </p>
              </div>
            </section>

            {overview.due_for_refresh.length > 0 ? (
              <section
                aria-labelledby="due-refresh-heading"
                className="space-y-3 rounded-[16px] border border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)] p-5 text-[var(--fin-debt-ink)]"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 id="due-refresh-heading" className="font-display text-[17px] font-semibold">
                    Ready for a gentle refresh
                  </h2>
                  <span className="font-mono text-[11.5px] opacity-85">
                    Memory fades without practice — pick any one when convenient
                  </span>
                </div>
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {overview.due_for_refresh.map((item) => (
                    <div
                      key={item.concept_id}
                      className="flex flex-col justify-between gap-3 rounded-[12px] border border-current/20 bg-[var(--paper)]/90 p-3.5 text-[var(--ink)]"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--muted)]">
                            Track {item.track_number} · {item.level}
                          </span>
                          <span className="font-mono text-[11px] text-[var(--ink-2)]">
                            {Math.round(item.effective_confidence * 100)}% recall
                          </span>
                        </div>
                        <p className="text-[14px] font-semibold text-[var(--ink)]">{item.name}</p>
                        <p className="font-mono text-[11px] text-[var(--muted)]">
                          {item.days_since_seen !== null
                            ? `Last seen ${item.days_since_seen.toFixed(1)}d ago`
                            : "Scheduled refresh"}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedConceptId(item.concept_id)}
                          className="rounded-full border border-[var(--rule)] px-3 py-1 font-mono text-[11px] text-[var(--ink-2)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
                        >
                          Inspect evidence
                        </button>
                        {item.introduced_in_session_id ? (
                          <Link
                            href={`/learn/${encodeURIComponent(item.introduced_in_session_id)}`}
                            className="rounded-full bg-[var(--ink)] px-3 py-1 text-[11.5px] font-medium text-[var(--paper)] hover:opacity-90"
                          >
                            Revisit lesson →
                          </Link>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            <section aria-label="Interactive Concept Map">
              <WidgetRenderer
                mount={overview.concept_map_mount}
                onLocalEvent={handleMapEvent}
              />
            </section>

            <section
              aria-labelledby="evidence-ledger-heading"
              className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]"
            >
              <div className="space-y-4 rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--rule)] pb-3">
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-[0.09em] text-[var(--muted)]">
                      Auditable mastery ledger
                    </p>
                    <h2
                      id="evidence-ledger-heading"
                      className="mt-0.5 font-display text-[20px] font-semibold"
                    >
                      {detail
                        ? `Why Diversified thinks you know ${detail.status.name}`
                        : "Select a concept to inspect its evidence"}
                    </h2>
                  </div>
                  {detail ? (
                    <span className="rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--ink)]">
                      {detail.status.level} · {Math.round(detail.status.effective_confidence * 100)}%
                      effective
                    </span>
                  ) : null}
                </div>

                {detailLoading ? (
                  <p className="text-[13.5px] text-[var(--ink-2)]">Loading evidence trail…</p>
                ) : detailError ? (
                  <p
                    role="alert"
                    className="rounded-[10px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-3.5 py-2 font-mono text-[12px] text-[var(--fin-risk-ink)]"
                  >
                    {detailError}
                  </p>
                ) : detail ? (
                  <div className="space-y-4">
                    <p className="text-[13.5px] leading-[1.6] text-[var(--ink-2)]">
                      {detail.status.plain_definition}
                    </p>

                    <dl className="grid gap-2.5 sm:grid-cols-3">
                      <div className="rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] px-3 py-2">
                        <dt className="font-mono text-[10.5px] uppercase text-[var(--muted)]">
                          Stored vs effective
                        </dt>
                        <dd className="mt-0.5 font-mono text-[12.5px] text-[var(--ink)]">
                          {Math.round(detail.status.stored_confidence * 100)}% →{" "}
                          {Math.round(detail.status.effective_confidence * 100)}%
                        </dd>
                      </div>
                      <div className="rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] px-3 py-2">
                        <dt className="font-mono text-[10.5px] uppercase text-[var(--muted)]">
                          Decay schedule
                        </dt>
                        <dd className="mt-0.5 font-mono text-[12.5px] text-[var(--ink)]">
                          {detail.status.decay_status}
                          {detail.status.days_until_due !== null
                            ? detail.status.days_until_due >= 0
                              ? ` (${detail.status.days_until_due.toFixed(1)}d left)`
                              : ` (${Math.abs(detail.status.days_until_due).toFixed(1)}d overdue)`
                            : ""}
                        </dd>
                      </div>
                      <div className="rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] px-3 py-2">
                        <dt className="font-mono text-[10.5px] uppercase text-[var(--muted)]">
                          Last seen
                        </dt>
                        <dd className="mt-0.5 font-mono text-[12.5px] text-[var(--ink)]">
                          {formatShortDate(detail.status.last_seen)}
                        </dd>
                      </div>
                    </dl>

                    {detail.prerequisites.length > 0 || detail.dependents.length > 0 ? (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <p className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--muted)]">
                            Built on ({detail.prerequisites.length})
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {detail.prerequisites.length === 0 ? (
                              <span className="text-[12px] text-[var(--muted)]">Foundational root</span>
                            ) : (
                              detail.prerequisites.map((edge) => (
                                <button
                                  key={edge.concept_id}
                                  type="button"
                                  onClick={() => setSelectedConceptId(edge.concept_id)}
                                  className="rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--blue)] hover:border-[var(--blue)]"
                                >
                                  {edge.name} ({edge.level})
                                  {edge.cross_track ? " · weave" : ""}
                                </button>
                              ))
                            )}
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <p className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--muted)]">
                            Unlocks ({detail.dependents.length})
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {detail.dependents.length === 0 ? (
                              <span className="text-[12px] text-[var(--muted)]">Terminal concept</span>
                            ) : (
                              detail.dependents.map((edge) => (
                                <button
                                  key={edge.concept_id}
                                  type="button"
                                  onClick={() => setSelectedConceptId(edge.concept_id)}
                                  className="rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--blue)] hover:border-[var(--blue)]"
                                >
                                  {edge.name} ({edge.level})
                                  {edge.cross_track ? " · weave" : ""}
                                </button>
                              ))
                            )}
                          </div>
                        </div>
                      </div>
                    ) : null}

                    {detail.evidence.length === 0 ? (
                      <div className="rounded-[12px] border border-dashed border-[var(--rule)] bg-[var(--paper)] p-4 text-[13px] text-[var(--ink-2)]">
                        No recorded evidence for {detail.status.name} yet. Complete a beat check,
                        manipulate a widget, or pass an isolated assessment item to build an
                        auditable trail.
                      </div>
                    ) : (
                      <ol className="space-y-2">
                        {detail.evidence.map((ev) => (
                          <li
                            key={ev.evidence_id}
                            className="rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-3.5 space-y-1"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono text-[11px] font-semibold text-[var(--ink)]">
                                {EVIDENCE_KIND_LABELS[ev.kind] ?? ev.kind} · {ev.from_level} →{" "}
                                {ev.to_level}
                              </span>
                              <span className="font-mono text-[10.5px] text-[var(--muted)]">
                                {formatShortDate(ev.recorded_at)}
                              </span>
                            </div>
                            <p className="text-[13px] leading-[1.5] text-[var(--ink-2)]">
                              {ev.summary}
                            </p>
                            <div className="flex flex-wrap gap-2 font-mono text-[10.5px] text-[var(--muted)]">
                              <span>source: {ev.source_id}</span>
                              {ev.attempt_id ? <span>attempt: {ev.attempt_id}</span> : null}
                              {ev.item_id ? <span>item: {ev.item_id}</span> : null}
                              {ev.widget_event_id ? <span>widget: {ev.widget_event_id}</span> : null}
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                ) : null}
              </div>

              <div className="space-y-4 rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] p-5">
                <div className="border-b border-[var(--rule)] pb-3">
                  <p className="font-mono text-[11px] uppercase tracking-[0.09em] text-[var(--muted)]">
                    Recent evidence feed
                  </p>
                  <h2 className="mt-0.5 font-display text-[18px] font-semibold">
                    Latest mastery events
                  </h2>
                </div>
                {overview.recent_evidence.length === 0 ? (
                  <p className="text-[13px] leading-[1.55] text-[var(--ink-2)]">
                    Start your first lesson beat or assessment to record auditable mastery
                    evidence here.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {overview.recent_evidence.map((ev) => (
                      <li
                        key={ev.evidence_id}
                        className="rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedConceptId(ev.concept_id)}
                            className="font-mono text-[11.5px] font-medium text-[var(--blue)] hover:underline"
                          >
                            {ev.concept_id}
                          </button>
                          <span className="font-mono text-[10.5px] text-[var(--muted)]">
                            {ev.from_level} → {ev.to_level}
                          </span>
                        </div>
                        <p className="text-[12.5px] text-[var(--ink-2)]">{ev.summary}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}
