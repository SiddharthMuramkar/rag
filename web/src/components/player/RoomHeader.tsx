"use client";

// Single 52px macOS Tahoe Liquid Glass header bar for lessons and practices.
// Left: whisper back pill + Liquid Glass course/lesson breadcrumb pill (lazily opens SyllabusDrawer on first tap).
// Center/Right: direct accessible step bars (md+) + "Step X of N" / "Wrap-up" pill (lazily opens StepPopover on first tap)
// + AuthOrThemeSlot. Bottom edge: 2px continuous Liquid Glass hairline progress bar.
// Zero lucide-react, tailwind-merge, courseCatalog, or static drawer/popover imports to keep /learn/[sessionId] under 200 KB.

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import type { AuthMenuItem } from "@/components/auth/AuthNavControl";
import { AuthOrThemeSlot } from "@/components/auth/AuthOrThemeSlot";
import type { StepPopoverPage, StepPopoverProps } from "@/components/lesson/StepPopover";
import type { SyllabusDrawerProps } from "@/components/studio/SyllabusDrawer";
import { stepOf } from "@/copy/glass/strings";
import type { StepNumber } from "@/generated/lesson-steps";
import type { Place } from "@/lib/lessonMemory";

export interface RoomHeaderPage extends StepPopoverPage {
  place: Place;
  label: string;
  title?: string;
  done: boolean;
  disabled?: boolean;
}

export interface RoomHeaderProps {
  back: { href: string; text: string; label: string };
  title: ReactNode;
  pagesLabel: string;
  /** Empty while the lesson or practice is locked. */
  pages: ReadonlyArray<RoomHeaderPage>;
  at: Place;
  onGo: (to: Place) => void;
  /** Where signing in again should bring the learner back to. */
  returnTo: string;
  /** Optional plain course title string (never looked up statically from course catalogs here). */
  courseTitle?: string | null;
  /** Optional active lesson id (auto-detected from `/learn/session.*` returnTo when omitted). */
  sessionId?: string | null;
  /** Optional active course id forwarded to the lazily loaded syllabus drawer. */
  trackId?: string | null;
  /** Optional furthest reached step (1-3) forwarded to the lazily loaded syllabus drawer. */
  furthest?: StepNumber | null;
  /** Marks the lesson complete (fills the 2px bottom hairline to 100%). */
  completed?: boolean;
  /** Optional explicit completed step count for the 2px bottom hairline. */
  completedSteps?: number;
  /** Optional explicit total step count for the 2px bottom hairline. */
  totalSteps?: number;
  /** Disables step controls while an action is in progress. */
  busy?: boolean;
  /** Controlled syllabus drawer state (used when a parent renders SyllabusDrawer directly). */
  syllabusOpen?: boolean;
  /** Controlled syllabus toggle callback (skips internal lazy SyllabusDrawer when provided). */
  onToggleSyllabus?: () => void;
  /** Explicitly enable or disable the interactive syllabus breadcrumb trigger. */
  enableSyllabus?: boolean;
  /** Optional wrap-up shortcut forwarded to StepPopover. */
  onJumpWrapUp?: () => void;
  /** Optional short-test trigger forwarded to SyllabusDrawer. */
  onStartTest?: () => void;
  /** Optional extra items passed through to AuthOrThemeSlot. */
  extraMenuItems?: AuthMenuItem[];
  className?: string;
}

const ALL_COURSES_FALLBACK = "All 7 courses";
const WRAP_UP_LABEL = "Wrap-up";

// Unlayered `.pl-head` in look.css sets display:grid, height:58px, and a legacy background.
// Normal inline styles cleanly override unlayered rules while still yielding to unlayered `!important`
// overrides for `prefers-reduced-transparency: reduce` and `prefers-contrast: more` in globals.css.
// `position` is intentionally omitted so `.pl-room .pl-head { position: static }` still applies on landscape phones.
const HEADER_STYLE: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  height: "52px",
  zIndex: 30,
  background: "var(--glass-bg-bar)",
  WebkitBackdropFilter:
    "blur(22px) saturate(var(--glass-saturate)) brightness(var(--glass-brightness))",
  backdropFilter:
    "blur(22px) saturate(var(--glass-saturate)) brightness(var(--glass-brightness))",
  borderBottom: "1px solid var(--glass-border)",
  boxShadow: "var(--glass-bar-shadow)",
};

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

function sessionIdFromReturnTo(returnTo: string): string | undefined {
  const match = /^\/learn\/(session\.[^/?#]+)/.exec(returnTo);
  if (!match) return undefined;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

function ArrowLeftIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path d="m12 19-7-7 7-7" />
      <path d="M19 12H5" />
    </svg>
  );
}

function ChevronDownIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

export function RoomHeader({
  back,
  title,
  pagesLabel,
  pages,
  at,
  onGo,
  returnTo,
  courseTitle = null,
  sessionId = null,
  trackId = null,
  furthest = null,
  completed = false,
  completedSteps,
  totalSteps,
  busy = false,
  syllabusOpen,
  onToggleSyllabus,
  enableSyllabus,
  onJumpWrapUp,
  onStartTest,
  extraMenuItems,
  className,
}: RoomHeaderProps) {
  const stepPopoverId = useId();
  const breadcrumbTriggerRef = useRef<HTMLButtonElement>(null);
  const stepTriggerRef = useRef<HTMLButtonElement>(null);
  const mountedRef = useRef(true);
  const syllabusLoadingRef = useRef(false);
  const stepLoadingRef = useRef(false);

  const [syllabusOpenState, setSyllabusOpenState] = useState(false);
  const [stepOpen, setStepOpen] = useState(false);
  const [accountCloseSignal, setAccountCloseSignal] = useState(0);
  const [SyllabusDrawerComp, setSyllabusDrawerComp] =
    useState<ComponentType<SyllabusDrawerProps> | null>(null);
  const [StepPopoverComp, setStepPopoverComp] =
    useState<ComponentType<StepPopoverProps> | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const resolvedSessionId = sessionId ?? sessionIdFromReturnTo(returnTo);
  const controlledSyllabus = typeof onToggleSyllabus === "function";
  const hasSyllabus =
    enableSyllabus ?? Boolean(controlledSyllabus || resolvedSessionId || courseTitle);
  const isSyllabusOpen = controlledSyllabus ? Boolean(syllabusOpen) : syllabusOpenState;
  const hasPages = pages.length > 0;
  const isStepOpen = stepOpen && hasPages;

  const trimmedCourse = courseTitle?.trim() || null;
  const plainTitle = typeof title === "string" ? title.trim() : null;
  const hasTitle = plainTitle !== null ? plainTitle.length > 0 : Boolean(title);

  const breadcrumbAriaLabel = useMemo(() => {
    const labelText =
      trimmedCourse && plainTitle
        ? `${trimmedCourse} / ${plainTitle}`
        : plainTitle || trimmedCourse || ALL_COURSES_FALLBACK;
    return `Course syllabus: ${labelText}`;
  }, [plainTitle, trimmedCourse]);

  const hasWrapUpPage = useMemo(() => pages.some((page) => page.place === 4), [pages]);
  const isWrapUp = hasPages && at === 4 && !hasWrapUpPage;
  const currentStepIndex = useMemo(() => {
    if (!hasPages) return 1;
    const idx = pages.findIndex((page) => page.place === at);
    if (idx >= 0) return idx + 1;
    return Math.min(Math.max(1, at), pages.length);
  }, [at, hasPages, pages]);
  const stepPillText = isWrapUp ? WRAP_UP_LABEL : stepOf(currentStepIndex, pages.length);

  const resolvedFurthest = useMemo<StepNumber | null>(() => {
    if (furthest) return furthest;
    if (at === 4) return 3;
    let highest: number = at;
    for (const page of pages) {
      if (page.done && page.place <= 3 && page.place > highest) {
        highest = page.place;
      }
    }
    return highest === 1 || highest === 2 || highest === 3 ? highest : null;
  }, [at, furthest, pages]);

  const isLessonFinished = completed || isWrapUp;

  const hairlinePercent = useMemo(() => {
    const denominator =
      typeof totalSteps === "number" && totalSteps > 0 ? totalSteps : pages.length;
    if (denominator <= 0) return null;
    if (completed || isWrapUp) return 100;
    const doneCount =
      typeof completedSteps === "number"
        ? completedSteps
        : pages.filter((page) => page.done).length;
    return Math.max(0, Math.min(100, Math.round((doneCount / denominator) * 100)));
  }, [completed, completedSteps, isWrapUp, pages, totalSteps]);

  const loadSyllabusDrawer = useCallback(() => {
    if (SyllabusDrawerComp || syllabusLoadingRef.current) return;
    syllabusLoadingRef.current = true;
    void import("@/components/studio/SyllabusDrawer")
      .then((mod) => {
        const Loaded = mod.SyllabusDrawer ?? mod.default;
        if (mountedRef.current && Loaded) {
          setSyllabusDrawerComp(() => Loaded);
        }
      })
      .catch(() => {
        if (mountedRef.current) setSyllabusOpenState(false);
      })
      .finally(() => {
        syllabusLoadingRef.current = false;
      });
  }, [SyllabusDrawerComp]);

  const loadStepPopover = useCallback(() => {
    if (StepPopoverComp || stepLoadingRef.current) return;
    stepLoadingRef.current = true;
    void import("@/components/lesson/StepPopover")
      .then((mod) => {
        const Loaded = mod.StepPopover ?? mod.default;
        if (mountedRef.current && Loaded) {
          setStepPopoverComp(() => Loaded);
        }
      })
      .catch(() => {
        if (mountedRef.current) setStepOpen(false);
      })
      .finally(() => {
        stepLoadingRef.current = false;
      });
  }, [StepPopoverComp]);

  const handleCloseSyllabus = useCallback(() => {
    setSyllabusOpenState(false);
  }, []);

  const handleCloseStepPopover = useCallback(() => {
    setStepOpen(false);
  }, []);

  const handleToggleSyllabus = useCallback(() => {
    setStepOpen(false);
    setAccountCloseSignal((n) => n + 1);
    if (controlledSyllabus) {
      onToggleSyllabus?.();
      return;
    }
    setSyllabusOpenState((open) => {
      const next = !open;
      if (next) loadSyllabusDrawer();
      return next;
    });
  }, [controlledSyllabus, loadSyllabusDrawer, onToggleSyllabus]);

  const handleToggleStepPopover = useCallback(() => {
    if (!hasPages || busy) return;
    setSyllabusOpenState(false);
    setAccountCloseSignal((n) => n + 1);
    setStepOpen((open) => {
      const next = !open;
      if (next) loadStepPopover();
      return next;
    });
  }, [busy, hasPages, loadStepPopover]);

  const handleDirectStep = useCallback(
    (place: Place) => {
      if (busy) return;
      setStepOpen(false);
      setSyllabusOpenState(false);
      onGo(place);
    },
    [busy, onGo],
  );

  const handleAccountOpenChange = useCallback((open: boolean) => {
    if (!open) return;
    setStepOpen(false);
    setSyllabusOpenState(false);
  }, []);

  const handleBreadcrumbKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLButtonElement>) => {
      if (event.key === "Escape" && isSyllabusOpen) {
        event.preventDefault();
        if (controlledSyllabus) {
          onToggleSyllabus?.();
        } else {
          setSyllabusOpenState(false);
        }
      }
    },
    [controlledSyllabus, isSyllabusOpen, onToggleSyllabus],
  );

  const handleStepTriggerKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLButtonElement>) => {
      if (event.key === "Escape" && isStepOpen) {
        event.preventDefault();
        setStepOpen(false);
      }
    },
    [isStepOpen],
  );

  return (
    <header
      data-variant="lesson"
      className={cx(
        "lg-glass-bar pl-head sticky top-0 z-30 flex h-[52px] shrink-0 items-center justify-between gap-2 px-2.5 sm:px-3 lg:px-4",
        className,
      )}
      style={HEADER_STYLE}
    >
      {/* Left: Back to lessons + Liquid Glass course/lesson breadcrumb pill */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
        <Link
          href={back.href}
          aria-label={back.label}
          className="lg-btn-ghost lg-pill relative h-8 min-w-[40px] shrink-0 gap-1.5 px-2 text-[13px] font-medium after:absolute after:-inset-x-[2px] after:-inset-y-[6px] after:content-[''] sm:min-w-0 sm:px-2.5 sm:after:inset-x-0"
        >
          <ArrowLeftIcon className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">{back.text}</span>
        </Link>

        {hasSyllabus ? (
          <h1 className="m-0 flex min-w-0 max-w-full items-center text-[13px] leading-none">
            <button
              ref={breadcrumbTriggerRef}
              id="lesson-breadcrumb-trigger"
              type="button"
              data-testid="lesson-breadcrumb-trigger"
              data-course-content=""
              aria-label={breadcrumbAriaLabel}
              aria-haspopup="dialog"
              aria-expanded={isSyllabusOpen}
              onClick={handleToggleSyllabus}
              onKeyDown={handleBreadcrumbKeyDown}
              className={cx(
                "lg-glass-pill lg-pill relative inline-flex h-8 min-w-0 max-w-full cursor-pointer items-center gap-1.5 px-2.5 text-left text-[13px] tracking-[-0.01em] text-[var(--ink)] transition-[background-color,transform] duration-150 after:absolute after:-inset-y-[6px] after:inset-x-0 after:content-[''] active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 sm:px-3",
                isSyllabusOpen && "ring-1 ring-[var(--line-strong)]",
              )}
            >
              <span className="flex min-w-0 items-baseline gap-1.5 truncate">
                {trimmedCourse && hasTitle ? (
                  <>
                    <span className="hidden shrink-0 font-normal text-[var(--muted)] md:inline">
                      {trimmedCourse}
                    </span>
                    <span
                      className="hidden shrink-0 text-[var(--faint)] md:inline"
                      aria-hidden="true"
                    >
                      /
                    </span>
                  </>
                ) : null}
                <span
                  className={cx(
                    "min-w-0 font-semibold text-[var(--ink)]",
                    plainTitle !== null || !hasTitle
                      ? "truncate"
                      : "inline-flex max-w-full items-center overflow-hidden",
                  )}
                >
                  {hasTitle ? title : trimmedCourse || ALL_COURSES_FALLBACK}
                </span>
              </span>
              <ChevronDownIcon
                className={cx(
                  "h-3.5 w-3.5 shrink-0 text-[var(--muted)] transition-transform duration-150 motion-reduce:transition-none",
                  isSyllabusOpen && "rotate-180",
                )}
              />
            </button>
          </h1>
        ) : (
          <h1
            data-course-content=""
            className="lg-glass-pill lg-pill m-0 inline-flex h-8 min-w-0 max-w-full items-center px-2.5 text-[13px] font-semibold tracking-[-0.01em] text-[var(--ink)] sm:px-3"
          >
            <span
              className={cx(
                "min-w-0",
                plainTitle !== null
                  ? "truncate"
                  : "flex max-w-full items-center overflow-hidden",
              )}
            >
              {title}
            </span>
          </h1>
        )}
      </div>

      {/* Center / Right: Direct step bars (md+) + Step pill popover trigger + Account/Theme slot */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {hasPages ? (
          <>
            <div className="hidden shrink-0 items-center md:flex">
              <nav className="pl-steps flex items-center" aria-label={pagesLabel}>
                {pages.map((page) => {
                  const isCurrent = at === page.place;
                  return (
                    <button
                      key={page.place}
                      type="button"
                      aria-label={page.label}
                      aria-current={isCurrent ? "step" : undefined}
                      data-done={page.done}
                      disabled={Boolean(page.disabled || busy)}
                      onClick={() => handleDirectStep(page.place)}
                      className="relative grid h-5 w-11 cursor-pointer place-items-center after:absolute after:-inset-y-3 after:inset-x-0 after:content-[''] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <i
                        aria-hidden="true"
                        className={cx(
                          "block h-[5px] w-[30px] rounded-full transition-colors duration-200",
                          isCurrent
                            ? "bg-[var(--blue)]"
                            : page.done
                              ? "bg-[var(--blue)]/45"
                              : "bg-[var(--line)]",
                        )}
                      />
                    </button>
                  );
                })}
              </nav>
            </div>

            <button
              ref={stepTriggerRef}
              type="button"
              data-testid="step-pill"
              aria-label={`${pagesLabel}: ${stepPillText}`}
              aria-haspopup="dialog"
              aria-expanded={isStepOpen}
              aria-controls={isStepOpen ? stepPopoverId : undefined}
              disabled={busy}
              onClick={handleToggleStepPopover}
              onKeyDown={handleStepTriggerKeyDown}
              className={cx(
                "lg-btn-glass lg-pill relative h-8 shrink-0 gap-1.5 px-2.5 text-[12.5px] font-medium tabular-nums text-[var(--ink-2)] hover:text-[var(--ink)] after:absolute after:-inset-y-[6px] after:inset-x-0 after:content-[''] motion-reduce:transition-none sm:px-3",
                isStepOpen && "text-[var(--ink)] ring-1 ring-[var(--line-strong)]",
              )}
            >
              {isWrapUp ? (
                <span className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-[var(--fin-cash-ink)]">
                  <CheckIcon className="h-3.5 w-3.5 shrink-0" />
                  <span>{WRAP_UP_LABEL}</span>
                </span>
              ) : (
                <span className="whitespace-nowrap tabular-nums">
                  <span>Step </span>
                  <span className="font-semibold text-[var(--ink)]">{currentStepIndex}</span>
                  <span> of </span>
                  <span className="text-[var(--muted)]">{pages.length}</span>
                </span>
              )}
              <ChevronDownIcon
                className={cx(
                  "h-3.5 w-3.5 shrink-0 text-[var(--muted)] transition-transform duration-150 motion-reduce:transition-none",
                  isStepOpen && "rotate-180",
                )}
              />
            </button>
          </>
        ) : null}

        <div className="pl-tools flex shrink-0 items-center">
          <AuthOrThemeSlot
            variant="studio"
            returnTo={returnTo}
            extraMenuItems={extraMenuItems}
            closeSignal={accountCloseSignal}
            onOpenChange={handleAccountOpenChange}
          />
        </div>
      </div>

      {/* Continuous 2px bottom Liquid Glass progress hairline */}
      {hairlinePercent !== null ? (
        <div
          aria-hidden="true"
          data-testid="lesson-progress-hairline"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
        >
          <div
            className={cx(
              "lg-glass-progress-fill rounded-none transition-[width,opacity] duration-300 ease-[var(--ease-spring)] motion-reduce:transition-none",
              hairlinePercent > 0 ? "opacity-85" : "opacity-0",
            )}
            style={{ width: `${hairlinePercent}%` }}
          />
        </div>
      ) : null}

      {/* Lazily loaded StepPopover (imported only on first click of the step pill) */}
      {StepPopoverComp && hasPages ? (
        <StepPopoverComp
          open={isStepOpen}
          onClose={handleCloseStepPopover}
          anchorRef={stepTriggerRef}
          pages={pages}
          at={at}
          onGo={onGo}
          lessonTitle={plainTitle}
          id={stepPopoverId}
          busy={busy}
          onJumpWrapUp={onJumpWrapUp}
        />
      ) : null}

      {/* Lazily loaded SyllabusDrawer (imported only on first click of the breadcrumb pill) */}
      {!controlledSyllabus && SyllabusDrawerComp ? (
        <SyllabusDrawerComp
          open={syllabusOpenState}
          activeSessionId={resolvedSessionId}
          activeTrackId={trackId}
          activeSteps={pages}
          currentPlace={at}
          furthestStep={resolvedFurthest}
          lessonFinished={isLessonFinished}
          busy={busy}
          onSelectStep={onGo}
          onStartTest={onStartTest}
          triggerId="lesson-breadcrumb-trigger"
          returnFocusTo={breadcrumbTriggerRef}
          onClose={handleCloseSyllabus}
        />
      ) : null}
    </header>
  );
}
