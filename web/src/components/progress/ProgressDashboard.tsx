"use client";

// /progress body: class bars, ideas worth a refresh, and what you know.
// Read-only: two GETs through the BFF, nothing written.

import { PROGRESS_COPY } from "@/copy/progress";
import { ClassProgress } from "./ClassProgress";
import { classBars, hasStarted, ideasByClass, levelCounts, refreshRows } from "./progressModel";
import { RefreshList } from "./RefreshList";
import { useProgressData } from "./useProgressData";
import { WhatYouKnow } from "./WhatYouKnow";

export function ProgressDashboard() {
  const { data, error, reload } = useProgressData();

  if (error) {
    return (
      <div role="alert" className="max-w-[560px] space-y-3 rounded-[16px] border border-[var(--rule)] bg-[var(--paper)] p-5">
        <p className="text-[17px] font-semibold text-[var(--ink)]">{PROGRESS_COPY.errorTitle}</p>
        <p className="text-[16px] text-[var(--ink-2)]">{error}</p>
        <button type="button" onClick={reload} className="lg-btn-glass h-11 px-5 text-[16px] font-medium">
          {PROGRESS_COPY.tryAgain}
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <p role="status" className="text-[17px] text-[var(--ink-2)]">
        {PROGRESS_COPY.loading}
      </p>
    );
  }

  const concepts = data.mastery.concepts;
  return (
    <div className="space-y-10">
      <ClassProgress bars={classBars(data.curriculum)} />
      <RefreshList rows={refreshRows(data.mastery)} />
      <WhatYouKnow groups={ideasByClass(concepts)} counts={levelCounts(concepts)} started={hasStarted(concepts)} />
    </div>
  );
}
