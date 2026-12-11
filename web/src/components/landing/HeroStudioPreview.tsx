"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  Calculator,
  Check,
  GitBranch,
  GraduationCap,
  GripVertical,
  Lightbulb,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import {
  type CSSProperties,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { DiversifiedBarsIcon } from "@/components/brand/BrandMark";
import { cn } from "@/components/workspace/cn";
import { AutopilotCursor } from "./hero/AutopilotCursor";
import {
  ADAPTIVE_ANALOGY_PROSE,
  ADAPTIVE_DENSE_FORMULA,
  buildWaccDeltaReaction,
  COFFEE_CONCEPT_NODES,
  computeHeroWacc,
  HERO_FOLLOW_UP_CHIPS,
  HERO_QUIZ_OPTIONS,
  HERO_QUIZ_QUESTION,
  HERO_QUIZ_RATIONALE,
  HERO_SCENARIOS,
  type HeroTabId,
  LIFE_CYCLE_STAGES,
  LIFECYCLE_ARC_FULL_PATH,
  LIFECYCLE_ARC_SEGMENTS,
  PIPELINE_PHASES,
  WACC_DEFAULTS,
} from "./hero/heroScenarios";
import {
  DEFAULT_SPLIT_PERCENT,
  MAX_SPLIT_PERCENT,
  MIN_SPLIT_PERCENT,
  useHeroAutopilot,
} from "./hero/useHeroAutopilot";

const DOCK_ICONS: Record<HeroTabId, typeof Calculator> = {
  wacc: Calculator,
  adaptive: Lightbulb,
  lifecycle: GitBranch,
  quiz: GraduationCap,
};

const MASTERY_RING_RADIUS = 22;
const MASTERY_RING_CIRCUMFERENCE = 2 * Math.PI * MASTERY_RING_RADIUS;

const CONCEPT_MAP_POSITIONS = [
  { x: 10, y: 24, width: 118, height: 52 },
  { x: 152, y: 24, width: 118, height: 52 },
  { x: 294, y: 24, width: 118, height: 52 },
  { x: 436, y: 24, width: 118, height: 52 },
] as const;

const PASSIVE_KEYS = new Set(["Tab", "Shift", "Meta", "Control", "Alt", "Escape"]);

function MasteryScoreRing({ gradientId }: { gradientId: string }) {
  const [filled, setFilled] = useState(() => {
    if (typeof window === "undefined") return true;
    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    return reduced || typeof window.requestAnimationFrame !== "function";
  });

  useEffect(() => {
    if (filled) return;
    const rafId = window.requestAnimationFrame(() => setFilled(true));
    return () => window.cancelAnimationFrame(rafId);
  }, [filled]);

  return (
    <div className="relative h-14 w-14 shrink-0" aria-hidden="true">
      <svg viewBox="0 0 56 56" className="h-14 w-14 -rotate-90">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#3dd68c" />
            <stop offset="100%" stopColor="#8ab0ff" />
          </linearGradient>
        </defs>
        <circle
          cx="28"
          cy="28"
          r={MASTERY_RING_RADIUS}
          fill="none"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth="4.5"
        />
        <circle
          cx="28"
          cy="28"
          r={MASTERY_RING_RADIUS}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeDasharray={MASTERY_RING_CIRCUMFERENCE}
          strokeDashoffset={filled ? 0 : MASTERY_RING_CIRCUMFERENCE}
          className="transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-mono text-[11px] font-semibold text-[#3dd68c]">
        100%
      </span>
    </div>
  );
}

/**
 * Living, breathing autopilot Hero Studio preview of Diversified v2's 2-pane Lesson Studio.
 * Plays an interactive virtual tour (WACC slider drag, Adaptive Confusion-Breaker Concept Map,
 * 6-stage Corporate Life Cycle, and Mastery Quiz) while handing 100% instant control to the
 * visitor on the first pointer press, keypress, slider change, or click.
 */
export function HeroStudioPreview() {
  const sectionRef = useRef<HTMLElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const tutorScrollRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const dockItemRefs = useRef<Array<HTMLElement | null>>([]);
  const firstQuizOptionRef = useRef<HTMLButtonElement>(null);

  const [dragging, setDragging] = useState(false);
  const draggingRef = useRef(false);
  const [dockFocusIndex, setDockFocusIndex] = useState(0);

  const uid = useId().replace(/:/g, "");
  const lifecycleGradId = `hero-lifecycle-grad-${uid}`;
  const conceptArrowId = `hero-concept-arrow-${uid}`;
  const masteryGradId = `hero-mastery-grad-${uid}`;

  const handleAutoScroll = useCallback(() => {
    const el = tutorScrollRef.current;
    if (!el || typeof el.scrollTo !== "function") return;
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: reduced ? "auto" : "smooth",
    });
  }, []);

  const studio = useHeroAutopilot({
    sectionRef,
    windowRef,
    onAutoScroll: handleAutoScroll,
  });

  const scenario = useMemo(
    () => HERO_SCENARIOS.find((item) => item.id === studio.activeTab) ?? HERO_SCENARIOS[0],
    [studio.activeTab],
  );

  const waccInputs = useMemo(
    () => ({
      ke: studio.ke,
      kd: studio.kd,
      debtWeight: studio.debtWeight,
      taxRate: studio.taxRate,
      fcff: WACC_DEFAULTS.fcff,
      g: WACC_DEFAULTS.g,
    }),
    [studio.ke, studio.kd, studio.debtWeight, studio.taxRate],
  );

  const wacc = useMemo(() => computeHeroWacc(waccInputs), [waccInputs]);

  const waccDeltaReaction = useMemo(
    () => buildWaccDeltaReaction(waccInputs, wacc, studio.lastChangedField),
    [waccInputs, wacc, studio.lastChangedField],
  );

  const stageIndex = Math.max(
    0,
    LIFE_CYCLE_STAGES.findIndex((item) => item.id === studio.stageId),
  );
  const activeStage = LIFE_CYCLE_STAGES[stageIndex] ?? LIFE_CYCLE_STAGES[0];

  const selectedConceptNode = useMemo(
    () =>
      COFFEE_CONCEPT_NODES.find((node) => node.id === studio.selectedConceptNodeId) ?? null,
    [studio.selectedConceptNodeId],
  );

  const selectedQuizMeta = useMemo(
    () => HERO_QUIZ_OPTIONS.find((opt) => opt.id === studio.selectedQuizOption) ?? null,
    [studio.selectedQuizOption],
  );

  const isQuizCorrect = selectedQuizMeta?.correct === true;

  function isAutopilotControlTarget(target: EventTarget | null): boolean {
    return (
      target instanceof Element && target.closest('[data-autopilot-control="true"]') !== null
    );
  }

  function updateSplitFromPointer(clientX: number) {
    const el = splitContainerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const raw = ((clientX - rect.left) / rect.width) * 100;
    studio.updateSplitPercent(raw);
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % HERO_SCENARIOS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + HERO_SCENARIOS.length) % HERO_SCENARIOS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = HERO_SCENARIOS.length - 1;
    }
    if (nextIndex !== null) {
      event.preventDefault();
      studio.selectTab(HERO_SCENARIOS[nextIndex].id);
      tabRefs.current[nextIndex]?.focus();
    }
  }

  function handleDockKeyDown(event: KeyboardEvent<HTMLElement>, index: number) {
    const total = HERO_SCENARIOS.length + 1;
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % total;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + total) % total;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = total - 1;
    }
    if (nextIndex !== null) {
      event.preventDefault();
      setDockFocusIndex(nextIndex);
      dockItemRefs.current[nextIndex]?.focus();
    }
  }

  const statusMeta = (() => {
    switch (studio.mode) {
      case "playing":
        return {
          label: "Live demo",
          buttonText: "Pause tour",
          buttonAriaLabel: "Pause live tour",
          pillClass: "border-[#3dd68c]/35 bg-[#3dd68c]/10 text-[#3dd68c]",
          showPulse: true,
          isPlaying: true,
        };
      case "user":
        return {
          label: "Your control",
          buttonText: "Resume tour",
          buttonAriaLabel: "Resume live tour",
          pillClass: "border-[#8ab0ff]/35 bg-[#8ab0ff]/12 text-[#8ab0ff]",
          showPulse: false,
          isPlaying: false,
        };
      case "paused":
        return {
          label: "Paused",
          buttonText: "Resume tour",
          buttonAriaLabel: "Resume live tour",
          pillClass: "border-white/[0.14] bg-white/[0.05] text-[#b6c0cc]",
          showPulse: false,
          isPlaying: false,
        };
      case "reduced":
        return {
          label: "Interactive",
          buttonText: "Play live tour",
          buttonAriaLabel: "Play live tour",
          pillClass: "border-white/[0.14] bg-white/[0.05] text-[#b6c0cc]",
          showPulse: false,
          isPlaying: false,
        };
    }
  })();

  const activeWidgetLabel = (() => {
    switch (studio.activeTab) {
      case "wacc":
        return "ValuationCalculator · wacc";
      case "adaptive":
        return studio.adaptiveMode === "adapted"
          ? "ConceptBreakdownMap · adapted"
          : "FormulaBreakdownCard · ROIC";
      case "lifecycle":
        return "CorporateLifeCycleMap · 6 stages";
      case "quiz":
        return "ConceptQuizCard · CF-201";
    }
  })();

  return (
    <section
      ref={sectionRef}
      aria-label="Interactive Diversified Studio preview"
      className="relative mx-auto w-full max-w-[1160px]"
    >
      <h2 id={`${uid}-heading`} className="sr-only">
        Interactive Diversified Studio preview
      </h2>

      {/* Main Rex Obsidian Glass Product Window */}
      <div
        ref={windowRef}
        className="rex-glass-window"
        onPointerDownCapture={(event) => {
          if (studio.mode === "playing" && !isAutopilotControlTarget(event.target)) {
            studio.takeUserControl();
          }
        }}
        onKeyDownCapture={(event) => {
          if (
            studio.mode === "playing" &&
            !PASSIVE_KEYS.has(event.key) &&
            !isAutopilotControlTarget(event.target)
          ) {
            studio.takeUserControl();
          }
        }}
      >
        {/* Virtual Autopilot Cursor Overlay (unmounted outside "playing" mode) */}
        <AutopilotCursor mode={studio.mode} cursor={studio.cursor} />

        {/* Window Titlebar Chrome */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#121720]/95 px-4 py-2.5 sm:px-5">
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            {/* Authentic Rex radial-glow macOS traffic lights */}
            <div className="hidden items-center gap-2 sm:flex" aria-hidden="true">
              <span className="rex-traffic-dot rex-traffic-dot--close" />
              <span className="rex-traffic-dot rex-traffic-dot--min" />
              <span className="rex-traffic-dot rex-traffic-dot--zoom" />
            </div>

            <span aria-hidden="true" className="hidden h-4 w-px bg-white/[0.1] sm:block" />

            {/* Live Status Pill */}
            <span
              data-testid="autopilot-status-pill"
              className={cn(
                "inline-flex items-center gap-2 rounded-full border px-2.5 py-1 font-mono text-[11px] font-medium tracking-[0.02em]",
                statusMeta.pillClass,
              )}
            >
              {statusMeta.showPulse ? (
                <span className="rex-live-dot" aria-hidden="true" />
              ) : (
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    studio.mode === "user" ? "bg-[#8ab0ff]" : "bg-[#9aa5b3]",
                  )}
                />
              )}
              <span>{statusMeta.label}</span>
            </span>

            {/* Play / Pause / Resume Tour Toggle */}
            <button
              type="button"
              data-autopilot-control="true"
              aria-label={statusMeta.buttonAriaLabel}
              onClick={studio.toggleTour}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.05] px-3 font-mono text-[11px] font-medium text-[#e6edf3] transition-colors duration-[140ms] hover:border-white/[0.28] hover:bg-white/[0.11] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff]"
            >
              {statusMeta.isPlaying ? (
                <Pause className="h-3 w-3 text-[#a6b0bc]" aria-hidden="true" />
              ) : (
                <Play className="h-3 w-3 text-[#8ab0ff]" aria-hidden="true" />
              )}
              <span>{statusMeta.buttonText}</span>
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden items-center rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 font-mono text-[11.5px] tabular-nums text-[#a6b0bc] lg:inline-flex">
              Split {studio.splitPercent}% · {100 - studio.splitPercent}%
            </span>
            <Link
              href="/learn"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.07] px-3.5 text-[12.5px] font-medium text-[#e6edf3] transition-colors duration-[140ms] hover:border-white/[0.26] hover:bg-white/[0.13] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff] sm:h-8"
            >
              <span>Open in Studio</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#8ab0ff]" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* 4-Scenario Lesson Tab Bar */}
        <div className="border-b border-white/[0.07] bg-[#0e131b]/95 px-4 py-2 sm:px-5">
          <div
            role="tablist"
            aria-label="Preview lessons"
            className="flex flex-wrap items-center gap-1.5"
          >
            {HERO_SCENARIOS.map((item, idx) => {
              const selected = item.id === studio.activeTab;
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  id={`${uid}-tab-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`${uid}-panel-${item.id}`}
                  tabIndex={selected ? 0 : -1}
                  data-autopilot-target={`tab-${item.id}`}
                  onClick={() => studio.selectTab(item.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={cn(
                    "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-colors duration-[140ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff] sm:h-8",
                    selected
                      ? "border-white/[0.18] bg-white/[0.12] text-[#e6edf3] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
                      : "border-transparent bg-white/[0.03] text-[#a6b0bc] hover:border-white/[0.08] hover:bg-white/[0.06] hover:text-[#e6edf3]",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full transition-opacity duration-[140ms]"
                    style={{
                      backgroundColor: item.accent,
                      opacity: selected ? 1 : 0.45,
                    }}
                  />
                  <span
                    className="font-mono text-[11px] tracking-[0.02em]"
                    style={{ color: selected ? item.accentText : undefined }}
                  >
                    {item.courseCode}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Keep inactive aria-controls panel IDs mounted as hidden tabpanel landmarks */}
        {HERO_SCENARIOS.filter((item) => item.id !== scenario.id).map((item) => (
          <div
            key={item.id}
            id={`${uid}-panel-${item.id}`}
            role="tabpanel"
            aria-labelledby={`${uid}-tab-${item.id}`}
            hidden
            className="hidden"
          />
        ))}

        {/* Framed 2-Pane Split Preview */}
        <div
          ref={splitContainerRef}
          id={`${uid}-panel-${scenario.id}`}
          role="tabpanel"
          aria-labelledby={`${uid}-tab-${scenario.id}`}
          className="flex flex-col gap-2.5 bg-[#0a0e14]/70 p-2.5 lg:flex-row lg:gap-0 lg:p-3"
        >
          {/* LEFT PANE: Grounded RAG Tutor */}
          <div
            style={{ flexBasis: `${studio.splitPercent}%` }}
            className={cn(
              "flex min-w-0 flex-col rounded-[11px] border border-white/[0.08] bg-[#10151d]/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] motion-reduce:transition-none lg:min-h-[528px] lg:shrink-0 lg:grow-0",
              !dragging &&
                "transition-[flex-basis] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <span
                  className="h-2 w-2 rounded-full bg-[#8ab0ff] shadow-[0_0_8px_rgba(138,176,255,0.65)]"
                  aria-hidden="true"
                />
                <span className="font-mono text-[11.5px] font-medium uppercase tracking-[0.06em] text-[#e6edf3]">
                  RAG Tutor
                </span>
                <span className="hidden rounded-full border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[10.5px] text-[#a6b0bc] sm:inline-flex">
                  {scenario.courseCode} · {scenario.unitTitle}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {studio.isStreaming ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#8ab0ff]/35 bg-[#8ab0ff]/10 px-2 py-0.5 font-mono text-[10px] font-medium text-[#8ab0ff]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#8ab0ff]" aria-hidden="true" />
                    Streaming
                  </span>
                ) : null}
                <span className="font-mono text-[11px] text-[#a6b0bc]">{scenario.chunkCount}</span>
              </div>
            </div>

            {/* Scrollable Tutor Transcript */}
            <div
              ref={tutorScrollRef}
              onWheel={() => {
                if (studio.mode === "playing") {
                  studio.takeUserControl();
                }
              }}
              className="studio-scroll flex flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-5 lg:max-h-[410px]"
            >
              {/* User question */}
              <div className="rounded-[9px] border border-white/[0.08] bg-[#161b22]/90 px-3.5 py-3">
                <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#a6b0bc]">
                  Question
                </p>
                <p className="mt-1 font-display text-[16.5px] font-semibold leading-snug tracking-[-0.015em] text-[#e6edf3]">
                  {scenario.question}
                </p>
              </div>

              {/* Completed pipeline phase chips */}
              <div className="flex flex-wrap items-center gap-1.5" aria-hidden="true">
                {PIPELINE_PHASES.map((phase) => (
                  <span
                    key={phase}
                    className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 font-mono text-[10.5px] text-[#a6b0bc]"
                  >
                    <Check className="h-2.5 w-2.5 text-[#3dd68c]" strokeWidth={2.5} />
                    {phase}
                  </span>
                ))}
              </div>

              {/* Grounded Tutor Answer (swaps cleanly to Plain-English Analogy in adapted mode) */}
              {studio.activeTab === "adaptive" && studio.adaptiveMode === "adapted" ? (
                <div className="space-y-2.5 text-[14px] leading-[1.58] text-[#a6b0bc]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#3dd68c]/45 bg-[#3dd68c]/12 px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-[#3dd68c]">
                      <Lightbulb className="h-3 w-3" aria-hidden="true" />
                      {ADAPTIVE_ANALOGY_PROSE.badge}
                    </span>
                    <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-[#a6b0bc]">
                      {ADAPTIVE_ANALOGY_PROSE.capabilityTag}
                    </span>
                  </div>
                  <p className="font-medium text-[#e6edf3]">{ADAPTIVE_ANALOGY_PROSE.lead}</p>
                  <ul className="space-y-1.5 pl-4">
                    {ADAPTIVE_ANALOGY_PROSE.bullets.map((bullet) => (
                      <li
                        key={bullet}
                        className="list-disc text-[13.5px] leading-[1.52] text-[#b6c0cc] marker:text-[#3dd68c]"
                      >
                        {bullet}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="space-y-2.5 text-[14px] leading-[1.58] text-[#a6b0bc]">
                  <p className="font-medium text-[#e6edf3]">{scenario.answerLead}</p>
                  <ul className="space-y-1.5 pl-4">
                    {scenario.answerBullets.map((bullet) => (
                      <li
                        key={bullet}
                        className="list-disc text-[13.5px] leading-[1.52] text-[#a6b0bc] marker:text-[#8ab0ff]/80"
                      >
                        {bullet}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Scenario-Specific Live Action / Delta Callout */}
              {studio.activeTab === "wacc" && waccDeltaReaction ? (
                <div
                  role="status"
                  aria-live="polite"
                  data-testid="wacc-live-delta"
                  className="rounded-[9px] border border-[#8ab0ff]/35 bg-[#8ab0ff]/10 px-3.5 py-2.5 text-[13px] leading-relaxed text-[#e6edf3]"
                >
                  <p className="font-mono text-[10px] font-medium uppercase tracking-[0.07em] text-[#8ab0ff]">
                    Live sensitivity update
                  </p>
                  <p className="mt-1">{waccDeltaReaction}</p>
                </div>
              ) : null}

              {studio.activeTab === "adaptive" && studio.adaptiveMode === "dense" ? (
                <div className="pt-0.5">
                  <button
                    type="button"
                    data-autopilot-target="confusion-btn"
                    onClick={() => studio.updateAdaptiveMode("adapted")}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-[9px] border border-[#3dd68c]/55 bg-[#3dd68c]/14 px-3.5 py-2.5 text-[13px] font-semibold text-[#e6edf3] shadow-[0_0_24px_-8px_rgba(61,214,140,0.65)] transition-colors duration-[140ms] hover:border-[#3dd68c]/85 hover:bg-[#3dd68c]/22 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3dd68c]"
                  >
                    <Lightbulb className="h-4 w-4 shrink-0 text-[#3dd68c]" aria-hidden="true" />
                    <span>I don&apos;t understand — show simpler visual</span>
                  </button>
                </div>
              ) : null}

              {studio.activeTab === "adaptive" &&
              studio.adaptiveMode === "adapted" &&
              selectedConceptNode ? (
                <div className="rounded-[9px] border border-white/[0.12] bg-[#161b22]/90 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-[#d6dee7]">
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#3dd68c]">
                    Inspecting {selectedConceptNode.label}
                  </span>
                  <p className="mt-1">{selectedConceptNode.accountingBridge}</p>
                </div>
              ) : null}

              {studio.activeTab === "lifecycle" ? (
                <div className="rounded-[9px] border border-[#b080f6]/35 bg-[#b080f6]/10 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-[#e6edf3]">
                  <p className="font-mono text-[10px] font-medium uppercase tracking-[0.07em] text-[#c49dff]">
                    Stage insight · 0{stageIndex + 1} / 06
                  </p>
                  <p className="mt-1">{activeStage.tutorNote}</p>
                </div>
              ) : null}

              {studio.activeTab === "quiz" && selectedQuizMeta ? (
                <div
                  className={cn(
                    "rounded-[9px] border px-3.5 py-2.5 text-[12.5px] leading-relaxed text-[#e6edf3]",
                    isQuizCorrect
                      ? "border-[#3dd68c]/40 bg-[#3dd68c]/10"
                      : "border-[#ff858a]/40 bg-[#ff858a]/10",
                  )}
                >
                  <p
                    className={cn(
                      "font-mono text-[10px] font-medium uppercase tracking-[0.07em]",
                      isQuizCorrect ? "text-[#3dd68c]" : "text-[#ff858a]",
                    )}
                  >
                    {isQuizCorrect ? "Mastery Recorded · >= 75%" : "Targeted Remediation"}
                  </p>
                  <p className="mt-1">
                    {isQuizCorrect
                      ? "Score 100% — next lesson unlocked and synced via WorkOS + Neon."
                      : selectedQuizMeta.remediation}
                  </p>
                </div>
              ) : null}

              {/* Live Streamed Tutor Follow-up Note */}
              {studio.streamedNote ? (
                <div
                  data-testid="hero-streamed-note"
                  className="rounded-[9px] border border-white/[0.12] bg-[#161b22]/95 px-3.5 py-2.5 text-[13px] leading-relaxed text-[#d6dee7]"
                >
                  <span className="mr-1.5 inline-flex align-middle text-[#8ab0ff]" aria-hidden="true">
                    <Sparkles className="h-3.5 w-3.5" />
                  </span>
                  <span>{studio.streamedNote}</span>
                  {studio.isStreaming ? (
                    <span
                      className="animate-caret ml-1 inline-block h-3.5 w-[2px] align-middle bg-[#8ab0ff]"
                      aria-hidden="true"
                    />
                  ) : null}
                </div>
              ) : null}

              {/* Dedicated Grounded Source Citation Chip (zero inline brackets in prose) */}
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#8ab0ff]/35 bg-[#8ab0ff]/10 px-3 py-1 font-mono text-[11px] font-medium text-[#8ab0ff] shadow-[0_0_16px_-6px_rgba(138,176,255,0.5)]">
                  <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{scenario.citation}</span>
                </span>
              </div>
            </div>

            {/* Bottom Interactive Follow-up Chips + Live Input Prompt */}
            <div className="border-t border-white/[0.08] bg-[#0e131b]/75 p-3.5 sm:px-5 sm:py-3.5">
              <div
                className="mb-2.5 flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label="Interactive follow-up prompts"
              >
                {HERO_FOLLOW_UP_CHIPS.map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => studio.triggerFollowUpChip(chip.id)}
                    className="inline-flex items-center rounded-full border border-white/[0.12] bg-white/[0.04] px-2.5 py-1 text-[11.5px] font-medium text-[#c9d3df] transition-colors duration-[140ms] hover:border-[#8ab0ff]/55 hover:bg-[#8ab0ff]/12 hover:text-[#e6edf3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff]"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              <Link
                href={`/learn/${scenario.courseSlug}?prompt=${encodeURIComponent(scenario.starterPrompt)}`}
                className="group flex items-center justify-between rounded-[9px] border border-white/[0.1] bg-[#161b22]/90 px-3.5 py-2 text-[13px] text-[#a6b0bc] transition-colors duration-[140ms] hover:border-[#8ab0ff]/50 hover:bg-[#1a212c] hover:text-[#e6edf3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff]"
              >
                <span className="flex items-center gap-1 truncate">
                  <span className="truncate">Ask a follow-up in {scenario.courseCode}</span>
                  <span
                    className="animate-caret inline-block h-3.5 w-[1.5px] shrink-0 bg-[#8ab0ff]"
                    aria-hidden="true"
                  />
                </span>
                <span className="ml-2 shrink-0 rounded-full bg-[#e6edf3] px-3 py-1 text-[11.5px] font-semibold text-[#0d1117] transition-colors duration-[140ms] group-hover:bg-white">
                  Try live
                </span>
              </Link>
            </div>
          </div>

          {/* INTERACTIVE SPLIT HANDLE (Desktop 12px gutter) */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize preview panes"
            aria-valuenow={studio.splitPercent}
            aria-valuemin={MIN_SPLIT_PERCENT}
            aria-valuemax={MAX_SPLIT_PERCENT}
            tabIndex={0}
            data-autopilot-target="split-divider"
            onDoubleClick={() => {
              draggingRef.current = false;
              setDragging(false);
              studio.updateSplitPercent(DEFAULT_SPLIT_PERCENT);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft") {
                event.preventDefault();
                studio.updateSplitPercent((r) => Math.max(MIN_SPLIT_PERCENT, r - 4));
              } else if (event.key === "ArrowRight") {
                event.preventDefault();
                studio.updateSplitPercent((r) => Math.min(MAX_SPLIT_PERCENT, r + 4));
              } else if (event.key === "Home") {
                event.preventDefault();
                studio.updateSplitPercent(MIN_SPLIT_PERCENT);
              } else if (event.key === "End") {
                event.preventDefault();
                studio.updateSplitPercent(MAX_SPLIT_PERCENT);
              } else if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                studio.updateSplitPercent(DEFAULT_SPLIT_PERCENT);
              }
            }}
            onPointerDown={(event) => {
              if (event.detail > 1) return;
              event.currentTarget.setPointerCapture?.(event.pointerId);
              draggingRef.current = true;
              setDragging(true);
            }}
            onPointerMove={(event) => {
              if (!draggingRef.current) return;
              updateSplitFromPointer(event.clientX);
            }}
            onPointerUp={(event) => {
              if (!draggingRef.current) return;
              draggingRef.current = false;
              event.currentTarget.releasePointerCapture?.(event.pointerId);
              setDragging(false);
            }}
            onPointerCancel={() => {
              draggingRef.current = false;
              setDragging(false);
            }}
            className="group relative hidden w-3 shrink-0 cursor-col-resize select-none items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff] lg:flex"
            title="Drag to resize panes · Double-click to reset"
          >
            {dragging || studio.dividerPulsing ? (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-3 z-20 whitespace-nowrap rounded-full border border-[#8ab0ff]/45 bg-[#0d1117]/95 px-2.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[#e6edf3] shadow-[0_8px_20px_rgba(0,0,0,0.65)]"
              >
                {studio.splitPercent}% · {100 - studio.splitPercent}%
              </span>
            ) : null}
            <span
              className={cn(
                "w-1 rounded-full transition-all duration-[140ms]",
                studio.dividerPulsing && "rex-divider-pulse",
                dragging || studio.dividerPulsing
                  ? "h-20 bg-[#8ab0ff] shadow-[0_0_12px_rgba(138,176,255,0.85)]"
                  : "h-14 bg-white/40 group-hover:bg-white/70 group-focus-visible:bg-[#8ab0ff]",
              )}
            />
            <GripVertical
              className="pointer-events-none absolute h-3.5 w-3.5 text-[#a6b0bc] opacity-0 transition-opacity duration-[140ms] group-hover:opacity-100"
              aria-hidden="true"
            />
          </div>

          {/* RIGHT PANE: Interactive A2UI Widget Stage */}
          <div className="@container flex min-w-0 flex-1 flex-col rounded-[11px] border border-white/[0.08] bg-[#10151d]/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] lg:min-h-[528px]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <span
                  className="h-2 w-2 rounded-full bg-[#ff8b5d] shadow-[0_0_8px_rgba(255,139,93,0.65)]"
                  aria-hidden="true"
                />
                <span className="font-mono text-[11.5px] font-medium uppercase tracking-[0.06em] text-[#e6edf3]">
                  A2UI Widget Stage
                </span>
              </div>
              <span className="font-mono text-[11px] text-[#a6b0bc]">{activeWidgetLabel}</span>
            </div>

            <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
              {/* ========================================================= */}
              {/* SCENE 1: VAL-301 WACC CALCULATOR                          */}
              {/* ========================================================= */}
              {studio.activeTab === "wacc" ? (
                <div className="flex flex-col gap-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <div>
                      <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#a6b0bc]">
                        VAL-301 · WACC &amp; Hurdle Rate
                      </p>
                      <h3 className="mt-1 font-display text-[20px] font-semibold tracking-[-0.02em] text-[#e6edf3]">
                        Cost of Capital &amp; Implied Value
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={studio.resetWacc}
                      className="min-h-[36px] rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1 font-mono text-[11px] text-[#a6b0bc] transition-colors duration-[140ms] hover:border-white/[0.25] hover:bg-white/[0.08] hover:text-[#e6edf3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff] sm:min-h-0"
                    >
                      Reset
                    </button>
                  </div>

                  {/* Live computed KPI tiles */}
                  <div className="grid grid-cols-1 gap-3 @[300px]:grid-cols-2">
                    <div className="min-w-0 rounded-[9px] border border-white/[0.08] bg-[#161b22]/90 p-3 @[380px]:p-3.5">
                      <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#a6b0bc]">
                        Computed WACC
                      </p>
                      <p
                        data-testid="preview-wacc-value"
                        className="mt-1 font-display text-[clamp(20px,6.8cqi,30px)] font-semibold leading-none tracking-[-0.03em] text-[#e6edf3] tabular-nums"
                      >
                        {wacc.waccDisplay}%
                      </p>
                    </div>
                    <div className="min-w-0 rounded-[9px] border border-[#8ab0ff]/20 bg-[#161b22]/90 p-3 @[380px]:p-3.5">
                      <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#a6b0bc]">
                        Implied Firm Value
                      </p>
                      <p
                        data-testid="preview-ev-value"
                        className={cn(
                          "mt-1 font-display font-semibold leading-tight tracking-[-0.03em] tabular-nums",
                          wacc.isUndefined
                            ? "text-[16px] text-[#ff9b73]"
                            : "text-[clamp(20px,6.8cqi,30px)] leading-none text-[#8ab0ff]",
                        )}
                      >
                        {wacc.impliedEvDisplay}
                      </p>
                    </div>
                  </div>

                  {/* Live Capital Structure Visual Bar */}
                  <div className="rounded-[9px] border border-white/[0.08] bg-[#161b22]/75 px-3.5 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
                      <span className="inline-flex items-center gap-1.5 text-[#8ab0ff]">
                        <span className="h-2 w-2 rounded-full bg-[#8ab0ff]" aria-hidden="true" />
                        Equity E/V ({wacc.equityWeight}%)
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[#c49dff]">
                        Debt D/V ({studio.debtWeight}%)
                        <span className="h-2 w-2 rounded-full bg-[#b080f6]" aria-hidden="true" />
                      </span>
                    </div>
                    <div
                      className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-white/[0.07]"
                      aria-hidden="true"
                    >
                      <div
                        style={{ width: `${wacc.equityWeight}%` }}
                        className="h-full bg-[#8ab0ff] transition-[width] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
                      />
                      <div
                        style={{ width: `${studio.debtWeight}%` }}
                        className="h-full bg-[#b080f6] transition-[width] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
                      />
                    </div>
                  </div>

                  {/* Interactive sliders */}
                  <div className="grid gap-3.5 @[360px]:grid-cols-2">
                    <label className="flex flex-col gap-1.5">
                      <span className="flex items-center justify-between text-[12.5px]">
                        <span className="text-[#a6b0bc]">Cost of Equity (Ke)</span>
                        <span className="font-mono font-medium tabular-nums text-[#e6edf3]">
                          {studio.ke.toFixed(1)}%
                        </span>
                      </span>
                      <input
                        type="range"
                        aria-label="Cost of Equity"
                        aria-valuetext={`${studio.ke.toFixed(1)}%`}
                        min={5}
                        max={15}
                        step={0.2}
                        value={studio.ke}
                        onChange={(e) => studio.updateWaccField("ke", Number(e.target.value))}
                        className="h-1.5 w-full cursor-pointer rounded-full bg-white/35 accent-[#8ab0ff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff] focus-visible:ring-offset-2 focus-visible:ring-offset-[#10151d]"
                      />
                    </label>

                    <label className="flex flex-col gap-1.5">
                      <span className="flex items-center justify-between text-[12.5px]">
                        <span className="text-[#a6b0bc]">Pre-tax Debt (Kd)</span>
                        <span className="font-mono font-medium tabular-nums text-[#e6edf3]">
                          {studio.kd.toFixed(1)}%
                        </span>
                      </span>
                      <input
                        type="range"
                        aria-label="Pre-tax Cost of Debt"
                        aria-valuetext={`${studio.kd.toFixed(1)}%`}
                        min={2}
                        max={10}
                        step={0.2}
                        value={studio.kd}
                        onChange={(e) => studio.updateWaccField("kd", Number(e.target.value))}
                        className="h-1.5 w-full cursor-pointer rounded-full bg-white/35 accent-[#8ab0ff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff] focus-visible:ring-offset-2 focus-visible:ring-offset-[#10151d]"
                      />
                    </label>

                    <label className="flex flex-col gap-1.5">
                      <span className="flex items-center justify-between text-[12.5px]">
                        <span className="text-[#a6b0bc]">Debt Weight (D/V)</span>
                        <span className="font-mono font-medium tabular-nums text-[#e6edf3]">
                          {studio.debtWeight}%
                        </span>
                      </span>
                      <input
                        type="range"
                        data-autopilot-target="debt-slider"
                        aria-label="Debt Weight"
                        aria-valuetext={`${studio.debtWeight}%`}
                        min={0}
                        max={70}
                        step={1}
                        value={studio.debtWeight}
                        onChange={(e) =>
                          studio.updateWaccField("debtWeight", Number(e.target.value))
                        }
                        className="h-1.5 w-full cursor-pointer rounded-full bg-white/35 accent-[#8ab0ff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff] focus-visible:ring-offset-2 focus-visible:ring-offset-[#10151d]"
                      />
                    </label>

                    <label className="flex flex-col gap-1.5">
                      <span className="flex items-center justify-between text-[12.5px]">
                        <span className="text-[#a6b0bc]">Marginal Tax Rate</span>
                        <span className="font-mono font-medium tabular-nums text-[#e6edf3]">
                          {studio.taxRate}%
                        </span>
                      </span>
                      <input
                        type="range"
                        aria-label="Marginal Tax Rate"
                        aria-valuetext={`${studio.taxRate}%`}
                        min={0}
                        max={40}
                        step={1}
                        value={studio.taxRate}
                        onChange={(e) => studio.updateWaccField("taxRate", Number(e.target.value))}
                        className="h-1.5 w-full cursor-pointer rounded-full bg-white/35 accent-[#8ab0ff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff] focus-visible:ring-offset-2 focus-visible:ring-offset-[#10151d]"
                      />
                    </label>
                  </div>

                  <p className="font-mono text-[11px] text-[#a6b0bc]">
                    Assumes next-year FCFF = $120M, perpetual growth g = 2.5% (Spread WACC − g ={" "}
                    {wacc.spreadDisplay}). After-tax Kd = {wacc.afterTaxKd.toFixed(2)}%.
                  </p>
                </div>
              ) : null}

              {/* ========================================================= */}
              {/* SCENE 2: ACC-101 ADAPTIVE CONFUSION-BREAKER               */}
              {/* ========================================================= */}
              {studio.activeTab === "adaptive" ? (
                studio.adaptiveMode === "dense" ? (
                  <div className="flex flex-col gap-4">
                    <div>
                      <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#a6b0bc]">
                        ACC-101 · Dense Formula View
                      </p>
                      <h3 className="mt-1 font-display text-[20px] font-semibold tracking-[-0.02em] text-[#e6edf3]">
                        Return on Invested Capital (ROIC)
                      </h3>
                    </div>

                    {/* Terse formula display */}
                    <div className="rounded-[9px] border border-white/[0.1] bg-[#161b22]/95 px-4 py-3.5">
                      <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#a6b0bc]">
                        Accounting identity
                      </p>
                      <p className="mt-1.5 font-mono text-[13.5px] font-semibold leading-relaxed text-[#e6edf3]">
                        {ADAPTIVE_DENSE_FORMULA.expression}
                      </p>
                    </div>

                    {/* Dense financial line items */}
                    <div className="grid grid-cols-2 gap-2.5 @[360px]:grid-cols-3">
                      {ADAPTIVE_DENSE_FORMULA.metrics.map((metric) => (
                        <div
                          key={metric.label}
                          className="rounded-[9px] border border-white/[0.08] bg-[#161b22]/85 p-3"
                        >
                          <p className="font-mono text-[10.5px] uppercase tracking-[0.05em] text-[#a6b0bc]">
                            {metric.label}
                          </p>
                          <p className="mt-1 font-mono text-[16px] font-semibold tabular-nums text-[#e6edf3]">
                            {metric.value}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-[9px] border border-[#3dd68c]/30 bg-[#3dd68c]/8 px-3.5 py-3 text-[13px] leading-relaxed text-[#c9d3df]">
                      Dense accounting notation tripping you up? Click{" "}
                      <span className="font-semibold text-[#3dd68c]">
                        &ldquo;I don&apos;t understand&rdquo;
                      </span>{" "}
                      in the tutor pane to trigger{" "}
                      <span className="font-mono text-[11.5px] text-[#e6edf3]">
                        AdaptiveConfusionCapability
                      </span>{" "}
                      and swap in a plain-English Concept Breakdown Map.
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#3dd68c]">
                          ConceptBreakdownMap · Adaptive Swap
                        </p>
                        <h3 className="mt-1 font-display text-[19px] font-semibold tracking-[-0.02em] text-[#e6edf3]">
                          How a Coffee Shop Earns Return on Capital
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => studio.updateAdaptiveMode("dense")}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.05] px-3 py-1 font-mono text-[11px] text-[#d6dee7] transition-colors duration-[140ms] hover:border-white/[0.28] hover:bg-white/[0.11] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3dd68c] sm:min-h-0"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        <span>Back to formula</span>
                      </button>
                    </div>

                    {/* Interactive Pure-SVG Concept Breakdown Map */}
                    <div className="rounded-[9px] border border-white/[0.09] bg-[#161b22]/85 p-3">
                      <svg
                        viewBox="0 0 564 106"
                        fill="none"
                        role="img"
                        aria-label="Concept breakdown map: Cash Put In flows to Daily Profit, then Taxes Paid, yielding True Return (ROIC)"
                        className="h-auto w-full"
                      >
                        <defs>
                          <marker
                            id={conceptArrowId}
                            viewBox="0 0 8 8"
                            refX="6.5"
                            refY="4"
                            markerWidth="6"
                            markerHeight="6"
                            orient="auto-start-reverse"
                          >
                            <path d="M 1 1 L 7 4 L 1 7 z" fill="#8ab0ff" />
                          </marker>
                        </defs>

                        {/* Connecting cause-and-effect arrows */}
                        {COFFEE_CONCEPT_NODES.slice(0, -1).map((node, idx) => {
                          const from = CONCEPT_MAP_POSITIONS[idx];
                          const to = CONCEPT_MAP_POSITIONS[idx + 1];
                          const nextNode = COFFEE_CONCEPT_NODES[idx + 1];
                          const highlighted =
                            studio.selectedConceptNodeId === node.id ||
                            studio.selectedConceptNodeId === nextNode.id;
                          const x1 = from.x + from.width + 2;
                          const x2 = to.x - 3;
                          const y = from.y + from.height / 2;
                          const midX = (x1 + x2) / 2;
                          return (
                            <g key={node.id}>
                              <line
                                x1={x1}
                                y1={y}
                                x2={x2}
                                y2={y}
                                stroke={highlighted ? "#8ab0ff" : "rgba(255,255,255,0.28)"}
                                strokeWidth={highlighted ? 2.2 : 1.5}
                                markerEnd={`url(#${conceptArrowId})`}
                              />
                              {node.edgeLabelToNext ? (
                                <text
                                  x={midX}
                                  y={14}
                                  textAnchor="middle"
                                  fill={highlighted ? "#e6edf3" : "#a6b0bc"}
                                  fontSize="8.5"
                                  fontFamily="monospace"
                                >
                                  {node.edgeLabelToNext}
                                </text>
                              ) : null}
                            </g>
                          );
                        })}

                        {/* 4 role-colored concept map nodes */}
                        {COFFEE_CONCEPT_NODES.map((node, idx) => {
                          const box = CONCEPT_MAP_POSITIONS[idx];
                          const active = studio.selectedConceptNodeId === node.id;
                          return (
                            <g
                              key={node.id}
                              onClick={() => studio.selectConceptNode(node.id)}
                              className="cursor-pointer"
                            >
                              <rect
                                x={box.x}
                                y={box.y}
                                width={box.width}
                                height={box.height}
                                rx="9"
                                fill={active ? node.accentBg : "#10151d"}
                                stroke={active ? node.accent : "rgba(255,255,255,0.18)"}
                                strokeWidth={active ? 2 : 1.2}
                              />
                              <text
                                x={box.x + 10}
                                y={box.y + 17}
                                fill={node.accent}
                                fontSize="8.5"
                                fontFamily="monospace"
                                fontWeight="600"
                              >
                                {node.roleLabel.toUpperCase()}
                              </text>
                              <text
                                x={box.x + 10}
                                y={box.y + 33}
                                fill="#e6edf3"
                                fontSize="10.5"
                                fontWeight="600"
                              >
                                {node.label}
                              </text>
                              <text
                                x={box.x + 10}
                                y={box.y + 46}
                                fill="#a6b0bc"
                                fontSize="9.5"
                                fontFamily="monospace"
                              >
                                {node.metric}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    </div>

                    {/* Accessible Clickable Node Cards */}
                    <div
                      role="group"
                      aria-label="Concept breakdown steps"
                      className="grid grid-cols-1 gap-2 @[380px]:grid-cols-2"
                    >
                      {COFFEE_CONCEPT_NODES.map((node, idx) => {
                        const active = studio.selectedConceptNodeId === node.id;
                        return (
                          <button
                            key={node.id}
                            type="button"
                            aria-pressed={active}
                            data-autopilot-target={idx === 1 ? "concept-node-2" : undefined}
                            onClick={() => studio.selectConceptNode(node.id)}
                            className={cn(
                              "flex items-center justify-between gap-2 rounded-[9px] border px-3 py-2 text-left transition-colors duration-[140ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff]",
                              active
                                ? "border-white/30 bg-white/[0.1] text-[#e6edf3]"
                                : "border-white/[0.09] bg-[#161b22]/85 text-[#b6c0cc] hover:border-white/[0.22] hover:text-[#e6edf3]",
                            )}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <span
                                aria-hidden="true"
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: node.accent }}
                              />
                              <span className="truncate text-[12.5px] font-medium">
                                {node.label}
                              </span>
                            </span>
                            <span className="shrink-0 font-mono text-[11px] text-[#a6b0bc]">
                              {node.metric}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Live Node Detail Drawer */}
                    <div
                      role="status"
                      aria-live="polite"
                      data-testid="concept-node-drawer"
                      className="rounded-[9px] border border-white/[0.1] bg-[#161b22]/90 px-3.5 py-3 text-[13px] leading-relaxed text-[#d6dee7]"
                    >
                      {selectedConceptNode ? (
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em]"
                              style={{ color: selectedConceptNode.accent }}
                            >
                              {selectedConceptNode.roleLabel} · {selectedConceptNode.label}
                            </span>
                            <span className="font-mono text-[11px] text-[#a6b0bc]">
                              {selectedConceptNode.accountingBridge}
                            </span>
                          </div>
                          <p>{selectedConceptNode.plainExplanation}</p>
                        </div>
                      ) : (
                        <p className="font-mono text-[11.5px] text-[#a6b0bc]">
                          Click any node in the coffee-shop map above to inspect its plain-English
                          meaning and formula link.
                        </p>
                      )}
                    </div>
                  </div>
                )
              ) : null}

              {/* ========================================================= */}
              {/* SCENE 3: CLC-501 6-STAGE CORPORATE LIFE CYCLE             */}
              {/* ========================================================= */}
              {studio.activeTab === "lifecycle" ? (
                <div className="flex flex-col gap-3.5">
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#a6b0bc]">
                      CLC-501 · 6 Canonical Stages
                    </p>
                    <h3 className="mt-1 font-display text-[20px] font-semibold tracking-[-0.02em] text-[#e6edf3]">
                      Financing &amp; Value Levers by Stage
                    </h3>
                  </div>

                  {/* 6-node SVG Corporate Life Cycle Curve */}
                  <div className="rounded-[9px] border border-white/[0.08] bg-[#161b22]/80 px-3.5 py-3">
                    <div className="flex items-center justify-between font-mono text-[10.5px] tabular-nums">
                      <span className="uppercase tracking-[0.08em] text-[#a6b0bc]">
                        Corporate trajectory
                      </span>
                      <span className="font-medium text-[#c49dff]">
                        0{stageIndex + 1} / 06 · {activeStage.label}
                      </span>
                    </div>

                    <svg
                      viewBox="0 0 320 48"
                      fill="none"
                      aria-hidden="true"
                      className="mt-2 h-11 w-full overflow-visible"
                    >
                      <defs>
                        <linearGradient id={lifecycleGradId} x1="0" y1="0" x2="1" y2="0">
                          <stop offset="0%" stopColor="#8ab0ff" />
                          <stop offset="100%" stopColor="#b080f6" />
                        </linearGradient>
                      </defs>

                      <line
                        x1="12"
                        y1="44"
                        x2="308"
                        y2="44"
                        stroke="rgba(255,255,255,0.08)"
                        strokeWidth="1"
                      />

                      <path
                        d={LIFECYCLE_ARC_FULL_PATH}
                        stroke="rgba(255,255,255,0.14)"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />

                      {LIFECYCLE_ARC_SEGMENTS.slice(0, stageIndex).map((segment, idx) => (
                        <path
                          key={idx}
                          d={segment}
                          stroke={`url(#${lifecycleGradId})`}
                          strokeWidth="2.5"
                          strokeLinecap="round"
                        />
                      ))}

                      <line
                        x1={activeStage.arcPoint.x}
                        y1={activeStage.arcPoint.y + 6}
                        x2={activeStage.arcPoint.x}
                        y2="44"
                        stroke="rgba(176,128,246,0.45)"
                        strokeWidth="1"
                        strokeDasharray="2 2"
                      />

                      {LIFE_CYCLE_STAGES.map((item, idx) => {
                        const isActive = idx === stageIndex;
                        const isPassed = idx < stageIndex;
                        return (
                          <g
                            key={item.id}
                            onClick={() => studio.selectStage(item.id)}
                            className="cursor-pointer"
                          >
                            {isActive ? (
                              <>
                                <circle
                                  cx={item.arcPoint.x}
                                  cy={item.arcPoint.y}
                                  r="8.5"
                                  fill="rgba(176,128,246,0.24)"
                                />
                                <circle
                                  cx={item.arcPoint.x}
                                  cy={item.arcPoint.y}
                                  r="5"
                                  fill="#b080f6"
                                />
                                <circle
                                  cx={item.arcPoint.x}
                                  cy={item.arcPoint.y}
                                  r="2"
                                  fill="#e6edf3"
                                />
                              </>
                            ) : isPassed ? (
                              <circle
                                cx={item.arcPoint.x}
                                cy={item.arcPoint.y}
                                r="3.6"
                                fill="#8ab0ff"
                                stroke="#10151d"
                                strokeWidth="1.25"
                              />
                            ) : (
                              <circle
                                cx={item.arcPoint.x}
                                cy={item.arcPoint.y}
                                r="3.5"
                                fill="#10151d"
                                stroke="rgba(255,255,255,0.34)"
                                strokeWidth="1.5"
                              />
                            )}
                          </g>
                        );
                      })}
                    </svg>

                    <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-[#a6b0bc]">
                      <span>Start-up</span>
                      <span>Maturity Peak</span>
                      <span>Decline</span>
                    </div>
                  </div>

                  {/* Interactive 6-Stage Selector Pills */}
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Life cycle stages">
                    {LIFE_CYCLE_STAGES.map((item, idx) => {
                      const active = item.id === studio.stageId;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-pressed={active}
                          data-autopilot-target={`stage-${item.id}`}
                          onClick={() => studio.selectStage(item.id)}
                          className={cn(
                            "inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors duration-[140ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b080f6] sm:min-h-0",
                            active
                              ? "border-[#b080f6]/70 bg-[#b080f6]/18 text-[#e6edf3] shadow-[0_0_16px_-6px_rgba(176,128,246,0.7)]"
                              : "border-white/[0.1] bg-[#161b22]/85 text-[#a6b0bc] hover:border-white/[0.24] hover:text-[#e6edf3]",
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              "font-mono text-[10px]",
                              active ? "text-[#c49dff]" : "text-[#a6b0bc]",
                            )}
                          >
                            0{idx + 1}
                          </span>
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Financing Mix Bar */}
                  <div className="rounded-[9px] border border-white/[0.08] bg-[#161b22]/85 px-3.5 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] tabular-nums">
                      <span className="text-[#8ab0ff]">Equity {activeStage.equityPct}%</span>
                      <span className="text-[#a6b0bc]">Financing mix</span>
                      <span className="text-[#c49dff]">Debt {activeStage.debtPct}%</span>
                    </div>
                    <div
                      className="mt-1.5 flex h-2 w-full overflow-hidden rounded-full bg-white/[0.07]"
                      aria-hidden="true"
                    >
                      <div
                        style={{ width: `${activeStage.equityPct}%` }}
                        className="h-full bg-[#8ab0ff] transition-[width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
                      />
                      <div
                        style={{ width: `${activeStage.debtPct}%` }}
                        className="h-full bg-[#b080f6] transition-[width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
                      />
                    </div>
                    <p className="mt-1.5 text-[12.5px] text-[#c9d3df]">
                      {activeStage.financingMix}
                    </p>
                  </div>

                  {/* Cash Flow Profile, Primary Valuation Lever, and Example Company */}
                  <div className="grid gap-2 @[340px]:grid-cols-2">
                    <div className="rounded-[9px] border border-white/[0.08] bg-[#161b22]/90 p-3">
                      <p className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#a6b0bc]">
                        Cash Flow Profile
                      </p>
                      <p className="mt-1 text-[13px] font-medium leading-snug text-[#e6edf3]">
                        {activeStage.cashFlowProfile}
                      </p>
                    </div>
                    <div className="rounded-[9px] border border-white/[0.08] bg-[#161b22]/90 p-3">
                      <p className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#a6b0bc]">
                        Damodaran Example
                      </p>
                      <p className="mt-1 text-[13px] font-medium leading-snug text-[#e6edf3]">
                        {activeStage.exampleCompany}
                      </p>
                    </div>
                    <div className="rounded-[9px] border border-[#8ab0ff]/30 bg-[#8ab0ff]/10 p-3 @[340px]:col-span-2">
                      <p className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#8ab0ff]">
                        Primary Valuation Lever
                      </p>
                      <p className="mt-1 text-[13.5px] font-medium text-[#e6edf3]">
                        {activeStage.valuationLever}
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* ========================================================= */}
              {/* SCENE 4: CF-201 MASTERY QUIZ                              */}
              {/* ========================================================= */}
              {studio.activeTab === "quiz" ? (
                <div className="flex flex-col gap-3.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <div>
                      <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#a6b0bc]">
                        CF-201 · Cost of Capital
                      </p>
                      <h3 className="mt-1 font-display text-[18.5px] font-semibold leading-snug tracking-[-0.015em] text-[#e6edf3]">
                        {HERO_QUIZ_QUESTION}
                      </h3>
                    </div>
                    {studio.selectedQuizOption ? (
                      <button
                        type="button"
                        onClick={() => {
                          studio.resetQuiz();
                          firstQuizOptionRef.current?.focus();
                        }}
                        className="min-h-[34px] shrink-0 rounded-full border border-white/[0.14] bg-white/[0.06] px-3 py-1 font-mono text-[11px] text-[#e6edf3] transition-colors duration-[140ms] hover:border-white/[0.28] hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff] sm:min-h-0"
                      >
                        Try again
                      </button>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-2">
                    {HERO_QUIZ_OPTIONS.map((opt, optIdx) => {
                      const picked = studio.selectedQuizOption === opt.id;
                      const graded = studio.selectedQuizOption !== null;
                      return (
                        <button
                          key={opt.id}
                          ref={optIdx === 0 ? firstQuizOptionRef : undefined}
                          type="button"
                          aria-disabled={graded}
                          data-autopilot-target={opt.correct ? "quiz-correct-option" : undefined}
                          onClick={() => {
                            if (!graded) studio.selectQuizOption(opt.id);
                          }}
                          className={cn(
                            "flex items-start gap-3 rounded-[9px] border p-3 text-left text-[13px] transition-colors duration-[140ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff]",
                            graded && "cursor-default",
                            !graded &&
                              "border-white/[0.1] bg-[#161b22]/90 text-[#e6edf3] hover:border-[#8ab0ff]/55 hover:bg-[#1a2230]",
                            graded &&
                              opt.correct &&
                              "border-[#3dd68c]/60 bg-[#3dd68c]/12 text-[#e6edf3]",
                            graded &&
                              picked &&
                              !opt.correct &&
                              "border-[#ff6369]/60 bg-[#ff6369]/12 text-[#e6edf3]",
                            graded &&
                              !picked &&
                              !opt.correct &&
                              "border-white/[0.06] bg-[#10151d]/60 text-[#9aa5b3]",
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              "mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border font-mono text-[11px] uppercase",
                              !graded && "border-white/[0.16] bg-white/[0.04] text-[#a6b0bc]",
                              graded &&
                                opt.correct &&
                                "border-[#3dd68c]/70 bg-[#3dd68c]/20 text-[#3dd68c]",
                              graded &&
                                picked &&
                                !opt.correct &&
                                "border-[#ff6369]/70 bg-[#ff6369]/20 text-[#ff858a]",
                              graded &&
                                !picked &&
                                !opt.correct &&
                                "border-white/[0.08] bg-white/[0.02] text-[#9aa5b3]",
                            )}
                          >
                            {opt.id}
                          </span>
                          <span className="leading-snug">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Grading Result + Animated SVG Mastery Score Ring */}
                  <div
                    role="status"
                    aria-live="polite"
                    className={cn(
                      selectedQuizMeta
                        ? "rounded-[9px] border border-l-2 px-3.5 py-3 text-[13px] leading-relaxed text-[#d6dee7]"
                        : undefined,
                      isQuizCorrect &&
                        "border-white/[0.08] border-l-[#3dd68c] bg-[#3dd68c]/10",
                      selectedQuizMeta &&
                        !isQuizCorrect &&
                        "border-white/[0.08] border-l-[#ff6369] bg-[#ff6369]/10",
                    )}
                  >
                    {selectedQuizMeta ? (
                      isQuizCorrect ? (
                        <div className="flex items-center gap-3.5">
                          {/* Pure-SVG Animated Mastery Score Ring */}
                          <MasteryScoreRing gradientId={masteryGradId} />
                          <div>
                            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.05em] text-[#3dd68c]">
                              100% · Lesson Unlocked
                            </p>
                            <p className="mt-1">
                              <span className="font-semibold text-[#3dd68c]">Correct. </span>
                              {HERO_QUIZ_RATIONALE}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div>
                          <span className="font-semibold text-[#ff858a]">Not quite. </span>
                          <span>{selectedQuizMeta.remediation}</span>
                        </div>
                      )
                    ) : (
                      <p className="font-mono text-[11.5px] text-[#a6b0bc]">
                        Click an option above to see instant grading and Damodaran&apos;s rationale.
                      </p>
                    )}
                  </div>
                </div>
              ) : null}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3">
                <span className="hidden font-mono text-[11px] text-[#a6b0bc] lg:inline">
                  Drag center divider · Double-click to reset
                </span>
                <Link
                  href={`/learn/${scenario.courseSlug}`}
                  className="ml-auto rounded text-[13px] font-medium text-[#8ab0ff] transition-colors duration-[140ms] hover:text-[#b4cdff] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff]"
                >
                  Launch full lesson →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Floating Frosted Glass Studio Dock */}
      <div className="mt-4 flex justify-center">
        <div
          role="toolbar"
          aria-label="Quick studio preview dock"
          className="rex-glass-dock inline-flex flex-wrap items-center justify-center gap-1.5 bg-[#0d1117]/84 px-2.5 py-2 dark:bg-[#0d1117]/58"
        >
          {HERO_SCENARIOS.map((item, idx) => {
            const active = item.id === studio.activeTab;
            const Icon = DOCK_ICONS[item.id];
            return (
              <button
                key={item.id}
                ref={(el) => {
                  dockItemRefs.current[idx] = el;
                }}
                type="button"
                tabIndex={dockFocusIndex === idx ? 0 : -1}
                onFocus={() => setDockFocusIndex(idx)}
                onClick={() => {
                  setDockFocusIndex(idx);
                  studio.selectTab(item.id);
                }}
                onKeyDown={(e) => handleDockKeyDown(e, idx)}
                aria-pressed={active}
                aria-label={item.dockAriaLabel}
                className={cn(
                  "group relative flex flex-col items-center gap-1 rounded-[12px] px-2 py-1 transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-1 motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff] sm:px-2.5",
                  active ? "bg-white/[0.1]" : "hover:bg-white/[0.06]",
                )}
              >
                <span className="flex items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex h-8 w-8 items-center justify-center rounded-[10px] border transition-colors duration-200",
                      active
                        ? "border-white/[0.2] bg-[#161b22] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
                        : "border-white/[0.1] bg-[#10151d]/90 group-hover:border-white/[0.18]",
                    )}
                  >
                    <Icon className="h-4 w-4" style={{ color: item.accent }} aria-hidden="true" />
                  </span>
                  <span
                    className={cn(
                      "hidden pr-1 text-[12px] font-medium tracking-[-0.01em] sm:inline",
                      active ? "text-[#e6edf3]" : "text-[#b6c0cc] group-hover:text-[#e6edf3]",
                    )}
                  >
                    {item.dockLabel}
                  </span>
                </span>

                {/* Active indicator or autopilot progress sweep */}
                {active && studio.mode === "playing" ? (
                  <span
                    aria-hidden="true"
                    className="h-[2.5px] w-full overflow-hidden rounded-full bg-white/[0.14]"
                  >
                    <span
                      key={`${item.id}-${studio.cycleCount}`}
                      className="rex-dock-progress block h-full w-full rounded-full"
                      style={
                        {
                          backgroundColor: item.accent,
                          "--dock-duration": `${item.autopilotDurationMs}ms`,
                        } as CSSProperties
                      }
                    />
                  </span>
                ) : (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "h-1 w-1 rounded-full transition-opacity duration-200",
                      active ? "opacity-100" : "opacity-0",
                    )}
                    style={{
                      backgroundColor: item.accent,
                      boxShadow: active ? `0 0 8px ${item.accent}` : undefined,
                    }}
                  />
                )}
              </button>
            );
          })}

          <span aria-hidden="true" className="mx-1 h-7 w-px bg-white/15" />

          <Link
            ref={(el) => {
              dockItemRefs.current[HERO_SCENARIOS.length] = el;
            }}
            href="/learn"
            tabIndex={dockFocusIndex === HERO_SCENARIOS.length ? 0 : -1}
            onFocus={() => setDockFocusIndex(HERO_SCENARIOS.length)}
            onKeyDown={(e) => handleDockKeyDown(e, HERO_SCENARIOS.length)}
            aria-label="Open Diversified Studio"
            className="group relative flex flex-col items-center gap-1 rounded-[12px] px-2 py-1 transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-1 hover:bg-white/[0.06] motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff] sm:px-2.5"
          >
            <span className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] border border-white/[0.16] bg-[#0d1117] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] transition-colors duration-200 group-hover:border-white/[0.28]">
                <DiversifiedBarsIcon size={18} />
              </span>
              <span className="hidden pr-1 text-[12px] font-medium tracking-[-0.01em] text-[#e6edf3] sm:inline">
                Studio
              </span>
            </span>
            <span
              aria-hidden="true"
              className="h-1 w-1 rounded-full bg-white/50 opacity-0 transition-opacity duration-200 group-hover:opacity-100"
            />
          </Link>
        </div>
      </div>
    </section>
  );
}
