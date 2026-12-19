"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { WidgetRenderer } from "@/components/widgets/WidgetRenderer";
import { ErrorBanner } from "@/components/workspace/ErrorBanner";
import { MAP_COPY } from "@/copy/map";
import type { MasteryOverviewResponse } from "@/generated/api";
import { bffErrorMessage, bffGet } from "@/lib/bff";

type FetchRequest = {
  id: number;
  background: boolean;
};

export function LiveConceptMapView() {
  const searchParams = useSearchParams();
  const focusConceptId = searchParams.get("concept")?.trim() || null;

  const [data, setData] = useState<MasteryOverviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [request, setRequest] = useState<FetchRequest>({ id: 0, background: false });
  const dataRef = useRef<MasteryOverviewResponse | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const path = focusConceptId
      ? `/api/mastery?current_concept_id=${encodeURIComponent(focusConceptId)}`
      : "/api/mastery";
    bffGet<MasteryOverviewResponse>(path, { signal: controller.signal }).then(
      (overview) => {
        if (controller.signal.aborted) return;
        dataRef.current = overview;
        setData(overview);
        setError(null);
      },
      (err: unknown) => {
        if (controller.signal.aborted) return;
        if (request.background && dataRef.current !== null) return;
        dataRef.current = null;
        setData(null);
        setError(bffErrorMessage(err));
      },
    );
    return () => controller.abort();
  }, [focusConceptId, request]);

  const reload = useCallback(() => {
    dataRef.current = null;
    setError(null);
    setData(null);
    setRequest((current) => ({ id: current.id + 1, background: false }));
  }, []);

  const refresh = useCallback(() => {
    setRequest((current) => ({ id: current.id + 1, background: true }));
  }, []);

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
        title={MAP_COPY.errorTitle}
        message={error}
        onRetry={reload}
        retryLabel={MAP_COPY.tryAgain}
        className="max-w-[580px]"
      />
    );
  }

  if (!data) {
    return (
      <div className="lg-glass-card rounded-[20px] p-5 sm:p-7">
        <p role="status" className="text-[16px] font-medium text-[var(--ink-2)]">
          {MAP_COPY.loading}
        </p>
        <div aria-hidden="true" className="mt-5 grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-24 animate-pulse rounded-[14px] bg-[var(--fill)]" />
          ))}
        </div>
      </div>
    );
  }

  const { summary } = data;
  const stats = [
    { label: MAP_COPY.stats.total, value: summary.total_concepts },
    { label: MAP_COPY.stats.mastered, value: summary.solid_count },
    { label: MAP_COPY.stats.practicing, value: summary.working_count },
    { label: MAP_COPY.stats.refresh, value: summary.due_for_refresh_count },
  ];

  return (
    <div className="space-y-5">
      <section
        aria-label={MAP_COPY.summaryLabel}
        data-testid="map-summary"
        className="grid grid-cols-2 gap-3 sm:grid-cols-4"
      >
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="lg-glass-card rounded-[16px] px-4 py-3.5"
          >
            <p className="text-[12px] font-medium text-[var(--muted)]">{stat.label}</p>
            <p className="mt-1 font-display text-[22px] font-semibold tabular-nums text-[var(--ink)]">
              {stat.value}
            </p>
          </div>
        ))}
      </section>

      <WidgetRenderer
        key={focusConceptId ?? "all"}
        mount={{ ...data.concept_map_mount, interactive: true, report_events: false }}
      />
    </div>
  );
}
