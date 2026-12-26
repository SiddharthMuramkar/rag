"use client";

// One calm Liquid Glass toast at the bottom of the screen when the backend can't be reached or wants a sign-in. It moves nothing.

import { LogIn, RotateCw, WifiOff } from "lucide-react";
import { LESSONS } from "@/copy/lessons";
import type { ProgressView } from "./useProgress";

export function LostContact({ progress, contact, retry }: ProgressView) {
  const lost = contact === "lost";
  const out = contact === "signedOut";
  const returnTo = typeof window === "undefined" ? "/learn" : window.location.pathname;

  return (
    <div
      className="lost pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-3.5 pb-[max(1rem,env(safe-area-inset-bottom))]"
      role="status"
      data-shown={lost || out}
    >
      {lost ? (
        <div className="lg-glass-popover pointer-events-auto flex w-full max-w-[660px] flex-wrap items-center justify-between gap-3 rounded-[20px] px-4 py-2.5 sm:flex-nowrap sm:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span
              aria-hidden="true"
              className="lg-glass-pill flex size-8 shrink-0 items-center justify-center text-[var(--muted)]"
            >
              <WifiOff className="size-4" />
            </span>
            <span className="min-w-0 text-[14px] leading-snug text-[var(--ink-2)]">
              {progress ? LESSONS.lost : LESSONS.lostNew}
            </span>
          </div>
          <button
            type="button"
            onClick={retry}
            className="lg-btn-glass m-0! inline-flex min-h-[44px] shrink-0 items-center gap-1.5 px-4! py-0! text-[13.5px] font-medium text-[var(--ink)]! no-underline!"
          >
            <RotateCw aria-hidden="true" className="size-3.5 shrink-0" />
            <span>{LESSONS.tryAgain}</span>
          </button>
        </div>
      ) : null}

      {/* A plain link: a prefetch must never start the sign-in flow early. */}
      {out ? (
        <div
          data-signed-out=""
          className="lg-glass-popover pointer-events-auto flex w-full max-w-[660px] flex-wrap items-center justify-between gap-3 rounded-[20px] px-4 py-2.5 sm:flex-nowrap sm:px-5"
        >
          <span className="min-w-0 flex-1 text-[14px] leading-snug text-[var(--ink-2)]">
            {LESSONS.signedOut}
          </span>
          <a
            href={`/login?returnTo=${encodeURIComponent(returnTo)}`}
            className="lg-btn-primary m-0! inline-flex min-h-[44px] shrink-0 items-center gap-1.5 px-4! py-0! text-[13.5px] font-medium text-white! no-underline!"
          >
            <LogIn aria-hidden="true" className="size-3.5 shrink-0" />
            <span>{LESSONS.signIn}</span>
          </a>
        </div>
      ) : null}
    </div>
  );
}
