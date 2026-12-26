"use client";

// Left focal Liquid Glass visual stage for lesson pictures and clips.
// Zero @/lib/cn and zero lucide-react imports to stay strictly under the /learn/[sessionId] JS budget;
// SourcesSheet is lazy-loaded via dynamic import() only on first tap of the Sources glass pill.

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import type {
  CitedSourceItem,
  SourceEntry,
  SourcesSheetProps,
} from "@/components/studio/SourcesSheet";
import { PICTURE } from "@/copy/glass/lesson";
import type { SourceRef } from "@/generated/domain";

const SOURCES_DRAWER_ID = "evidence-drawer";

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

function isRawSourceRef(entry: SourceEntry): entry is SourceRef {
  return "source_kind" in entry;
}

function normalizeStageSources(entries?: readonly SourceEntry[] | null): CitedSourceItem[] {
  if (!entries || entries.length === 0) return [];
  const seen = new Set<string>();
  const items: CitedSourceItem[] = [];

  for (const entry of entries) {
    if (!entry) continue;
    const sourceKind = isRawSourceRef(entry) ? entry.source_kind : entry.sourceKind;
    const title = entry.title?.trim() ?? "";
    const locator = entry.locator?.trim() ?? "";
    if (!title && !locator) continue;

    const rawKey = isRawSourceRef(entry) ? entry.chunk_id?.trim() : "";
    const dedupeKey = rawKey || `${sourceKind}::${title}::${locator}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    items.push({
      key: `${sourceKind}-${items.length}-${title}-${locator}`,
      sourceKind,
      title: title || "Course note",
      locator,
    });
  }

  return items;
}

function BookIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-3.5 w-3.5 shrink-0 text-[var(--blue)]"
    >
      <path d="M12 7v14" />
      <path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />
    </svg>
  );
}

function MaximizeIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
    >
      <polyline points="15 3 21 3 21 9" />
      <polyline points="9 21 3 21 3 15" />
      <line x1="21" y1="3" x2="14" y2="10" />
      <line x1="3" y1="21" x2="10" y2="14" />
    </svg>
  );
}

function MinimizeIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
    >
      <polyline points="4 14 10 14 10 20" />
      <polyline points="20 10 14 10 14 4" />
      <line x1="14" y1="10" x2="21" y2="3" />
      <line x1="3" y1="21" x2="10" y2="14" />
    </svg>
  );
}

function LayersIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
    >
      <path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" />
      <path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" />
      <path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" />
    </svg>
  );
}

export interface VisualPaneProps {
  /** Lesson picture, clip frame, or other visual content inside the frosted stage. */
  children?: ReactNode;
  /** Optional course title shown in the top bar (marked as course content). */
  title?: string;
  /** Optional short plain-English label shown in the top bar (e.g. "Picture"). */
  label?: string;
  /** Accessible landmark label when rendering VisualPane as a standalone <section>. */
  ariaLabel?: string;
  /** Cited lecture sources. Renders a Sources glass pill ONLY when non-empty and lazy-loads SourcesSheet on first tap. */
  sources?: readonly SourceEntry[] | null;
  /** True when the visual pane is expanded to full workspace width on desktop. */
  maximized?: boolean;
  /** Toggles between split view and expanded visual stage on desktop. */
  onToggleMaximize?: () => void;
  /** Controlled open state when a parent manages SourcesSheet externally. */
  sourcesOpen?: boolean;
  /** External handler for opening SourcesSheet (if omitted, VisualPane lazy-loads SourcesSheet on first tap). */
  onOpenSources?: () => void;
  /** Plain-English empty message when no visual is rendered (defaults to PICTURE.empty). */
  emptyMessage?: string;
  /** Optional extra classes on the outer 14px Liquid Glass pane. */
  className?: string;
}

export function VisualPane({
  children,
  title,
  label,
  ariaLabel,
  sources,
  maximized = false,
  onToggleMaximize,
  sourcesOpen = false,
  onOpenSources,
  emptyMessage = PICTURE.empty,
  className,
}: VisualPaneProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [LoadedSourcesSheet, setLoadedSourcesSheet] =
    useState<ComponentType<SourcesSheetProps> | null>(null);
  const mountedRef = useRef(true);
  const loadingRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const normalizedSources = useMemo(() => normalizeStageSources(sources), [sources]);
  const cleanLabel = label?.trim() ?? "";
  const cleanTitle = title?.trim() ?? "";
  const hasHeading = Boolean(cleanLabel || cleanTitle);
  const hasContent = children !== undefined && children !== null && children !== false;
  const showSources = normalizedSources.length > 0;
  const showMaximize = Boolean(onToggleMaximize) && (hasContent || maximized);
  // A bar only when there is something to say; the lone Expand control floats in the corner instead.
  const showHeaderBar = hasHeading || showSources;
  const floatMaximize = showMaximize && !showHeaderBar;

  const isControlledSources = Boolean(onOpenSources);
  const isSheetOpen = isControlledSources ? Boolean(sourcesOpen) : sheetOpen && showSources;

  const handleOpenSources = useCallback(() => {
    if (onOpenSources) {
      onOpenSources();
      return;
    }
    setSheetOpen(true);
    if (LoadedSourcesSheet || loadingRef.current) return;
    loadingRef.current = import("@/components/studio/SourcesSheet")
      .then((mod) => {
        if (!mountedRef.current) return;
        setLoadedSourcesSheet(() => mod.SourcesSheet);
      })
      .catch(() => {
        if (!mountedRef.current) return;
        setSheetOpen(false);
      })
      .finally(() => {
        loadingRef.current = null;
      });
  }, [LoadedSourcesSheet, onOpenSources]);

  const handleCloseSources = useCallback(() => {
    setSheetOpen(false);
  }, []);

  const paneClassName = cx(
    "lg-glass-card relative flex h-full min-h-[240px] w-full flex-1 flex-col overflow-hidden rounded-[14px] border border-[var(--rule)] forced-colors:border-[CanvasText] min-[900px]:min-h-0",
    className,
  );

  const inner = (
    <>
      {showHeaderBar ? (
        <div
          data-testid="visual-pane-bar"
          className={cx(
            "lg-glass-divider flex shrink-0 items-center justify-between gap-2 border-b bg-[var(--pane)]/80 px-3.5 py-1.5 forced-colors:border-[CanvasText]",
          )}
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {cleanLabel ? (
              <span className="shrink-0 text-[12px] font-medium text-[var(--muted)]">
                {cleanLabel}
              </span>
            ) : null}
            {cleanLabel && cleanTitle ? (
              <span aria-hidden="true" className="text-[var(--line-strong)]">
                ·
              </span>
            ) : null}
            {cleanTitle ? (
              <span
                data-course-content=""
                className="min-w-0 truncate text-[13px] font-semibold tracking-[-0.01em] text-[var(--ink)]"
              >
                {cleanTitle}
              </span>
            ) : null}

            {showSources ? (
              <button
                type="button"
                data-testid="sources-trigger"
                aria-controls={SOURCES_DRAWER_ID}
                aria-expanded={isSheetOpen}
                onClick={handleOpenSources}
                className="lg-glass-pill relative inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 px-3 text-[12.5px] font-medium text-[var(--ink-2)] transition-[background,color,box-shadow] hover:text-[var(--ink)] hover:[background:var(--glass-bg-hover)] after:absolute after:-inset-y-2 after:inset-x-0 after:content-[''] forced-colors:border forced-colors:border-[ButtonText] motion-reduce:transition-none"
              >
                <BookIcon />
                <span className="tabular-nums">Sources ({normalizedSources.length})</span>
              </button>
            ) : null}
          </div>

          {showMaximize ? (
            <button
              type="button"
              data-testid="stage-maximize-toggle"
              aria-label={maximized ? "Restore split view" : "Expand visual stage"}
              aria-pressed={maximized}
              onClick={onToggleMaximize}
              className="lg-btn-icon hidden h-8 w-8 shrink-0 after:absolute after:-inset-2 after:content-[''] forced-colors:border forced-colors:border-[ButtonText] min-[900px]:inline-flex"
            >
              {maximized ? <MinimizeIcon /> : <MaximizeIcon />}
            </button>
          ) : null}
        </div>
      ) : null}

      {floatMaximize ? (
        <button
          type="button"
          data-testid="stage-maximize-toggle"
          aria-label={maximized ? "Restore split view" : "Expand visual stage"}
          aria-pressed={maximized}
          onClick={onToggleMaximize}
          className="lg-btn-icon absolute top-2 right-2 z-10 hidden h-8 w-8 shrink-0 after:absolute after:-inset-2 after:content-[''] forced-colors:border forced-colors:border-[ButtonText] min-[900px]:inline-flex"
        >
          {maximized ? <MinimizeIcon /> : <MaximizeIcon />}
        </button>
      ) : null}

      <div className="studio-scroll flex min-h-0 flex-1 flex-col overflow-y-auto p-3 sm:p-3.5 lg:p-4">
        {hasContent ? (
          <div
            className={cx(
              "mx-auto flex min-h-full w-full flex-1 flex-col min-[900px]:my-auto min-[900px]:min-h-0 min-[900px]:flex-none",
              maximized ? "max-w-[960px]" : "max-w-[760px]",
            )}
          >
            {children}
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center py-10">
            <div className="flex max-w-[340px] flex-col items-center rounded-[18px] border border-[var(--rule)] bg-[var(--raised)]/60 px-6 py-8 text-center forced-colors:border-[CanvasText]">
              <span
                aria-hidden="true"
                className="lg-glass-tile mb-3.5 inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--muted)]"
              >
                <LayersIcon />
              </span>
              <p
                data-testid="visual-empty"
                className="text-[14.5px] leading-[1.6] text-[var(--muted)]"
              >
                {emptyMessage}
              </p>
            </div>
          </div>
        )}
      </div>

      {!isControlledSources && LoadedSourcesSheet ? (
        <LoadedSourcesSheet
          open={isSheetOpen}
          sources={normalizedSources}
          onClose={handleCloseSources}
        />
      ) : null}
    </>
  );

  if (ariaLabel) {
    return (
      <section data-testid="visual-pane" aria-label={ariaLabel} className={paneClassName}>
        {inner}
      </section>
    );
  }

  return (
    <div data-testid="visual-pane" className={paneClassName}>
      {inner}
    </div>
  );
}
