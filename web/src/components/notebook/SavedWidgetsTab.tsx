"use client";

// Tab 1 of the unified Notebook hub (/notebook?tab=widgets):
// List mode (single-column rows, optional filter strip when >= 2 saved widgets, limit=50 pagination)
// and focused single-widget detail mode (&open={saved_widget_id}).

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { NOTEBOOK } from "@/copy/notebook";
import type {
  SavedWidget,
  SavedWidgetListResponse,
  SavedWidgetSourceKind,
  SavedWidgetSummary,
} from "@/generated/saved-widgets";
import { bffGet, isSignedOut } from "@/lib/bff";
import { cn } from "@/lib/cn";
import { COURSE_CATALOG, JOURNEY_HREF } from "@/lib/curriculum/courseCatalog";
import { NOTEBOOK_HREF, signInHref } from "@/lib/links";
import { SavedWidgetDetail } from "./SavedWidgetDetail";
import { SavedWidgetRow } from "./SavedWidgetRow";

const PAGE_LIMIT = 50;

type SourceFilter = "all" | SavedWidgetSourceKind;

const SOURCE_OPTIONS: readonly { id: SourceFilter; label: string }[] = [
  { id: "all", label: NOTEBOOK.widgets.sourceAll },
  { id: "lesson_widget", label: NOTEBOOK.widgets.sourceLessons },
  { id: "breakdown_widget", label: NOTEBOOK.widgets.sourceBreakdowns },
];

export interface SavedWidgetsTabProps {
  openId: string | null;
  onOpenId: (id: string | null) => void;
}

function buildListQuery(source: SourceFilter, trackId: string, offset: number): string {
  const params = new URLSearchParams({
    limit: String(PAGE_LIMIT),
    offset: String(offset),
  });
  if (source !== "all") params.set("source_kind", source);
  if (trackId) params.set("track_id", trackId);
  return `/api/saved-widgets?${params.toString()}`;
}

function summaryFromWidget(widget: SavedWidget): SavedWidgetSummary {
  return {
    saved_widget_id: widget.saved_widget_id,
    source_kind: widget.source_kind,
    lesson_id: widget.lesson_id,
    step_index: widget.step_index,
    turn_id: widget.turn_id,
    title: widget.title,
    view_kind: widget.view_kind,
    computed_outputs: widget.computed_outputs,
    note: widget.note,
    created_at: widget.created_at,
    updated_at: widget.updated_at,
  };
}

export function SavedWidgetsTab({ openId, onOpenId }: SavedWidgetsTabProps) {
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [trackFilter, setTrackFilter] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);

  const isFiltered = sourceFilter !== "all" || trackFilter !== "";
  const requestKey = `${sourceFilter}|${trackFilter}|${reloadNonce}`;

  const [listState, setListState] = useState<{
    key: string | null;
    items: SavedWidgetSummary[];
    total: number;
    unfilteredTotal: number;
    nextOffset: number | null;
    error: "lost" | "signedOut" | null;
  }>({
    key: null,
    items: [],
    total: 0,
    unfilteredTotal: 0,
    nextOffset: null,
    error: null,
  });

  const { items, total, unfilteredTotal, nextOffset, error } = listState;
  const loading = openId === null && listState.key !== requestKey;

  useEffect(() => {
    if (openId !== null) return;
    const controller = new AbortController();

    bffGet<SavedWidgetListResponse>(buildListQuery(sourceFilter, trackFilter, 0), {
      signal: controller.signal,
    }).then(
      (data) => {
        if (controller.signal.aborted) return;
        const loaded = Array.isArray(data.items) ? data.items : [];
        const resolvedTotal = typeof data.total === "number" ? data.total : loaded.length;
        setListState((prev) => ({
          key: requestKey,
          items: loaded,
          total: resolvedTotal,
          unfilteredTotal: !isFiltered ? resolvedTotal : prev.unfilteredTotal,
          nextOffset: data.next_offset ?? null,
          error: null,
        }));
      },
      (err: unknown) => {
        if (controller.signal.aborted) return;
        setListState((prev) => ({
          ...prev,
          key: requestKey,
          error: isSignedOut(err) ? "signedOut" : "lost",
        }));
      },
    );

    return () => controller.abort();
  }, [isFiltered, openId, requestKey, sourceFilter, trackFilter]);

  const handleShowMore = useCallback(async () => {
    if (nextOffset === null || loadingMore) return;
    setLoadingMore(true);
    setListState((prev) => ({ ...prev, error: null }));
    try {
      const data = await bffGet<SavedWidgetListResponse>(
        buildListQuery(sourceFilter, trackFilter, nextOffset),
      );
      const added = Array.isArray(data.items) ? data.items : [];
      setListState((prev) => {
        const seen = new Set(prev.items.map((row) => row.saved_widget_id));
        return {
          ...prev,
          items: [...prev.items, ...added.filter((row) => !seen.has(row.saved_widget_id))],
          nextOffset: data.next_offset ?? null,
        };
      });
    } catch (err: unknown) {
      setListState((prev) => ({
        ...prev,
        error: isSignedOut(err) ? "signedOut" : "lost",
      }));
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, nextOffset, sourceFilter, trackFilter]);

  const handleUpdated = useCallback((updated: SavedWidget) => {
    const summary = summaryFromWidget(updated);
    setListState((prev) => ({
      ...prev,
      items: prev.items.map((row) =>
        row.saved_widget_id === updated.saved_widget_id ? summary : row,
      ),
    }));
  }, []);

  const handleCopied = useCallback(
    (copy: SavedWidget) => {
      const summary = summaryFromWidget(copy);
      setListState((prev) => ({
        ...prev,
        items: [summary, ...prev.items.filter((r) => r.saved_widget_id !== copy.saved_widget_id)],
        unfilteredTotal: prev.unfilteredTotal + 1,
      }));
      onOpenId(copy.saved_widget_id);
    },
    [onOpenId],
  );

  const handleRemoved = useCallback(
    (removedId: string) => {
      setListState((prev) => ({
        ...prev,
        items: prev.items.filter((row) => row.saved_widget_id !== removedId),
        total: Math.max(0, prev.total - 1),
        unfilteredTotal: Math.max(0, prev.unfilteredTotal - 1),
      }));
      onOpenId(null);
      setReloadNonce((n) => n + 1);
    },
    [onOpenId],
  );

  if (openId !== null) {
    return (
      <SavedWidgetDetail
        key={openId}
        savedWidgetId={openId}
        onBack={() => onOpenId(null)}
        onUpdated={handleUpdated}
        onCopied={handleCopied}
        onRemoved={handleRemoved}
      />
    );
  }

  if (error === "signedOut") {
    return (
      <div data-signed-out="" className="lg-glass-card space-y-3 rounded-[16px] p-5">
        <p role="alert" className="text-[14.5px] leading-relaxed text-[var(--ink-2)]">
          {NOTEBOOK.widgets.signedOut}
        </p>
        <a
          href={signInHref(NOTEBOOK_HREF)}
          className="lg-btn-primary inline-flex min-h-[44px] items-center px-4 text-[14px] font-medium"
        >
          {NOTEBOOK.widgets.signIn}
        </a>
      </div>
    );
  }

  if (loading && items.length === 0) {
    return (
      <div aria-busy="true" className="lg-glass-card rounded-[16px] p-5">
        <p role="status" className="text-[14.5px] text-[var(--ink-2)]">
          {NOTEBOOK.widgets.loading}
        </p>
      </div>
    );
  }

  if (error === "lost" && items.length === 0) {
    return (
      <div className="lg-glass-card space-y-3 rounded-[16px] p-5">
        <p role="alert" className="text-[14.5px] text-[var(--ink-2)]">
          {NOTEBOOK.widgets.loadError}
        </p>
        <button
          type="button"
          onClick={() => setReloadNonce((n) => n + 1)}
          className="lg-btn-glass inline-flex min-h-[44px] items-center px-4 text-[14px] font-medium text-[var(--ink)]"
        >
          {NOTEBOOK.widgets.tryAgain}
        </button>
      </div>
    );
  }

  const showFilterStrip = unfilteredTotal >= 2 || total >= 2 || isFiltered;

  if (!isFiltered && items.length === 0) {
    return (
      <div
        data-testid="saved-widgets-empty"
        className="lg-glass-card space-y-3 rounded-[16px] p-6"
      >
        <h2 className="font-display text-[18px] font-semibold text-[var(--ink)]">
          {NOTEBOOK.widgets.emptyTitle}
        </h2>
        <p className="text-[14.5px] leading-relaxed text-[var(--ink-2)]">
          {NOTEBOOK.widgets.emptyBody}
        </p>
        <Link
          href={JOURNEY_HREF}
          className="lg-btn-primary inline-flex min-h-[44px] items-center px-4 text-[14px] font-medium"
        >
          {NOTEBOOK.widgets.emptyAction}
        </Link>
      </div>
    );
  }

  return (
    <div data-testid="saved-widgets-list" className="space-y-4">
      {showFilterStrip ? (
        <div
          data-testid="saved-widgets-filters"
          className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between"
        >
          <div
            role="group"
            aria-label={NOTEBOOK.widgets.filterSourceLabel}
            className="flex flex-wrap gap-1.5"
          >
            {SOURCE_OPTIONS.map((opt) => {
              const active = sourceFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSourceFilter(opt.id)}
                  className={cn(
                    "inline-flex min-h-[44px] items-center rounded-full px-3.5 text-[13.5px] font-medium transition-colors",
                    active
                      ? "lg-glass-pill lg-glass-tint text-[var(--ink)]"
                      : "lg-btn-ghost text-[var(--ink-2)] hover:text-[var(--ink)]",
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <select
            aria-label={NOTEBOOK.widgets.courseFilterLabel}
            value={trackFilter}
            onChange={(event) => setTrackFilter(event.target.value)}
            className="min-h-[44px] rounded-full border border-[var(--glass-border)] bg-[var(--paper)]/75 px-3.5 text-[13.5px] font-medium text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] sm:max-w-[240px]"
          >
            <option value="">{NOTEBOOK.widgets.courseAll}</option>
            {COURSE_CATALOG.map((course) => (
              <option key={course.trackId} value={course.trackId}>
                {course.title}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {items.length === 0 ? (
        <div className="lg-glass-card space-y-3 rounded-[16px] p-5">
          <p className="text-[14.5px] text-[var(--ink-2)]">{NOTEBOOK.widgets.filteredEmpty}</p>
          <button
            type="button"
            onClick={() => {
              setSourceFilter("all");
              setTrackFilter("");
            }}
            className="lg-btn-glass inline-flex min-h-[44px] items-center px-4 text-[13.5px] font-medium text-[var(--ink)]"
          >
            {NOTEBOOK.widgets.clearFilters}
          </button>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((item) => (
            <SavedWidgetRow key={item.saved_widget_id} item={item} onOpen={onOpenId} />
          ))}
        </ul>
      )}

      {nextOffset !== null ? (
        <div className="pt-1">
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void handleShowMore()}
            className="lg-btn-glass inline-flex min-h-[44px] items-center px-4 text-[14px] font-medium text-[var(--ink)] disabled:opacity-50"
          >
            {loadingMore ? NOTEBOOK.widgets.loadingMore : NOTEBOOK.widgets.showMore}
          </button>
        </div>
      ) : null}
    </div>
  );
}
