"use client";

// Results from the earlier version of the course. Read-only, signed-in only.
// Errors are plain sentences (bffErrorMessage) with "Try again".

import { useEffect, useState } from "react";
import Link from "next/link";
import { z } from "zod";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { HISTORY_COPY } from "@/copy/progress";
import { bffErrorMessage, bffGet, isBffError } from "@/lib/bff";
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
});

export type History = z.infer<typeof historySchema>;

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "signed-out" }
  | { status: "ready"; data: History };

function Loading() {
  return (
    <p role="status" className="mt-6 text-[17px] text-[var(--ink-2)]">
      {HISTORY_COPY.loading}
    </p>
  );
}

function SignIn() {
  return (
    <div className="mt-6 space-y-3">
      <p className="text-[17px] text-[var(--ink-2)]">{HISTORY_COPY.signInPrompt}</p>
      <a className="lg-btn-glass inline-flex h-11 items-center px-5 text-[16px] font-medium" href="/login?returnTo=%2Fhistory">
        {HISTORY_COPY.signIn}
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
      <div role="alert" className="mt-6 max-w-[560px] space-y-3 rounded-[16px] border border-[var(--rule)] bg-[var(--paper)] p-5">
        <p className="text-[17px] font-semibold text-[var(--ink)]">{HISTORY_COPY.errorTitle}</p>
        <p className="text-[16px] text-[var(--ink-2)]">{state.message}</p>
        <button className="lg-btn-glass h-11 px-5 text-[16px] font-medium" type="button" onClick={onRetry}>
          {HISTORY_COPY.tryAgain}
        </button>
      </div>
    );
  }

  const { lessons, attempts, next_offset: nextOffset } = state.data;
  return (
    <div className="mt-6 space-y-6">
      <p className="text-[16px] text-[var(--ink-2)]">
        {HISTORY_COPY.intro} {HISTORY_COPY.progressPointer}
        <Link className="inline-flex min-h-[28px] items-center font-medium text-[var(--blue)] underline underline-offset-4" href="/progress">
          {HISTORY_COPY.progressLink}
        </Link>
        .
      </p>
      <HistoryLessons lessons={lessons} />
      <HistoryAttempts
        attempts={attempts}
        firstPage={offset === 0}
        onNewer={offset > 0 ? () => onPage(Math.max(0, offset - PAGE_SIZE)) : null}
        onOlder={nextOffset !== null ? () => onPage(nextOffset) : null}
      />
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
