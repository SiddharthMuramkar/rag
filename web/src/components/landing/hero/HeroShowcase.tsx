"use client";

// Landing showcase: four short chapters that advance on their own (about 6 seconds
// each). Only the inner track moves, with a CSS transform; the window never scrolls.

import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { Pause, Play } from "lucide-react";
import { CHAPTER_COPY, SHOWCASE } from "@/copy/landing";
import { cn } from "@/lib/cn";
import { PlainEnglishPanel, SeeItMovePanel, ShortCheckPanel, SimplerPanel } from "./ChapterPanels";
import { useHeroAutoScroll } from "./useHeroAutoScroll";

const PANELS: ReadonlyArray<(props: { caption: string }) => ReactNode> = [
  PlainEnglishPanel,
  SeeItMovePanel,
  SimplerPanel,
  ShortCheckPanel,
];

export interface HeroShowcaseProps {
  /** Milliseconds per chapter; tests may shorten it. */
  intervalMs?: number;
}

export function HeroShowcase({ intervalMs }: HeroShowcaseProps) {
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const chapterCount = CHAPTER_COPY.length;
  const {
    frameRef,
    activeIndex,
    isPaused,
    isAutoPlaying,
    selectChapter,
    togglePlayback,
    stageHandlers,
    focusHandlers,
  } = useHeroAutoScroll({ chapterCount, intervalMs });

  const tabId = (index: number) => `${baseId}-tab-${index}`;
  const panelId = (index: number) => `${baseId}-panel-${index}`;

  const focusChapter = (index: number) => {
    const next = (index + chapterCount) % chapterCount;
    selectChapter(next);
    tabRefs.current[next]?.focus();
  };

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const moves: Record<string, number> = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: chapterCount - 1,
    };
    const target = moves[event.key];
    if (target === undefined) return;
    event.preventDefault();
    focusChapter(target);
  };

  return (
    <div
      ref={frameRef}
      data-testid="hero-showcase"
      role="region"
      aria-roledescription="carousel"
      aria-label={SHOWCASE.label}
      className="lg-glass mx-auto w-full max-w-[880px] rounded-[24px] p-3 sm:p-4"
      {...focusHandlers}
    >
      <h2 className="sr-only">{SHOWCASE.label}</h2>
      <div className="flex items-start gap-2">
        <div
          role="tablist"
          aria-label={SHOWCASE.chaptersLabel}
          className="flex min-w-0 flex-1 flex-wrap gap-1"
        >
          {CHAPTER_COPY.map((chapter, index) => {
            const selected = index === activeIndex;
            return (
              <button
                key={chapter.label}
                ref={(node) => {
                  tabRefs.current[index] = node;
                }}
                id={tabId(index)}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={panelId(index)}
                tabIndex={selected ? 0 : -1}
                onClick={() => selectChapter(index)}
                onKeyDown={(event) => onTabKeyDown(event, index)}
                className={cn(
                  "shrink-0 rounded-full px-3.5 py-2 text-[14px] font-medium transition-colors motion-reduce:transition-none",
                  selected
                    ? "lg-glass-segment-active text-[var(--ink)]"
                    : "text-[var(--ink-2)] hover:text-[var(--ink)]",
                )}
              >
                {chapter.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          data-playback-control="true"
          aria-label={SHOWCASE.pauseLabel}
          aria-pressed={isPaused}
          onClick={togglePlayback}
          className="lg-btn-glass inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--ink)]"
        >
          {isPaused ? (
            <Play className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          ) : (
            <Pause className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          )}
        </button>
      </div>

      <div
        data-testid="hero-showcase-stage"
        className="mt-3 overflow-hidden rounded-[18px]"
        {...stageHandlers}
      >
        <div
          aria-live={isAutoPlaying ? "off" : "polite"}
          className="flex items-stretch transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          style={{ transform: `translate3d(-${activeIndex * 100}%, 0, 0)` }}
        >
          {PANELS.map((Panel, index) => {
            const active = index === activeIndex;
            return (
              <div
                key={CHAPTER_COPY[index].label}
                id={panelId(index)}
                role="tabpanel"
                aria-labelledby={tabId(index)}
                aria-hidden={!active}
                inert={!active}
                data-chapter-index={index}
                data-active={active ? "true" : "false"}
                className="flex w-full shrink-0 grow-0 basis-full flex-col px-1 py-1"
              >
                <Panel caption={CHAPTER_COPY[index].caption} />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
