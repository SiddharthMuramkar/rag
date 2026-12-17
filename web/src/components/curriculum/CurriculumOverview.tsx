"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import type { CurriculumOverviewResponse, SessionOverview } from "@/generated/api";

function formatConceptLabel(conceptId: string, nameMap: Map<string, string>): string {
  return nameMap.get(conceptId) ?? conceptId.replace(/^concept\./, "").replaceAll("_", " ");
}

export function CurriculumOverview() {
  const { enabled, loading, user } = useDiversifiedAuth();
  if (enabled && loading) {
    return <p role="status">Loading curriculum…</p>;
  }
  if (enabled && !user) {
    return (
      <p className="text-[14px] text-[var(--ink-2)]">
        <Link href="/login" className="font-medium text-[var(--blue)] underline">
          Sign in
        </Link>{" "}
        to see the full curriculum and resume your lessons.
      </p>
    );
  }
  return <LearnerCurriculum key={user?.id ?? "offline"} />;
}

function LearnerCurriculum() {
  const [data, setData] = useState<CurriculumOverviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/bff/api/curriculum", { cache: "no-store" });
        if (!res.ok) {
          throw new Error(`Failed to load curriculum (HTTP ${res.status}).`);
        }
        const json = (await res.json()) as CurriculumOverviewResponse;
        if (!cancelled) {
          setData(json);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not reach curriculum service.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const conceptNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of data?.concepts ?? []) {
      map.set(c.concept_id, c.name);
    }
    return map;
  }, [data]);

  const resumeCandidate: SessionOverview | null = useMemo(() => {
    if (!data) return null;
    for (const track of data.tracks) {
      for (const mod of track.modules) {
        for (const sess of mod.sessions) {
          if (sess.started && sess.completed_beat_count < sess.beat_count) {
            return sess;
          }
        }
      }
    }
    return null;
  }, [data]);

  if (loading) {
    return (
      <div className="rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] p-6 text-[14px] text-[var(--ink-2)]">
        Loading curriculum tracks and prerequisite unlock states…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div
        role="alert"
        className="rounded-[16px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] p-5 text-[14px] text-[var(--fin-risk-ink)]"
      >
        <p className="font-semibold">Curriculum unavailable</p>
        <p className="mt-1 font-mono text-[12.5px]">{error ?? "Empty response from /api/curriculum."}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {resumeCandidate ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[16px] border border-[var(--blue)]/35 bg-[var(--blue)]/8 px-5 py-4">
          <div className="space-y-0.5">
            <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--blue)]">
              Where you left off
            </p>
            <p className="font-display text-[17px] font-semibold text-[var(--ink)]">
              {resumeCandidate.session.title}
            </p>
            <p className="text-[13px] text-[var(--ink-2)]">
              {resumeCandidate.completed_beat_count} of {resumeCandidate.beat_count} beats completed —
              exact beat and widget state saved.
            </p>
          </div>
          <Link
            href={`/learn/${encodeURIComponent(resumeCandidate.session.session_id)}`}
            className="rounded-full bg-[var(--ink)] px-4 py-2 text-[13px] font-medium text-[var(--paper)] transition hover:opacity-90"
          >
            Resume in one click
          </Link>
        </div>
      ) : null}

      <ol className="grid gap-4 lg:grid-cols-2">
        {data.tracks.map(({ track, modules }) => (
          <li
            key={track.track_id}
            className="flex flex-col gap-4 rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] p-5"
          >
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--muted)]">
                Track {track.number}
              </p>
              <h3 className="mt-1 font-display text-[19px] font-semibold tracking-[-0.015em]">
                {track.title}
              </h3>
              <p className="mt-1.5 text-[13.5px] leading-[1.55] text-[var(--ink-2)]">
                {track.purpose}
              </p>
            </div>

            {modules.length === 0 ? (
              <p className="rounded-[12px] border border-dashed border-[var(--rule)] px-3.5 py-2.5 font-mono text-[12px] text-[var(--muted)]">
                Sessions unlock in a later build phase — concept prerequisites wired in DAG.
              </p>
            ) : (
              <div className="space-y-3">
                {modules.map(({ module, sessions }) => (
                  <div key={module.module_id} className="space-y-2.5">
                    <p className="font-mono text-[11.5px] font-medium text-[var(--ink-2)]">
                      {module.title}
                    </p>
                    <ul className="space-y-2.5">
                      {sessions.map((item) => {
                        const href = `/learn/${encodeURIComponent(item.session.session_id)}`;
                        return (
                          <li
                            key={item.session.session_id}
                            className="rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-3.5"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="min-w-0 flex-1 space-y-1">
                                <p className="text-[14.5px] font-semibold text-[var(--ink)]">
                                  {item.session.title}
                                </p>
                                <p className="text-[12.5px] leading-[1.45] text-[var(--ink-2)]">
                                  {item.session.summary}
                                </p>
                                <p className="font-mono text-[11.5px] text-[var(--muted)]">
                                  {item.completed_beat_count}/{item.beat_count} beats
                                  {item.session.callbacks.length > 0
                                    ? ` · connects back to ${item.session.callbacks.length} earlier concept${item.session.callbacks.length === 1 ? "" : "s"}`
                                    : ""}
                                </p>
                              </div>

                              <div className="flex shrink-0 flex-wrap items-center gap-2">
                                {item.assessment_passed === true ? (
                                  <span className="rounded-full border border-[var(--fin-gain-border)] bg-[var(--fin-gain-bg)] px-2.5 py-1 font-mono text-[11px] text-[var(--fin-gain-ink)]">
                                    Certified · solid
                                  </span>
                                ) : null}
                                {item.in_progress_assessment_id ? (
                                  <Link
                                    href={`/test/${encodeURIComponent(item.in_progress_assessment_id)}`}
                                    className="rounded-full border border-[var(--blue)] px-3 py-1.5 text-[12px] font-medium text-[var(--blue)] transition hover:bg-[var(--blue)]/10"
                                  >
                                    Resume test
                                  </Link>
                                ) : null}
                                {item.unlocked ? (
                                  <Link
                                    href={href}
                                    className="rounded-full border border-[var(--ink)] bg-[var(--ink)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--paper)] transition hover:opacity-90"
                                  >
                                    {item.started ? "Resume" : "Start session"}
                                  </Link>
                                ) : (
                                  <span className="rounded-full border border-[var(--rule)] px-3 py-1 font-mono text-[11px] text-[var(--muted)]">
                                    Needs prerequisites
                                  </span>
                                )}
                              </div>
                            </div>

                            {!item.unlocked && item.missing_prerequisites.length > 0 ? (
                              <p className="mt-2 border-t border-[var(--rule)] pt-2 font-mono text-[11px] leading-[1.45] text-[var(--muted)]">
                                Build working mastery in:{" "}
                                {item.missing_prerequisites
                                  .slice(0, 4)
                                  .map((cid) => formatConceptLabel(cid, conceptNameMap))
                                  .join(", ")}
                                {item.missing_prerequisites.length > 4
                                  ? ` +${item.missing_prerequisites.length - 4} more`
                                  : ""}
                              </p>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
