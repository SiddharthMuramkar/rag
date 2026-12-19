"use client";

// Results from the earlier version of the course. Read-only, signed-in only.
// Errors are plain sentences (bffErrorMessage) with "Try again".

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { z } from "zod";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { ErrorBanner } from "@/components/workspace/ErrorBanner";
import { HISTORY_COPY } from "@/copy/progress";
import type { LegacyHistory } from "@/generated/api";
import { bffErrorMessage, bffGet, isBffError } from "@/lib/bff";
import { PROGRESS_HREF } from "@/lib/curriculum/courseCatalog";
import { HistoryAttempts, HistoryLessons } from "./HistoryLists";

const PAGE_SIZE = 20;

const historySchema = z.object({
  lessons: z.array(z.object({
    lesson_id: z.string(),
    title: z.string(),
    started: z.boolean(),
    finished: z.boolean(),
    mastered: z.boolean(),
    attempts: z.number().int().nonnegative(),
    best_score: z.number(),
    last_score: z.number().nullable(),
  })),
  attempts: z.array(z.object({
    lesson_id: z.string(),
    title: z.string(),
    assessment_id: z.string(),
    submitted_at: z.string().datetime({ offset: true }),
    score: z.number().nullable(),
    max_score: z.number().nullable(),
    passed: z.boolean().nullable(),
  })),
  next_offset: z.number().int().nonnegative().nullable(),
}) satisfies z.ZodType<LegacyHistory>;

export type History = z.infer<typeof historySchema>;

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "signed-out" }
  | { status: "ready"; data: History };

function Loading() {
  return (
    <div className="lg-glass-card rounded-[20px] p-5 sm:p-7">
      <p role="status" className="text-[16px] font-medium text-[var(--ink-2)]">
        {HISTORY_COPY.loading}
      </p>
      <div aria-hidden="true" className="mt-5 space-y-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="flex items-center justify-between gap-4 py-1.5">
            <div className="space-y-1.5">
              <div className="h-4 w-52 animate-pulse rounded bg-[var(--fill)]" />
              <div className="h-3 w-24 animate-pulse rounded bg-[var(--fill)]" />
            </div>
            <div className="h-3.5 w-28 animate-pulse rounded bg-[var(--fill)]" />
          </div>
        ))}
      </div>
    </div>
  );
}

function SignIn() {
  return (
    <div className="lg-glass-card max-w-[560px] space-y-4 rounded-[20px] p-6 sm:p-7">
      <p className="text-[16px] leading-relaxed text-[var(--ink-2)]">
        {HISTORY_COPY.signInPrompt}
      </p>
      <a
        className="lg-btn-primary inline-flex h-11 items-center gap-2 px-5 text-[15px] font-medium"
        href="/login?returnTo=%2Fhistory"
      >
        <span>{HISTORY_COPY.signIn}</span>
        <ArrowRight aria-hidden="true" className="size-4" />
      </a>
    </div>
  );
}

function HistoryResults({
  offset,
  onPage,
  onRetry,
}: {
  offset: number;
  onPage: (offset: number) => void;
  onRetry: () => void;
}) {
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) });
    bffGet<unknown>(`/api/course/history?${params}`, { signal: controller.signal })
      .then((raw) => historySchema.parse(raw))
      .then(
        (data) => {
          if (!controller.signal.aborted) setState({ status: "ready", data });
        },
        (err: unknown) => {
          if (controller.signal.aborted) return;
          if (isBffError(err) && err.status === 401) setState({ status: "signed-out" });
          else setState({ status: "error", message: bffErrorMessage(err) });
        },
      );
    return () => controller.abort();
  }, [offset]);

  if (state.status === "signed-out") return <SignIn />;
  if (state.status === "loading") return <Loading />;
  if (state.status === "error") {
    return (
      <ErrorBanner
        title={HISTORY_COPY.errorTitle}
        message={state.message}
        onRetry={onRetry}
        retryLabel={HISTORY_COPY.tryAgain}
        className="max-w-[580px]"
      />
    );
  }

  const { lessons, attempts, next_offset: nextOffset } = state.data;
  return (
    <div className="space-y-6">
      <div className="lg-glass-card rounded-[20px] px-5 py-4 sm:px-6">
        <p className="text-[15.5px] leading-relaxed text-[var(--ink-2)]">
          {HISTORY_COPY.intro} {HISTORY_COPY.progressPointer}
          <Link
            className="inline-flex min-h-[28px] items-center font-medium text-[var(--blue)] underline underline-offset-4 hover:text-[var(--blue-deep)]"
            href={PROGRESS_HREF}
          >
            {HISTORY_COPY.progressLink}
          </Link>
          .
        </p>
      </div>

      <div className="lg-glass-card rounded-[20px] [&>section]:border-0 [&>section]:bg-transparent">
        <HistoryLessons lessons={lessons} />
      </div>

      <div className="lg-glass-card rounded-[20px] [&>section]:border-0 [&>section]:bg-transparent">
        <HistoryAttempts
          attempts={attempts}
          firstPage={offset === 0}
          onNewer={offset > 0 ? () => onPage(Math.max(0, offset - PAGE_SIZE)) : null}
          onOlder={nextOffset !== null ? () => onPage(nextOffset) : null}
        />
      </div>
    </div>
  );
}

function SignedInHistory() {
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const reload = () => setRevision((current) => current + 1);
    const reloadOnRestore = (event: PageTransitionEvent) => {
      if (event.persisted) reload();
    };
    window.addEventListener("focus", reload);
    window.addEventListener("pageshow", reloadOnRestore);
    return () => {
      window.removeEventListener("focus", reload);
      window.removeEventListener("pageshow", reloadOnRestore);
    };
  }, []);

  return (
    <HistoryResults
      key={`${offset}:${revision}`}
      offset={offset}
      onPage={setOffset}
      onRetry={() => setRevision((current) => current + 1)}
    />
  );
}

export function HistoryView() {
  const { loading, user } = useDiversifiedAuth();
  if (loading) return <Loading />;
  if (!user) return <SignIn />;
  return <SignedInHistory key={user.id} />;
}
