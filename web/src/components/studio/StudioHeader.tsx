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
  LockOpen,
  MessageCircleQuestion,
  MoreHorizontal,
  RotateCcw,
} from "lucide-react";
import { AuthNavControl, type AuthMenuItem } from "@/components/auth/AuthNavControl";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { cn } from "@/components/workspace/cn";
import type { StudioMode } from "@/lib/course/types";
import type { CourseModule, LessonUnit } from "@/lib/curriculum/curriculum";
import type { ImportResult } from "@/lib/curriculum/useCourseProgress";
import { ProgressExportControls } from "./ProgressExportControls";

const FOCUSABLE_MENU_ITEM_SELECTOR =
  '[role="menuitem"]:not([disabled]):not([aria-disabled="true"]), [role="menuitemcheckbox"]:not([disabled]):not([aria-disabled="true"])';

function getFocusableMenuItems(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_MENU_ITEM_SELECTOR));
}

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
  /** Shown inside Account / More menu when local progress backup is available. */
  exportProgressJson?: () => string;
  importProgressJson?: (raw: string) => ImportResult;
  returnTo?: string;
};

/**
 * Single 52px Apple Liquid Glass top bar for the lesson workspace:
 * - Left: `← Lessons` link + clickable Liquid Glass pill breadcrumb opening SyllabusDrawer.
 * - Right (signed in): ONLY the quiet 30px AuthNavControl avatar menu with theme + lesson actions.
 * - Right (signed out / offline): quiet Sign in + ThemeToggle + subtle `•••` Liquid Glass menu.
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
  exportProgressJson,
  importProgressJson,
  returnTo,
}: StudioHeaderProps) {
  const auth = useDiversifiedAuth();
  const signedIn = auth.enabled && Boolean(auth.user);

  const [moreOpen, setMoreOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [unlockPending, setUnlockPending] = useState(false);

  const moreMenuId = useId();
  const confirmTitleId = useId();
  const confirmDescId = useId();
  const moreRootRef = useRef<HTMLDivElement>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const confirmCancelRef = useRef<HTMLButtonElement>(null);
  const focusIntentRef = useRef<"first" | "last" | null>(null);

  const closeMore = useCallback((restoreFocus = false) => {
    setMoreOpen(false);
    focusIntentRef.current = null;
    if (restoreFocus) {
      moreTriggerRef.current?.focus();
    }
  }, []);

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
    const items: AuthMenuItem[] = [];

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
        description: unlockAllMode ? "All 45 lessons open" : "Jump to any course or lesson",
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
    unlockAllMode,
    unlockPending,
  ]);

  const progressMenuContent: ReactNode =
    exportProgressJson && importProgressJson ? (
      <div className="px-1.5 py-1">
        <p className="mb-1.5 text-[11px] font-medium text-[var(--muted)]">Local progress backup</p>
        <ProgressExportControls
          exportProgressJson={exportProgressJson}
          importProgressJson={importProgressJson}
        />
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
      <header className="lg-glass z-30 flex h-[52px] shrink-0 items-center justify-between gap-2.5 px-3 lg:px-4">
        {/* Left: Back to Lessons + Clickable Lesson Breadcrumb Pill */}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Link
            href="/learn"
            aria-label="Back to lessons"
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium text-[var(--ink-2)] transition-[background-color,color,transform] duration-150 hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Lessons</span>
          </Link>

          <button
            type="button"
            data-testid="lesson-breadcrumb-trigger"
            aria-label={`Course syllabus: ${breadcrumbLabel}`}
            aria-expanded={syllabusOpen}
            onClick={onToggleSyllabus}
            className={cn(
              "lg-glass-pill inline-flex h-8 min-w-0 max-w-full cursor-pointer items-center gap-1.5 px-3 text-left text-[13px] font-medium tracking-[-0.01em] transition-[background-color,color,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100",
              syllabusOpen
                ? "text-[var(--ink)] ring-1 ring-[var(--line-strong)]"
                : "text-[var(--ink)] hover:text-[var(--ink)]",
            )}
          >
            <span className="min-w-0 truncate">{breadcrumbLabel}</span>
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 shrink-0 text-[var(--muted)] transition-transform duration-150 motion-reduce:transition-none",
                syllabusOpen && "rotate-180",
              )}
              aria-hidden="true"
            />
          </button>
        </div>

        {/* Right: Quiet Account Avatar (signed in) OR Sign in + ThemeToggle + Overflow Menu */}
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
                    "lg-glass-pill inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center text-[var(--ink-2)] transition-[background-color,color,transform] duration-150 hover:text-[var(--ink)] active:scale-[0.95] motion-reduce:transition-none motion-reduce:active:scale-100",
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
                              <div role="separator" className="my-1 h-px bg-[var(--rule)]" />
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
                                "flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none",
                                item.disabled
                                  ? "cursor-not-allowed opacity-45"
                                  : "cursor-pointer text-[var(--ink)] hover:bg-[var(--fill-soft-hover)] focus-visible:bg-[var(--fill-soft-hover)]",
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
                          <div role="separator" className="my-1 h-px bg-[var(--rule)]" />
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
      </header>

      {/* Calm Liquid Glass confirmation before wiping an active conversation */}
      {confirmResetOpen ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]"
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
                className="inline-flex h-9 cursor-pointer items-center justify-center rounded-full border border-[var(--line)] bg-[var(--paper)] px-4 text-[13px] font-medium text-[var(--ink)] transition-colors hover:bg-[var(--fill-soft-hover)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmResetOpen(false);
                  onReset();
                }}
                className="inline-flex h-9 cursor-pointer items-center justify-center rounded-full bg-[var(--fill)] px-4 text-[13px] font-medium text-[var(--on-fill)] transition-colors hover:bg-[var(--fill-hover)]"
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
