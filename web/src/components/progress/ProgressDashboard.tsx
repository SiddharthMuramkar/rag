"use client";

// /progress body: class bars, ideas worth a refresh, and what you know.
// Read-only: two GETs through the BFF, nothing written; refreshes on window focus and BFCache restore.

import { useEffect } from "react";
import { ErrorBanner } from "@/components/workspace/ErrorBanner";
import { PROGRESS_COPY } from "@/copy/progress";
import { ClassProgress } from "./ClassProgress";
import { ConceptMapSummary } from "./ConceptMapSummary";
import { DecisionBriefTimeline } from "./DecisionBriefTimeline";
import {
  classBars,
  conceptMapSummary,
  decisionBriefRows,
  hasStarted,
  ideasByClass,
  levelCounts,
  refreshRows,
} from "./progressModel";
import { RefreshList } from "./RefreshList";
import { useProgressData } from "./useProgressData";
import { WhatYouKnow } from "./WhatYouKnow";

export function ProgressDashboard() {
  const { data, error, reload, refresh } = useProgressData();

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) refresh();
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [refresh]);

  if (error) {
    return (
      <ErrorBanner
        title={PROGRESS_COPY.errorTitle}
        message={error}
        onRetry={reload}
        retryLabel={PROGRESS_COPY.tryAgain}
        className="max-w-[580px]"
      />
    );
  }

  if (!data) {
    return (
      <div className="lg-glass-card rounded-[20px] p-5 sm:p-7">
        <p role="status" className="text-[16px] font-medium text-[var(--ink-2)]">
          {PROGRESS_COPY.loading}
        </p>
        <div aria-hidden="true" className="mt-5 space-y-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="space-y-2">
              <div className="flex items-center justify-between gap-4">
                <div className="h-4 w-48 animate-pulse rounded bg-[var(--fill)]" />
                <div className="h-3.5 w-28 animate-pulse rounded bg-[var(--fill)]" />
              </div>
              <div className="h-2.5 w-full animate-pulse rounded-full bg-[var(--fill)]" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const concepts = data.mastery.concepts;
  return (
    <div className="space-y-6">
      <div className="lg-glass-card rounded-[20px] p-5 sm:p-7">
        <ConceptMapSummary summary={conceptMapSummary(data.mastery)} />
      </div>
      <div className="lg-glass-card rounded-[20px] p-5 sm:p-7">
        <ClassProgress bars={classBars(data.curriculum)} />
      </div>
      <div className="lg-glass-card rounded-[20px] p-5 sm:p-7">
        <DecisionBriefTimeline
          anchorTicker={data.briefs.anchor_company?.ticker ?? null}
          rows={decisionBriefRows(data.briefs)}
        />
      </div>
      <div className="lg-glass-card rounded-[20px] p-5 sm:p-7">
        <RefreshList rows={refreshRows(data.mastery)} />
      </div>
      <div className="lg-glass-card rounded-[20px] p-5 sm:p-7">
        <WhatYouKnow
          groups={ideasByClass(concepts)}
          counts={levelCounts(concepts)}
          started={hasStarted(concepts)}
        />
      </div>
    </div>
  );
}
