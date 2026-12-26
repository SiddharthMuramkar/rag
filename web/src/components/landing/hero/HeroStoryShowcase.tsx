"use client";

import "@/components/look/look.css";
import Link from "next/link";
import { ArrowRight, Coffee, HelpCircle } from "lucide-react";
import {
  useId,
  useMemo,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { Rich } from "@/components/scene/kit";
import { SceneView } from "@/components/scene/SceneView";
import type { StepLesson } from "@/generated/lesson-steps";
import { cn } from "@/lib/cn";
import { FIRST_LESSON_HREF } from "@/lib/curriculum/courseCatalog";
import { TryStep } from "../TryStep";
import {
  COFFEE_SHOP_STEPS,
  HERO_CHAPTERS,
  hasSliderControl,
  resolveHeroShowcaseContent,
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

/**
 * Unlayered scene.css gives `.scene` height: 100% and `.scene-canvas` flex: 1 above 900px.
 * Inside a flexible showcase card, pin the drawing canvas to its 244px tall from 640px up
 * (while keeping scene.css's per-kind `--phone-h` on narrow phones) and keep YouTube clips 16/11.
 */
const SCENE_FRAME_CLASS =
  "min-[640px]:[&_.scene]:h-auto! min-[640px]:[&_.scene-canvas]:flex-none! min-[640px]:[&_.scene-canvas]:h-[244px]! [&_.pl-video]:h-auto! [&_.pl-video]:aspect-[16/11]!";

export interface HeroStoryShowcaseProps {
  /** Primary lesson for visitors to explore (e.g. Accounting Lesson 1). */
  tried?: StepLesson;
  /** Optional extra lessons whose interactive pictures can be featured in the Live Models tab. */
  showcaseLessons?: readonly StepLesson[];
}

/**
 * Calm, continuous auto-scrolling 4-chapter Liquid Glass visual story for the homepage hero.
 * Mounts real SceneView pictures from the course and the live TryStep practice check inside
 * a translucent Liquid Glass window.
 */
export function HeroStoryShowcase({
  tried,
  showcaseLessons,
}: HeroStoryShowcaseProps = {}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const tabBaseId = useId();

  const content = useMemo(
    () => resolveHeroShowcaseContent(tried, showcaseLessons),
    [tried, showcaseLessons],
  );

  const autoScroll = useHeroAutoScroll({
    chapterCount: HERO_CHAPTERS.length,
    intervalMs: 6500,
    containerRef,
  });

  const currentChapter = HERO_CHAPTERS[autoScroll.activeIndex] ?? HERO_CHAPTERS[0];
  const currentEyebrow =
    currentChapter.id === "plain-english"
      ? `${content.plain.courseShortTitle} · Lesson Picture`
      : currentChapter.id === "live-numbers"
        ? `${content.model.courseShortTitle} · Interactive Picture`
        : currentChapter.eyebrow;

  const modelPrompt = hasSliderControl(content.model.step.scene)
    ? "Move a slider to see the numbers respond"
    : "Try the controls to see the numbers respond";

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

  const handleStageKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (
      event.key === "Tab" ||
      event.key === "Shift" ||
      event.key === "Alt" ||
      event.key === "Control" ||
      event.key === "Meta"
    ) {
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
      className="lg-glass mx-auto w-full max-w-[1120px] rounded-[20px] p-2.5 sm:p-3 lg:p-2.5"
    >
      {/* Top Minimal Liquid Glass Segmented Chapter Switcher + Orbital Playback Control */}
      <div className="flex items-center justify-between gap-2.5 pb-2">
        <div
          role="tablist"
          aria-label="Preview chapters"
          className="lg-glass-segment grid min-w-0 flex-1 grid-cols-2 gap-1 rounded-[18px] p-1 sm:flex sm:w-auto sm:flex-none sm:max-w-full sm:items-center sm:gap-0.5 sm:rounded-full"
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
                  "relative shrink-0 cursor-pointer rounded-[14px] border px-2.5 py-1.5 text-center max-[899px]:min-h-11 text-[13px] font-medium leading-tight transition-[background,border-color,box-shadow,color] duration-[180ms] motion-reduce:transition-none sm:rounded-full sm:px-3 sm:py-1 sm:leading-normal min-[900px]:after:content-[''] min-[900px]:after:absolute min-[900px]:after:-inset-y-2 min-[900px]:after:inset-x-0",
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
          className="lg-btn-icon relative h-9 w-9 shrink-0 text-[var(--ink)] after:content-[''] after:absolute after:-inset-2"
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
        onInputCapture={autoScroll.pauseByInteraction}
        onChangeCapture={autoScroll.pauseByInteraction}
        onKeyDownCapture={handleStageKeyDown}
        className="overflow-hidden rounded-[16px]"
      >
        <div
          className="flex transition-transform duration-[650ms] ease-[var(--ease-spring)] motion-reduce:transition-none"
          style={{
            transform: `translate3d(-${autoScroll.activeIndex * 100}%, 0, 0)`,
          }}
        >
          {/* CHAPTER 1: Plain English — real Lesson 1 SceneView picture */}
          <div
            id={`${tabBaseId}-panel-plain-english`}
            role="tabpanel"
            aria-labelledby={`${tabBaseId}-tab-plain-english`}
            aria-hidden={autoScroll.activeIndex !== 0}
            inert={autoScroll.activeIndex !== 0}
            className="w-full shrink-0"
          >
            <div className="flex h-full flex-col justify-center p-1 sm:p-2">
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-center">
                <div className="flex flex-col gap-4 lg:col-span-5">
                  <div
                    data-course-content=""
                    className="lg-glass-tint w-fit rounded-2xl rounded-bl-sm px-4 py-2.5 text-[14.5px] font-medium leading-[1.4] text-[var(--ink)]"
                  >
                    &ldquo;{content.plain.step.title}&rdquo;
                  </div>

                  <div
                    data-course-content=""
                    className="flex flex-col gap-3 text-[15px] leading-[1.6] text-[var(--ink-2)] [&_strong]:font-semibold [&_strong]:text-[var(--ink)]"
                  >
                    {content.plain.step.opening.map((paragraph) => (
                      <p key={paragraph}>
                        <Rich text={paragraph} />
                      </p>
                    ))}
                  </div>

                  <p className="border-t lg-glass-divider pt-3 text-[12.5px] text-[var(--ink-2)]">
                    Live picture from{" "}
                    <span data-course-content="">{content.plain.courseTitle}</span> · Step{" "}
                    {content.plain.step.step} of 3
                  </p>
                </div>

                <div
                  data-course-content=""
                  className={cn("min-w-0 lg:col-span-7", SCENE_FRAME_CLASS)}
                >
                  <SceneView
                    key={`plain-${content.plain.step.step}-${content.plain.step.scene.title}`}
                    scene={content.plain.step.scene}
                    onPositions={autoScroll.pauseByInteraction}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* CHAPTER 2: Live Models — interactive slider/timeline/curve SceneView picture */}
          <div
            id={`${tabBaseId}-panel-live-numbers`}
            role="tabpanel"
            aria-labelledby={`${tabBaseId}-tab-live-numbers`}
            aria-hidden={autoScroll.activeIndex !== 1}
            inert={autoScroll.activeIndex !== 1}
            className="w-full shrink-0"
          >
            <div className="flex h-full flex-col justify-center p-1 sm:p-2">
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-center">
                <div className="flex flex-col gap-4 lg:col-span-4">
                  <p className="text-[12px] font-medium text-[var(--fin-cash-ink)]">
                    {modelPrompt}
                  </p>
                  <h3
                    data-course-content=""
                    className="font-display text-[22px] font-semibold leading-[1.2] tracking-[-0.024em] text-[var(--ink)]"
                  >
                    {content.model.step.title}
                  </h3>
                  <div
                    data-course-content=""
                    className="flex flex-col gap-2.5 text-[14.5px] leading-[1.6] text-[var(--ink-2)] [&_strong]:font-semibold [&_strong]:text-[var(--ink)]"
                  >
                    {content.model.step.opening.map((paragraph) => (
                      <p key={paragraph}>
                        <Rich text={paragraph} />
                      </p>
                    ))}
                  </div>
                  <p className="border-t lg-glass-divider pt-3 text-[12.5px] text-[var(--ink-2)]">
                    Live picture from{" "}
                    <span data-course-content="">
                      {content.model.courseTitle} · {content.model.lessonName}
                    </span>
                  </p>
                </div>

                <div
                  data-course-content=""
                  className={cn("min-w-0 lg:col-span-8", SCENE_FRAME_CLASS)}
                >
                  <SceneView
                    key={`model-${content.model.step.step}-${content.model.step.scene.title}`}
                    scene={content.model.step.scene}
                    onPositions={autoScroll.pauseByInteraction}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* CHAPTER 3: Simpler View — everyday analogy + real lesson "Explain it simpler" */}
          <div
            id={`${tabBaseId}-panel-explain-simpler`}
            role="tabpanel"
            aria-labelledby={`${tabBaseId}-tab-explain-simpler`}
            aria-hidden={autoScroll.activeIndex !== 2}
            inert={autoScroll.activeIndex !== 2}
            className="w-full shrink-0"
          >
            <div className="flex h-full flex-col justify-center p-1 sm:p-2">
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-center">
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

                <div className="flex flex-col gap-3 lg:col-span-7">
                  <div className="lg-glass-tile rounded-[12px] p-4">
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

                  {content.plain.step.simpler ? (
                    <div className="lg-glass-tile rounded-[12px] px-4 py-3">
                      <p className="text-[12px] font-semibold text-[var(--muted)]">
                        In Lesson 1 · &ldquo;Explain it simpler&rdquo;
                      </p>
                      <p
                        data-course-content=""
                        className="mt-1 text-[13.5px] leading-[1.52] text-[var(--ink-2)] [&_strong]:font-semibold [&_strong]:text-[var(--ink)]"
                      >
                        <Rich text={content.plain.step.simpler} />
                      </p>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          {/* CHAPTER 4: Practice Check — real TryStep (SceneView + Prof. Damodaran clip + Question) */}
          <div
            id={`${tabBaseId}-panel-exam-check`}
            role="tabpanel"
            aria-labelledby={`${tabBaseId}-tab-exam-check`}
            aria-hidden={autoScroll.activeIndex !== 3}
            inert={autoScroll.activeIndex !== 3}
            className="w-full shrink-0"
          >
            <div className="flex h-full flex-col justify-center p-1 sm:p-2">
              <div
                data-course-content=""
                className={cn(
                  "pl bg-transparent! grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start",
                  "[&>.home-picture]:m-0! [&>.home-picture]:min-w-0 [&>.home-picture]:lg:col-span-7",
                  "[&>div:not(.home-picture)]:min-w-0 [&>div:not(.home-picture)]:lg:col-span-5",
                  "[&_.pl-q]:mt-4! [&_.pl-q]:pt-4!",
                  "[&_.pl-q_h3]:text-[16.5px]! [&_.pl-q_h3]:leading-[1.36]!",
                  "[&_.pl-choices]:mt-3! [&_.pl-choices]:gap-2!",
                  "[&_.pl-choice]:px-3.5! [&_.pl-choice]:py-2.5! [&_.pl-choice]:text-[14.5px]!",
                  "[&_.pl-reply]:text-[13.5px]!",
                  SCENE_FRAME_CLASS,
                )}
              >
                <TryStep
                  key={`practice-${content.practice.step.step}-${content.practice.step.scene.title}`}
                  scene={content.practice.step.scene}
                  question={content.practice.step.question}
                  clip={content.practice.step.clip}
                >
                  <div className="flex flex-col gap-2">
                    <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-fin-growth-border bg-fin-growth-bg px-2.5 py-1 text-[12px] font-medium text-fin-growth-ink">
                      Prof. Damodaran&apos;s Practice Check
                    </span>
                    <h3 className="font-display text-[20px] font-semibold leading-[1.26] tracking-[-0.022em] text-[var(--ink)]">
                      {content.practice.step.title}
                    </h3>
                  </div>
                </TryStep>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Single Quiet Footer Bar */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t lg-glass-divider pt-2.5 sm:mt-2.5">
        <p className="text-[12.5px] font-medium text-[var(--ink-2)]">
          Chapter {currentChapter.number} of {HERO_CHAPTERS.length} · {currentEyebrow}
        </p>
        <Link
          href={FIRST_LESSON_HREF}
          className="group relative inline-flex max-[899px]:min-h-11 items-center gap-1.5 text-[13.5px] font-semibold text-[var(--ink)] transition-opacity hover:opacity-80 after:content-[''] after:absolute after:-inset-y-3 after:inset-x-0"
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
