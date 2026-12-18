"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown } from "lucide-react";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { AbbrevText } from "@/components/landing/AbbrevText";
import { CLASS_BLURBS, COURSE, OUTCOMES, START_HREF } from "@/copy/landing";
import { COURSE_OUTLINE, COURSE_TOTALS, type CourseOutlineTrack } from "@/generated/courseOutline";
import { cn } from "@/lib/cn";

function resolveTrackIdFromHash(hash: string): string | null {
  const cleaned = hash.replace(/^#/, "").trim().toLowerCase();
  if (!cleaned) return null;

  const classMatch = /^class-(\d+)$/.exec(cleaned);
  if (classMatch) {
    const idx = Number(classMatch[1]) - 1;
    return COURSE_OUTLINE[idx]?.id ?? null;
  }

  for (const track of COURSE_OUTLINE) {
    const slug = track.id.replace(/^track\.\d+_/, "").replace(/_/g, "-");
    if (cleaned === slug) return track.id;
  }

  return null;
}

function classBlurb(track: CourseOutlineTrack): string {
  return CLASS_BLURBS[track.id] ?? track.purpose;
}

export function CourseCatalog() {
  const { user } = useDiversifiedAuth();
  const isSignedIn = Boolean(user);
  const baseId = useId();
  const toggleRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    const first = COURSE_OUTLINE[0];
    return first ? new Set([first.id]) : new Set();
  });

  useEffect(() => {
    const syncFromHash = () => {
      const targetId = resolveTrackIdFromHash(window.location.hash);
      if (!targetId) return;
      setExpandedIds((prev) => {
        if (prev.has(targetId)) return prev;
        const next = new Set(prev);
        next.add(targetId);
        return next;
      });
    };

    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, []);

  const allExpanded =
    COURSE_OUTLINE.length > 0 && COURSE_OUTLINE.every((track) => expandedIds.has(track.id));

  const toggleClass = (trackId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(trackId)) {
        next.delete(trackId);
      } else {
        next.add(trackId);
      }
      return next;
    });
  };

  const openClass = (trackId: string) => {
    setExpandedIds((prev) => {
      if (prev.has(trackId)) return prev;
      const next = new Set(prev);
      next.add(trackId);
      return next;
    });
  };

  const collapseClass = (trackId: string) => {
    setExpandedIds((prev) => {
      if (!prev.has(trackId)) return prev;
      const next = new Set(prev);
      next.delete(trackId);
      return next;
    });
    toggleRefs.current[trackId]?.focus();
  };

  const toggleAll = () => {
    if (allExpanded) {
      setExpandedIds(new Set());
    } else {
      setExpandedIds(new Set(COURSE_OUTLINE.map((track) => track.id)));
    }
  };

  const headerHeadingId = `${baseId}-heading`;
  const startHereHeadingId = `${baseId}-start-here`;
  const closingHeadingId = `${baseId}-closing`;

  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 pb-16 pt-10 sm:px-6 sm:pt-14">
      <section aria-labelledby={headerHeadingId}>
        <h1
          id={headerHeadingId}
          className="max-w-[20ch] font-display text-[clamp(32px,4.8vw,54px)] font-semibold leading-[1.06] tracking-[-0.035em] text-[var(--ink)]"
        >
          {`All ${COURSE_TOTALS.lessons} lessons, in order`}
        </h1>
        <p className="mt-4 max-w-[44rem] text-[clamp(16.5px,1.5vw,19px)] leading-[1.6] text-[var(--ink-2)]">
          {`A ${COURSE_TOTALS.tracks}-class sequence from reading financial statements to valuing a real company, with ${COURSE_TOTALS.tests} short end-of-lesson tests along the way.`}
        </p>

        <ul
          aria-label="Course totals"
          className="mt-5 flex flex-wrap items-center gap-2.5"
        >
          <li className="lg-glass-pill public-num inline-flex min-h-[36px] items-center px-3.5 py-1.5 text-[13.5px] font-medium text-[var(--ink-2)]">
            {`${COURSE_TOTALS.tracks} classes`}
          </li>
          <li className="lg-glass-pill public-num inline-flex min-h-[36px] items-center px-3.5 py-1.5 text-[13.5px] font-medium text-[var(--ink-2)]">
            {`${COURSE_TOTALS.lessons} lessons`}
          </li>
          <li className="lg-glass-pill public-num inline-flex min-h-[36px] items-center px-3.5 py-1.5 text-[13.5px] font-medium text-[var(--ink-2)]">
            {`${COURSE_TOTALS.tests} short tests`}
          </li>
        </ul>

        <div className="mt-7 flex flex-wrap items-center gap-3">
          {isSignedIn ? (
            <Link
              href="/learn"
              className="lg-btn-ink inline-flex min-h-[44px] items-center gap-2 px-5 py-2.5 text-[15px] font-medium whitespace-nowrap"
            >
              <span>Continue learning</span>
              <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            </Link>
          ) : (
            /* Native <a>: a Next.js Link prefetch must never start the sign-in flow early. */
            <a
              href={START_HREF}
              className="lg-btn-ink inline-flex min-h-[44px] items-center gap-2 px-5 py-2.5 text-[15px] font-medium whitespace-nowrap"
            >
              <span>Start from Lesson 1</span>
              <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            </a>
          )}
          <Link
            href="/#try-a-lesson"
            className="lg-btn-glass inline-flex min-h-[44px] items-center px-5 py-2.5 text-[15px] font-medium whitespace-nowrap text-[var(--ink-2)] hover:text-[var(--ink)]"
          >
            Try the sample lesson
          </Link>
        </div>
      </section>

      <section
        aria-labelledby={startHereHeadingId}
        className="mt-8 rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] p-5 sm:p-6"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <span className="inline-flex items-center rounded-full bg-[var(--blue-wash)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--blue-deep)]">
              Start here
            </span>
            <h2
              id={startHereHeadingId}
              className="mt-2 font-display text-[19px] font-semibold tracking-[-0.02em] text-[var(--ink)] sm:text-[20px]"
            >
              New to finance? Start with Class 1: Accounting.
            </h2>
            <p className="mt-1.5 max-w-[44rem] text-[15px] leading-[1.6] text-[var(--ink-2)]">
              Every company tells its story through three financial statements, so every later class builds on reading those numbers clearly first.
            </p>
          </div>
          {isSignedIn ? (
            <Link
              href="/learn"
              className="lg-btn-primary inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 px-5 py-2.5 text-[14.5px] font-medium whitespace-nowrap"
            >
              <span>Start Class 1</span>
              <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            </Link>
          ) : (
            <a
              href={START_HREF}
              className="lg-btn-primary inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 px-5 py-2.5 text-[14.5px] font-medium whitespace-nowrap"
            >
              <span>Start Class 1</span>
              <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            </a>
          )}
        </div>
      </section>

      <div className="mt-8 flex flex-col gap-3 rounded-[16px] border border-[var(--rule)] bg-[var(--paper)] p-3 sm:flex-row sm:items-center sm:justify-between">
        <nav
          aria-label="Jump to class"
          className="no-scrollbar flex min-w-0 items-center gap-2 overflow-x-auto py-0.5"
        >
          {COURSE_OUTLINE.map((track, index) => {
            const classNum = index + 1;
            const active = expandedIds.has(track.id);
            return (
              <a
                key={track.id}
                href={`#class-${classNum}`}
                onClick={() => openClass(track.id)}
                className={cn(
                  "inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full border px-3.5 text-[13.5px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]",
                  active
                    ? "border-[var(--line-strong)] bg-[var(--wash)] text-[var(--ink)]"
                    : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--line)] hover:text-[var(--ink)]",
                )}
              >
                <span aria-hidden="true" className="public-num font-mono text-[12px] text-[var(--muted)]">
                  {classNum}
                </span>
                <span data-course-content="">{track.title}</span>
              </a>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={toggleAll}
          className="lg-btn-glass inline-flex min-h-[44px] shrink-0 items-center justify-center px-4 text-[13.5px] font-medium whitespace-nowrap text-[var(--ink)]"
        >
          {allExpanded ? "Collapse all" : "Expand all"}
        </button>
      </div>

      <div className="mt-6 space-y-4">
        {COURSE_OUTLINE.map((track, index) => {
          const classNum = index + 1;
          const badgeNum = String(classNum).padStart(2, "0");
          const panelId = `${baseId}-panel-${classNum}`;
          const headingId = `${baseId}-class-heading-${classNum}`;
          const expanded = expandedIds.has(track.id);
          const countsLabel = COURSE.counts(track.lessonCount, track.testCount);
          const toggleActionLabel = expanded ? "Hide lessons" : "Show lessons";
          const toggleAccessibleName = `${toggleActionLabel} for Class ${classNum}: ${track.title} — ${countsLabel}`;
          const outcome = OUTCOMES[track.id];

          return (
            <section
              key={track.id}
              id={`class-${classNum}`}
              aria-labelledby={headingId}
              data-testid="catalog-class"
              className="rounded-[16px] border border-[var(--rule)] bg-[var(--paper)] p-5 shadow-[inset_0_1px_0_rgb(255_255_255/0.8)] dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] sm:p-6"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className="public-num inline-flex h-7 min-w-[2rem] items-center justify-center rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2 font-mono text-[12px] font-semibold text-[var(--ink-2)]"
                    >
                      {badgeNum}
                    </span>
                    <span className="text-[12.5px] font-medium text-[var(--muted)]">
                      {`Class ${classNum}`}
                    </span>
                    {index === 0 ? (
                      <span className="rounded-full bg-[var(--blue-wash)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--blue-deep)]">
                        Start here
                      </span>
                    ) : null}
                    <span
                      data-testid="catalog-class-counts"
                      className="public-num text-[13px] font-medium text-[var(--muted)]"
                    >
                      {countsLabel}
                    </span>
                  </div>

                  <h2
                    id={headingId}
                    className="mt-2 font-display text-[22px] font-semibold leading-[1.2] tracking-[-0.025em] text-[var(--ink)] sm:text-[24px]"
                  >
                    <span className="sr-only">{`Class ${classNum}: `}</span>
                    <span data-course-content="">
                      <AbbrevText text={track.title} />
                    </span>
                  </h2>

                  <p className="mt-2 max-w-[46rem] text-[15.5px] leading-[1.6] text-[var(--ink-2)]">
                    {classBlurb(track)}
                  </p>

                  {outcome ? (
                    <p className="mt-2 max-w-[46rem] text-[14.5px] leading-[1.55] text-[var(--ink-3)]">
                      <span className="font-medium text-[var(--ink-2)]">
                        What you&apos;ll be able to do:{" "}
                      </span>
                      {outcome}
                    </p>
                  ) : null}
                </div>

                <div className="shrink-0 sm:pt-1">
                  <button
                    ref={(el) => {
                      toggleRefs.current[track.id] = el;
                    }}
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={panelId}
                    aria-label={toggleAccessibleName}
                    onClick={() => toggleClass(track.id)}
                    className="lg-btn-glass inline-flex min-h-[44px] w-full items-center justify-center gap-2 px-4 py-2 text-[14px] font-medium whitespace-nowrap text-[var(--ink)] sm:w-auto"
                  >
                    <span>{toggleActionLabel}</span>
                    <ChevronDown
                      className={cn(
                        "h-4 w-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none",
                        expanded ? "rotate-180" : undefined,
                      )}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>

              {expanded ? (
                <div id={panelId} className="mt-5 border-t border-[var(--rule)] pt-4">
                  <ol data-course-content="" className="divide-y divide-[var(--rule)]">
                    {track.lessons.map((lesson, lessonIdx) => (
                      <li
                        key={lesson.id}
                        data-testid="catalog-lesson-row"
                        className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1.5 py-2.5 first:pt-1 last:pb-1"
                      >
                        <div className="flex min-w-0 flex-1 items-baseline gap-2.5">
                          <span
                            aria-hidden="true"
                            className="public-num w-7 shrink-0 font-mono text-[12.5px] text-[var(--muted)]"
                          >
                            {`${lessonIdx + 1}.`}
                          </span>
                          <span className="min-w-0 flex-1 text-[15px] leading-[1.5] text-[var(--ink)]">
                            <AbbrevText text={lesson.title} />
                          </span>
                        </div>
                        {lesson.hasTest ? (
                          <span
                            data-testid="catalog-lesson-test-badge"
                            className="shrink-0 rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--ink-2)]"
                          >
                            Short test
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ol>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] pt-4">
                    {isSignedIn ? (
                      <Link
                        href="/learn"
                        className="lg-btn-primary inline-flex min-h-[44px] items-center gap-2 px-4 py-2 text-[14px] font-medium whitespace-nowrap"
                      >
                        <span>Open in your workspace</span>
                        <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                      </Link>
                    ) : (
                      <a
                        href={START_HREF}
                        className="lg-btn-primary inline-flex min-h-[44px] items-center gap-2 px-4 py-2 text-[14px] font-medium whitespace-nowrap"
                      >
                        <span>
                          {classNum === 1
                            ? "Sign in to start Class 1"
                            : "Sign in to start the course"}
                        </span>
                        <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => collapseClass(track.id)}
                      className="lg-btn-glass inline-flex min-h-[44px] items-center px-4 py-2 text-[14px] font-medium whitespace-nowrap text-[var(--ink-2)] hover:text-[var(--ink)]"
                    >
                      {`Collapse Class ${classNum}`}
                    </button>
                  </div>
                </div>
              ) : null}
            </section>
          );
        })}
      </div>

      <section
        aria-labelledby={closingHeadingId}
        className="mt-10 rounded-[18px] border border-[var(--rule)] bg-[var(--pane)] p-6 sm:p-8"
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2
              id={closingHeadingId}
              className="font-display text-[22px] font-semibold tracking-[-0.025em] text-[var(--ink)]"
            >
              Ready to begin at Lesson 1?
            </h2>
            <p className="mt-1.5 max-w-[40rem] text-[15.5px] leading-[1.6] text-[var(--ink-2)]">
              {`Go at your own pace across all ${COURSE_TOTALS.tracks} classes and ${COURSE_TOTALS.lessons} lessons, and pick up right where you left off.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {isSignedIn ? (
              <Link
                href="/learn"
                className="lg-btn-ink inline-flex min-h-[44px] items-center gap-2 px-5 py-2.5 text-[15px] font-medium whitespace-nowrap"
              >
                <span>Continue learning</span>
                <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
              </Link>
            ) : (
              <a
                href={START_HREF}
                className="lg-btn-ink inline-flex min-h-[44px] items-center gap-2 px-5 py-2.5 text-[15px] font-medium whitespace-nowrap"
              >
                <span>Start from Lesson 1</span>
                <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
              </a>
            )}
            <Link
              href="/"
              className="lg-btn-glass inline-flex min-h-[44px] items-center px-5 py-2.5 text-[15px] font-medium whitespace-nowrap text-[var(--ink-2)] hover:text-[var(--ink)]"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
