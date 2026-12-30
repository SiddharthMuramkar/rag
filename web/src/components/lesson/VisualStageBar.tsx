"use client";

// Single-row WAI-ARIA visual stage switcher for Lesson Widget <-> Breakdown turns.
// Zero lucide-react and zero @/lib/cn imports to stay strictly under the /learn/[sessionId] JS budget.

import { useRef, type KeyboardEvent } from "react";
import { PLAYER } from "@/copy/player";

export type StageLayer = "lesson" | "breakdown";

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function BookIcon() {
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

export function BookmarkIcon({ filled }: { filled?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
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

export function CheckIcon() {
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

function ChevronIcon({ dir }: { dir: "left" | "right" }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-3.5 w-3.5 shrink-0"
    >
      {dir === "left" ? <path d="m15 18-6-6 6-6" /> : <path d="m9 18 6-6-6-6" />}
    </svg>
  );
}

export function MaximizeIcon() {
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

export function MinimizeIcon() {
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

export interface VisualStageBarProps {
  stageLayer: StageLayer;
  onSelectLayer: (layer: StageLayer) => void;
  breakdownCount: number;
  breakdownIndex: number;
  onStepBreakdown: (delta: -1 | 1) => void;
  hasUnseenBreakdown: boolean;
  lessonTabId: string;
  breakdownTabId: string;
  panelId: string;
  saveVisible?: boolean;
  isSaved?: boolean;
  saving?: boolean;
  onSave?: () => void;
  sourcesCount?: number;
  sourcesOpen?: boolean;
  sourcesDrawerId?: string;
  onOpenSources?: () => void;
  maximized?: boolean;
  onToggleMaximize?: () => void;
}

export function VisualStageBar({
  stageLayer,
  onSelectLayer,
  breakdownCount,
  breakdownIndex,
  onStepBreakdown,
  hasUnseenBreakdown,
  lessonTabId,
  breakdownTabId,
  panelId,
  saveVisible = false,
  isSaved = false,
  saving = false,
  onSave,
  sourcesCount = 0,
  sourcesOpen = false,
  sourcesDrawerId = "evidence-drawer",
  onOpenSources,
  maximized = false,
  onToggleMaximize,
}: VisualStageBarProps) {
  const lessonRef = useRef<HTMLButtonElement>(null);
  const breakdownRef = useRef<HTMLButtonElement>(null);

  if (breakdownCount <= 0) return null;

  const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const next: StageLayer = stageLayer === "lesson" ? "breakdown" : "lesson";
      onSelectLayer(next);
      (next === "lesson" ? lessonRef : breakdownRef).current?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      onSelectLayer("lesson");
      lessonRef.current?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      onSelectLayer("breakdown");
      breakdownRef.current?.focus();
    } else if (event.key === "Escape" && stageLayer === "breakdown") {
      event.preventDefault();
      event.stopPropagation();
      onSelectLayer("lesson");
      lessonRef.current?.focus();
    }
  };

  const showStepper = stageLayer === "breakdown" && breakdownCount >= 2;
  const showSources = sourcesCount > 0 && Boolean(onOpenSources);
  const showSave = saveVisible && Boolean(onSave);
  const saveLabel = isSaved
    ? PLAYER.savedWidget
    : saving
      ? PLAYER.savingWidget
      : PLAYER.saveWidget;

  return (
    <div
      data-testid="visual-pane-bar"
      className="lg-glass-divider flex shrink-0 items-center justify-between gap-2 border-b bg-[var(--pane)]/80 px-2.5 py-1.5 max-[339px]:flex-wrap min-[900px]:px-3.5 forced-colors:border-[CanvasText]"
    >
      <div className="flex min-w-0 items-center gap-2">
        <div
          role="tablist"
          aria-label={PLAYER.stageSwitcherLabel}
          onKeyDown={onTabKeyDown}
          className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] p-0.5 forced-colors:border-[CanvasText]"
        >
          <button
            ref={lessonRef}
            id={lessonTabId}
            type="button"
            role="tab"
            data-testid="stage-tab-lesson"
            aria-selected={stageLayer === "lesson"}
            aria-controls={panelId}
            aria-label={PLAYER.lessonWidgetLabel}
            tabIndex={stageLayer === "lesson" ? 0 : -1}
            onClick={() => onSelectLayer("lesson")}
            className={cx(
              "relative inline-flex h-7 shrink-0 cursor-pointer items-center justify-center rounded-full px-2.5 text-[12.5px] font-medium whitespace-nowrap transition-colors after:absolute after:-inset-y-2 after:inset-x-0 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] motion-reduce:transition-none",
              stageLayer === "lesson"
                ? "bg-[var(--paper)] font-semibold text-[var(--ink)] shadow-xs forced-colors:border forced-colors:border-[Highlight]"
                : "text-[var(--muted)] hover:text-[var(--ink)]",
            )}
          >
            <span className="hidden min-[900px]:inline" aria-hidden="true">
              {PLAYER.lessonWidgetLabel}
            </span>
            <span className="min-[900px]:hidden" aria-hidden="true">
              {PLAYER.lessonWidgetShort}
            </span>
          </button>

          <button
            ref={breakdownRef}
            id={breakdownTabId}
            type="button"
            role="tab"
            data-testid="stage-tab-breakdown"
            aria-selected={stageLayer === "breakdown"}
            aria-controls={panelId}
            tabIndex={stageLayer === "breakdown" ? 0 : -1}
            onClick={() => onSelectLayer("breakdown")}
            className={cx(
              "relative inline-flex h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-medium whitespace-nowrap transition-colors after:absolute after:-inset-y-2 after:inset-x-0 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] motion-reduce:transition-none",
              stageLayer === "breakdown"
                ? "bg-[var(--paper)] font-semibold text-[var(--ink)] shadow-xs forced-colors:border forced-colors:border-[Highlight]"
                : "text-[var(--muted)] hover:text-[var(--ink)]",
            )}
          >
            <span>{PLAYER.breakdownTabLabel}</span>
            {hasUnseenBreakdown ? (
              <>
                <span
                  aria-hidden="true"
                  data-testid="breakdown-unseen-dot"
                  className="vp-fresh-dot h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--blue)]"
                />
                <span className="sr-only">, {PLAYER.breakdownUnseenNote}</span>
              </>
            ) : null}
          </button>
        </div>

        {showStepper ? (
          <div
            data-testid="breakdown-stepper"
            aria-label={PLAYER.breakdownOf(breakdownIndex, breakdownCount)}
            className="hidden shrink-0 items-center gap-0.5 rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-1 py-0.5 min-[900px]:inline-flex forced-colors:border-[CanvasText]"
          >
            <button
              type="button"
              aria-label={PLAYER.prevBreakdown}
              disabled={breakdownIndex <= 1}
              onClick={() => onStepBreakdown(-1)}
              className="relative inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[var(--ink-2)] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-35 after:absolute after:-inset-y-2.5 after:-inset-x-1 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--blue)] motion-reduce:transition-none"
            >
              <ChevronIcon dir="left" />
            </button>
            <span className="px-1 text-[12px] font-medium tabular-nums text-[var(--muted)]">
              {PLAYER.breakdownCount(breakdownIndex, breakdownCount)}
            </span>
            <button
              type="button"
              aria-label={PLAYER.nextBreakdown}
              disabled={breakdownIndex >= breakdownCount}
              onClick={() => onStepBreakdown(1)}
              className="relative inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[var(--ink-2)] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-35 after:absolute after:-inset-y-2.5 after:-inset-x-1 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--blue)] motion-reduce:transition-none"
            >
              <ChevronIcon dir="right" />
            </button>
          </div>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-2 min-[900px]:gap-3">
        {showSave ? (
          <button
            type="button"
            data-testid="save-widget-button"
            aria-pressed={isSaved}
            disabled={saving}
            onClick={onSave}
            className={cx(
              "lg-glass-pill relative hidden h-8 shrink-0 cursor-pointer items-center gap-1.5 px-3 text-[12.5px] font-medium whitespace-nowrap transition-[background,color,box-shadow] hover:text-[var(--ink)] hover:[background:var(--glass-bg-hover)] disabled:opacity-60 after:absolute after:-inset-y-1.5 after:-inset-x-0.5 after:content-[''] forced-colors:border forced-colors:border-[ButtonText] motion-reduce:transition-none min-[900px]:inline-flex",
              isSaved ? "text-[var(--fin-cash-ink)]" : "text-[var(--ink-2)]",
            )}
          >
            {isSaved ? <CheckIcon /> : <BookmarkIcon />}
            <span>{saveLabel}</span>
          </button>
        ) : null}

        {showSources ? (
          <button
            type="button"
            data-testid="sources-trigger"
            aria-controls={sourcesDrawerId}
            aria-expanded={sourcesOpen}
            aria-label={PLAYER.sourcesLabel(sourcesCount)}
            onClick={onOpenSources}
            className="lg-glass-pill relative inline-flex h-8 min-w-[34px] shrink-0 cursor-pointer items-center justify-center gap-1.5 px-2.5 text-[12.5px] font-medium whitespace-nowrap text-[var(--ink-2)] transition-[background,color,box-shadow] hover:text-[var(--ink)] hover:[background:var(--glass-bg-hover)] after:absolute after:-inset-y-1.5 after:-inset-x-1 after:content-[''] forced-colors:border forced-colors:border-[ButtonText] motion-reduce:transition-none min-[350px]:px-3"
          >
            <BookIcon />
            <span className="hidden tabular-nums min-[350px]:inline">
              {PLAYER.sourcesLabel(sourcesCount)}
            </span>
          </button>
        ) : null}

        {onToggleMaximize ? (
          <button
            type="button"
            data-testid="stage-maximize-toggle"
            aria-label={maximized ? "Restore split view" : "Expand visual stage"}
            aria-pressed={maximized}
            onClick={onToggleMaximize}
            className="lg-btn-icon relative hidden h-8 w-8 shrink-0 after:absolute after:-inset-[7px] after:content-[''] forced-colors:border forced-colors:border-[ButtonText] min-[900px]:inline-flex"
          >
            {maximized ? <MinimizeIcon /> : <MaximizeIcon />}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export interface VisualStageFooterProps {
  stageLayer: StageLayer;
  breakdownCount: number;
  breakdownIndex: number;
  onStepBreakdown?: (delta: -1 | 1) => void;
  saveVisible: boolean;
  isSaved: boolean;
  saving: boolean;
  onSave?: () => void;
}

/** Phone (<900px) single-row stage footer holding breakdown history stepper and Save widget. */
export function VisualStageFooter({
  stageLayer,
  breakdownCount,
  breakdownIndex,
  onStepBreakdown,
  saveVisible,
  isSaved,
  saving,
  onSave,
}: VisualStageFooterProps) {
  const showStepper =
    stageLayer === "breakdown" && breakdownCount >= 2 && Boolean(onStepBreakdown);
  const showSave = saveVisible && Boolean(onSave);

  if (!showStepper && !showSave) return null;

  const saveLabel = isSaved
    ? PLAYER.savedWidget
    : saving
      ? PLAYER.savingWidget
      : PLAYER.saveWidgetLong;

  return (
    <div
      data-testid="visual-stage-footer"
      className="visual-stage-footer lg-glass-divider flex shrink-0 items-center justify-between gap-2 border-t bg-[var(--pane)]/75 px-3 py-1.5 min-[900px]:hidden forced-colors:border-[CanvasText]"
    >
      {showStepper && onStepBreakdown ? (
        <div
          data-testid="breakdown-stepper-mobile"
          aria-label={PLAYER.breakdownOf(breakdownIndex, breakdownCount)}
          className="inline-flex shrink-0 items-center gap-0.5"
        >
          <button
            type="button"
            aria-label={PLAYER.prevBreakdown}
            disabled={breakdownIndex <= 1}
            onClick={() => onStepBreakdown(-1)}
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-[var(--ink-2)] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-35 forced-colors:border forced-colors:border-[ButtonText] motion-reduce:transition-none"
          >
            <ChevronIcon dir="left" />
          </button>
          <span className="px-1 text-[13px] font-medium tabular-nums text-[var(--muted)]">
            {PLAYER.breakdownCount(breakdownIndex, breakdownCount)}
          </span>
          <button
            type="button"
            aria-label={PLAYER.nextBreakdown}
            disabled={breakdownIndex >= breakdownCount}
            onClick={() => onStepBreakdown(1)}
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-[var(--ink-2)] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-35 forced-colors:border forced-colors:border-[ButtonText] motion-reduce:transition-none"
          >
            <ChevronIcon dir="right" />
          </button>
        </div>
      ) : (
        <span aria-hidden="true" />
      )}

      {showSave && onSave ? (
        <button
          type="button"
          data-testid="save-widget-button-mobile"
          aria-pressed={isSaved}
          disabled={saving}
          onClick={onSave}
          className={cx(
            "lg-glass-pill inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 px-3.5 text-[13px] font-medium whitespace-nowrap transition-[background,color,box-shadow] hover:text-[var(--ink)] hover:[background:var(--glass-bg-hover)] disabled:opacity-60 forced-colors:border forced-colors:border-[ButtonText] motion-reduce:transition-none",
            isSaved ? "text-[var(--fin-cash-ink)]" : "text-[var(--ink-2)]",
          )}
        >
          {isSaved ? <CheckIcon /> : <BookmarkIcon />}
          <span>{saveLabel}</span>
        </button>
      ) : null}
    </div>
  );
}
