"use client";

// Loading, and everything that can stop a test from opening. Each renders inside a centered
// Liquid Glass card, states what happened plainly, and gives one clear action.

import { AlertCircle, Loader2, RotateCcw } from "lucide-react";
import Link from "next/link";
import { SHORT_TEST as T } from "@/copy/shortTest";
import { cn } from "@/lib/cn";
import { lessonHref, LESSONS_HREF, signInHref, testHref } from "@/lib/links";
import type { ShortTest } from "./useShortTest";
import { useStart } from "./useStart";

/** Calm Liquid Glass loading card shown while the test loads. */
export function Loading() {
  return (
    <main id="main-content" tabIndex={-1} className="st-main st-main-solo outline-none" aria-busy="true">
      <div className="lg-glass-card flex items-center gap-3 rounded-[20px] p-6">
        <Loader2 aria-hidden="true" className="size-5 shrink-0 animate-spin text-[var(--blue)]" />
        <p role="status" className="text-[15.5px] font-medium text-[var(--ink-2)]">
          {T.loading}
        </p>
      </div>
    </main>
  );
}

/** Fallback when the test address itself is missing. */
export function MissingTest() {
  const { title, text } = T.trouble.missing;
  return (
    <main id="main-content" tabIndex={-1} className="st-main st-main-solo outline-none">
      <div className="lg-glass-card flex flex-col gap-5 rounded-[20px] border border-fin-risk-border/60 bg-fin-risk-bg/35 p-6">
        <div role="alert" className="flex items-start gap-3">
          <AlertCircle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-fin-risk-ink" />
          <div className="space-y-1">
            <h2 className="font-display text-[20px] font-semibold tracking-[-0.015em] text-[var(--ink)]">{title}</h2>
            <p className="text-[15px] leading-[1.6] text-[var(--ink-2)]">{text}</p>
          </div>
        </div>
        <div className="st-ways">
          <Link
            className="lg-btn-primary inline-flex min-h-[44px] items-center justify-center px-5 text-[14.5px] font-medium"
            data-ready="true"
            href={LESSONS_HREF}
          >
            {T.lessons}
          </Link>
        </div>
      </div>
    </main>
  );
}

export function InTheWay({ room }: { room: ShortTest }) {
  const { trouble } = room;
  const lesson = room.lesson ?? room.test?.session_id ?? null;
  const { state, start } = useStart(lesson);
  if (!trouble) return null;
  const { title, text } = T.trouble[trouble];
  const isErrorSurface = trouble === "unreachable" || trouble === "missing";

  return (
    <main id="main-content" tabIndex={-1} className="st-main st-main-solo outline-none">
      <div
        className={cn(
          "lg-glass-card pl-in flex flex-col gap-5 rounded-[20px] p-6",
          isErrorSurface && "border border-fin-risk-border/60 bg-fin-risk-bg/35",
        )}
      >
        <div
          role="alert"
          data-signed-out={trouble === "signed_out" ? "" : undefined}
          className="flex items-start gap-3"
        >
          <AlertCircle
            aria-hidden="true"
            className={cn("mt-0.5 size-5 shrink-0", isErrorSurface ? "text-fin-risk-ink" : "text-[var(--blue)]")}
          />
          <div className="space-y-1.5">
            <h2 className="font-display text-[20px] font-semibold tracking-[-0.015em] text-[var(--ink)]">{title}</h2>
            <p className="text-[15px] leading-[1.6] text-[var(--ink-2)]">{text}</p>
          </div>
        </div>

        <div className="st-ways">
          {trouble === "unreachable" ? (
            <button
              type="button"
              className="lg-btn-primary inline-flex min-h-[44px] items-center justify-center px-5 text-[14.5px] font-medium"
              data-ready="true"
              onClick={room.reload}
            >
              {T.tryAgain}
            </button>
          ) : null}
          {trouble === "signed_out" ? (
            <a
              className="lg-btn-primary inline-flex min-h-[44px] items-center justify-center px-5 text-[14.5px] font-medium"
              data-ready="true"
              href={signInHref(testHref(room.id))}
            >
              {T.signIn}
            </a>
          ) : null}
          {trouble === "replaced" && lesson ? (
            <button
              type="button"
              className="lg-btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 px-5 text-[14.5px] font-medium"
              data-ready="true"
              aria-busy={state === "opening"}
              disabled={state === "opening"}
              onClick={() => void start()}
            >
              <RotateCcw aria-hidden="true" className="size-4 shrink-0" />
              {state === "opening" ? T.opening : T.startNew}
            </button>
          ) : null}
          {trouble === "missing" || (trouble === "replaced" && !lesson) ? (
            <Link
              className="lg-btn-primary inline-flex min-h-[44px] items-center justify-center px-5 text-[14.5px] font-medium"
              data-ready="true"
              href={LESSONS_HREF}
            >
              {T.lessons}
            </Link>
          ) : (
            <Link
              className="lg-btn-glass inline-flex min-h-[44px] items-center justify-center px-5 text-[14.5px] font-medium"
              href={lesson ? lessonHref(lesson) : LESSONS_HREF}
            >
              {lesson ? T.back : T.lessons}
            </Link>
          )}
        </div>

        {state === "failed" ? (
          <p className="st-alert st-alert-warn" role="alert">
            {T.didNotOpen}
          </p>
        ) : null}
      </div>
    </main>
  );
}
