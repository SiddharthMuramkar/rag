"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import type { CurriculumOverviewResponse, SessionOverview } from "@/generated/api";

function formatConceptLabel(conceptId: string, nameMap: Map<string, string>): string {
  return nameMap.get(conceptId) ?? conceptId.replace(/^concept\./, "").replaceAll("_", " ");
}

function findResumeInfo(data: CurriculumOverviewResponse | null): {
  session: SessionOverview;
  trackTitle: string;
  trackId: string;
} | null {
  if (!data) return null;
  if (data.resume_session_id) {
    for (const trackOv of data.tracks) {
      for (const mod of trackOv.modules) {
        for (const sess of mod.sessions) {
          if (sess.session.session_id === data.resume_session_id) {
            return {
              session: sess,
              trackTitle: trackOv.track.title,
              trackId: trackOv.track.track_id,
            };
          }
        }
      }
    }
  }
  for (const trackOv of data.tracks) {
    for (const mod of trackOv.modules) {
      for (const sess of mod.sessions) {
        if (sess.started && !sess.completed) {
          return {
            session: sess,
            trackTitle: trackOv.track.title,
            trackId: trackOv.track.track_id,
          };
        }
      }
    }
  }
  return null;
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
  const [savingUnlockAll, setSavingUnlockAll] = useState(false);
  const [toggledTracks, setToggledTracks] = useState<Record<string, boolean>>({});

  const fetchOverview = useCallback(async (): Promise<CurriculumOverviewResponse> => {
    const res = await fetch("/api/bff/api/curriculum", { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`Failed to load curriculum (HTTP ${res.status}).`);
    }
    return (await res.json()) as CurriculumOverviewResponse;
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const json = await fetchOverview();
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
  }, [fetchOverview]);

  const handleToggleUnlockAll = useCallback(async () => {
    if (!data || savingUnlockAll) return;
    const nextValue = !data.unlock_all;
    setSavingUnlockAll(true);
    setError(null);
    try {
      const prefRes = await fetch("/api/bff/api/curriculum/preferences", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ unlock_all: nextValue }),
      });
      if (!prefRes.ok) {
        throw new Error(`Could not save preference (HTTP ${prefRes.status}).`);
      }
      const refreshed = await fetchOverview();
      setData(refreshed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update unlock-all preference.");
    } finally {
      setSavingUnlockAll(false);
    }
  }, [data, savingUnlockAll, fetchOverview]);

  const conceptNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of data?.concepts ?? []) {
      map.set(c.concept_id, c.name);
    }
    return map;
  }, [data]);

  const resumeInfo = findResumeInfo(data);

  const totals = useMemo(() => {
    if (!data) return { completed: 0, total: 0 };
    return data.tracks.reduce(
      (acc, t) => ({
        completed: acc.completed + t.completed_count,
        total: acc.total + t.total_count,
      }),
      { completed: 0, total: 0 },
    );
  }, [data]);

  const defaultExpandedTrackId = resumeInfo?.trackId ?? data?.tracks[0]?.track.track_id ?? null;

  if (loading) {
    return (
      <div className="rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] p-6 text-[14px] text-[var(--ink-2)]">
        Loading Damodaran classes and progression state…
      </div>
    );
  }

  if (error && !data) {
    return (
      <div
        role="alert"
        className="rounded-[16px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] p-5 text-[14px] text-[var(--fin-risk-ink)]"
      >
        <p className="font-semibold">Curriculum unavailable</p>
        <p className="mt-1 font-mono text-[12.5px]">{error}</p>
      </div>
    );
  }

  if (!data) {
    return null;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] px-5 py-3.5">
        <div className="space-y-0.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--muted)]">
            Overall progress
          </p>
          <p className="text-[14px] font-medium text-[var(--ink)]">
            {totals.completed} of {totals.total} sessions completed across {data.tracks.length} classes
          </p>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-3.5 py-2 text-[13px] font-medium text-[var(--ink)] transition hover:border-[var(--blue)]">
          <input
            type="checkbox"
            role="switch"
            aria-label="Unlock all / Jump ahead"
            checked={data.unlock_all}
            disabled={savingUnlockAll}
            onChange={() => void handleToggleUnlockAll()}
            className="h-4 w-4 accent-[var(--blue)]"
          />
          <span>{savingUnlockAll ? "Updating…" : "Unlock all / Jump ahead"}</span>
        </label>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-4 py-2.5 font-mono text-[12px] text-[var(--fin-risk-ink)]"
        >
          {error}
        </p>
      ) : null}

      {resumeInfo ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[16px] border border-[var(--blue)]/35 bg-[var(--blue)]/8 px-5 py-4">
          <div className="space-y-0.5">
            <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--blue)]">
              Continue where you left off · {resumeInfo.trackTitle}
            </p>
            <p className="font-display text-[17px] font-semibold text-[var(--ink)]">
              {resumeInfo.session.session.title}
            </p>
            <p className="text-[13px] text-[var(--ink-2)]">
              {resumeInfo.session.started
                ? `${resumeInfo.session.completed_beat_count} of ${resumeInfo.session.beat_count} beats completed — exact beat and widget state saved.`
                : resumeInfo.session.session.has_test
                  ? "Next unlocked lesson in sequence · includes post-class test."
                  : "Next unlocked lesson in sequence · exercise-only session."}
            </p>
          </div>
          <Link
            href={`/learn/${encodeURIComponent(resumeInfo.session.session.session_id)}`}
            className="rounded-full bg-[var(--ink)] px-4 py-2 text-[13px] font-medium text-[var(--paper)] transition hover:opacity-90"
          >
            {resumeInfo.session.started ? "Resume in one click" : "Start next lesson"}
          </Link>
        </div>
      ) : null}

      <ol className="space-y-4">
        {data.tracks.map(({ track, modules, completed_count, total_count, unlocked }) => {
          const isExpanded = toggledTracks[track.track_id] ?? track.track_id === defaultExpandedTrackId;
          const isComplete = total_count > 0 && completed_count >= total_count;
          return (
            <li
              key={track.track_id}
              className="rounded-[16px] border border-[var(--rule)] bg-[var(--pane)]"
            >
              <button
                type="button"
                aria-expanded={isExpanded}
                onClick={() =>
                  setToggledTracks((prev) => ({
                    ...prev,
                    [track.track_id]: !(prev[track.track_id] ?? track.track_id === defaultExpandedTrackId),
                  }))
                }
                className="flex w-full items-start justify-between gap-4 p-5 text-left"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--muted)]">
                      Class {track.number}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${
                        isComplete
                          ? "border-[var(--fin-gain-border)] bg-[var(--fin-gain-bg)] text-[var(--fin-gain-ink)]"
                          : unlocked
                            ? "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-2)]"
                            : "border-[var(--rule)] text-[var(--muted)]"
                      }`}
                    >
                      {completed_count} / {total_count} completed
                    </span>
                    {!unlocked ? (
                      <span className="rounded-full border border-[var(--rule)] px-2.5 py-0.5 font-mono text-[10.5px] uppercase text-[var(--muted)]">
                        Locked
                      </span>
                    ) : null}
                  </div>
                  <h3 className="font-display text-[19px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
                    {track.title}
                  </h3>
                  <p className="text-[13.5px] leading-[1.55] text-[var(--ink-2)]">
                    {track.purpose}
                  </p>
                </div>
                <span className="mt-1 shrink-0 font-mono text-[12px] text-[var(--muted)]">
                  {isExpanded ? "Hide ▲" : "Show ▼"}
                </span>
              </button>

              {isExpanded ? (
                <div className="space-y-4 border-t border-[var(--rule)] px-5 pb-5 pt-4">
                  {modules.length === 0 ? (
                    <p className="rounded-[12px] border border-dashed border-[var(--rule)] px-3.5 py-2.5 font-mono text-[12px] text-[var(--muted)]">
                      No sessions authored for this class yet.
                    </p>
                  ) : (
                    modules.map(({ module, sessions }) => (
                      <div key={module.module_id} className="space-y-2.5">
                        <p className="font-mono text-[11.5px] font-medium uppercase tracking-[0.06em] text-[var(--ink-2)]">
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
                                    <div className="flex flex-wrap items-center gap-2">
                                      <p className="text-[14.5px] font-semibold text-[var(--ink)]">
                                        {item.session.title}
                                      </p>
                                      <span className="rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--muted)]">
                                        {item.session.has_test ? "Test" : "Exercises"}
                                      </span>
                                    </div>
                                    <p className="text-[12.5px] leading-[1.45] text-[var(--ink-2)]">
                                      {item.session.summary}
                                    </p>
                                    <p className="font-mono text-[11.5px] text-[var(--muted)]">
                                      {item.completed_beat_count}/{item.beat_count} beats
                                    </p>
                                  </div>

                                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                                    {item.completed ? (
                                      <span className="rounded-full border border-[var(--fin-gain-border)] bg-[var(--fin-gain-bg)] px-2.5 py-1 font-mono text-[11px] text-[var(--fin-gain-ink)]">
                                        {item.assessment_passed === true ? "Certified · passed" : "Completed"}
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
                                        {item.completed
                                          ? "Review"
                                          : item.started
                                            ? "Resume"
                                            : "Start session"}
                                      </Link>
                                    ) : (
                                      <span className="rounded-full border border-[var(--rule)] px-3 py-1 font-mono text-[11px] text-[var(--muted)]">
                                        Locked
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {!item.unlocked && (item.locked_reason || item.missing_prerequisites.length > 0) ? (
                                  <p className="mt-2 border-t border-[var(--rule)] pt-2 font-mono text-[11px] leading-[1.45] text-[var(--muted)]">
                                    {item.locked_reason ??
                                      `Build working mastery in: ${item.missing_prerequisites
                                        .slice(0, 4)
                                        .map((cid) => formatConceptLabel(cid, conceptNameMap))
                                        .join(", ")}`}
                                  </p>
                                ) : null}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ))
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
