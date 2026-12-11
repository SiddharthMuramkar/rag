"use client";

import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Coffee,
  HelpCircle,
} from "lucide-react";
import {
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { cn } from "@/components/workspace/cn";
import {
  COFFEE_SHOP_STEPS,
  COMPOUND_DEFAULTS,
  computeCompoundSeries,
  formatWholeUsd,
  HERO_CHAPTERS,
  HERO_EXAM_CHECK,
  PROFIT_TO_CASH_BRIDGE,
  type HeroExamChoice,
} from "./heroStoryData";
import { useHeroAutoScroll } from "./useHeroAutoScroll";

type SliderStyle = CSSProperties & {
  "--slider-pct"?: string;
  "--slider-accent"?: string;
};

const ORBIT_RADIUS = 15;
const ORBIT_CIRCUMFERENCE = 2 * Math.PI * ORBIT_RADIUS;

const BRIDGE_TONE_FILL = {
  equity: "var(--fin-equity)",
  debt: "var(--fin-debt)",
  risk: "var(--fin-risk)",
} as const;

const COFFEE_TONE_BADGE = {
  equity: "border-fin-equity-border bg-fin-equity-bg text-fin-equity-ink",
  growth: "border-fin-growth-border bg-fin-growth-bg text-fin-growth-ink",
  debt: "border-fin-debt-border bg-fin-debt-bg text-fin-debt-ink",
  cash: "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink",
} as const;

function ProfitToCashChart() {
  const minVal = -40;
  const maxVal = 140;
  const topPad = 26;
  const plotHeight = 136;
  const yOf = (value: number) =>
    topPad + ((maxVal - value) / (maxVal - minVal)) * plotHeight;
  const zeroY = yOf(0);

  return (
    <div className="rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-semibold text-[var(--ink)]">
          From Reported Profit to Cash in the Bank
        </p>
        <span className="font-mono text-[11px] text-[var(--muted)]">Sample year</span>
      </div>

      <svg
        viewBox="0 0 420 204"
        role="img"
        aria-label="Profit to cash bridge showing $120k reported profit minus $55k unpaid invoices and $85k new equipment leaving minus $20k cash change"
        className="mt-3 h-auto w-full"
      >
        <line
          x1="18"
          y1={zeroY}
          x2="402"
          y2={zeroY}
          stroke="var(--line-strong)"
          strokeWidth="1"
        />
        <text
          x="16"
          y={zeroY - 5}
          fontSize="10"
          fill="var(--muted)"
          fontFamily="var(--font-mono)"
        >
          $0
        </text>

        {PROFIT_TO_CASH_BRIDGE.map((bar, index) => {
          const x = 36 + index * 94;
          const width = 62;
          const yTop = yOf(Math.max(bar.start, bar.end));
          const yBot = yOf(Math.min(bar.start, bar.end));
          const height = Math.max(8, yBot - yTop);
          const next = PROFIT_TO_CASH_BRIDGE[index + 1];
          const connectorY = yOf(bar.end);

          return (
            <g key={bar.label}>
              {next && index < PROFIT_TO_CASH_BRIDGE.length - 2 ? (
                <line
                  x1={x + width}
                  y1={connectorY}
                  x2={x + 94}
                  y2={connectorY}
                  stroke="var(--line)"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
              ) : null}
              <rect
                x={x}
                y={yTop}
                width={width}
                height={height}
                rx="6"
                fill={BRIDGE_TONE_FILL[bar.tone]}
                opacity={index === 3 ? 0.95 : 0.88}
              />
              <text
                x={x + width / 2}
                y={yTop - 7}
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="600"
                fill="var(--ink)"
                fontFamily="var(--font-mono)"
              >
                {bar.display}
              </text>
              <text
                x={x + width / 2}
                y="192"
                textAnchor="middle"
                fontSize="10.5"
                fill="var(--ink-2)"
                fontFamily="var(--font-sans)"
              >
                {bar.label}
              </text>
            </g>
          );
        })}
      </svg>

      <p className="mt-2 border-t border-[var(--rule)] pt-2.5 text-[13px] font-medium text-[var(--ink-2)]">
        Profit is an accounting estimate. Cash in the bank is a fact.
      </p>
    </div>
  );
}

function CompoundGrowthChapter({ onInteract }: { onInteract: () => void }) {
  const [ratePct, setRatePct] = useState<number>(COMPOUND_DEFAULTS.ratePct);
  const [years, setYears] = useState<number>(COMPOUND_DEFAULTS.years);
  const gradientId = useId().replace(/:/g, "");

  const summary = useMemo(
    () => computeCompoundSeries(ratePct, years, COMPOUND_DEFAULTS.principal),
    [ratePct, years],
  );

  const width = 420;
  const height = 186;
  const padL = 18;
  const padR = 16;
  const padT = 18;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxVal = Math.max(summary.endValue * 1.08, 35_000);

  const xOf = (year: number) => padL + (year / years) * plotW;
  const yOf = (val: number) => padT + (1 - val / maxVal) * plotH;

  const linePath = summary.points
    .map((pt, idx) => `${idx === 0 ? "M" : "L"}${xOf(pt.year).toFixed(1)},${yOf(pt.value).toFixed(1)}`)
    .join(" ");
  const baselineY = yOf(COMPOUND_DEFAULTS.principal);
  const areaPath = `${linePath} L${xOf(years).toFixed(1)},${(padT + plotH).toFixed(1)} L${padL},${(padT + plotH).toFixed(1)} Z`;

  const ratePctRatio =
    ((ratePct - COMPOUND_DEFAULTS.minRatePct) /
      (COMPOUND_DEFAULTS.maxRatePct - COMPOUND_DEFAULTS.minRatePct)) *
    100;
  const yearsRatio =
    ((years - COMPOUND_DEFAULTS.minYears) /
      (COMPOUND_DEFAULTS.maxYears - COMPOUND_DEFAULTS.minYears)) *
    100;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
      <div className="flex flex-col gap-4 lg:col-span-5">
        <div>
          <p className="text-[12px] font-medium text-[var(--fin-cash-ink)]">
            Move a slider to see the numbers respond
          </p>
          <h3 className="mt-1 font-display text-[22px] font-semibold leading-[1.2] tracking-[-0.024em] text-[var(--ink)]">
            How $10,000 grows over time
          </h3>
        </div>

        <div className="flex flex-col gap-3 rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] p-4">
          <label className="flex flex-col gap-1">
            <span className="flex items-center justify-between text-[13px] font-medium text-[var(--ink)]">
              <span>Annual return</span>
              <span className="font-mono text-[13px] font-semibold tabular-nums text-[var(--fin-cash-ink)]">
                {ratePct}%
              </span>
            </span>
            <input
              type="range"
              min={COMPOUND_DEFAULTS.minRatePct}
              max={COMPOUND_DEFAULTS.maxRatePct}
              step={1}
              value={ratePct}
              aria-label="Annual return"
              onChange={(event) => {
                onInteract();
                setRatePct(Number(event.target.value));
              }}
              className="fin-slider"
              style={
                {
                  "--slider-pct": `${ratePctRatio}%`,
                  "--slider-accent": "var(--fin-cash)",
                } as SliderStyle
              }
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="flex items-center justify-between text-[13px] font-medium text-[var(--ink)]">
              <span>Years invested</span>
              <span className="font-mono text-[13px] font-semibold tabular-nums text-[var(--fin-equity-ink)]">
                {years} yrs
              </span>
            </span>
            <input
              type="range"
              min={COMPOUND_DEFAULTS.minYears}
              max={COMPOUND_DEFAULTS.maxYears}
              step={1}
              value={years}
              aria-label="Years invested"
              onChange={(event) => {
                onInteract();
                setYears(Number(event.target.value));
              }}
              className="fin-slider"
              style={
                {
                  "--slider-pct": `${yearsRatio}%`,
                  "--slider-accent": "var(--fin-equity)",
                } as SliderStyle
              }
            />
          </label>
        </div>

        <p className="text-[14px] leading-[1.55] text-[var(--ink-2)]">
          At <strong className="font-semibold text-[var(--ink)]">{ratePct}%</strong> for{" "}
          <strong className="font-semibold text-[var(--ink)]">{years} years</strong>, $10,000 grows
          to{" "}
          <strong className="font-semibold tabular-nums text-[var(--ink)]">
            {formatWholeUsd(summary.endValue)}
          </strong>{" "}
          — doubling roughly every {Math.round(summary.doublingYears)} years.
        </p>
      </div>

      <div className="rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] p-4 lg:col-span-7">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="text-[11.5px] font-medium text-[var(--muted)]">Ending value</p>
            <p className="font-display text-[28px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-[var(--ink)]">
              {formatWholeUsd(summary.endValue)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-fin-cash-border bg-fin-cash-bg px-2.5 py-1 font-mono text-[11.5px] font-medium tabular-nums text-fin-cash-ink">
              +{formatWholeUsd(summary.growthAdded)} compounded
            </span>
            <span className="rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-1 font-mono text-[11.5px] font-medium tabular-nums text-[var(--ink-2)]">
              {summary.multiple.toFixed(1)}×
            </span>
          </div>
        </div>

        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Compound growth curve from $10,000 to ${formatWholeUsd(summary.endValue)} over ${years} years at ${ratePct}%`}
          className="mt-3 h-auto w-full"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--fin-cash)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--fin-cash)" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          <line
            x1={padL}
            y1={baselineY}
            x2={width - padR}
            y2={baselineY}
            stroke="var(--fin-equity)"
            strokeDasharray="4 4"
            strokeWidth="1.2"
          />
          <text
            x={padL + 4}
            y={baselineY - 6}
            fontSize="10"
            fill="var(--fin-equity-ink)"
            fontFamily="var(--font-mono)"
          >
            $10,000 start
          </text>

          <path d={areaPath} fill={`url(#${gradientId})`} />
          <path
            d={linePath}
            fill="none"
            stroke="var(--fin-cash)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle
            cx={xOf(years)}
            cy={yOf(summary.endValue)}
            r="4.5"
            fill="var(--fin-cash)"
            stroke="var(--paper)"
            strokeWidth="2"
          />

          <text
            x={padL}
            y={height - 6}
            fontSize="10.5"
            fill="var(--muted)"
            fontFamily="var(--font-mono)"
          >
            Year 0
          </text>
          <text
            x={width - padR}
            y={height - 6}
            textAnchor="end"
            fontSize="10.5"
            fill="var(--muted)"
            fontFamily="var(--font-mono)"
          >
            Year {years}
          </text>
        </svg>
      </div>
    </div>
  );
}

function ExamCheckChapter({ onInteract }: { onInteract: () => void }) {
  const [selectedId, setSelectedId] = useState<HeroExamChoice["id"] | null>(null);
  const selectedChoice =
    HERO_EXAM_CHECK.choices.find((choice) => choice.id === selectedId) ?? null;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
      <div className="flex flex-col gap-3.5 lg:col-span-5">
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-fin-growth-border bg-fin-growth-bg px-2.5 py-1 text-[12px] font-medium text-fin-growth-ink">
          Real NYU Stern Check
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
                "flex w-full cursor-pointer items-start gap-3 rounded-[12px] border px-4 py-3 text-left transition-[background-color,border-color] duration-150 motion-reduce:transition-none",
                isSelected
                  ? choice.correct
                    ? "border-fin-cash-border bg-fin-cash-bg"
                    : "border-fin-debt-border bg-fin-debt-bg"
                  : "border-[var(--rule)] bg-[var(--pane)] hover:border-[var(--line)] hover:bg-[var(--fill-soft-hover)]",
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
              : "border-dashed border-[var(--rule)] bg-[var(--pane)] text-[var(--muted)]",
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
 * Zero fake cursors, zero docks, zero engineering jargon, and instant human control.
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
      onFocusCapture={autoScroll.onFocusCapture}
      onBlurCapture={autoScroll.onBlurCapture}
      aria-label="Interactive learning story preview"
      className="lg-glass mx-auto w-full max-w-[1160px] rounded-[20px] p-3 sm:p-4 lg:p-5"
    >
      {/* Top Minimal Liquid Glass Chapter Progress Pill Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 sm:pb-4">
        <div
          role="tablist"
          aria-label="Preview chapters"
          className="lg-glass-pill no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto p-1"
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
                  "relative shrink-0 cursor-pointer overflow-hidden rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-[background-color,color] duration-200 motion-reduce:transition-none",
                  active
                    ? "bg-[var(--paper)] text-[var(--ink)] shadow-xs"
                    : "text-[var(--ink-2)] hover:text-[var(--ink)]",
                )}
              >
                <span>{chapter.shortLabel}</span>
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-3 bottom-0.5 h-[2px] overflow-hidden rounded-full bg-[var(--rule)]"
                  >
                    <span
                      className="block h-full origin-left bg-[var(--ink)] motion-reduce:transition-none"
                      style={{
                        width:
                          autoScroll.prefersReducedMotion &&
                          autoScroll.isPaused &&
                          autoScroll.progress === 0
                            ? "100%"
                            : `${Math.max(4, autoScroll.progress * 100).toFixed(2)}%`,
                      }}
                    />
                  </span>
                ) : null}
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
              ? "Play automatic story preview"
              : "Pause automatic story preview"
          }
          title={autoScroll.isPaused ? "Resume tour" : "Pause tour"}
          className="lg-glass-pill relative inline-flex h-[34px] w-[34px] shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--ink)] transition-[transform,scale] duration-150 hover:scale-[1.04] active:scale-[0.93] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] motion-reduce:transition-none"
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
          <span
            aria-hidden="true"
            className="relative flex h-3 w-3 items-center justify-center"
          >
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
        className="overflow-hidden rounded-[14px]"
      >
        <div
          className="flex transition-transform duration-[650ms] ease-[var(--ease-spring)] motion-reduce:transition-none"
          style={{
            transform: `translate3d(-${autoScroll.activeIndex * 100}%, 0, 0)`,
          }}
        >
          {/* CHAPTER 1: Plain-English Start */}
          <div
            id={`${tabBaseId}-panel-plain-english`}
            role="tabpanel"
            aria-labelledby={`${tabBaseId}-tab-plain-english`}
            inert={autoScroll.activeIndex !== 0}
            className="w-full shrink-0"
          >
            <div className="flex h-full flex-col justify-center rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5 sm:p-7">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
                <div className="flex flex-col gap-4 lg:col-span-6">
                  <div className="w-fit rounded-2xl rounded-bl-sm bg-[var(--fill)] px-4 py-2.5 text-[14.5px] font-medium leading-[1.4] text-[var(--on-fill)]">
                    &ldquo;Why can a profitable business still run out of cash?&rdquo;
                  </div>

                  <div className="flex flex-col gap-3 text-[15px] leading-[1.6] text-[var(--ink-2)]">
                    <p>
                      Profit on an income statement includes sales customers haven&apos;t paid for
                      yet — and leaves out cash you already spent on new equipment or inventory.
                    </p>
                    <p>
                      That&apos;s why a fast-growing business can show a healthy{" "}
                      <strong className="font-semibold text-[var(--ink)]">$120,000 profit</strong>{" "}
                      on paper while its bank account actually shrinks.
                    </p>
                  </div>

                  <p className="border-t border-[var(--rule)] pt-3 text-[12.5px] text-[var(--muted)]">
                    Grounded in Prof. Aswath Damodaran · Accounting, Lesson 1
                  </p>
                </div>

                <div className="lg:col-span-6">
                  <ProfitToCashChart />
                </div>
              </div>
            </div>
          </div>

          {/* CHAPTER 2: See Numbers Live */}
          <div
            id={`${tabBaseId}-panel-live-numbers`}
            role="tabpanel"
            aria-labelledby={`${tabBaseId}-tab-live-numbers`}
            inert={autoScroll.activeIndex !== 1}
            className="w-full shrink-0"
          >
            <div className="flex h-full flex-col justify-center rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5 sm:p-7">
              <CompoundGrowthChapter onInteract={autoScroll.pauseByInteraction} />
            </div>
          </div>

          {/* CHAPTER 3: Tap "Explain Simpler" */}
          <div
            id={`${tabBaseId}-panel-explain-simpler`}
            role="tabpanel"
            aria-labelledby={`${tabBaseId}-tab-explain-simpler`}
            inert={autoScroll.activeIndex !== 2}
            className="w-full shrink-0"
          >
            <div className="flex h-full flex-col justify-center rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5 sm:p-7">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
                <div className="flex flex-col gap-4 lg:col-span-5">
                  <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-fin-debt-border bg-fin-debt-bg px-3 py-1 text-[12.5px] font-medium text-fin-debt-ink">
                    <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Tapped &ldquo;I don&apos;t understand&rdquo;</span>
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

                <div className="rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] p-4 lg:col-span-7">
                  <div className="mb-3 flex items-center gap-2 text-[13px] font-semibold text-[var(--ink)]">
                    <Coffee className="h-4 w-4 text-fin-debt-ink" aria-hidden="true" />
                    <span>Simpler view · Return on your business</span>
                  </div>
                  <ol className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {COFFEE_SHOP_STEPS.map((item) => (
                      <li
                        key={item.step}
                        className="flex flex-col justify-between gap-2 rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] p-3.5"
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

          {/* CHAPTER 4: Real Exam Check */}
          <div
            id={`${tabBaseId}-panel-exam-check`}
            role="tabpanel"
            aria-labelledby={`${tabBaseId}-tab-exam-check`}
            inert={autoScroll.activeIndex !== 3}
            className="w-full shrink-0"
          >
            <div className="flex h-full flex-col justify-center rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5 sm:p-7">
              <ExamCheckChapter onInteract={autoScroll.pauseByInteraction} />
            </div>
          </div>
        </div>
      </div>

      {/* Single Quiet Footer Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 sm:pt-3.5">
        <p className="text-[12.5px] font-medium text-[var(--ink-2)]">
          Chapter {currentChapter.number} of {HERO_CHAPTERS.length} · {currentChapter.eyebrow}
        </p>
        <Link
          href="/learn/accounting"
          className="group inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--ink)] transition-opacity hover:opacity-80"
        >
          <span>Try Lesson 1 free</span>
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
