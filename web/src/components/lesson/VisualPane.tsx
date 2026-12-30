"use client";

// Left focal Liquid Glass visual stage for lesson widgets and tutor breakdowns.
// Zero @/lib/cn and zero lucide-react imports to stay strictly under the /learn/[sessionId] JS budget;
// SourcesSheet is lazy-loaded via dynamic import() only on first tap of the Sources glass pill.

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import type { SaveWidgetController } from "@/components/player/useSaveWidget";
import { SceneErrorBoundary } from "@/components/scene/SceneErrorBoundary";
import type { SourcesSheetProps } from "@/components/studio/SourcesSheet";
import { PICTURE } from "@/copy/glass/lesson";
import { PLAYER } from "@/copy/player";
import { normalizeSourceRefs, type SourceEntry } from "@/lib/citations";
import { notebookHref } from "@/lib/links";
import {
  VisualStageBar,
  VisualStageFooter,
  type StageLayer,
} from "./VisualStageBar";

const SOURCES_DRAWER_ID = "evidence-drawer";

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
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

function BookmarkIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-3.5 w-3.5 shrink-0"
    >
      <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-3.5 w-3.5 shrink-0 text-[var(--fin-cash-ink)]"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function CloseIcon() {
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
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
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
  /** Lesson widget or breakdown widget rendered inside the frosted stage. */
  children?: ReactNode;
  /** Optional course title shown in the top bar (marked as course content). */
  title?: string;
  /** Optional short plain-English label shown in the top bar (e.g. "Widget"). */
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
  /** Active stage layer ("lesson" or "breakdown") when breakdowns exist. */
  stageLayer?: StageLayer;
  /** Switches between Lesson Widget and Breakdown Widget layers. */
  onSelectLayer?: (layer: StageLayer) => void;
  /** Number of breakdown turns available for the current step (0 hides all switcher chrome). */
  breakdownCount?: number;
  /** 1-based index of the active breakdown within the current step. */
  breakdownIndex?: number;
  /** Steps backward (-1) or forward (+1) through breakdown turns on this step. */
  onStepBreakdown?: (delta: -1 | 1) => void;
  /** True when a breakdown on this step has not yet been viewed. */
  hasUnseenBreakdown?: boolean;
  /** Key resetting SceneErrorBoundary when switching steps, layers, or breakdown turns. */
  boundaryResetKey?: string | number;
  /** Called by SceneErrorBoundary recovery button when a breakdown fails to render. */
  onReturnToLesson?: () => void;
  /** Progressive Save visibility (false hides Save on untouched Lesson Widgets). */
  saveVisible?: boolean;
  /** Controller from useSaveWidget managing Save request, dedupe state, and confirmation bar. */
  saveController?: SaveWidgetController;
  /** Called when learner hovers or focuses inside the stage canvas (for 0-control progressive Save). */
  onStageInteract?: () => void;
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
  stageLayer = "lesson",
  onSelectLayer,
  breakdownCount = 0,
  breakdownIndex = 1,
  onStepBreakdown,
  hasUnseenBreakdown = false,
  boundaryResetKey,
  onReturnToLesson,
  saveVisible = false,
  saveController,
  onStageInteract,
}: VisualPaneProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [LoadedSourcesSheet, setLoadedSourcesSheet] =
    useState<ComponentType<SourcesSheetProps> | null>(null);
  const mountedRef = useRef(true);
  const loadingRef = useRef<Promise<void> | null>(null);
  const baseId = useId();
  const lessonTabId = `${baseId}-lesson-tab`;
  const breakdownTabId = `${baseId}-breakdown-tab`;
  const panelId = `${baseId}-stage-panel`;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const normalizedSources = useMemo(() => normalizeSourceRefs(sources), [sources]);
  const cleanLabel = label?.trim() ?? "";
  const cleanTitle = title?.trim() ?? "";
  const hasHeading = Boolean(cleanLabel || cleanTitle);
  const hasContent = children !== undefined && children !== null && children !== false;
  const showSources = normalizedSources.length > 0;
  const showMaximize = Boolean(onToggleMaximize) && (hasContent || maximized);
  const hasBreakdowns = breakdownCount > 0 && Boolean(onSelectLayer);
  const showSave = Boolean(saveVisible && saveController);
  // A bar only when there is switcher chrome, a heading, or cited sources; otherwise Save/Expand float top-right.
  const showHeaderBar = hasBreakdowns || hasHeading || showSources;
  const floatControls = !showHeaderBar && (showMaximize || showSave);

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

  const handleSave = useCallback(() => {
    if (saveController) void saveController.save();
  }, [saveController]);

  const saveLabel = saveController?.isSaved
    ? PLAYER.savedWidget
    : saveController?.saving
      ? PLAYER.savingWidget
      : PLAYER.saveWidget;

  const paneClassName = cx(
    "lg-glass-card relative flex h-full min-h-[240px] w-full flex-1 flex-col overflow-hidden rounded-[14px] border border-[var(--rule)] forced-colors:border-[CanvasText] min-[900px]:min-h-0",
    className,
  );

  const inner = (
    <>
      {hasBreakdowns && onSelectLayer ? (
        <VisualStageBar
          stageLayer={stageLayer}
          onSelectLayer={onSelectLayer}
          breakdownCount={breakdownCount}
          breakdownIndex={breakdownIndex}
          onStepBreakdown={onStepBreakdown ?? (() => undefined)}
          hasUnseenBreakdown={hasUnseenBreakdown}
          lessonTabId={lessonTabId}
          breakdownTabId={breakdownTabId}
          panelId={panelId}
          saveVisible={showSave}
          isSaved={saveController?.isSaved}
          saving={saveController?.saving}
          onSave={showSave ? handleSave : undefined}
          sourcesCount={normalizedSources.length}
          sourcesOpen={isSheetOpen}
          sourcesDrawerId={SOURCES_DRAWER_ID}
          onOpenSources={showSources ? handleOpenSources : undefined}
          maximized={maximized}
          onToggleMaximize={showMaximize ? onToggleMaximize : undefined}
        />
      ) : showHeaderBar ? (
        <div
          data-testid="visual-pane-bar"
          className="lg-glass-divider flex shrink-0 items-center justify-between gap-2 border-b bg-[var(--pane)]/80 px-3.5 py-1.5 forced-colors:border-[CanvasText]"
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

          {showSave || showMaximize ? (
            <div className="hidden shrink-0 items-center gap-3 min-[900px]:flex">
              {showSave && saveController ? (
                <button
                  type="button"
                  data-testid="save-widget-button"
                  aria-pressed={saveController.isSaved}
                  disabled={saveController.saving}
                  onClick={handleSave}
                  className={cx(
                    "lg-glass-pill relative inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 px-3 text-[12.5px] font-medium whitespace-nowrap transition-[background,color,box-shadow] hover:text-[var(--ink)] hover:[background:var(--glass-bg-hover)] disabled:opacity-60 after:absolute after:-inset-y-1.5 after:-inset-x-0.5 after:content-[''] forced-colors:border forced-colors:border-[ButtonText] motion-reduce:transition-none",
                    saveController.isSaved ? "text-[var(--fin-cash-ink)]" : "text-[var(--ink-2)]",
                  )}
                >
                  {saveController.isSaved ? <CheckIcon /> : <BookmarkIcon />}
                  <span>{saveLabel}</span>
                </button>
              ) : null}
              {showMaximize ? (
                <button
                  type="button"
                  data-testid="stage-maximize-toggle"
                  aria-label={maximized ? "Restore split view" : "Expand visual stage"}
                  aria-pressed={maximized}
                  onClick={onToggleMaximize}
                  className="lg-btn-icon relative hidden h-8 w-8 shrink-0 after:absolute after:-inset-y-1.5 after:-inset-x-0.5 after:content-[''] forced-colors:border forced-colors:border-[ButtonText] min-[900px]:inline-flex"
                >
                  {maximized ? <MinimizeIcon /> : <MaximizeIcon />}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {floatControls ? (
        <div className="absolute top-2 right-2 z-10 hidden items-center gap-3 min-[900px]:flex">
          {showSave && saveController ? (
            <button
              type="button"
              data-testid="save-widget-button"
              aria-pressed={saveController.isSaved}
              disabled={saveController.saving}
              onClick={handleSave}
              className={cx(
                "lg-glass-pill relative inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 px-3 text-[12.5px] font-medium whitespace-nowrap transition-[background,color,box-shadow] hover:text-[var(--ink)] hover:[background:var(--glass-bg-hover)] disabled:opacity-60 after:absolute after:-inset-y-1.5 after:-inset-x-0.5 after:content-[''] forced-colors:border forced-colors:border-[ButtonText] motion-reduce:transition-none",
                saveController.isSaved ? "text-[var(--fin-cash-ink)]" : "text-[var(--ink-2)]",
              )}
            >
              {saveController.isSaved ? <CheckIcon /> : <BookmarkIcon />}
              <span>{saveLabel}</span>
            </button>
          ) : null}
          {showMaximize ? (
            <button
              type="button"
              data-testid="stage-maximize-toggle"
              aria-label={maximized ? "Restore split view" : "Expand visual stage"}
              aria-pressed={maximized}
              onClick={onToggleMaximize}
              className="lg-btn-icon relative hidden h-8 w-8 shrink-0 after:absolute after:-inset-y-1.5 after:-inset-x-0.5 after:content-[''] forced-colors:border forced-colors:border-[ButtonText] min-[900px]:inline-flex"
            >
              {maximized ? <MinimizeIcon /> : <MaximizeIcon />}
            </button>
          ) : null}
        </div>
      ) : null}

      <div
        id={hasBreakdowns ? panelId : undefined}
        role={hasBreakdowns ? "tabpanel" : undefined}
        aria-labelledby={
          hasBreakdowns
            ? stageLayer === "breakdown"
              ? breakdownTabId
              : lessonTabId
            : undefined
        }
        onKeyDown={(event) => {
          if (
            event.key === "Escape" &&
            hasBreakdowns &&
            stageLayer === "breakdown" &&
            onSelectLayer &&
            !isSheetOpen &&
            !saveController?.notice
          ) {
            event.preventDefault();
            onSelectLayer("lesson");
          }
        }}
        onMouseEnter={onStageInteract}
        onFocusCapture={onStageInteract}
        className="studio-scroll flex min-h-0 flex-1 flex-col overflow-y-auto p-3 sm:p-3.5 lg:p-4"
      >
        {hasContent ? (
          <div
            className={cx(
              "mx-auto flex min-h-full w-full flex-1 flex-col min-[900px]:my-auto min-[900px]:min-h-0 min-[900px]:flex-none",
              maximized ? "max-w-[960px]" : "max-w-[760px]",
            )}
          >
            <SceneErrorBoundary
              resetKey={boundaryResetKey}
              message={PLAYER.breakdownFallback}
              returnLabel={PLAYER.returnToLessonWidget}
              onReturn={stageLayer === "breakdown" ? onReturnToLesson : undefined}
            >
              {children}
            </SceneErrorBoundary>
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

      <VisualStageFooter
        stageLayer={stageLayer}
        breakdownCount={breakdownCount}
        breakdownIndex={breakdownIndex}
        onStepBreakdown={onStepBreakdown}
        saveVisible={showSave}
        isSaved={Boolean(saveController?.isSaved)}
        saving={Boolean(saveController?.saving)}
        onSave={showSave ? handleSave : undefined}
      />

      {saveController?.error ? (
        <p
          role="alert"
          data-testid="save-widget-error"
          className="lg-glass-divider shrink-0 border-t bg-[var(--fin-risk-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--fin-risk-ink)] forced-colors:border-[CanvasText]"
        >
          {saveController.error}
        </p>
      ) : null}

      {saveController?.notice ? (
        <div
          role="status"
          data-testid="save-widget-confirmation"
          className="lg-glass-divider flex shrink-0 flex-col gap-2 border-t bg-[var(--pane)]/95 px-3.5 py-2 text-[13px] text-[var(--ink)] transition-colors motion-reduce:transition-none forced-colors:border-[CanvasText]"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-medium text-[var(--ink)]">{PLAYER.savedToNotebook}</span>
              <span aria-hidden="true" className="text-[var(--line-strong)]">
                ·
              </span>
              <button
                type="button"
                data-testid="save-add-note-button"
                onClick={saveController.openNote}
                className="inline-flex min-h-[44px] cursor-pointer items-center px-1.5 font-medium text-[var(--blue-deep)] underline-offset-[3px] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] motion-reduce:transition-none"
              >
                {saveController.notice.noteStatus === "saved" ||
                saveController.notice.note.trim()
                  ? PLAYER.editNote
                  : PLAYER.addNote}
              </button>
              <span aria-hidden="true" className="text-[var(--line-strong)]">
                ·
              </span>
              <Link
                href={notebookHref({ open: saveController.notice.savedWidgetId })}
                data-testid="save-open-notebook-link"
                aria-label={PLAYER.openInNotebookLabel}
                className="inline-flex min-h-[44px] items-center px-1.5 font-medium text-[var(--blue-deep)] underline-offset-[3px] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] motion-reduce:transition-none"
              >
                {PLAYER.openInNotebook}
              </Link>
            </div>
            <button
              type="button"
              data-testid="save-dismiss-button"
              aria-label={PLAYER.closeSaveNotice}
              onClick={saveController.dismissNotice}
              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--fill-soft)] hover:text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] forced-colors:border forced-colors:border-[ButtonText] motion-reduce:transition-none"
            >
              <CloseIcon />
            </button>
          </div>

          {saveController.notice.noteOpen ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveController.saveNote();
              }}
              className="flex flex-wrap items-center gap-2 pb-1"
            >
              <input
                type="text"
                data-testid="save-note-input"
                value={saveController.notice.note}
                maxLength={500}
                aria-label={PLAYER.noteLabel}
                placeholder={PLAYER.notePlaceholder}
                onChange={(e) => saveController.setNoteDraft(e.target.value)}
                className="min-h-[44px] min-w-[160px] flex-1 rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] px-3 py-2 text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--blue)]"
              />
              <button
                type="submit"
                data-testid="save-note-submit"
                disabled={saveController.notice.noteStatus === "saving"}
                className="lg-btn-glass inline-flex min-h-[44px] shrink-0 cursor-pointer items-center rounded-full px-3.5 text-[13px] font-medium text-[var(--ink)] disabled:opacity-60 motion-reduce:transition-none"
              >
                {saveController.notice.noteStatus === "saving"
                  ? PLAYER.savingNote
                  : PLAYER.saveNote}
              </button>
            </form>
          ) : null}

          {saveController.notice.noteStatus === "saved" && !saveController.notice.noteOpen ? (
            <p data-testid="save-note-saved" className="text-[12.5px] text-[var(--fin-cash-ink)]">
              {PLAYER.noteSaved}
            </p>
          ) : null}

          {saveController.notice.noteError ? (
            <p role="alert" className="text-[12.5px] text-[var(--fin-risk-ink)]">
              {saveController.notice.noteError}
            </p>
          ) : null}
        </div>
      ) : null}

      {!isControlledSources && LoadedSourcesSheet ? (
        <LoadedSourcesSheet
          open={isSheetOpen}
          sources={normalizedSources}
          onClose={handleCloseSources}
        />
      ) : null}
    </>
  );

  const stageAttrs = {
    "data-testid": "visual-pane",
    "data-has-bar": showHeaderBar ? "true" : undefined,
    "data-floating-save": floatControls && showSave ? "true" : undefined,
  };

  if (ariaLabel) {
    return (
      <section {...stageAttrs} aria-label={ariaLabel} className={paneClassName}>
        {inner}
      </section>
    );
  }

  return (
    <div {...stageAttrs} className={paneClassName}>
      {inner}
    </div>
  );
}
