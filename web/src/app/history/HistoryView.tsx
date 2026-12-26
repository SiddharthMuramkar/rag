"use client";

// Results from the earlier version of the course. Read-only, signed-in only, Liquid Glass cards.
// Validates payloads with zero-dependency type guards (parseLegacyHistory) and preserves NEW's
// append pagination, wasHereBefore/opened filtering, focus/pageshow session check, and user?.id reset.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { opened, wasHereBefore } from "@/components/progress/earlier";
import { ErrorBanner } from "@/components/workspace/ErrorBanner";
import { HISTORY_COPY } from "@/copy/glass/progress";
import { HISTORY } from "@/copy/history";
import type { LegacyHistory } from "@/generated/api";
import { bffGet, isBffError } from "@/lib/bff";
import { HISTORY_HREF, PROGRESS_HREF } from "@/lib/curriculum/courseCatalog";
import { parseLegacyHistory } from "@/lib/glassAdapters";
import { signInHref } from "@/lib/links";
import { HistoryAttempts, HistoryLessons } from "./HistoryLists";

export type History = LegacyHistory;

const PAGE_SIZE = 20;
const SIGN_IN = signInHref(HISTORY_HREF);

type Trouble = "lost" | "signedOut";

function troubleOf(error: unknown): Trouble {
  return isBffError(error) && (error.code === "auth_required" || error.status === 401)
    ? "signedOut"
    : "lost";
}

function Loading() {
  return (
    <div aria-busy="true" className="lg-glass-card rounded-[18px] p-4 sm:p-5">
      <p role="status" className="text-[15px] font-medium text-[var(--ink-2)]">
        {HISTORY.loading}
      </p>
      <div aria-hidden="true" className="mt-4 space-y-2">
        {[0, 1, 2].map((index) => (
          <div key={index} className="flex items-center justify-between gap-4 py-1.5">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="h-4 w-40 max-w-full animate-pulse rounded bg-[var(--rule)] motion-reduce:animate-none sm:w-52" />
              <div className="h-3 w-24 animate-pulse rounded bg-[var(--rule)]/70 motion-reduce:animate-none" />
            </div>
            <div className="h-3.5 w-20 shrink-0 animate-pulse rounded bg-[var(--rule)]/80 motion-reduce:animate-none sm:w-28" />
          </div>
        ))}
      </div>
    </div>
  );
}

function SignIn({ alert = false }: { alert?: boolean }) {
  return (
    <div
      data-signed-out=""
      className="lg-glass-card max-w-[560px] space-y-3 rounded-[18px] p-4 sm:p-5"
    >
      <p
        role={alert ? "alert" : undefined}
        className="text-[15px] leading-relaxed text-[var(--ink-2)]"
      >
        {HISTORY.signedOut}
      </p>
      {/* Plain anchor: Next Link prefetch must never start the sign-in flow early. */}
      <a
        className="lg-btn-primary inline-flex h-11 items-center gap-2 px-4 text-[14px] font-medium"
        href={SIGN_IN}
      >
        <span>{HISTORY.signIn}</span>
        <ArrowRight aria-hidden="true" className="size-4" />
      </a>
    </div>
  );
}

function EmptyHistory() {
  return (
    <div className="lg-glass-card max-w-[640px] space-y-3 rounded-[18px] p-4 sm:p-5">
      <p className="text-[15px] leading-relaxed text-[var(--ink-2)]">
        {HISTORY.empty}
      </p>
      <Link
        href={PROGRESS_HREF}
        className="lg-btn-glass inline-flex h-11 items-center gap-2 px-4 text-[14px] font-medium"
      >
        <span>{HISTORY.now}</span>
        <ArrowRight aria-hidden="true" className="size-4" />
      </Link>
    </div>
  );
}

function useEarlier() {
  const [found, setFound] = useState<LegacyHistory | null>(null);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [settledTurn, setSettledTurn] = useState(-1);
  const [from, setFrom] = useState({ offset: 0, turn: 0 });

  useEffect(() => {
    const control = new AbortController();
    const params = new URLSearchParams({
      limit: String(PAGE_SIZE),
      offset: String(from.offset),
    });

    bffGet<unknown>(`/api/course/history?${params}`, { signal: control.signal })
      .then((raw) => parseLegacyHistory(raw))
      .then(
        (page) => {
          if (control.signal.aborted) return;
          setTrouble(null);
          setSettledTurn(from.turn);
          setFound((had) => {
            if (from.offset > 0 && had) {
              const seen = new Set(had.attempts.map((a) => a.assessment_id));
              const added = page.attempts.filter((a) => !seen.has(a.assessment_id));
              return { ...page, attempts: [...had.attempts, ...added] };
            }
            return page;
          });
        },
        (error: unknown) => {
          if (control.signal.aborted) return;
          setSettledTurn(from.turn);
          setTrouble(troubleOf(error));
        },
      );

    return () => control.abort();
  }, [from]);

  // On a shared computer, someone may have signed out in another tab. Their results must not still be here afterwards.
  useEffect(() => {
    let active = true;
    let pending: AbortController | null = null;
    const check = () => {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      void bffGet<unknown>("/api/course/history?limit=1", { signal: controller.signal }).catch(
        (error: unknown) => {
          if (active && !controller.signal.aborted && troubleOf(error) === "signedOut") {
            setTrouble("signedOut");
          }
        },
      );
    };
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    return () => {
      active = false;
      pending?.abort();
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
    };
  }, []);

  const older = found?.next_offset ?? null;
  const loadingMore =
    found !== null && from.offset > 0 && settledTurn !== from.turn && trouble === null;

  const retry = useCallback(() => {
    setTrouble(null);
    setFrom((f) => ({ ...f, turn: f.turn + 1 }));
  }, []);

  const showOlder =
    older === null
      ? null
      : () => {
          if (loadingMore) return;
          setTrouble(null);
          setFrom((f) => ({ offset: older, turn: f.turn + 1 }));
        };

  return {
    found: trouble === "signedOut" ? null : found,
    trouble,
    loadingMore,
    retry,
    /** Null when everything is on the page. */
    showOlder,
  };
}

function Earlier() {
  const { found, trouble, loadingMore, retry, showOlder } = useEarlier();

  if (trouble === "signedOut") return <SignIn alert />;
  if (!found && trouble) {
    return (
      <ErrorBanner
        title={HISTORY_COPY.errorTitle}
        message={HISTORY.lost}
        onRetry={retry}
        retryLabel={HISTORY.tryAgain}
        className="max-w-[580px]"
      />
    );
  }
  if (!found) return <Loading />;
  if (!wasHereBefore(found)) return <EmptyHistory />;

  const lessons = found.lessons.filter(opened);
  const showAttempts = found.attempts.length > 0 || showOlder !== null || trouble === "lost";

  return (
    <div className="space-y-4">
      <div className="lg-glass-card flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 rounded-[18px] px-4 py-2.5 sm:px-5">
        <p className="text-[14px] leading-snug text-[var(--ink-2)]">
          {HISTORY.intro}
        </p>
        <Link
          href={PROGRESS_HREF}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 text-[14px] font-medium text-[var(--blue)] underline underline-offset-4 hover:text-[var(--blue-deep)]"
        >
          <span>{HISTORY.now}</span>
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>

      {lessons.length > 0 ? <HistoryLessons lessons={lessons} /> : null}

      {showAttempts ? (
        <HistoryAttempts
          attempts={found.attempts}
          onOlder={showOlder}
          loadingOlder={loadingMore}
          error={trouble === "lost" ? HISTORY.lost : null}
          onRetry={retry}
        />
      ) : null}
    </div>
  );
}

export function HistoryView() {
  const { enabled, loading, user } = useDiversifiedAuth();
  if (loading) return <Loading />;
  if (enabled && !user) return <SignIn />;
  // Another person signing in starts it afresh, with nothing of the last one's on screen.
  return <Earlier key={user?.id ?? "nobody"} />;
}
