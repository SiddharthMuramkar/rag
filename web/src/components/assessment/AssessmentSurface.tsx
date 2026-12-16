"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AssessmentItemInput } from "@/components/assessment/AssessmentItemInput";
import { AssessmentResultView } from "@/components/assessment/AssessmentResultView";
import { AuthNavControl } from "@/components/auth/AuthNavControl";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import type {
  AssessmentAttemptView,
  AssessmentResultView as AssessmentResultData,
  DraftAnswerView,
} from "@/generated/api";

export interface AssessmentSurfaceProps {
  assessmentId: string;
}

export function AssessmentSurface({ assessmentId }: AssessmentSurfaceProps) {
  const router = useRouter();
  const [attempt, setAttempt] = useState<AssessmentAttemptView | null>(null);
  const [result, setResult] = useState<AssessmentResultData | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [retaking, setRetaking] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/bff/api/assessment/${encodeURIComponent(assessmentId)}`,
          { cache: "no-store" },
        );
        if (!res.ok) {
          throw new Error(`Could not load assessment (HTTP ${res.status}).`);
        }
        const view = (await res.json()) as AssessmentAttemptView;
        if (cancelled) return;
        setAttempt(view);
        setActiveIndex(0);

        if (view.status === "submitted") {
          const rRes = await fetch(
            `/api/bff/api/assessment/${encodeURIComponent(assessmentId)}/result`,
            { cache: "no-store" },
          );
          if (!rRes.ok) {
            throw new Error(`Could not load submitted result (HTTP ${rRes.status}).`);
          }
          const rData = (await rRes.json()) as AssessmentResultData;
          if (!cancelled) setResult(rData);
        } else {
          setResult(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load assessment.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [assessmentId]);

  const handleSaveDraft = useCallback(
    async (itemId: string, answer: Record<string, unknown>, workShown?: string) => {
      setSaving(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/bff/api/assessment/${encodeURIComponent(assessmentId)}/save`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              item_id: itemId,
              answer,
              work_shown: workShown ?? null,
            }),
          },
        );
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { detail?: string };
          throw new Error(body.detail ?? `Could not save response (HTTP ${res.status}).`);
        }
        const draft = (await res.json()) as DraftAnswerView;
        setAttempt((prev) =>
          prev
            ? {
                ...prev,
                draft_answers: {
                  ...prev.draft_answers,
                  [itemId]: draft,
                },
              }
            : prev,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to save response.");
      } finally {
        setSaving(false);
      }
    },
    [assessmentId],
  );

  const handleSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/bff/api/assessment/${encodeURIComponent(assessmentId)}/submit`,
        { method: "POST" },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          detail?: string | { message?: string; call_id?: string };
        };
        const msg =
          typeof body.detail === "string"
            ? body.detail
            : body.detail?.message
              ? `${body.detail.message}${body.detail.call_id ? ` (call_id: ${body.detail.call_id})` : ""}`
              : `Submission failed (HTTP ${res.status}).`;
        throw new Error(msg);
      }
      const graded = (await res.json()) as AssessmentResultData;
      setResult(graded);
      setAttempt((prev) =>
        prev ? { ...prev, status: "submitted", submitted_at: graded.submitted_at } : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit assessment.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDiscard = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/bff/api/assessment/${encodeURIComponent(assessmentId)}/discard`,
        { method: "POST" },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { detail?: string };
        throw new Error(body.detail ?? `Discard failed (HTTP ${res.status}).`);
      }
      setAttempt((prev) => (prev ? { ...prev, status: "discarded" } : prev));
      setConfirmDiscard(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to discard attempt.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartFresh = async (sessionId: string) => {
    setRetaking(true);
    setError(null);
    try {
      const res = await fetch("/api/bff/api/assessment/create", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, resume_existing: false }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { detail?: string };
        throw new Error(body.detail ?? `Could not create fresh assessment (HTTP ${res.status}).`);
      }
      const next = (await res.json()) as AssessmentAttemptView;
      router.push(`/test/${encodeURIComponent(next.assessment_id)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start fresh assessment.");
      setRetaking(false);
    }
  };

  const activeItem = attempt?.items[activeIndex] ?? null;
  const answeredCount = attempt ? Object.keys(attempt.draft_answers).length : 0;

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      {/* Strictly isolated header: no tutor, no retrieval, no concept drawer, no pressure clock (§4.2) */}
      <header className="lg-glass-bar sticky top-0 z-40 h-[56px] w-full">
        <div className="mx-auto flex h-full w-full max-w-[1060px] items-center justify-between gap-4 px-5">
          <div className="flex items-center gap-3">
            <Link href="/" className="inline-flex items-center">
              <DiversifiedLogo compact />
            </Link>
            <span className="rounded-full border border-[var(--rule)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--ink-2)]">
              Isolated Assessment · Untimed · No Tutor
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="rounded-full border border-[var(--rule)] px-3 py-1 text-[12px] text-[var(--ink-2)] hover:text-[var(--ink)]"
            >
              Leave test (progress saved)
            </Link>
            <ThemeToggle />
            <AuthNavControl variant="header" />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1060px] flex-1 px-5 py-8 outline-none"
      >
        {loading ? (
          <div className="rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] p-6 text-[14px] text-[var(--ink-2)]">
            Loading frozen assessment…
          </div>
        ) : error && !attempt ? (
          <div
            role="alert"
            className="max-w-[640px] space-y-3 rounded-[16px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] p-5 text-[var(--fin-risk-ink)]"
          >
            <p className="font-semibold">Assessment unavailable</p>
            <p className="font-mono text-[12.5px]">{error}</p>
            <Link href="/" className="inline-block underline text-[13px]">
              Return to curriculum
            </Link>
          </div>
        ) : attempt && result ? (
          <AssessmentResultView
            result={result}
            retaking={retaking}
            onRetake={() => void handleStartFresh(attempt.session_id)}
          />
        ) : attempt && attempt.status === "discarded" ? (
          <div className="max-w-[600px] space-y-4 rounded-[18px] border border-[var(--rule)] bg-[var(--pane)] p-6">
            <p className="font-mono text-[11.5px] uppercase tracking-[0.1em] text-[var(--muted)]">
              Attempt discarded
            </p>
            <h1 className="font-display text-[22px] font-semibold">
              This attempt was discarded without affecting your mastery.
            </h1>
            <p className="text-[14px] text-[var(--ink-2)]">
              You can start a fresh set of questions whenever you feel ready, or return to the curriculum.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={retaking}
                onClick={() => void handleStartFresh(attempt.session_id)}
                className="rounded-full bg-[var(--ink)] px-4 py-2 text-[13px] font-medium text-[var(--paper)]"
              >
                {retaking ? "Preparing…" : "Start fresh assessment"}
              </button>
              <Link
                href="/"
                className="rounded-full border border-[var(--rule)] px-4 py-2 text-[13px] text-[var(--ink-2)]"
              >
                Back to curriculum
              </Link>
            </div>
          </div>
        ) : attempt && activeItem ? (
          <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
            <aside aria-label="Question navigator" className="space-y-4">
              <div className="rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] p-4 space-y-3">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.09em] text-[var(--muted)]">
                    Frozen question set
                  </p>
                  <p className="mt-0.5 text-[14px] font-semibold text-[var(--ink)]">
                    {attempt.session_title}
                  </p>
                  <p className="mt-1 font-mono text-[11.5px] text-[var(--muted)]">
                    {answeredCount}/{attempt.items.length} drafts saved
                  </p>
                </div>

                <ol className="space-y-1.5">
                  {attempt.items.map((it, idx) => {
                    const isCurrent = idx === activeIndex;
                    const hasDraft = Boolean(attempt.draft_answers[it.item_id]);
                    return (
                      <li key={it.item_id}>
                        <button
                          type="button"
                          onClick={() => setActiveIndex(idx)}
                          aria-current={isCurrent ? "step" : undefined}
                          className={`flex w-full items-center justify-between rounded-[10px] border px-3 py-2 text-left text-[12.5px] transition ${
                            isCurrent
                              ? "border-[var(--blue)] bg-[var(--blue)]/10 font-semibold text-[var(--ink)]"
                              : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--ink-2)]"
                          }`}
                        >
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span>
                              Q{idx + 1} · {it.item_type.replace("_", " ")}
                            </span>
                            {it.is_interleaved_review ? (
                              <span className="rounded-full border border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--fin-debt-ink)]">
                                Refresh
                              </span>
                            ) : null}
                          </span>
                          <span className="font-mono text-[10.5px] text-[var(--muted)]">
                            {hasDraft ? "Saved" : "Open"}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </div>

              <div className="rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-3.5 text-[12px] leading-[1.5] text-[var(--ink-2)]">
                Skip freely, change any answer before submitting, or leave and resume later without penalty.
              </div>
            </aside>

            <section aria-label="Active assessment question" className="space-y-5">
              {error ? (
                <p
                  role="alert"
                  className="rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-4 py-2.5 font-mono text-[12px] text-[var(--fin-risk-ink)]"
                >
                  {error}
                </p>
              ) : null}

              <article className="rounded-[18px] border border-[var(--rule)] bg-[var(--pane)] p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rule)] pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11.5px] uppercase tracking-[0.08em] text-[var(--muted)]">
                      Question {activeIndex + 1} of {attempt.items.length} ·{" "}
                      {activeItem.item_type.replace("_", " ")}
                    </span>
                    {activeItem.is_interleaved_review ? (
                      <span className="rounded-full border border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)] px-2.5 py-0.5 font-mono text-[10.5px] text-[var(--fin-debt-ink)]">
                        Concept refresh
                      </span>
                    ) : null}
                  </div>
                  <span className="font-mono text-[11px] text-[var(--muted)]">
                    {activeItem.objective_id}
                  </span>
                </div>

                <h1 className="text-[17px] font-semibold leading-[1.5] text-[var(--ink)]">
                  {activeItem.prompt}
                </h1>

                <AssessmentItemInput
                  key={activeItem.item_id}
                  item={activeItem}
                  answer={attempt.draft_answers[activeItem.item_id]?.answer ?? {}}
                  workShown={attempt.draft_answers[activeItem.item_id]?.work_shown ?? ""}
                  saving={saving}
                  savedAt={attempt.draft_answers[activeItem.item_id]?.answered_at ?? null}
                  onSaveDraft={(ans, work) => handleSaveDraft(activeItem.item_id, ans, work)}
                />
              </article>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={activeIndex === 0}
                    onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                    className="rounded-full border border-[var(--rule)] px-4 py-2 text-[13px] text-[var(--ink)] disabled:opacity-40"
                  >
                    ← Previous
                  </button>
                  <button
                    type="button"
                    disabled={activeIndex >= attempt.items.length - 1}
                    onClick={() => setActiveIndex((i) => Math.min(attempt.items.length - 1, i + 1))}
                    className="rounded-full border border-[var(--rule)] px-4 py-2 text-[13px] text-[var(--ink)] disabled:opacity-40"
                  >
                    Next →
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {confirmDiscard ? (
                    <>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleDiscard()}
                        className="rounded-full border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-3.5 py-2 text-[12.5px] font-medium text-[var(--fin-risk-ink)]"
                      >
                        Confirm discard
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDiscard(false)}
                        className="rounded-full border border-[var(--rule)] px-3.5 py-2 text-[12.5px] text-[var(--ink-2)]"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setConfirmDiscard(true)}
                      className="rounded-full border border-[var(--rule)] px-3.5 py-2 text-[12.5px] text-[var(--ink-2)] hover:text-[var(--ink)]"
                    >
                      Discard attempt
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={submitting || saving}
                    onClick={() => void handleSubmit()}
                    className="rounded-full bg-[var(--ink)] px-5 py-2 text-[13px] font-medium text-[var(--paper)] hover:opacity-90 disabled:opacity-50"
                  >
                    {submitting ? "Grading…" : "Submit assessment"}
                  </button>
                </div>
              </div>
            </section>
          </div>
        ) : null}
      </main>
    </div>
  );
}
