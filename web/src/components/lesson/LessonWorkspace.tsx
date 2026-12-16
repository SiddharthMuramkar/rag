"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AuthNavControl } from "@/components/auth/AuthNavControl";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { BeatRail } from "@/components/lesson/BeatRail";
import { ConceptDrawer } from "@/components/lesson/ConceptDrawer";
import { TutorTurnCard } from "@/components/lesson/TutorTurnCard";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import type { AssessmentAttemptView, LessonState, LessonTurnRequest } from "@/generated/api";
import type { WidgetEvent } from "@/generated/domain";

export interface LessonWorkspaceProps {
  sessionId: string;
  initialBeatId?: string | null;
}

interface LockedDetail {
  error?: string;
  missing_prerequisites?: string[];
  message?: string;
}

export function LessonWorkspace({ sessionId, initialBeatId = null }: LessonWorkspaceProps) {
  const router = useRouter();
  const [state, setState] = useState<LessonState | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [startingAssessment, setStartingAssessment] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lockedMissing, setLockedMissing] = useState<string[] | null>(null);
  const [messageInput, setMessageInput] = useState("");
  const [drawerConceptId, setDrawerConceptId] = useState<string | null>(null);
  const jumpedInitialRef = useRef<string | null>(null);

  const requestKey = `${sessionId}:${reloadTick}`;
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let cancelled = false;
    async function startLesson() {
      try {
        const res = await fetch(`/api/bff/api/lesson/${encodeURIComponent(sessionId)}/start`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{}",
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as {
            detail?: (LockedDetail & { message?: string; call_id?: string }) | string;
          };
          if (res.status === 403 && typeof body.detail === "object" && body.detail?.missing_prerequisites) {
            if (!cancelled) {
              setState(null);
              setError(null);
              setLockedMissing(body.detail.missing_prerequisites);
              setLoadedKey(requestKey);
            }
            return;
          }
          const detailStr =
            typeof body.detail === "string"
              ? body.detail
              : body.detail?.message
                ? `${body.detail.message}${body.detail.call_id ? ` (call_id: ${body.detail.call_id})` : ""}`
                : `HTTP ${res.status}`;
          throw new Error(`Could not open session: ${detailStr}`);
        }
        let next = (await res.json()) as LessonState;
        const jumpKey = initialBeatId ? `${sessionId}:${initialBeatId}` : null;
        if (
          !cancelled &&
          initialBeatId &&
          jumpKey &&
          jumpedInitialRef.current !== jumpKey &&
          next.progress.current_beat_id !== initialBeatId &&
          next.lesson.beats.some((beat) => beat.beat_id === initialBeatId)
        ) {
          jumpedInitialRef.current = jumpKey;
          const jumpRes = await fetch(
            `/api/bff/api/lesson/${encodeURIComponent(sessionId)}/turn`,
            {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ action: "jump_beat", beat_id: initialBeatId }),
            },
          );
          if (jumpRes.ok) {
            next = (await jumpRes.json()) as LessonState;
          }
        }
        if (!cancelled) {
          setState(next);
          setLockedMissing(null);
          setError(null);
          setLoadedKey(requestKey);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to start lesson.");
          setLoadedKey(requestKey);
        }
      }
    }
    void startLesson();
    return () => {
      cancelled = true;
    };
  }, [sessionId, requestKey, initialBeatId]);

  const handleStartAssessment = useCallback(async () => {
    setStartingAssessment(true);
    setError(null);
    try {
      const res = await fetch("/api/bff/api/assessment/create", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, resume_existing: true }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { detail?: string };
        throw new Error(
          typeof body.detail === "string"
            ? body.detail
            : `Could not start assessment (HTTP ${res.status}).`,
        );
      }
      const created = (await res.json()) as AssessmentAttemptView;
      router.push(`/test/${encodeURIComponent(created.assessment_id)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open session assessment.");
      setStartingAssessment(false);
    }
  }, [router, sessionId]);

  const sendTurn = useCallback(
    async (payload: LessonTurnRequest) => {
      setSubmitting(true);
      setError(null);
      try {
        const res = await fetch(`/api/bff/api/lesson/${encodeURIComponent(sessionId)}/turn`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { detail?: LockedDetail | string };
          const msg =
            typeof body.detail === "string"
              ? body.detail
              : body.detail?.message ?? `Turn failed (HTTP ${res.status}).`;
          throw new Error(msg);
        }
        const next = (await res.json()) as LessonState;
        setState(next);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to submit tutor turn.");
      } finally {
        setSubmitting(false);
      }
    },
    [sessionId],
  );

  const handleWidgetEventRecorded = useCallback((event: WidgetEvent) => {
    setState((prev) => {
      if (!prev) return prev;
      const prevWidget = prev.progress.widget_states[event.widget] ?? {};
      return {
        ...prev,
        progress: {
          ...prev.progress,
          widget_states: {
            ...prev.progress.widget_states,
            [event.widget]: {
              ...prevWidget,
              [event.control]: event.new_value,
              _last_snapshot: event.output_snapshot,
            },
          },
        },
      };
    });
  }, []);

  const latestTurn = state && state.turns.length > 0 ? state.turns[state.turns.length - 1] : null;
  const currentBeatIdx = state
    ? state.lesson.beats.findIndex((b) => b.beat_id === state.progress.current_beat_id)
    : -1;
  const hasNextBeat = state !== null && currentBeatIdx >= 0 && currentBeatIdx < state.lesson.beats.length - 1;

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
            <Link href="/map" className="text-[13px] text-[var(--ink-2)] hover:text-[var(--ink)]">
              Concept Map
            </Link>
          </div>
          <div className="flex items-center gap-2">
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
        className="mx-auto w-full max-w-[1160px] flex-1 px-5 py-8 outline-none"
      >
        {loading ? (
          <div className="rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] p-6 text-[14px] text-[var(--ink-2)]">
            Restoring your lesson beat and widget state…
          </div>
        ) : lockedMissing ? (
          <div
            role="alert"
            className="max-w-[640px] space-y-4 rounded-[18px] border border-[var(--rule)] bg-[var(--pane)] p-6"
          >
            <p className="font-mono text-[11.5px] uppercase tracking-[0.09em] text-[var(--muted)]">
              Prerequisites needed first
            </p>
            <h1 className="font-display text-[24px] font-semibold">
              This session builds on earlier concepts you haven&apos;t practiced yet.
            </h1>
            <p className="text-[14px] leading-[1.6] text-[var(--ink-2)]">
              Reach working mastery in these concepts first, then this session unlocks automatically:
            </p>
            <ul className="flex flex-wrap gap-2">
              {lockedMissing.map((cid) => (
                <li
                  key={cid}
                  className="rounded-full border border-[var(--rule)] bg-[var(--paper)] px-3 py-1 font-mono text-[12px]"
                >
                  {cid}
                </li>
              ))}
            </ul>
            <Link
              href="/"
              className="inline-block rounded-full bg-[var(--ink)] px-4 py-2 text-[13px] font-medium text-[var(--paper)]"
            >
              Back to curriculum
            </Link>
          </div>
        ) : error && !state ? (
          <div
            role="alert"
            className="max-w-[640px] space-y-3 rounded-[16px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] p-5 text-[var(--fin-risk-ink)]"
          >
            <p className="font-semibold">Lesson failed to load</p>
            <p className="font-mono text-[12.5px]">{error}</p>
            <button
              type="button"
              onClick={() => setReloadTick((n) => n + 1)}
              className="rounded-full border border-current px-3.5 py-1.5 text-[12.5px] font-medium"
            >
              Retry
            </button>
          </div>
        ) : state ? (
          <div className="grid gap-6 lg:grid-cols-[270px_minmax(0,1fr)]">
            <div className="space-y-4">
              <BeatRail
                beats={state.lesson.beats}
                currentBeatId={state.progress.current_beat_id}
                completedBeatIds={state.progress.completed_beat_ids}
                activeRemediation={state.active_remediation}
                disabled={submitting}
                onSelectBeat={(beatId) => void sendTurn({ action: "jump_beat", beat_id: beatId })}
                onOpenConcept={(cid) => setDrawerConceptId(cid)}
              />

              <div className="rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] p-4 space-y-3">
                <p className="font-mono text-[11px] uppercase tracking-[0.09em] text-[var(--muted)]">
                  Assessment readiness
                </p>
                <p className="text-[13px] leading-[1.5] text-[var(--ink-2)]">
                  {state.readiness_message}
                </p>
                {state.ready_for_assessment ? (
                  <p className="rounded-[10px] border border-[var(--fin-gain-border)] bg-[var(--fin-gain-bg)] px-3 py-2 font-mono text-[11.5px] text-[var(--fin-gain-ink)]">
                    You&apos;ve got this — ready for the isolated test surface.
                  </p>
                ) : null}
                <button
                  type="button"
                  disabled={startingAssessment || submitting}
                  onClick={() => void handleStartAssessment()}
                  className={`w-full rounded-full px-3.5 py-2 text-[12.5px] font-medium transition disabled:opacity-50 ${
                    state.ready_for_assessment
                      ? "bg-[var(--ink)] text-[var(--paper)] hover:opacity-90"
                      : "border border-[var(--rule)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--blue)]"
                  }`}
                >
                  {startingAssessment
                    ? "Freezing assessment…"
                    : state.ready_for_assessment
                      ? "Take session assessment →"
                      : "Try assessment now"}
                </button>
              </div>
            </div>

            <div className="space-y-5">
              <header className="space-y-2 border-b border-[var(--rule)] pb-4">
                <p className="font-mono text-[11.5px] uppercase tracking-[0.1em] text-[var(--muted)]">
                  {state.session.track_id} · {state.session.session_id}
                </p>
                <h1 className="font-display text-[28px] font-semibold tracking-[-0.025em]">
                  {state.session.title}
                </h1>
                <p className="text-[14.5px] text-[var(--ink-2)]">{state.session.summary}</p>
                {state.callbacks.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="font-mono text-[11px] text-[var(--muted)]">Callbacks:</span>
                    {state.callbacks.map((cb) => (
                      <button
                        key={cb.concept_id}
                        type="button"
                        onClick={() => setDrawerConceptId(cb.concept_id)}
                        className="rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--blue)] hover:border-[var(--blue)]"
                      >
                        {cb.name}
                      </button>
                    ))}
                  </div>
                ) : null}
                {state.resurfaced_callbacks.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="font-mono text-[11px] text-[var(--muted)]">
                      Refresh from earlier:
                    </span>
                    {state.resurfaced_callbacks.map((cb) => (
                      <button
                        key={cb.concept_id}
                        type="button"
                        onClick={() => setDrawerConceptId(cb.concept_id)}
                        className="rounded-full border border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--fin-debt-ink)] hover:opacity-85"
                      >
                        {cb.name}
                      </button>
                    ))}
                  </div>
                ) : null}
              </header>

              {error ? (
                <p
                  role="alert"
                  className="rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-4 py-2.5 font-mono text-[12px] text-[var(--fin-risk-ink)]"
                >
                  {error}
                </p>
              ) : null}

              <div className="space-y-4">
                {state.turns.map((entry, idx) => (
                  <TutorTurnCard
                    key={entry.turn_id}
                    entry={entry}
                    isLatest={idx === state.turns.length - 1}
                    submitting={submitting}
                    widgetStates={state.progress.widget_states}
                    onOpenConcept={(cid) => setDrawerConceptId(cid)}
                    onAnswerCheck={(answer, choice) =>
                      void sendTurn({
                        action: "answer_check",
                        message: answer,
                        selected_choice: choice ?? null,
                      })
                    }
                    onConfused={() =>
                      void sendTurn({ action: "confused", message: "I don't get this — break it down." })
                    }
                    onWidgetEventRecorded={handleWidgetEventRecorded}
                  />
                ))}
              </div>

              <div className="sticky bottom-3 rounded-[16px] border border-[var(--rule)] bg-[var(--paper)]/95 p-3.5 shadow-lg backdrop-blur">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() =>
                      void sendTurn({ action: "confused", message: "I don't get this — walk me back." })
                    }
                    className="rounded-full border border-[var(--rule)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--ink)] hover:border-[var(--blue)] disabled:opacity-50"
                  >
                    I don&apos;t get this
                  </button>

                  {latestTurn?.tutor_turn.advance && hasNextBeat && !state.active_remediation ? (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void sendTurn({ action: "continue" })}
                      className="rounded-full bg-[var(--ink)] px-4 py-1.5 text-[12.5px] font-medium text-[var(--paper)] hover:opacity-90 disabled:opacity-50"
                    >
                      Next beat →
                    </button>
                  ) : null}
                </div>

                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!messageInput.trim() || submitting) return;
                    const msg = messageInput.trim();
                    setMessageInput("");
                    void sendTurn({ action: "message", message: msg });
                  }}
                >
                  <input
                    type="text"
                    aria-label="Ask a question or answer the check"
                    value={messageInput}
                    disabled={submitting}
                    onChange={(e) => setMessageInput(e.target.value)}
                    placeholder="Ask about this beat, a number in the widget, or say where you're stuck…"
                    className="min-w-0 flex-1 rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] px-3.5 py-2.5 text-[13.5px] text-[var(--ink)] outline-none focus:border-[var(--blue)]"
                  />
                  <button
                    type="submit"
                    disabled={submitting || !messageInput.trim()}
                    className="rounded-[12px] bg-[var(--ink)] px-4 py-2.5 text-[13px] font-medium text-[var(--paper)] disabled:opacity-45"
                  >
                    {submitting ? "Thinking…" : "Send"}
                  </button>
                </form>
              </div>
            </div>
          </div>
        ) : null}
      </main>

      <ConceptDrawer
        conceptId={drawerConceptId}
        onClose={() => setDrawerConceptId(null)}
        onSelectConcept={(cid) => setDrawerConceptId(cid)}
      />
    </div>
  );
}
