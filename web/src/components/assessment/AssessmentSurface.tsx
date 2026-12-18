"use client";

// The short-test page body. It never mounts lesson, chat or tutor pieces:
// the tutor steps away during tests. Data and saving live in
// useAssessmentAttempt; this file only lays out the states.

import Link from "next/link";
import { AppHeader } from "@/components/chrome/AppHeader";
import { TEST_COPY } from "@/copy/assessment";
import { AssessmentResultView } from "./AssessmentResultView";
import { TestInProgress } from "./TestInProgress";
import { useAssessmentAttempt, type AssessmentAttemptState } from "./useAssessmentAttempt";

const PRIMARY =
  "inline-flex h-12 items-center justify-center rounded-full bg-[var(--ink)] px-6 text-[16px] font-medium text-[var(--paper)] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--blue)]/40";
const SECONDARY =
  "inline-flex h-12 items-center justify-center rounded-full border border-[var(--rule)] bg-[var(--paper)] px-6 text-[16px] font-medium text-[var(--ink)] hover:border-[var(--blue)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--blue)]/40";

function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="space-y-4 rounded-[18px] border border-[var(--rule)] bg-[var(--pane)] p-6">
      <p className="text-[19px] font-semibold text-[var(--ink)]">{TEST_COPY.loadErrorTitle}</p>
      <p className="text-[16px] text-[var(--ink-2)]">{message}</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={onRetry} className={PRIMARY}>
          {TEST_COPY.tryAgain}
        </button>
        <Link href="/learn" className={SECONDARY}>
          {TEST_COPY.backToLessons}
        </Link>
      </div>
    </div>
  );
}

function Discarded({ retaking, onStartNew }: { retaking: boolean; onStartNew: () => void }) {
  return (
    <div className="space-y-4 rounded-[18px] border border-[var(--rule)] bg-[var(--pane)] p-6">
      <h2 className="text-[21px] font-semibold text-[var(--ink)]">{TEST_COPY.discardedTitle}</h2>
      <p className="text-[16px] leading-[1.6] text-[var(--ink-2)]">{TEST_COPY.discardedBody}</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" disabled={retaking} onClick={onStartNew} className={PRIMARY}>
          {retaking ? TEST_COPY.preparing : TEST_COPY.startNew}
        </button>
        <Link href="/learn" className={SECONDARY}>
          {TEST_COPY.backToLessons}
        </Link>
      </div>
    </div>
  );
}

function SurfaceBody({ state }: { state: AssessmentAttemptState }) {
  const { attempt, result } = state;
  if (!attempt) {
    if (state.loadError && !state.loading) {
      return <LoadError message={state.loadError} onRetry={state.reload} />;
    }
    return (
      <p role="status" className="text-[17px] text-[var(--ink-2)]">
        {TEST_COPY.loading}
      </p>
    );
  }

  const startFresh = () => void state.startFresh(attempt.session_id);
  return (
    <div className="space-y-6">
      <h1 className="font-display text-[28px] font-semibold leading-tight tracking-tight text-[var(--ink)] sm:text-[34px]">
        {TEST_COPY.headingPrefix}
        <span data-course-content>{attempt.session_title}</span>
      </h1>
      {result ? (
        <>
          <AssessmentResultView result={result} retaking={state.retaking} onRetake={startFresh} />
          {state.actionError ? (
            <p role="alert" className="text-[15px] text-[var(--fin-risk-ink)]">
              {state.actionError}
            </p>
          ) : null}
        </>
      ) : attempt.status === "discarded" ? (
        <>
          <Discarded retaking={state.retaking} onStartNew={startFresh} />
          {state.actionError ? (
            <p role="alert" className="text-[15px] text-[var(--fin-risk-ink)]">
              {state.actionError}
            </p>
          ) : null}
        </>
      ) : (
        <TestInProgress
          attempt={attempt}
          saving={state.saving}
          submitting={state.submitting}
          actionError={state.actionError}
          onSaveDraft={state.saveDraft}
          onFinish={state.submit}
          onDiscard={state.discard}
        />
      )}
    </div>
  );
}

export function AssessmentSurface({ assessmentId }: { assessmentId: string }) {
  const state = useAssessmentAttempt(assessmentId);
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <AppHeader variant="app" />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[760px] flex-1 px-5 py-10 outline-none"
      >
        <SurfaceBody state={state} />
      </main>
    </div>
  );
}
