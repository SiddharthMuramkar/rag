"use client";

// Someone followed a link to a lesson that comes later. Say what comes first, and let them in anyway if they want.

import Link from "next/link";
import { useState } from "react";
import { dispatchPreferencesChanged } from "@/components/chrome/preferencesEvent";
import { LOCKED, STEPS } from "@/copy/glass/lesson";
import { PLAYER } from "@/copy/player";
import type { CurriculumPreferencesResponse } from "@/generated/api";
import type { LessonLocked } from "@/generated/classroom";
import { bffPut } from "@/lib/bff";
import { lessonHref, LESSONS_HREF } from "@/lib/links";

export interface NotOpenYetProps {
  why: LessonLocked;
  title?: string;
  onOpened: () => void;
}

function LockIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

function LockOpenIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-[var(--blue)]" aria-hidden="true">
      <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 9.9-1" />
    </svg>
  );
}

function ArrowRightIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

function ArrowLeftIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
      <path d="m12 19-7-7 7-7" />
      <path d="M19 12H5" />
    </svg>
  );
}

function LockedAfter({ title }: { title: string }) {
  const marker = "\u0000";
  const [before, after] = PLAYER.lockedAfter(marker).split(marker);
  return (
    <>
      {before}
      <span data-course-content="">{title}</span>
      {after}
    </>
  );
}

export function NotOpenYet({ why, title = PLAYER.lockedTitle, onOpened }: NotOpenYetProps) {
  const [state, setState] = useState<"idle" | "opening" | "failed">("idle");
  const first = why.finish_first;
  const openAll = async () => {
    if (state === "opening") return;
    setState("opening");
    try {
      const saved = await bffPut<CurriculumPreferencesResponse>("/api/curriculum/preferences", { unlock_all: true });
      dispatchPreferencesChanged({ unlock_all: saved.unlock_all });
      onOpened();
    } catch {
      setState("failed");
    }
  };
  return (
    <div className="flex min-h-[60dvh] flex-1 items-center justify-center px-4 py-12">
      <section
        role="alert"
        data-testid="locked-lesson"
        className="lg-glass-card w-full max-w-[540px] space-y-5 rounded-[24px] p-6 sm:p-8"
      >
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="lg-glass-tile inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--muted)]"
          >
            <LockIcon />
          </span>
          <p className="text-[12.5px] font-medium text-[var(--muted)]">{STEPS.notYet}</p>
        </div>

        <h2 className="font-display text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-[var(--ink)]">
          {title}
        </h2>

        <div className="space-y-2.5 text-[14.5px] leading-[1.6] text-[var(--ink-2)]">
          <p>
            {first ? (
              <LockedAfter title={first.title} />
            ) : why.locked_reason ? (
              <span data-course-content="">{why.locked_reason}</span>
            ) : (
              LOCKED.fallbackBody
            )}
          </p>
          <p>{PLAYER.lockedChoice}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          {first ? (
            <>
              <Link
                href={first.id.startsWith("session.") ? lessonHref(first.id) : LESSONS_HREF}
                className="lg-btn-primary inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-5 py-2 text-[14.5px] font-semibold"
              >
                <span>{PLAYER.goThere}</span>
                <ArrowRightIcon />
              </Link>
              {first.id.startsWith("session.") ? (
                <Link
                  href={LESSONS_HREF}
                  className="lg-btn-glass inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 py-2 text-[14px] font-medium text-[var(--ink)]"
                >
                  <ArrowLeftIcon />
                  <span>{PLAYER.backLabel}</span>
                </Link>
              ) : null}
            </>
          ) : (
            <Link
              href={LESSONS_HREF}
              className="lg-btn-primary inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-5 py-2 text-[14.5px] font-semibold"
            >
              <ArrowLeftIcon />
              <span>{PLAYER.backLabel}</span>
            </Link>
          )}
        </div>

        <div className="lg-glass-divider border-t pt-4">
          <button
            type="button"
            data-testid="locked-lesson-unlock-all"
            disabled={state === "opening"}
            onClick={() => void openAll()}
            className="lg-btn-glass inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 py-2 text-[14px] font-medium text-[var(--ink)] disabled:opacity-55"
          >
            <LockOpenIcon />
            <span>{state === "opening" ? PLAYER.openingAll : PLAYER.openAll}</span>
          </button>
          {state === "failed" ? (
            <p className="mt-2.5 text-[13.5px] leading-[1.45] text-[var(--danger)]">{PLAYER.openAllFailed}</p>
          ) : null}
        </div>
      </section>
    </div>
  );
}
