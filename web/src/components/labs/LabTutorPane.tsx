"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import type { LabWorkspaceView } from "@/generated/api";
import type { LabPendingStream } from "./useLabSession";

export interface LabTutorPaneProps {
  workspace: LabWorkspaceView;
  busy: boolean;
  streaming: boolean;
  pendingStream: LabPendingStream | null;
  actionError: string | null;
  onSendTurn: (message: string) => Promise<void>;
  onReopenPhase1: () => Promise<void>;
}

export function LabTutorPane({
  workspace,
  busy,
  streaming,
  pendingStream,
  actionError,
  onSendTurn,
  onReopenPhase1,
}: LabTutorPaneProps) {
  const [draft, setDraft] = useState("");
  const isPhase1 = workspace.session.phase === "investigate";
  const isCompleted =
    workspace.session.status === "completed" &&
    Boolean(workspace.saved_brief && !workspace.saved_brief.verdict.is_baseline_snapshot);

  const phaseTitle = isCompleted
    ? "Decision Brief Saved"
    : isPhase1
      ? "Optional Filing Hints"
      : "Defend Your Call";

  const phaseSubtitle = isCompleted
    ? "Your audited filing call and falsifier are saved to your progress record."
    : isPhase1
      ? "Work through Steps 1–4 on the left. Ask a question anytime if a line item looks confusing."
      : "Explain your verdict using the filing numbers. Watch for conceptual checks before locking in your brief.";

  const isLab12 = workspace.lab.lab_id === "lab.1_2";
  const nextLessonHref = workspace.next_lesson_session_id
    ? `/learn/${encodeURIComponent(workspace.next_lesson_session_id)}`
    : "/learn";
  const nextLessonCta = isLab12 ? "Continue to Class 2 →" : "Continue to Lesson 1.05 →";

  function formatVerdict(primary: string, secondary: string | null | undefined): string {
    return secondary ? `${primary} · ${secondary}` : primary;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || streaming || busy || isCompleted) return;
    setDraft("");
    await onSendTurn(text);
  }

  return (
    <section
      data-testid="lab-tutor-pane"
      aria-label="Tutor defense conversation"
      className="flex h-full flex-col bg-[var(--paper-raised,#fffdf9)]"
    >
      <div className="border-b border-[var(--line)] px-5 py-4">
        <p className="text-[12px] font-semibold uppercase tracking-wide text-[var(--emerald-deep,#106b4f)]">
          {isPhase1 ? "Phase 1 · Investigate" : isCompleted ? "Complete" : "Phase 2 · Defense"}
        </p>
        <h2 className="mt-0.5 font-serif text-[20px] font-semibold text-[var(--ink)]">
          {phaseTitle}
        </h2>
        <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--ink-muted)]">
          {phaseSubtitle}
        </p>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {workspace.session.draft_brief && !isPhase1 ? (
          <div className="rounded-xl border border-[var(--line)] bg-[var(--paper)] p-3.5 text-[13.5px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[var(--ink)]">
                Committed call:{" "}
                {formatVerdict(
                  workspace.session.draft_brief.verdict.primary_call,
                  workspace.session.draft_brief.verdict.secondary_call,
                )}
              </span>
              {workspace.can_revise_brief && !isCompleted ? (
                <button
                  type="button"
                  disabled={busy || streaming}
                  onClick={() => void onReopenPhase1()}
                  className="rounded-full border border-[var(--line)] px-3 py-1 text-[12.5px] font-medium text-[var(--ink)] hover:border-[var(--ink-muted)] disabled:opacity-60"
                >
                  Revise Brief
                </button>
              ) : null}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {workspace.session.draft_brief.evidence_pills.map((pill) => (
                <span
                  key={pill.computed_path}
                  className="rounded-full bg-[var(--surface-subtle,#f3efe7)] px-2.5 py-0.5 text-[12px] text-[var(--ink)]"
                >
                  {pill.label}: <span className="font-mono">{pill.formatted_value}</span>
                </span>
              ))}
            </div>
            {workspace.session.draft_brief.falsifier ? (
              <p className="mt-2 text-[12.5px] text-[var(--ink-muted)]">
                Falsifier: {workspace.session.draft_brief.falsifier}
              </p>
            ) : null}
          </div>
        ) : null}

        {workspace.active_blockers.length > 0 ? (
          <div className="space-y-2.5">
            {workspace.active_blockers.map((blocker) => (
              <div
                key={blocker.concept_id}
                role="alert"
                className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-[13.5px] text-amber-950"
              >
                <p className="font-semibold">{blocker.concept_label}</p>
                <p className="mt-1 leading-relaxed">{blocker.summary}</p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <Link
                    href={blocker.lesson_href}
                    className="font-semibold text-amber-900 underline underline-offset-4 hover:text-amber-950"
                  >
                    Review Class 1 lesson →
                  </Link>
                  <button
                    type="button"
                    disabled={busy || streaming}
                    onClick={() => void onReopenPhase1()}
                    className="rounded-full bg-amber-900 px-3.5 py-1.5 text-[12.5px] font-semibold text-white hover:opacity-95 disabled:opacity-60"
                  >
                    Revise Brief
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : null}

        <div data-course-content="" className="space-y-3">
          {workspace.turns.length === 0 && !pendingStream ? (
            <p className="rounded-xl border border-dashed border-[var(--line)] px-4 py-3 text-[13.5px] text-[var(--ink-muted)]">
              {isPhase1
                ? "Commit your verdict on the left when ready, or ask a quick hint question below."
                : "Send a short 2–3 sentence defense explaining why your chosen filing numbers support your call."}
            </p>
          ) : null}

          {workspace.turns.map((turn) => (
            <article
              key={turn.turn_id}
              className={`rounded-2xl px-4 py-3 text-[14.5px] leading-relaxed ${
                turn.role === "learner"
                  ? "ml-6 bg-[var(--surface-subtle,#f3efe7)] text-[var(--ink)]"
                  : "mr-4 border border-[var(--line)] bg-[var(--paper)] text-[var(--ink)]"
              }`}
            >
              <p className="mb-1 text-[11.5px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                {turn.role === "learner" ? "You" : "Tutor"}
              </p>
              <div className="space-y-2">
                {turn.paragraphs.map((p, idx) => (
                  <p key={idx}>{p.text}</p>
                ))}
              </div>
            </article>
          ))}

          {pendingStream ? (
            <>
              <article className="ml-6 rounded-2xl bg-[var(--surface-subtle,#f3efe7)] px-4 py-3 text-[14.5px] leading-relaxed text-[var(--ink)]">
                <p className="mb-1 text-[11.5px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                  You
                </p>
                <p>{pendingStream.learnerMessage}</p>
              </article>

              <article className="mr-4 rounded-2xl border border-[var(--line)] bg-[var(--paper)] px-4 py-3 text-[14.5px] leading-relaxed text-[var(--ink)]">
                <p className="mb-1 text-[11.5px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                  Tutor
                </p>
                {pendingStream.paragraphs.length > 0 ? (
                  <div className="space-y-2">
                    {pendingStream.paragraphs.map((p, idx) => (
                      <p key={idx}>{p.text}</p>
                    ))}
                  </div>
                ) : (
                  <p role="status" className="text-[13.5px] text-[var(--ink-muted)]">
                    {pendingStream.status}
                  </p>
                )}
              </article>
            </>
          ) : null}
        </div>

        {isCompleted && workspace.saved_brief ? (
          <div className="rounded-2xl border border-emerald-300 bg-emerald-50/70 p-4 text-[14px] text-[var(--ink)]">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-emerald-900">
              Saved Brief Summary
            </p>
            <h3 className="mt-1 font-serif text-[18px] font-semibold text-[var(--ink)]">
              {workspace.saved_brief.ticker} ·{" "}
              {formatVerdict(
                workspace.saved_brief.verdict.primary_call,
                workspace.saved_brief.verdict.secondary_call,
              )}
            </h3>
            <p className="mt-1.5 text-[13.5px] text-[var(--ink-muted)]">
              Paired with {workspace.saved_brief.peer_ticker} · Falsifier:{" "}
              {workspace.saved_brief.falsifier}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Link
                href={nextLessonHref}
                className="rounded-full bg-[var(--emerald-deep,#106b4f)] px-4 py-2 text-[13.5px] font-semibold text-white hover:opacity-95"
              >
                {nextLessonCta}
              </Link>
              <Link
                href="/progress"
                className="rounded-full border border-[var(--line)] bg-[var(--paper-raised,#fffdf9)] px-4 py-2 text-[13.5px] font-medium text-[var(--ink)] hover:border-[var(--ink-muted)]"
              >
                View Progress
              </Link>
            </div>
          </div>
        ) : null}

        {actionError ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13.5px] text-red-900"
          >
            {actionError}
          </div>
        ) : null}
      </div>

      {!isCompleted ? (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="border-t border-[var(--line)] bg-[var(--paper)] px-5 py-3.5"
        >
          <label htmlFor="lab-composer-input" className="sr-only">
            {isPhase1 ? "Filing hint question" : "Defense response"}
          </label>
          <div className="flex items-end gap-2.5">
            <textarea
              id="lab-composer-input"
              rows={2}
              disabled={streaming || busy}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                isPhase1
                  ? "Ask a quick hint question about the filing..."
                  : "Defend your call with the filing numbers..."
              }
              className="flex-1 resize-none rounded-xl border border-[var(--line)] bg-[var(--paper-raised,#fffdf9)] px-3 py-2 text-[14px] text-[var(--ink)] disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!draft.trim() || streaming || busy}
              className="min-h-[42px] rounded-full bg-[var(--emerald-deep,#106b4f)] px-5 text-[14px] font-semibold text-white hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {streaming ? "Sending…" : "Send"}
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
