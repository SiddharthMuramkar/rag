"use client";

// Tab 3 of the unified Notebook hub (/notebook?tab=review).
// Feeds raw mastery.due_for_refresh (IdeaToRefresh[]) + shakySessionIds directly into
// single-column RefreshList, followed by a hairline divider and calm <details> disclosures
// for "What you can do now", optional "Your practice calls", and conditional /history link.

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown } from "lucide-react";
import type { Contact } from "@/components/lessons/useProgress";
import { learned } from "@/components/progress/abilities";
import { DecisionBriefTimeline } from "@/components/progress/DecisionBriefTimeline";
import {
  decisionBriefRows,
  firstLessonPreview,
  LESSON_TITLE_MAP,
} from "@/components/progress/progressModel";
import { countActiveReviewItems, RefreshList } from "@/components/progress/RefreshList";
import type { ProgressExtras } from "@/components/progress/useProgressData";
import { WhatYouKnow } from "@/components/progress/WhatYouKnow";
import { NOTEBOOK } from "@/copy/notebook";
import { PROGRESS } from "@/copy/progress";
import { cn } from "@/lib/cn";
import type { Outline } from "@/lib/findLessons";
import { HISTORY_HREF, NOTEBOOK_REVIEW_HREF, signInHref } from "@/lib/links";
import type { Progress } from "@/lib/progress";

export interface WorthAnotherLookTabProps {
  progress: Progress | null;
  contact: Contact;
  outline: Outline | null;
  extras: ProgressExtras | null;
  retry: () => void;
  refresh: () => void;
  openDoneSection: boolean;
}

export function WorthAnotherLookTab({
  progress,
  contact,
  outline,
  extras,
  retry,
  refresh,
  openDoneSection,
}: WorthAnotherLookTabProps) {
  const [doneOverride, setDoneOverride] = useState<boolean | null>(null);
  const [callsOverride, setCallsOverride] = useState<boolean | null>(null);

  const ideas = useMemo(() => extras?.mastery?.due_for_refresh ?? [], [extras]);
  const shakySessionIds = useMemo(() => progress?.shaky ?? [], [progress]);
  const activeRecallCount = useMemo(
    () => countActiveReviewItems(ideas, shakySessionIds),
    [ideas, shakySessionIds],
  );

  const learnedCourses = useMemo(
    () => (progress && outline ? learned(progress, outline) : []),
    [outline, progress],
  );
  const firstLesson = useMemo(
    () => (progress ? firstLessonPreview(progress, outline) : null),
    [outline, progress],
  );
  const briefRows = useMemo(() => decisionBriefRows(extras?.briefs), [extras]);
  const anchorTicker = briefRows[0]?.ticker ?? null;
  const hasLegacyHistory = extras?.hasLegacyHistory ?? false;

  const autoOpenDone = activeRecallCount === 0 || openDoneSection;
  const autoOpenCalls = activeRecallCount === 0;
  const isDoneOpen = doneOverride ?? autoOpenDone;
  const isCallsOpen = callsOverride ?? autoOpenCalls;

  if (contact === "signedOut") {
    return (
      <div data-signed-out="" className="lg-glass-card space-y-3 rounded-[16px] p-5">
        <p role="alert" className="text-[14.5px] leading-relaxed text-[var(--ink-2)]">
          {NOTEBOOK.widgets.signedOut}
        </p>
        <a
          href={signInHref(NOTEBOOK_REVIEW_HREF)}
          className="lg-btn-primary inline-flex min-h-[44px] items-center px-4 text-[14px] font-medium"
        >
          {NOTEBOOK.widgets.signIn}
        </a>
      </div>
    );
  }

  return (
    <div data-testid="worth-another-look-tab" className="space-y-6">
      {contact === "lost" && !progress ? (
        <div className="lg-glass-card space-y-3 rounded-[16px] p-5">
          <p role="alert" className="text-[14.5px] leading-relaxed text-[var(--ink-2)]">
            {PROGRESS.unreached}
          </p>
          <button
            type="button"
            onClick={retry}
            className="lg-btn-glass inline-flex min-h-[44px] items-center px-4 text-[14px] font-medium text-[var(--ink)]"
          >
            {PROGRESS.tryAgain}
          </button>
        </div>
      ) : null}

      <RefreshList
        ideas={ideas}
        shakySessionIds={shakySessionIds}
        outline={outline}
        onItemCleared={refresh}
        hideHeading
      />

      <hr className="border-0 border-t lg-glass-divider" />

      <div className="space-y-3">
        <details
          data-testid="disclosure-what-you-can-do"
          open={isDoneOpen}
          className="lg-glass-card rounded-[16px] px-4 py-1 sm:px-5"
        >
          <summary
            onClick={(event) => {
              event.preventDefault();
              setDoneOverride(!isDoneOpen);
            }}
            className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 font-display text-[16px] font-semibold text-[var(--ink)] [&::-webkit-details-marker]:hidden"
          >
            <span>{NOTEBOOK.review.whatYouCanDoHeading}</span>
            <ChevronDown
              aria-hidden="true"
              className={cn(
                "size-4 shrink-0 text-[var(--muted)] transition-transform duration-150 motion-reduce:transition-none",
                isDoneOpen && "rotate-180",
              )}
            />
          </summary>
          <div className="border-t lg-glass-divider pb-4 pt-3">
            <WhatYouKnow
              courses={learnedCourses}
              firstLesson={firstLesson}
              lessonTitles={LESSON_TITLE_MAP}
              hideHeading
            />
          </div>
        </details>

        {briefRows.length > 0 ? (
          <details
            data-testid="disclosure-practice-calls"
            open={isCallsOpen}
            className="lg-glass-card rounded-[16px] px-4 py-1 sm:px-5"
          >
            <summary
              onClick={(event) => {
                event.preventDefault();
                setCallsOverride(!isCallsOpen);
              }}
              className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 font-display text-[16px] font-semibold text-[var(--ink)] [&::-webkit-details-marker]:hidden"
            >
              <span>{NOTEBOOK.review.practiceCallsHeading}</span>
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  "size-4 shrink-0 text-[var(--muted)] transition-transform duration-150 motion-reduce:transition-none",
                  isCallsOpen && "rotate-180",
                )}
              />
            </summary>
            <div className="border-t lg-glass-divider pb-4 pt-3">
              <DecisionBriefTimeline
                rows={briefRows}
                anchorTicker={anchorTicker}
                hideHeading
              />
            </div>
          </details>
        ) : null}

        {hasLegacyHistory ? (
          <div className="pt-1">
            <Link
              href={HISTORY_HREF}
              data-testid="notebook-history-link"
              className="inline-flex min-h-[44px] items-center gap-1.5 text-[14px] font-medium text-[var(--ink-2)] underline underline-offset-4 hover:text-[var(--ink)]"
            >
              <span>{NOTEBOOK.review.earlierHistory}</span>
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}
