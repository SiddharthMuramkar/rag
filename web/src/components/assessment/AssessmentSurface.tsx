"use client";

// Short-test page surface with a lightweight Liquid Glass top bar and
// centered single-column layout. State and draft persistence live in
// useAssessmentAttempt; this file only renders the lifecycle states.

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Loader2, RotateCcw } from "lucide-react";
import { AuthOrThemeSlot } from "@/components/auth/AuthOrThemeSlot";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { ErrorBanner } from "@/components/workspace/ErrorBanner";
import { TEST_COPY } from "@/copy/assessment";
import { BRAND, NAV } from "@/copy/strings";
import type { ReviewHandoffView } from "@/generated/api";
import { bffErrorMessage } from "@/lib/bff";
import { AssessmentResultView } from "./AssessmentResultView";
import { recordReviewHandoff, reviewHandoffHref } from "./reviewLinks";
import { TestInProgress } from "./TestInProgress";
import { useAssessmentAttempt, type AssessmentAttemptState } from "./useAssessmentAttempt";

function AssessmentHeader({ assessmentId }: { assessmentId: string }) {
  return (
    <header className="lg-glass-bar sticky top-0 z-30 h-[52px] shrink-0">
      <div className="mx-auto flex h-full w-full max-w-[1160px] items-center justify-between gap-3 px-4 sm:px-6">
        <nav aria-label={NAV.mainLabel} className="flex min-w-0 items-center gap-3">
          <Link
            href="/learn"
            className="lg-btn-glass inline-flex h-8 shrink-0 items-center gap-1.5 px-3 text-[13px] font-medium text-[var(--ink)]"
          >
            <ArrowLeft aria-hidden="true" className="size-3.5 shrink-0" />
            <span>{NAV.backToLessons}</span>
          </Link>
          <span aria-hidden="true" className="h-4 w-px shrink-0 bg-[var(--glass-border)]" />
          <Link
            href="/"
            aria-label={BRAND.homeLabel}
            className="inline-flex min-w-0 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
          >
            <DiversifiedLogo compact />
          </Link>
        </nav>

        <div className="flex shrink-0 items-center">
          <AuthOrThemeSlot
            variant="studio"
            returnTo={`/test/${encodeURIComponent(assessmentId)}`}
          />
        </div>
      </div>
    </header>
  );
}

function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="lg-glass-card flex flex-col gap-4 rounded-[20px] border border-fin-risk-border/60 bg-fin-risk-bg/35 p-6"
    >
      <div className="flex items-start gap-3">
        <AlertCircle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-fin-risk-ink" />
        <div className="space-y-1">
          <h1 className="font-display text-[19px] font-semibold text-[var(--ink)]">
            {TEST_COPY.loadErrorTitle}
          </h1>
          <p className="text-[15px] leading-relaxed text-[var(--ink-2)]">{message}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={onRetry}
          className="lg-btn-primary inline-flex h-10 items-center justify-center px-5 text-[14px] font-medium"
        >
          {TEST_COPY.tryAgain}
        </button>
        <Link
          href="/learn"
          className="lg-btn-glass inline-flex h-10 items-center justify-center px-5 text-[14px] font-medium"
        >
          {TEST_COPY.backToLessons}
        </Link>
      </div>
    </div>
  );
}

function Discarded({ retaking, onStartNew }: { retaking: boolean; onStartNew: () => void }) {
  return (
    <div className="lg-glass-card flex flex-col gap-4 rounded-[20px] p-6">
      <div className="space-y-1.5">
        <h2 className="font-display text-[21px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
          {TEST_COPY.discardedTitle}
        </h2>
        <p className="text-[15px] leading-[1.6] text-[var(--ink-2)]">{TEST_COPY.discardedBody}</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={retaking}
          onClick={onStartNew}
          className="lg-btn-primary inline-flex h-10 items-center justify-center gap-2 px-5 text-[14px] font-medium disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RotateCcw aria-hidden="true" className="size-4 shrink-0" />
          {retaking ? TEST_COPY.preparing : TEST_COPY.startNew}
        </button>
        <Link
          href="/learn"
          className="lg-btn-glass inline-flex h-10 items-center justify-center px-5 text-[14px] font-medium"
        >
          {TEST_COPY.backToLessons}
        </Link>
      </div>
    </div>
  );
}

function SurfaceBody({
  state,
  reviewingItemId,
  reviewError,
  onStartReview,
}: {
  state: AssessmentAttemptState;
  reviewingItemId: string | null;
  reviewError: string | null;
  onStartReview: (handoff: ReviewHandoffView) => Promise<void>;
}) {
  const { attempt, result } = state;
  if (!attempt && state.loadError && !state.loading) {
    return <LoadError message={state.loadError} onRetry={state.reload} />;
  }

  const startFresh = () => {
    if (attempt) void state.startFresh(attempt.session_id);
  };
  return (
    <div className={attempt ? "space-y-6" : undefined}>
      <h1
        className={
          attempt
            ? "font-display text-[26px] font-semibold leading-tight tracking-[-0.025em] text-[var(--ink)] sm:text-[32px]"
            : "sr-only"
        }
      >
        {attempt ? (
          <>
            {TEST_COPY.headingPrefix}
            <span data-course-content="">{attempt.session_title}</span>
          </>
        ) : (
          "Short test"
        )}
      </h1>
      {!attempt ? (
        <div className="lg-glass-card flex items-center gap-3 rounded-[20px] p-6">
          <Loader2 aria-hidden="true" className="size-5 shrink-0 animate-spin text-[var(--blue)]" />
          <p role="status" className="text-[15.5px] font-medium text-[var(--ink-2)]">
            {TEST_COPY.loading}
          </p>
        </div>
      ) : result ? (
        <>
          <AssessmentResultView
            result={result}
            items={attempt.items}
            retaking={state.retaking}
            onRetake={startFresh}
            reviewingItemId={reviewingItemId}
            onStartReview={onStartReview}
          />
          {reviewError ? <ErrorBanner message={reviewError} /> : null}
          {state.actionError ? <ErrorBanner message={state.actionError} /> : null}
        </>
      ) : attempt.status === "discarded" ? (
        <>
          <Discarded retaking={state.retaking} onStartNew={startFresh} />
          {state.actionError ? <ErrorBanner message={state.actionError} /> : null}
        </>
      ) : (
        <TestInProgress
          attempt={attempt}
          saving={state.saving}
          submitting={state.submitting}
          discarding={state.discarding}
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
  const router = useRouter();
  const state = useAssessmentAttempt(assessmentId);
  const [reviewingItemId, setReviewingItemId] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const handleStartReview = useCallback(
    async (handoff: ReviewHandoffView) => {
      setReviewingItemId(handoff.item_id);
      setReviewError(null);
      try {
        await recordReviewHandoff(assessmentId, handoff);
        router.push(reviewHandoffHref(handoff));
      } catch (error) {
        setReviewError(bffErrorMessage(error));
        setReviewingItemId(null);
      }
    },
    [assessmentId, router],
  );

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <AssessmentHeader assessmentId={assessmentId} />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[780px] flex-1 px-4 py-8 outline-none sm:px-6 sm:py-10"
      >
        <SurfaceBody
          state={state}
          reviewingItemId={reviewingItemId}
          reviewError={reviewError}
          onStartReview={handleStartReview}
        />
      </main>
    </div>
  );
}
