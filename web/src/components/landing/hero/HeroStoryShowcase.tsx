"use client";

import Link from "next/link";
import ClinicInvoice from "@widgets/ClinicInvoice";
import TimeValueLine from "@widgets/TimeValueLine";
import {
  ArrowRight,
  CheckCircle2,
  Coffee,
  HelpCircle,
} from "lucide-react";
import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { cn } from "@/lib/cn";
import { FIRST_LESSON_HREF } from "@/lib/curriculum/courseCatalog";
import {
  COFFEE_SHOP_STEPS,
  HERO_CHAPTERS,
  HERO_CLINIC_PROPS,
  HERO_EXAM_CHECK,
  HERO_TVM_PROPS,
  type HeroExamChoice,
} from "./heroStoryData";
import { useHeroAutoScroll } from "./useHeroAutoScroll";

const ORBIT_RADIUS = 15;
const ORBIT_CIRCUMFERENCE = 2 * Math.PI * ORBIT_RADIUS;

const COFFEE_TONE_BADGE = {
  equity: "border-fin-equity-border bg-fin-equity-bg text-fin-equity-ink",
  growth: "border-fin-growth-border bg-fin-growth-bg text-fin-growth-ink",
  debt: "border-fin-debt-border bg-fin-debt-bg text-fin-debt-ink",
  cash: "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink",
} as const;

function ExamCheckChapter({ onInteract }: { onInteract: () => void }) {
  const [selectedId, setSelectedId] = useState<HeroExamChoice["id"] | null>(null);
  const selectedChoice =
    HERO_EXAM_CHECK.choices.find((choice) => choice.id === selectedId) ?? null;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
      <div className="flex flex-col gap-3.5 lg:col-span-5">
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-fin-growth-border bg-fin-growth-bg px-2.5 py-1 text-[12px] font-medium text-fin-growth-ink">
          Prof. Damodaran&apos;s Practice Check
        </span>
        <h3 className="font-display text-[21px] font-semibold leading-[1.28] tracking-[-0.022em] text-[var(--ink)]">
          {HERO_EXAM_CHECK.question}
        </h3>
        <p className="text-[13.5px] leading-[1.55] text-[var(--muted)]">
          Pick an answer to see how every lesson verifies understanding with clear, non-punitive
          explanations.
        </p>
      </div>

      <div className="flex flex-col gap-2.5 lg:col-span-7">
        {HERO_EXAM_CHECK.choices.map((choice) => {
          const isSelected = selectedId === choice.id;
          return (
            <button
              key={choice.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => {
                onInteract();
                setSelectedId(choice.id);
              }}
              className={cn(
                "flex w-full cursor-pointer items-start gap-3 rounded-[12px] border px-4 py-3 text-left transition-[background-color,border-color,box-shadow] duration-150 motion-reduce:transition-none",
                isSelected
                  ? choice.correct
                    ? "border-fin-cash-border bg-fin-cash-bg"
                    : "border-fin-debt-border bg-fin-debt-bg"
                  : "lg-glass-tile",
              )}
            >
              <span
                className={cn(
                  "mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-[11.5px] font-semibold",
                  isSelected
                    ? choice.correct
                      ? "border-fin-cash-border bg-[var(--paper)] text-fin-cash-ink"
                      : "border-fin-debt-border bg-[var(--paper)] text-fin-debt-ink"
                    : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-2)]",
                )}
              >
                {choice.letter}
              </span>
              <span className="text-[14px] font-medium leading-[1.45] text-[var(--ink)]">
                {choice.label}
              </span>
            </button>
          );
        })}

        <div
          role="status"
          aria-live="polite"
          className={cn(
            "mt-1 rounded-[12px] border px-4 py-3 text-[13.5px] leading-[1.55]",
            selectedChoice
              ? selectedChoice.correct
                ? "border-fin-cash-border bg-fin-cash-bg text-[var(--ink)]"
                : "border-fin-debt-border bg-fin-debt-bg text-[var(--ink)]"
              : "lg-glass-tile border-dashed text-[var(--muted)]",
          )}
        >
          {selectedChoice ? (
            <div className="flex flex-col gap-2">
              <p>{selectedChoice.rationale}</p>
              {selectedChoice.correct ? (
                <p className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-fin-cash-ink">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Lesson complete — Next lesson unlocked</span>
                </p>
              ) : null}
            </div>
          ) : (
            <p>Select one of the choices above to check your intuition right now.</p>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Calm, continuous auto-scrolling 4-chapter Liquid Glass visual story for the homepage hero.
 * Uses real registered lesson pictures (ClinicInvoice and TimeValueLine) so visitors preview
 * the exact interactive tools they will use inside the courses.
 */
export function HeroStoryShowcase() {
  const containerRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const tabBaseId = useId();

  const autoScroll = useHeroAutoScroll({
    chapterCount: HERO_CHAPTERS.length,
    intervalMs: 6500,
    containerRef,
  });

  const currentChapter = HERO_CHAPTERS[autoScroll.activeIndex] ?? HERO_CHAPTERS[0];

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let targetIndex: number | null = null;
    if (event.key === "ArrowRight") {
      targetIndex = (index + 1) % HERO_CHAPTERS.length;
    } else if (event.key === "ArrowLeft") {
      targetIndex = (index - 1 + HERO_CHAPTERS.length) % HERO_CHAPTERS.length;
    } else if (event.key === "Home") {
      targetIndex = 0;
    } else if (event.key === "End") {
      targetIndex = HERO_CHAPTERS.length - 1;
    }

    if (targetIndex !== null) {
      event.preventDefault();
      autoScroll.selectChapter(targetIndex);
      tabRefs.current[targetIndex]?.focus();
    }
  };

  const handleStageClick = (event: MouseEvent<HTMLDivElement>) => {
    const target =
      event.target && typeof (event.target as Element).closest === "function"
        ? (event.target as Element)
        : null;
    if (target?.closest('a, [data-playback-control="true"]')) {
      return;
    }
    autoScroll.pauseByInteraction();
  };

  return (
    <div
      ref={containerRef}
      role="region"
      onFocusCapture={autoScroll.onFocusCapture}
      onBlurCapture={autoScroll.onBlurCapture}
      aria-label="Interactive learning story preview"
      className="lg-glass mx-auto w-full max-w-[1160px] rounded-[22px] p-3 sm:p-4 lg:p-5"
    >
      {/* Top Minimal Liquid Glass Segmented Chapter Switcher + Orbital Playback Control */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 sm:pb-4">
        <div
          role="tablist"
          aria-label="Preview chapters"
          className="lg-glass-segment no-scrollbar flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full p-1"
        >
          {HERO_CHAPTERS.map((chapter, index) => {
            const active = index === autoScroll.activeIndex;
            return (
              <button
                key={chapter.id}
                ref={(el) => {
                  tabRefs.current[index] = el;
                }}
                id={`${tabBaseId}-tab-${chapter.id}`}
                type="button"
                role="tab"
                tabIndex={active ? 0 : -1}
                aria-selected={active}
                aria-controls={`${tabBaseId}-panel-${chapter.id}`}
                onClick={() => autoScroll.selectChapter(index)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
                className={cn(
                  "shrink-0 cursor-pointer rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-[background,border-color,box-shadow,color] duration-[180ms] motion-reduce:transition-none",
                  active
                    ? "lg-glass-segment-active text-[var(--ink)]"
                    : "border-transparent text-[var(--ink-2)] hover:text-[var(--ink)]",
                )}
              >
                {chapter.shortLabel}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          data-playback-control="true"
          onClick={autoScroll.togglePlayback}
          aria-pressed={autoScroll.isPaused}
          aria-label={
            autoScroll.isPaused
              ? "Resume automatic story preview"
              : "Pause automatic story preview"
          }
          title={autoScroll.isPaused ? "Resume tour" : "Pause tour"}
          className="lg-btn-icon relative h-[34px] w-[34px] shrink-0 text-[var(--ink)]"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 34 34"
            className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
          >
            <circle
              cx="17"
              cy="17"
              r={ORBIT_RADIUS}
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.14"
              strokeWidth="1.75"
            />
            <circle
              cx="17"
              cy="17"
              r={ORBIT_RADIUS}
              fill="none"
              stroke="currentColor"
              strokeOpacity={autoScroll.progress > 0 ? 1 : 0}
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeDasharray={ORBIT_CIRCUMFERENCE}
              strokeDashoffset={ORBIT_CIRCUMFERENCE * (1 - autoScroll.progress)}
              data-progress-ring="true"
            />
          </svg>
          <span aria-hidden="true" className="relative flex h-3 w-3 items-center justify-center">
            <svg
              viewBox="0 0 12 12"
              className={cn(
                "absolute inset-0 h-3 w-3 transition-[opacity,transform,scale] duration-150 ease-out motion-reduce:transition-none",
                autoScroll.isPaused ? "scale-100 opacity-100" : "scale-75 opacity-0",
              )}
              fill="currentColor"
            >
              <g transform="translate(0.75 0)">
                <path d="M 2.4 2.9 V 9.1 Q 2.4 10.2 3.35 9.65 L 8.75 6.5 Q 9.6 6.0 8.75 5.5 L 3.35 2.35 Q 2.4 1.8 2.4 2.9 Z" />
              </g>
            </svg>
            <svg
              viewBox="0 0 12 12"
              className={cn(
                "absolute inset-0 h-3 w-3 transition-[opacity,transform,scale] duration-150 ease-out motion-reduce:transition-none",
                autoScroll.isPaused ? "scale-75 opacity-0" : "scale-100 opacity-100",
              )}
              fill="currentColor"
            >
              <rect x="2.5" y="1.75" width="2.6" height="8.5" rx="1.15" />
              <rect x="6.9" y="1.75" width="2.6" height="8.5" rx="1.15" />
            </svg>
          </span>
        </button>
      </div>

      {/* Smooth Horizontal Auto-Scrolling Viewport */}
      <div
        data-showcase-stage="true"
        onPointerEnter={autoScroll.onStagePointerEnter}
        onPointerLeave={autoScroll.onStagePointerLeave}
        onClick={handleStageClick}
        className="overflow-hidden rounded-[16px]"
      >
        <div
          className="flex transition-transform duration-[650ms] ease-[var(--ease-spring)] motion-reduce:transition-none"
          style={{
            transform: `translate3d(-${autoScroll.activeIndex * 100}%, 0, 0)`,
          }}
        >
          {/* CHAPTER 1: Plain English — real Lesson 1 Step 1 Clinic Invoice picture */}
          <div
            id={`${tabBaseId}-panel-plain-english`}
            role="tabpanel"
            aria-labelledby={`${tabBaseId}-tab-plain-english`}
            aria-hidden={autoScroll.activeIndex !== 0}
            inert={autoScroll.activeIndex !== 0}
            className="w-full shrink-0"
          >
            <div className="lg-glass-tile flex h-full flex-col justify-center rounded-[16px] p-5 sm:p-7">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
                <div className="flex flex-col gap-4 lg:col-span-5">
                  <div className="lg-glass-tint w-fit rounded-2xl rounded-bl-sm px-4 py-2.5 text-[14.5px] font-medium leading-[1.4] text-[var(--ink)]">
                    &ldquo;Why can a profitable business still have less cash in the bank?&rdquo;
                  </div>

                  <div className="flex flex-col gap-3 text-[15px] leading-[1.6] text-[var(--ink-2)]">
                    <p>
                      Accounting Lesson 1 opens with a neighborhood clinic that earns{" "}
                      <strong className="font-semibold text-[var(--ink)]">$18,000 in profit</strong>{" "}
                      — yet ends the month with less bank cash because a{" "}
                      <strong className="font-semibold text-[var(--ink)]">$20,000 bill</strong>{" "}
                      hasn&apos;t been paid yet and{" "}
                      <strong className="font-semibold text-[var(--ink)]">$15,000</strong> went to
                      new clinic gear.
                    </p>
                    <p>
                      Flip when the customer pays in the live Lesson 1 picture beside this note to
                      watch bank cash move while profit stays put.
                    </p>
                  </div>

                  <p className="border-t lg-glass-divider pt-3 text-[12.5px] text-[var(--muted)]">
                    Live picture from Accounting, Lesson 1 · Step 1
                  </p>
                </div>

                <div data-course-content="" className="lg:col-span-7">
                  <ClinicInvoice props={HERO_CLINIC_PROPS} interactive reportEvents={false} />
                </div>
              </div>
            </div>
          </div>

          {/* CHAPTER 2: Live Models — real Foundations Time Value of Money picture */}
          <div
            id={`${tabBaseId}-panel-live-numbers`}
            role="tabpanel"
            aria-labelledby={`${tabBaseId}-tab-live-numbers`}
            aria-hidden={autoScroll.activeIndex !== 1}
            inert={autoScroll.activeIndex !== 1}
            className="w-full shrink-0"
          >
            <div className="lg-glass-tile flex h-full flex-col justify-center rounded-[16px] p-5 sm:p-7">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
                <div className="flex flex-col gap-4 lg:col-span-4">
                  <p className="text-[12px] font-medium text-[var(--fin-cash-ink)]">
                    Move a slider to see the numbers respond
                  </p>
                  <h3 className="font-display text-[22px] font-semibold leading-[1.2] tracking-[-0.024em] text-[var(--ink)]">
                    Why money today is worth more than money later
                  </h3>
                  <p className="text-[14.5px] leading-[1.6] text-[var(--ink-2)]">
                    Inside Foundations of Finance, you drag the discount rate and time horizon
                    yourself to see how waiting shrinks what future cash flows are worth today —
                    using the exact interactive picture from the course.
                  </p>
                  <p className="border-t lg-glass-divider pt-3 text-[12.5px] text-[var(--muted)]">
                    Live picture from Foundations of Finance · Time Value of Money
                  </p>
                </div>

                <div data-course-content="" className="lg:col-span-8">
                  <TimeValueLine
                    props={HERO_TVM_PROPS}
                    interactive
                    reportEvents={false}
                    onLocalChange={autoScroll.pauseByInteraction}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* CHAPTER 3: Simpler View */}
          <div
            id={`${tabBaseId}-panel-explain-simpler`}
            role="tabpanel"
            aria-labelledby={`${tabBaseId}-tab-explain-simpler`}
            aria-hidden={autoScroll.activeIndex !== 2}
            inert={autoScroll.activeIndex !== 2}
            className="w-full shrink-0"
          >
            <div className="lg-glass-tile flex h-full flex-col justify-center rounded-[16px] p-5 sm:p-7">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
                <div className="flex flex-col gap-4 lg:col-span-5">
                  <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-fin-debt-border bg-fin-debt-bg px-3 py-1 text-[12.5px] font-medium text-fin-debt-ink">
                    <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Inside a lesson · Tapped &ldquo;I don&apos;t understand&rdquo;</span>
                  </span>

                  <h3 className="font-display text-[22px] font-semibold leading-[1.2] tracking-[-0.024em] text-[var(--ink)]">
                    The Neighborhood Coffee Shop Test
                  </h3>

                  <p className="text-[14.5px] leading-[1.6] text-[var(--ink-2)]">
                    Forget the textbook formula. Imagine spending{" "}
                    <strong className="font-semibold text-[var(--ink)]">$100,000</strong> to open a
                    neighborhood coffee shop. After rent, staff, beans, and taxes, you keep{" "}
                    <strong className="font-semibold text-[var(--ink)]">$15,000</strong> a year — a
                    15% return on your money.
                  </p>

                  <p className="rounded-[10px] border border-fin-cash-border bg-fin-cash-bg px-3.5 py-2.5 text-[13px] font-medium text-fin-cash-ink">
                    15% earned vs. 9% cost of funding → your coffee shop creates real value.
                  </p>
                </div>

                <div className="lg-glass-tile rounded-[12px] p-4 lg:col-span-7">
                  <div className="mb-3 flex items-center gap-2 text-[13px] font-semibold text-[var(--ink)]">
                    <Coffee className="h-4 w-4 text-fin-debt-ink" aria-hidden="true" />
                    <span>Simpler view · Return on your business</span>
                  </div>
                  <ol className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {COFFEE_SHOP_STEPS.map((item) => (
                      <li
                        key={item.step}
                        className="flex flex-col justify-between gap-2 rounded-[10px] border border-[var(--glass-border)] bg-[var(--paper)]/65 p-3.5 dark:bg-white/[0.04]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12.5px] font-medium text-[var(--muted)]">
                            {item.label}
                          </span>
                          <span
                            className={cn(
                              "rounded-full border px-2 py-0.5 font-mono text-[12px] font-semibold tabular-nums",
                              COFFEE_TONE_BADGE[item.tone],
                            )}
                          >
                            {item.amount}
                          </span>
                        </div>
                        <p className="text-[12.5px] leading-[1.45] text-[var(--ink-2)]">
                          {item.detail}
                        </p>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </div>
          </div>

          {/* CHAPTER 4: Practice Check */}
          <div
            id={`${tabBaseId}-panel-exam-check`}
            role="tabpanel"
            aria-labelledby={`${tabBaseId}-tab-exam-check`}
            aria-hidden={autoScroll.activeIndex !== 3}
            inert={autoScroll.activeIndex !== 3}
            className="w-full shrink-0"
          >
            <div className="lg-glass-tile flex h-full flex-col justify-center rounded-[16px] p-5 sm:p-7">
              <ExamCheckChapter onInteract={autoScroll.pauseByInteraction} />
            </div>
          </div>
        </div>
      </div>

      {/* Single Quiet Footer Bar */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t lg-glass-divider pt-3 sm:mt-3.5 sm:pt-3.5">
        <p className="text-[12.5px] font-medium text-[var(--ink-2)]">
          Chapter {currentChapter.number} of {HERO_CHAPTERS.length} · {currentChapter.eyebrow}
        </p>
        <Link
          href={FIRST_LESSON_HREF}
          className="group inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--ink)] transition-opacity hover:opacity-80"
        >
          <span>Try Lesson 1</span>
          <ArrowRight
            className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
            strokeWidth={2}
            aria-hidden="true"
          />
        </Link>
      </div>
    </div>
  );
}
