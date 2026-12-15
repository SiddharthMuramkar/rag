"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  GraduationCap,
  History,
  LockOpen,
  MessageCircleQuestion,
  MoreHorizontal,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { AuthNavControl, type AuthMenuItem } from "@/components/auth/AuthNavControl";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { cn } from "@/components/workspace/cn";
import { FilterStrip } from "@/components/workspace/FilterStrip";
import type { FacetsResponse } from "@/lib/a2ui/schemas";
import type { RagChat } from "@/lib/a2ui/useRagChat";
import { stepStatuses } from "@/lib/course/lessonFlow";
import type { StudioMode } from "@/lib/course/types";
import { getTotalUnitCount, type CourseModule, type LessonUnit } from "@/lib/curriculum/curriculum";
import type { ImportResult } from "@/lib/curriculum/useCourseProgress";
import { LessonStepPopover, type LessonStepPopoverProps } from "./LessonStepPopover";
import { ProgressExportControls } from "./ProgressExportControls";

const FOCUSABLE_MENU_ITEM_SELECTOR =
  '[role="menuitem"]:not([disabled]):not([aria-disabled="true"]), [role="menuitemcheckbox"]:not([disabled]):not([aria-disabled="true"])';

function getFocusableMenuItems(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_MENU_ITEM_SELECTOR));
}

export type StudioHeaderQaFilters = {
  facets: FacetsResponse | null;
  facetsError: string | null;
  filters: RagChat["filters"];
  activeFilterCount: number;
  onChange: (patch: Partial<RagChat["filters"]>) => void;
  canReturnToLesson?: boolean;
};

export type StudioHeaderProps = {
  activeCourse: CourseModule | null;
  activeUnit: LessonUnit | null;
  mode?: StudioMode;
  onSwitchMode?: (mode: StudioMode) => void;
  syllabusOpen: boolean;
  onToggleSyllabus: () => void;
  onReset: () => void;
  /** Whether the current thread has turns (prompts confirmation before restarting). */
  hasTurns?: boolean;
  unlockAllMode?: boolean;
  onToggleUnlockAll?: (next: boolean) => Promise<void> | void;
  worldContext?: string;
  onChangeWorldContext?: (world: string) => Promise<void> | void;
  /** Shown inside Account / More menu when local progress backup is available. */
  exportProgressJson?: () => string;
  importProgressJson?: (raw: string) => ImportResult;
  returnTo?: string;
  /** Compact Lesson Flow step popover + 2px hairline progress edge mounted inside the 52px bar. */
  stepProgress?: LessonStepPopoverProps | null;
  /** Compact Open Q&A floating filter popover + Back to lesson trigger mounted inside the 52px bar. */
  qaFilters?: StudioHeaderQaFilters | null;
};

/**
 * Single 52px macOS Tahoe Liquid Glass bar for the entire Lesson Studio:
 * - Left: `← Lessons` whisper link + clickable Liquid Glass breadcrumb pill + compact step pill
 *   (Lesson Flow) OR compact floating Filters popover & Back to lesson pill (Open Q&A).
 * - Bottom edge (Lesson Flow): subtle 2px continuous Liquid Glass progress hairline.
 * - Right (signed in): ONLY the quiet 30px AuthNavControl avatar menu.
 * - Right (signed out / offline): quiet Sign in + circular Liquid Glass ThemeToggle & `•••` menu.
 */
export function StudioHeader({
  activeCourse,
  activeUnit,
  mode = "course",
  onSwitchMode,
  syllabusOpen,
  onToggleSyllabus,
  onReset,
  hasTurns = false,
  unlockAllMode = false,
  onToggleUnlockAll,
  worldContext = "",
  onChangeWorldContext,
  exportProgressJson,
  importProgressJson,
  returnTo,
  stepProgress = null,
  qaFilters = null,
}: StudioHeaderProps) {
  const auth = useDiversifiedAuth();
  const signedIn = auth.enabled && Boolean(auth.user);

  const [moreOpen, setMoreOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [unlockPending, setUnlockPending] = useState(false);

  const totalUnits = getTotalUnitCount();
  const [worldDraft, setWorldDraft] = useState(worldContext);
  const moreMenuId = useId();
  const filtersPopoverId = useId();
  const confirmTitleId = useId();
  const confirmDescId = useId();
  const moreRootRef = useRef<HTMLDivElement>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const filtersRootRef = useRef<HTMLDivElement>(null);
  const filtersTriggerRef = useRef<HTMLButtonElement>(null);
  const confirmCancelRef = useRef<HTMLButtonElement>(null);
  const focusIntentRef = useRef<"first" | "last" | null>(null);

  const closeMore = useCallback((restoreFocus = false) => {
    setMoreOpen(false);
    focusIntentRef.current = null;
    if (restoreFocus) {
      moreTriggerRef.current?.focus();
    }
  }, []);

  const closeFilters = useCallback((restoreFocus = false) => {
    setFiltersOpen(false);
    if (restoreFocus) {
      filtersTriggerRef.current?.focus();
    }
  }, []);

  // Close the Open Q&A filters popover automatically if the user leaves Open Q&A mode.
  const showQaFilters = mode === "qa" && qaFilters !== null;
  if (!showQaFilters && filtersOpen) {
    setFiltersOpen(false);
  }

  useEffect(() => {
    if (!moreOpen) return;
    const items = getFocusableMenuItems(moreMenuRef.current);
    if (items.length > 0) {
      const target = focusIntentRef.current === "last" ? items[items.length - 1] : items[0];
      target?.focus();
    }
    focusIntentRef.current = null;

    const handlePointerDown = (event: PointerEvent) => {
      if (moreRootRef.current && !moreRootRef.current.contains(event.target as Node)) {
        closeMore(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMore(true);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [moreOpen, closeMore]);

  useEffect(() => {
    if (!filtersOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (filtersRootRef.current && !filtersRootRef.current.contains(event.target as Node)) {
        closeFilters(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeFilters(true);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [filtersOpen, closeFilters]);

  useEffect(() => {
    if (!confirmResetOpen) return;
    confirmCancelRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setConfirmResetOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [confirmResetOpen]);

  const requestReset = useCallback(() => {
    if (hasTurns) {
      setConfirmResetOpen(true);
    } else {
      onReset();
    }
  }, [hasTurns, onReset]);

  const handleToggleUnlock = useCallback(() => {
    if (!onToggleUnlockAll || unlockPending) return;
    setUnlockPending(true);
    Promise.resolve(onToggleUnlockAll(!unlockAllMode))
      .catch(() => undefined)
      .finally(() => setUnlockPending(false));
  }, [onToggleUnlockAll, unlockAllMode, unlockPending]);

  const lessonMenuItems = useMemo<AuthMenuItem[]>(() => {
    const items: AuthMenuItem[] = signedIn
      ? [{ id: "history", label: "History", href: "/history", icon: <History className="size-3.5" /> }]
      : [];

    if (onSwitchMode) {
      items.push(
        mode === "course"
          ? {
              id: "ask-anything",
              label: "Ask anything (Open Q&A)",
              description: "Ask freely across all 7 courses",
              icon: <MessageCircleQuestion className="h-3.5 w-3.5" />,
              onSelect: () => onSwitchMode("qa"),
            }
          : {
              id: "back-to-lesson",
              label: "Back to guided lesson",
              description: "Return to step-by-step lessons",
              icon: <GraduationCap className="h-3.5 w-3.5" />,
              onSelect: () => onSwitchMode("course"),
            },
      );
    }

    items.push({
      id: "restart-lesson",
      label: mode === "course" ? "Restart lesson" : "Clear conversation",
      description: mode === "course" ? "Start this lesson thread fresh" : "Start a clean Q&A thread",
      icon: <RotateCcw className="h-3.5 w-3.5" />,
      onSelect: requestReset,
    });

    if (onToggleUnlockAll) {
      items.push({
        id: "unlock-all-lessons",
        label: "Unlock all lessons",
        description: unlockAllMode ? `All ${totalUnits} lessons open` : "Jump to any course or lesson",
        icon: <LockOpen className="h-3.5 w-3.5" />,
        active: unlockAllMode,
        disabled: unlockPending,
        separatorBefore: true,
        onSelect: handleToggleUnlock,
      });
    }

    return items;
  }, [
    handleToggleUnlock,
    mode,
    onSwitchMode,
    onToggleUnlockAll,
    requestReset,
    signedIn,
    totalUnits,
    unlockAllMode,
    unlockPending,
  ]);

  const worldExamples = ["Bakery", "Coffee shop", "Tech startup", "Retail store"] as const;

  const progressMenuContent: ReactNode =
    exportProgressJson || onChangeWorldContext ? (
      <div className="flex flex-col gap-2.5 px-1.5 py-1">
        {onChangeWorldContext ? (
          <div>
            <p className="mb-1 text-[11px] font-medium text-[var(--muted)]">Example business</p>
            <div className="flex flex-wrap gap-1">
              {worldExamples.map((preset) => {
                const active = worldContext.toLowerCase() === preset.toLowerCase();
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setWorldDraft(preset);
                      void onChangeWorldContext(active ? "" : preset.toLowerCase());
                    }}
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[11px] font-medium",
                      active
                        ? "border-[var(--blue)] bg-[var(--blue-wash)] text-[var(--blue-deep)]"
                        : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)] hover:text-[var(--ink)] dark:border-[var(--glass-tile-border)] dark:bg-[var(--glass-tile-bg)] dark:hover:bg-[var(--glass-tile-hover)]",
                    )}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
            <div className="mt-1.5 flex items-center gap-1">
              <input
                type="text"
                maxLength={64}
                aria-label="Custom example business"
                placeholder="Or type your own (e.g. bike shop)"
                value={worldDraft}
                onChange={(e) => setWorldDraft(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void onChangeWorldContext(worldDraft);
                  }
                }}
                className="lg-glass-input-dark min-w-0 flex-1 rounded-[8px] border border-[var(--line)] bg-[var(--paper)] px-2 py-1 text-[11.5px] text-[var(--ink)]"
              />
              <button
                type="button"
                onClick={() => void onChangeWorldContext(worldDraft)}
                className="rounded-[8px] border border-[var(--line)] bg-[var(--paper)] px-2 py-1 text-[11px] font-medium text-[var(--ink)] hover:bg-[var(--glass-tile-hover)] dark:border-[var(--glass-tile-border)] dark:bg-[var(--glass-tile-bg)] dark:hover:bg-[var(--glass-tile-hover)]"
              >
                Use
              </button>
            </div>
          </div>
        ) : null}
        {exportProgressJson && importProgressJson ? (
          <div>
            <p className="mb-1.5 text-[11px] font-medium text-[var(--muted)]">Local progress backup</p>
            <ProgressExportControls
              exportProgressJson={exportProgressJson}
              importProgressJson={importProgressJson}
            />
          </div>
        ) : null}
      </div>
    ) : null;

  const breadcrumbLabel =
    mode === "qa"
      ? activeCourse
        ? `${activeCourse.title} · Open Q&A`
        : "All 7 courses · Open Q&A"
      : activeCourse && activeUnit
        ? `${activeCourse.title} · Lesson ${activeUnit.order}: ${activeUnit.title}`
        : activeCourse
          ? activeCourse.title
          : "All 7 courses";

  // Continuous 2px bottom hairline progress in Lesson Flow: completedSteps / (totalSteps + 1) (100% when mastered)
  const hairlinePercent = useMemo(() => {
    if (mode !== "course" || !stepProgress) return null;
    const statuses = stepStatuses(stepProgress.unit, stepProgress.view, stepProgress.saved);
    const totalSegments = stepProgress.unit.steps.length + 1;
    if (stepProgress.saved?.mastered) return 100;
    const completedSteps = stepProgress.unit.steps.filter(
      (step) => statuses[step.id] === "completed",
    ).length;
    return Math.min(100, Math.round((completedSteps / totalSegments) * 100));
  }, [mode, stepProgress]);

  function handleMoreTriggerKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusIntentRef.current = "first";
      setMoreOpen(true);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusIntentRef.current = "last";
      setMoreOpen(true);
    } else if (event.key === "Escape" && moreOpen) {
      event.preventDefault();
      closeMore(true);
    }
  }

  function handleMoreMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeMore(true);
      return;
    }
    if (event.key === "Tab") {
      closeMore(false);
      return;
    }

    const items = getFocusableMenuItems(moreMenuRef.current);
    if (items.length === 0) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLElement);

    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[currentIndex < 0 ? 0 : (currentIndex + 1) % items.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[currentIndex <= 0 ? items.length - 1 : currentIndex - 1]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  }

  return (
    <>
      <header className="lg-glass-bar z-30 flex h-[52px] shrink-0 items-center justify-between gap-2 px-3 lg:px-4">
        {/* Left: Back to Lessons + Split-Typography Breadcrumb Pill + Step Pill / Q&A Controls */}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Link
            href="/learn"
            aria-label="Back to lessons"
            className="lg-btn-ghost h-8 shrink-0 gap-1.5 px-2.5 text-[13px] font-medium"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Lessons</span>
          </Link>

          <button
            id="lesson-breadcrumb-trigger"
            type="button"
            data-testid="lesson-breadcrumb-trigger"
            aria-label={`Course syllabus: ${breadcrumbLabel}`}
            aria-expanded={syllabusOpen}
            onClick={onToggleSyllabus}
            className={cn(
              "lg-glass-pill inline-flex h-8 min-w-0 max-w-full cursor-pointer items-center gap-1.5 px-3 text-left text-[13px] tracking-[-0.01em] transition-[background-color,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100",
              syllabusOpen
                ? "text-[var(--ink)] ring-1 ring-[var(--line-strong)]"
                : "text-[var(--ink)] hover:text-[var(--ink)]",
            )}
          >
            <span className="flex min-w-0 items-baseline truncate">
              {mode === "qa" ? (
                <>
                  <span className="truncate font-normal text-[var(--muted)]">
                    {activeCourse ? activeCourse.title : "All 7 courses"} ·{" "}
                  </span>
                  <span className="shrink-0 font-semibold text-[var(--ink)]">Open Q&A</span>
                </>
              ) : activeCourse && activeUnit ? (
                <>
                  <span className="hidden shrink-0 font-normal text-[var(--muted)] md:inline">
                    {activeCourse.title} ·{" "}
                  </span>
                  <span className="min-w-0 truncate font-semibold text-[var(--ink)]">
                    Lesson {activeUnit.order}: {activeUnit.title}
                  </span>
                </>
              ) : (
                <span className="min-w-0 truncate font-semibold text-[var(--ink)]">
                  {activeCourse ? activeCourse.title : "All 7 courses"}
                </span>
              )}
            </span>
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 shrink-0 text-[var(--muted)] transition-transform duration-150 motion-reduce:transition-none",
                syllabusOpen && "rotate-180",
              )}
              aria-hidden="true"
            />
          </button>

          {/* Compact ambient Lesson Step Popover trigger (Lesson Flow) */}
          {mode === "course" && stepProgress ? <LessonStepPopover {...stepProgress} /> : null}

          {/* Compact floating Filters popover & Back to lesson pill (Open Q&A — zero Row 2 bar) */}
          {showQaFilters && qaFilters ? (
            <div className="flex shrink-0 items-center gap-1.5">
              <div ref={filtersRootRef} className="relative inline-flex items-center">
                <button
                  ref={filtersTriggerRef}
                  type="button"
                  aria-haspopup="dialog"
                  aria-expanded={filtersOpen}
                  aria-controls={filtersOpen ? filtersPopoverId : undefined}
                  aria-label={
                    qaFilters.activeFilterCount > 0
                      ? `Filters (${qaFilters.activeFilterCount} active)`
                      : "Filters"
                  }
                  onClick={() => {
                    if (filtersOpen) closeFilters(false);
                    else setFiltersOpen(true);
                  }}
                  className={cn(
                    "lg-glass-pill inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 px-2.5 text-[12.5px] font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 sm:px-3",
                    filtersOpen
                      ? "text-[var(--ink)] ring-1 ring-[var(--line-strong)]"
                      : "text-[var(--ink-2)] hover:text-[var(--ink)]",
                  )}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Filters</span>
                  {qaFilters.activeFilterCount > 0 ? (
                    <span
                      aria-hidden="true"
                      className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--blue)] px-1 font-mono text-[10px] font-semibold tabular-nums text-[var(--on-blue)]"
                    >
                      {qaFilters.activeFilterCount}
                    </span>
                  ) : null}
                </button>

                {filtersOpen ? (
                  <div
                    id={filtersPopoverId}
                    className="fixed left-3 right-3 top-[58px] z-50 sm:absolute sm:left-0 sm:right-auto sm:top-full sm:mt-2"
                  >
                    <FilterStrip
                      facets={qaFilters.facets}
                      facetsError={qaFilters.facetsError}
                      filters={qaFilters.filters}
                      onChange={qaFilters.onChange}
                    />
                  </div>
                ) : null}
              </div>

              {qaFilters.canReturnToLesson && onSwitchMode ? (
                <button
                  type="button"
                  aria-label="Back to lesson"
                  onClick={() => onSwitchMode("course")}
                  className="lg-glass-pill inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 px-2.5 text-[12.5px] font-medium text-[var(--ink-2)] transition-[background-color,color,transform] duration-150 hover:text-[var(--ink)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 sm:px-3"
                >
                  <GraduationCap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden md:inline">Back to lesson</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Right: Quiet Account Avatar (signed in) OR Harmonized Liquid Glass Controls */}
        <div className="flex shrink-0 items-center gap-1.5">
          {signedIn ? (
            <AuthNavControl
              variant="studio"
              returnTo={returnTo}
              extraMenuItems={lessonMenuItems}
              extraMenuContent={progressMenuContent}
            />
          ) : (
            <>
              <AuthNavControl variant="studio" returnTo={returnTo} />
              <ThemeToggle className="h-8 w-8" />

              <div ref={moreRootRef} className="relative inline-flex items-center">
                <button
                  ref={moreTriggerRef}
                  type="button"
                  data-testid="lesson-more-menu"
                  aria-label="Lesson options"
                  aria-haspopup="menu"
                  aria-expanded={moreOpen}
                  aria-controls={moreOpen ? moreMenuId : undefined}
                  onClick={() => {
                    if (moreOpen) closeMore(false);
                    else {
                      focusIntentRef.current = "first";
                      setMoreOpen(true);
                    }
                  }}
                  onKeyDown={handleMoreTriggerKeyDown}
                  className={cn(
                    "lg-btn-icon h-8 w-8 shrink-0",
                    moreOpen && "text-[var(--ink)] ring-1 ring-[var(--line-strong)]",
                  )}
                >
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                </button>

                {moreOpen ? (
                  <div className="absolute right-0 top-full z-50 mt-2">
                    <div
                      ref={moreMenuRef}
                      id={moreMenuId}
                      role="menu"
                      aria-label="Lesson options"
                      onKeyDown={handleMoreMenuKeyDown}
                      className="lg-glass-sheet w-[264px] max-w-[calc(100vw-24px)] origin-top-right overflow-hidden rounded-[16px] p-1.5 text-[var(--ink)]"
                    >
                      <div role="none" className="flex flex-col gap-0.5">
                        {lessonMenuItems.map((item, idx) => (
                          <div key={item.id} role="none">
                            {idx > 0 && item.separatorBefore ? (
                              <hr role="separator" className="lg-glass-divider my-1" />
                            ) : null}
                            <button
                              type="button"
                              role={
                                typeof item.active === "boolean"
                                  ? "menuitemcheckbox"
                                  : "menuitem"
                              }
                              aria-checked={
                                typeof item.active === "boolean" ? item.active : undefined
                              }
                              disabled={item.disabled}
                              onClick={() => {
                                if (item.disabled) return;
                                closeMore(false);
                                item.onSelect?.();
                              }}
                              className={cn(
                                "flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--blue)] focus-visible:ring-inset",
                                item.disabled
                                  ? "cursor-not-allowed opacity-45"
                                  : "cursor-pointer text-[var(--ink)] hover:bg-[var(--glass-tile-hover)] focus-visible:bg-[var(--glass-tile-hover)]",
                              )}
                            >
                              {item.icon ? (
                                <span
                                  aria-hidden="true"
                                  className="inline-flex h-4 w-4 shrink-0 items-center justify-center opacity-80"
                                >
                                  {item.icon}
                                </span>
                              ) : null}
                              <span className="min-w-0 flex-1">
                                <span className="block truncate leading-snug">{item.label}</span>
                                {item.description ? (
                                  <span className="mt-0.5 block truncate text-[11.5px] font-normal leading-snug text-[var(--muted)]">
                                    {item.description}
                                  </span>
                                ) : null}
                              </span>
                              {item.active ? (
                                <Check
                                  className="h-3.5 w-3.5 shrink-0 text-[var(--blue)]"
                                  aria-hidden="true"
                                />
                              ) : null}
                            </button>
                          </div>
                        ))}
                      </div>

                      {progressMenuContent ? (
                        <>
                          <hr role="separator" className="lg-glass-divider my-1" />
                          <div className="px-1 py-1">{progressMenuContent}</div>
                        </>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
            </>
          )}
        </div>

        {/* Ultra-subtle 2px continuous Liquid Glass progress hairline along bottom edge */}
        {hairlinePercent !== null ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
          >
            <div
              className={cn(
                "lg-glass-progress-fill rounded-none transition-[width,opacity] duration-300 ease-[var(--ease-spring)] motion-reduce:transition-none",
                hairlinePercent > 0 ? "opacity-85" : "opacity-0",
              )}
              style={{ width: `${hairlinePercent}%` }}
            />
          </div>
        ) : null}
      </header>

      {/* Calm Liquid Glass confirmation before wiping an active conversation */}
      {confirmResetOpen ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/22 p-4 backdrop-blur-[4px] transition-opacity duration-200 starting:opacity-0 dark:bg-[var(--glass-scrim)]"
          onClick={(event) => {
            if (event.target === event.currentTarget) setConfirmResetOpen(false);
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={confirmTitleId}
            aria-describedby={confirmDescId}
            className="lg-glass-sheet w-full max-w-[380px] rounded-[20px] p-5 text-[var(--ink)]"
          >
            <h2
              id={confirmTitleId}
              className="font-display text-[18px] font-semibold leading-snug tracking-[-0.02em] text-[var(--ink)]"
            >
              {mode === "course" ? "Restart this lesson?" : "Clear this conversation?"}
            </h2>
            <p
              id={confirmDescId}
              className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--ink-2)]"
            >
              {mode === "course"
                ? "This clears the current replies on screen so you can begin the lesson fresh. Your mastered progress stays saved."
                : "This clears the current questions and replies so you can start fresh."}
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                ref={confirmCancelRef}
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="lg-btn-glass h-9 px-4 text-[13px] font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmResetOpen(false);
                  onReset();
                }}
                className="lg-btn-primary h-9 px-4 text-[13px] font-medium"
              >
                {mode === "course" ? "Restart lesson" : "Clear conversation"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
