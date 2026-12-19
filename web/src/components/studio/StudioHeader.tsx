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
} from "react";
import {
  ArrowLeft,
  BarChart3,
  Calculator,
  Check,
  ChevronDown,
  History,
  LockOpen,
  Moon,
  MoreHorizontal,
  Sun,
} from "lucide-react";
import { AuthNavControl, type AuthMenuItem } from "@/components/auth/AuthNavControl";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { useUnlockAllPreference } from "@/components/chrome/useUnlockAllPreference";
import { StepPopover, type StepPopoverProps } from "@/components/lesson/StepPopover";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { useTheme } from "@/components/theme/theme";
import { cn } from "@/lib/cn";
import {
  BETA_VALUATOR_HREF,
  COURSE_STATS,
  HISTORY_HREF,
  JOURNEY_HREF,
  PROGRESS_HREF,
} from "@/lib/curriculum/courseCatalog";

const FOCUSABLE_MENU_ITEM_SELECTOR =
  '[role="menuitem"]:not([disabled]):not([aria-disabled="true"]), [role="menuitemradio"]:not([disabled]):not([aria-disabled="true"]), [role="menuitemcheckbox"]:not([disabled]):not([aria-disabled="true"])';

function getFocusableMenuItems(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_MENU_ITEM_SELECTOR));
}

export interface StudioHeaderProps {
  courseTitle?: string | null;
  lessonTitle?: string | null;
  syllabusOpen: boolean;
  onToggleSyllabus: () => void;
  /** Number of completed steps in this lesson (drives the 2px bottom hairline progress). */
  completedSteps?: number;
  /** Total number of steps in this lesson. */
  totalSteps?: number;
  /** True once the learner finishes this lesson (fills the 2px hairline completely). */
  completed?: boolean;
  /** Props for the compact step popover trigger; omitted while locked or loading. */
  stepPopover?: StepPopoverProps | null;
  /** Return path passed to sign-in when signed out. */
  returnTo?: string;
}

/**
 * Single 52px macOS Tahoe Liquid Glass bar for the lesson workspace:
 * - Left: `← Lessons` whisper link + clickable Liquid Glass breadcrumb pill opening SyllabusDrawer.
 * - Center/Right: compact StepPopover (`1 / 3` or `✓ Done`) + quiet AuthNavControl avatar menu
 *   (or Sign in + ThemeToggle + `•••` options menu when signed out/offline).
 * - Bottom edge: 2px continuous Liquid Glass hairline progress bar.
 */
export function StudioHeader({
  courseTitle = null,
  lessonTitle = null,
  syllabusOpen,
  onToggleSyllabus,
  completedSteps = 0,
  totalSteps = 0,
  completed = false,
  stepPopover = null,
  returnTo,
}: StudioHeaderProps) {
  const auth = useDiversifiedAuth();
  const signedIn = auth.enabled && Boolean(auth.user);
  const {
    value: unlockValue,
    busy: unlockBusy,
    load: loadUnlock,
    toggle: toggleUnlock,
  } = useUnlockAllPreference();

  const [theme, setTheme] = useTheme();
  const [moreOpen, setMoreOpen] = useState(false);
  const [closeSignals, setCloseSignals] = useState({ steps: 0, account: 0 });
  const moreMenuId = useId();
  const moreRootRef = useRef<HTMLDivElement>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const focusIntentRef = useRef<"first" | "last" | null>(null);

  const unlockAllActive = unlockValue ?? false;

  const closeMore = useCallback((restoreFocus = false) => {
    setMoreOpen(false);
    focusIntentRef.current = null;
    if (restoreFocus) {
      moreTriggerRef.current?.focus();
    }
  }, []);

  const handleToggleSyllabus = useCallback(() => {
    closeMore(false);
    setCloseSignals((prev) => ({
      steps: prev.steps + 1,
      account: prev.account + 1,
    }));
    onToggleSyllabus();
  }, [closeMore, onToggleSyllabus]);

  const handleStepOpenChange = useCallback(
    (open: boolean) => {
      if (!open) return;
      closeMore(false);
      setCloseSignals((prev) => ({
        steps: prev.steps,
        account: prev.account + 1,
      }));
    },
    [closeMore],
  );

  const handleAccountOpenChange = useCallback(
    (open: boolean) => {
      if (!open) return;
      closeMore(false);
      setCloseSignals((prev) => ({
        steps: prev.steps + 1,
        account: prev.account,
      }));
    },
    [closeMore],
  );

  const openMore = useCallback(
    (intent: "first" | "last") => {
      focusIntentRef.current = intent;
      setMoreOpen(true);
      setCloseSignals((prev) => ({
        steps: prev.steps + 1,
        account: prev.account + 1,
      }));
      void loadUnlock();
    },
    [loadUnlock],
  );

  // Preload unlock preference once signed in so the checkbox reflects live server state.
  useEffect(() => {
    if (!signedIn) return;
    void loadUnlock();
  }, [signedIn, loadUnlock]);

  const handleToggleUnlock = useCallback(() => {
    if (unlockValue === null) {
      void loadUnlock();
      return;
    }
    void toggleUnlock();
  }, [loadUnlock, toggleUnlock, unlockValue]);

  useEffect(() => {
    if (!moreOpen) return;

    const items = getFocusableMenuItems(moreMenuRef.current);
    if (items.length > 0) {
      const target =
        focusIntentRef.current === "last" ? items[items.length - 1] : items[0];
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

  const menuItems = useMemo<AuthMenuItem[]>(
    () => [
      {
        id: "progress",
        label: "Progress",
        href: PROGRESS_HREF,
        icon: <BarChart3 className="h-3.5 w-3.5" />,
      },
      {
        id: "history",
        label: "History",
        href: HISTORY_HREF,
        icon: <History className="h-3.5 w-3.5" />,
      },
      {
        id: "valuation-workbench",
        label: "Valuation Workbench",
        href: BETA_VALUATOR_HREF,
        icon: <Calculator className="h-3.5 w-3.5" />,
      },
      {
        id: "unlock-all-lessons",
        label: "Unlock all lessons",
        description: unlockAllActive
          ? `All ${COURSE_STATS.lessons} lessons open`
          : "Jump to any course or lesson",
        icon: <LockOpen className="h-3.5 w-3.5" />,
        active: unlockAllActive,
        disabled: unlockBusy || unlockValue === null,
        separatorBefore: true,
        onSelect: handleToggleUnlock,
      },
    ],
    [handleToggleUnlock, unlockAllActive, unlockBusy, unlockValue],
  );

  const hairlinePercent = useMemo(() => {
    if (totalSteps <= 0) return null;
    if (completed) return 100;
    return Math.min(100, Math.round((completedSteps / totalSteps) * 100));
  }, [completed, completedSteps, totalSteps]);

  const breadcrumbLabel =
    courseTitle && lessonTitle
      ? `${courseTitle} · ${lessonTitle}`
      : lessonTitle || courseTitle || "All 7 courses";

  function handleMoreTriggerKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      openMore("first");
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      openMore("last");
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
    <header
      data-variant="lesson"
      className="lg-glass-bar z-30 flex h-[52px] shrink-0 items-center justify-between gap-2 px-3 lg:px-4"
    >
      {/* Left: Back to Lessons + Clickable Liquid Glass Lesson Breadcrumb Pill */}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <Link
          href={JOURNEY_HREF}
          aria-label="Back to Lessons"
          className="lg-btn-ghost h-8 shrink-0 gap-1.5 px-2 text-[13px] font-medium sm:px-2.5"
        >
          <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Lessons</span>
        </Link>

        <button
          id="lesson-breadcrumb-trigger"
          type="button"
          data-testid="lesson-breadcrumb-trigger"
          data-course-content=""
          aria-label={`Course syllabus: ${breadcrumbLabel}`}
          aria-expanded={syllabusOpen}
          onClick={handleToggleSyllabus}
          className={cn(
            "lg-glass-pill inline-flex h-8 min-w-0 max-w-full cursor-pointer items-center gap-1.5 px-2.5 text-left text-[13px] tracking-[-0.01em] transition-[background-color,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 sm:px-3",
            syllabusOpen
              ? "text-[var(--ink)] ring-1 ring-[var(--line-strong)]"
              : "text-[var(--ink)] hover:text-[var(--ink)]",
          )}
        >
          <span className="flex min-w-0 items-baseline truncate">
            {courseTitle && lessonTitle ? (
              <>
                <span className="hidden shrink-0 font-normal text-[var(--muted)] md:inline">
                  {courseTitle} ·{" "}
                </span>
                <span className="min-w-0 truncate font-semibold text-[var(--ink)]">
                  {lessonTitle}
                </span>
              </>
            ) : (
              <span className="min-w-0 truncate font-semibold text-[var(--ink)]">
                {lessonTitle || courseTitle || "All 7 courses"}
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
      </div>

      {/* Center / Right: StepPopover + Account Menu / Controls */}
      <div className="flex shrink-0 items-center gap-1.5">
        {stepPopover ? (
          <StepPopover
            {...stepPopover}
            closeSignal={closeSignals.steps}
            onOpenChange={handleStepOpenChange}
          />
        ) : null}

        {signedIn ? (
          <AuthNavControl
            variant="studio"
            returnTo={returnTo}
            extraMenuItems={menuItems}
            closeSignal={closeSignals.account}
            onOpenChange={handleAccountOpenChange}
          />
        ) : (
          <>
            <AuthNavControl variant="studio" returnTo={returnTo} />
            <ThemeToggle className="hidden h-8 w-8 sm:inline-flex" />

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
                  if (moreOpen) {
                    closeMore(false);
                  } else {
                    openMore("first");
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
                    className="lg-glass-popover w-[264px] max-w-[calc(100vw-24px)] origin-top-right overflow-hidden rounded-[16px] p-1.5 text-[var(--ink)]"
                  >
                    <div className="px-2 py-1.5" role="group" aria-label="Appearance">
                      <p className="mb-1.5 px-0.5 text-[11px] font-medium text-[var(--muted)]">
                        Appearance
                      </p>
                      <div className="lg-glass-segment grid grid-cols-2 gap-0.5 rounded-[10px] p-0.5">
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={theme === "light"}
                          onClick={() => setTheme("light")}
                          className={cn(
                            "inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] px-2 text-[12px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--blue)]",
                            theme === "light"
                              ? "lg-glass-segment-active text-[var(--ink)]"
                              : "text-[var(--ink-2)] hover:text-[var(--ink)]",
                          )}
                        >
                          <Sun className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Light</span>
                        </button>
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={theme === "dark"}
                          onClick={() => setTheme("dark")}
                          className={cn(
                            "inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] px-2 text-[12px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--blue)]",
                            theme === "dark"
                              ? "lg-glass-segment-active text-[var(--ink)]"
                              : "text-[var(--ink-2)] hover:text-[var(--ink)]",
                          )}
                        >
                          <Moon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Dark</span>
                        </button>
                      </div>
                    </div>
                    <div role="separator" className="my-1.5 border-t lg-glass-divider" />
                    <div role="none" className="flex flex-col gap-0.5">
                      {menuItems.map((item, idx) => {
                        const content = (
                          <>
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
                          </>
                        );

                        const rowClass = cn(
                          "flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--blue)]",
                          item.disabled
                            ? "cursor-not-allowed opacity-45"
                            : "cursor-pointer text-[var(--ink)] hover:bg-[var(--glass-tile-hover)] focus-visible:bg-[var(--glass-tile-hover)]",
                        );

                        return (
                          <div key={item.id} role="none">
                            {idx > 0 && item.separatorBefore ? (
                              <hr role="separator" className="lg-glass-divider my-1" />
                            ) : null}
                            {item.href && !item.disabled ? (
                              <Link
                                href={item.href}
                                role="menuitem"
                                className={rowClass}
                                onClick={() => closeMore(false)}
                              >
                                {content}
                              </Link>
                            ) : (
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
                                className={rowClass}
                              >
                                {content}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          </>
        )}
      </div>

      {/* Continuous 2px bottom Liquid Glass progress hairline */}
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
  );
}
