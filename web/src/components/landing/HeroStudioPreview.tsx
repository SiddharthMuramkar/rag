"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  Calculator,
  Check,
  GitBranch,
  GraduationCap,
  GripVertical,
  Sparkles,
} from "lucide-react";
import { type KeyboardEvent, useId, useRef, useState } from "react";
import { DiversifiedBarsIcon } from "@/components/brand/BrandMark";
import { cn } from "@/components/workspace/cn";

type DemoTabId = "wacc" | "lifecycle" | "quiz";

type DemoTab = {
  id: DemoTabId;
  label: string;
  dockLabel: string;
  dockAriaLabel: string;
  accent: string;
  accentText: string;
  courseSlug: string;
  courseCode: string;
  question: string;
  answerLead: string;
  answerBullets: readonly string[];
  citation: string;
  chunkCount: string;
  starterPrompt: string;
};

const DEMO_TABS: readonly DemoTab[] = [
  {
    id: "wacc",
    label: "WACC Calculator",
    dockLabel: "WACC Engine",
    dockAriaLabel: "Switch preview to WACC Calculator",
    accent: "#8ab0ff",
    accentText: "#8ab0ff",
    courseSlug: "valuation-online",
    courseCode: "VAL-301",
    question: "How do I compute WACC and test how leverage shifts enterprise value?",
    answerLead:
      "Cost of capital weights your cost of equity and after-tax cost of debt by market values — never book values.",
    answerBullets: [
      "Ke = Rf + β × ERP using a bottom-up levered beta.",
      "Kd(after-tax) = (Rf + Default Spread) × (1 − t).",
      "Adjust the sliders on the right to see WACC and implied firm value update live.",
    ],
    citation: "Valuation Online · Session 04 · Slide 18",
    chunkCount: "4 of 6 chunks cited",
    starterPrompt:
      "How do I compute the cost of capital (WACC) for a firm and then use it to discount free cash flows in a DCF valuation?",
  },
  {
    id: "lifecycle",
    label: "Corporate Life Cycle",
    dockLabel: "Life Cycle",
    dockAriaLabel: "Switch preview to Corporate Life Cycle",
    accent: "#b080f6",
    accentText: "#c49dff",
    courseSlug: "corporate-life-cycle",
    courseCode: "CF-202",
    question: "How should financing and payout policy evolve as a company matures?",
    answerLead:
      "A company's age dictates both its capacity to carry debt and whether cash belongs in reinvestment or shareholder payouts.",
    answerBullets: [
      "Young firms carry high operating risk and negative cash flows — debt invites distress.",
      "Mature firms generate surplus FCFE and should return cash via buybacks or dividends.",
      "Select any stage on the right to inspect its financing mix and primary value driver.",
    ],
    citation: "Corporate Life Cycle · Deck 01 · Slide 09",
    chunkCount: "5 of 6 chunks cited",
    starterPrompt:
      "How do a firm's financing and dividend choices change as it moves through the corporate life cycle?",
  },
  {
    id: "quiz",
    label: "Post-Class Quiz",
    dockLabel: "Quiz Drill",
    dockAriaLabel: "Switch preview to Post-Class Quiz",
    accent: "#ff8b5d",
    accentText: "#ff8b5d",
    courseSlug: "corporate-finance-online",
    courseCode: "CF-201",
    question: "Quiz me on cost of capital from the post-class quizzes.",
    answerLead:
      "Here is a single question drawn from Corporate Finance post-class quiz #4. Pick an option on the right to grade it.",
    answerBullets: [
      "Focus on market value weights vs. book value weights in WACC.",
      "Your selection locks in and reveals the course-grounded rationale.",
      "In the full studio, click Explain Further to turn any misconception into a follow-up.",
    ],
    citation: "Corporate Finance Online · Post-Class Quiz 04",
    chunkCount: "3 of 5 chunks cited",
    starterPrompt:
      "Quiz me on the cost of capital material from the post-class quizzes, one question at a time.",
  },
];

const DOCK_ICONS = {
  wacc: Calculator,
  lifecycle: GitBranch,
  quiz: GraduationCap,
} as const;

const LIFE_CYCLE_STAGES = [
  {
    id: "startup",
    label: "Start-Up",
    financing: "Founder & VC equity only",
    payout: "Zero dividends; cash burn",
    driver: "Total addressable market & survival",
  },
  {
    id: "young",
    label: "Young Growth",
    financing: "Private equity / IPO equity",
    payout: "Reinvest 100%+ of earnings",
    driver: "Revenue scaling & unit economics",
  },
  {
    id: "high",
    label: "High Growth",
    financing: "Mostly equity, modest convertibles",
    payout: "Retain cash for high-ROIC projects",
    driver: "Operating margin expansion",
  },
  {
    id: "mature",
    label: "Mature Stable",
    financing: "Optimal debt ratio for tax shields",
    payout: "Dividends + flexible buybacks",
    driver: "ROIC vs. WACC spread & capital discipline",
  },
  {
    id: "decline",
    label: "Decline",
    financing: "Pay down debt as assets shrink",
    payout: "Return cash / divest assets",
    driver: "Graceful liquidation & cost control",
  },
] as const;

const LIFECYCLE_ARC_POINTS = [
  { x: 16, y: 36 },
  { x: 88, y: 28 },
  { x: 160, y: 15 },
  { x: 232, y: 10 },
  { x: 304, y: 24 },
] as const;

const LIFECYCLE_ARC_FULL_PATH =
  "M 16 36 C 46 36, 62 32, 88 28 C 116 24, 132 18, 160 15 C 188 12, 206 10, 232 10 C 258 10, 280 16, 304 24";

const LIFECYCLE_ARC_SEGMENTS = [
  "M 16 36 C 46 36, 62 32, 88 28",
  "M 88 28 C 116 24, 132 18, 160 15",
  "M 160 15 C 188 12, 206 10, 232 10",
  "M 232 10 C 258 10, 280 16, 304 24",
] as const;

const QUIZ_OPTIONS = [
  {
    id: "a",
    label: "Book value of equity and book value of debt from the latest 10-K",
    correct: false,
  },
  {
    id: "b",
    label: "Market value of equity and market value of debt (including lease commitments)",
    correct: true,
  },
  {
    id: "c",
    label: "Equal 50/50 weights unless the firm has an investment-grade rating",
    correct: false,
  },
] as const;

const PHASES = ["Retrieving", "Reranking", "Generating", "Widgets"] as const;

/**
 * Interactive Rex Obsidian Glass Studio preview of Diversified's resizable 2-pane Lesson Studio,
 * paired with a translucent floating studio dock. Visitors can switch lessons, drag the center
 * split divider, slide WACC inputs, inspect corporate life-cycle levers, and grade a live quiz.
 */
export function HeroStudioPreview() {
  const [activeTab, setActiveTab] = useState<DemoTabId>("wacc");
  const [splitRatio, setSplitRatio] = useState(48);
  const [dragging, setDragging] = useState(false);
  const draggingRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const dockItemRefs = useRef<Array<HTMLElement | null>>([]);
  const firstQuizOptionRef = useRef<HTMLButtonElement>(null);
  const [dockFocusIndex, setDockFocusIndex] = useState(0);
  const uid = useId().replace(/:/g, "");
  const lifecycleGradId = `lifecycle-arc-grad-${uid}`;

  // Interactive WACC calculator state
  const [ke, setKe] = useState(9.2);
  const [kd, setKd] = useState(5.4);
  const [debtWeight, setDebtWeight] = useState(25);
  const [taxRate, setTaxRate] = useState(25);

  // Interactive Life Cycle stage state
  const [stageId, setStageId] = useState<(typeof LIFE_CYCLE_STAGES)[number]["id"]>("mature");

  // Interactive Quiz state
  const [selectedOption, setSelectedOption] = useState<string | null>(null);

  const tab = DEMO_TABS.find((t) => t.id === activeTab) ?? DEMO_TABS[0];
  const stageIndex = Math.max(
    0,
    LIFE_CYCLE_STAGES.findIndex((item) => item.id === stageId),
  );
  const stage = LIFE_CYCLE_STAGES[stageIndex] ?? LIFE_CYCLE_STAGES[3];
  const activeArcPoint = LIFECYCLE_ARC_POINTS[stageIndex] ?? LIFECYCLE_ARC_POINTS[3];

  const equityWeight = 100 - debtWeight;
  const afterTaxKd = kd * (1 - taxRate / 100);
  const wacc = (equityWeight / 100) * ke + (debtWeight / 100) * afterTaxKd;
  const terminalGrowth = 2.5;
  const baseFcff = 120; // $M
  const spread = wacc - terminalGrowth;
  const nearBoundary = Math.abs(spread) < 0.05;
  const waccDisplay = wacc.toFixed(nearBoundary ? 3 : 2);
  const displaySpread = Math.abs(spread) < 1e-12 ? 0 : spread;
  const spreadDisplay = `${displaySpread >= 0 ? "+" : ""}${displaySpread.toFixed(nearBoundary ? 3 : 2)}%`;
  const impliedEv = spread > 0 ? (baseFcff * 100) / spread : null;

  function updateRatioFromPointer(clientX: number) {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const raw = ((clientX - rect.left) / rect.width) * 100;
    setSplitRatio(Math.round(Math.min(68, Math.max(32, raw))));
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % DEMO_TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + DEMO_TABS.length) % DEMO_TABS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = DEMO_TABS.length - 1;
    }
    if (nextIndex !== null) {
      event.preventDefault();
      setActiveTab(DEMO_TABS[nextIndex].id);
      tabRefs.current[nextIndex]?.focus();
    }
  }

  function handleDockKeyDown(event: KeyboardEvent<HTMLElement>, index: number) {
    const total = DEMO_TABS.length + 1;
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

  return (
    <section
      aria-label="Interactive Diversified Studio preview"
      className="relative mx-auto w-full max-w-[1160px]"
    >
      <h2 id={`preview-heading-${uid}`} className="sr-only">
        Interactive Diversified Studio preview
      </h2>
      {/* Main Rex Obsidian Glass Product Window */}
      <div className="rex-glass-window">
        {/* Window Titlebar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#121720]/90 px-4 py-2.5 sm:px-5">
          <div className="flex flex-wrap items-center gap-3">
            {/* Authentic Rex radial-glow traffic lights */}
            <div className="hidden items-center gap-2 sm:flex" aria-hidden="true">
              <span className="rex-traffic-dot rex-traffic-dot--close" />
              <span className="rex-traffic-dot rex-traffic-dot--min" />
              <span className="rex-traffic-dot rex-traffic-dot--zoom" />
            </div>

            <span aria-hidden="true" className="hidden h-4 w-px bg-white/[0.1] sm:block" />

            {/* Session Tablist Pills */}
            <div
              role="tablist"
              aria-label="Preview lessons"
              className="flex flex-wrap items-center gap-1.5"
            >
              {DEMO_TABS.map((item, idx) => {
                const selected = item.id === activeTab;
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      tabRefs.current[idx] = el;
                    }}
                    id={`preview-tab-${item.id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`preview-panel-${item.id}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setActiveTab(item.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                    className={cn(
                      "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors duration-[140ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff] sm:h-8",
                      selected
                        ? "border-white/[0.16] bg-white/[0.12] text-[#e6edf3] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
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

          <div className="flex items-center gap-2.5">
            <span className="hidden items-center rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 font-mono text-[11.5px] tabular-nums text-[#a6b0bc] lg:inline-flex">
              Split {splitRatio}% · {100 - splitRatio}%
            </span>
            <Link
              href={`/learn/${tab.courseSlug}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.07] px-3.5 text-[12.5px] font-medium text-[#e6edf3] transition-colors duration-[140ms] hover:border-white/[0.26] hover:bg-white/[0.13] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff] sm:h-8"
            >
              <span>Open in Studio</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#8ab0ff]" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Keep inactive aria-controls panel IDs mounted as hidden tabpanel landmarks */}
        {DEMO_TABS.filter((item) => item.id !== tab.id).map((item) => (
          <div
            key={item.id}
            id={`preview-panel-${item.id}`}
            role="tabpanel"
            aria-labelledby={`preview-tab-${item.id}`}
            hidden
            className="hidden"
          />
        ))}

        {/* Framed 2-Pane Split Preview */}
        <div
          ref={containerRef}
          id={`preview-panel-${tab.id}`}
          role="tabpanel"
          aria-labelledby={`preview-tab-${tab.id}`}
          className="flex flex-col gap-2.5 bg-[#0a0e14]/70 p-2.5 lg:flex-row lg:gap-0 lg:p-3"
        >
          {/* LEFT PANE: RAG Tutor */}
          <div
            style={{ flexBasis: `${splitRatio}%` }}
            className="flex min-w-0 flex-col rounded-[11px] border border-white/[0.08] bg-[#10151d]/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] lg:min-h-[504px] lg:shrink-0 lg:grow-0"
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
              </div>
              <span className="font-mono text-[11px] text-[#a6b0bc]">{tab.chunkCount}</span>
            </div>

            <div className="flex flex-1 flex-col justify-between gap-5 p-4 sm:p-5">
              <div className="flex flex-col gap-4">
                {/* User question */}
                <div className="rounded-[9px] border border-white/[0.08] bg-[#161b22]/90 px-3.5 py-3">
                  <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#a6b0bc]">
                    Question
                  </p>
                  <p className="mt-1 font-display text-[17px] font-semibold leading-snug tracking-[-0.015em] text-[#e6edf3]">
                    {tab.question}
                  </p>
                </div>

                {/* Completed pipeline phase chips */}
                <div className="flex flex-wrap items-center gap-1.5" aria-hidden="true">
                  {PHASES.map((phase) => (
                    <span
                      key={phase}
                      className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 font-mono text-[10.5px] text-[#a6b0bc]"
                    >
                      <Check className="h-2.5 w-2.5 text-[#3dd68c]" strokeWidth={2.5} />
                      {phase}
                    </span>
                  ))}
                </div>

                {/* Grounded Tutor Answer */}
                <div className="space-y-2.5 text-[14px] leading-[1.58] text-[#a6b0bc]">
                  <p className="font-medium text-[#e6edf3]">{tab.answerLead}</p>
                  <ul className="space-y-2 pl-4">
                    {tab.answerBullets.map((bullet) => (
                      <li
                        key={bullet}
                        className="list-disc text-[13.5px] leading-[1.55] text-[#a6b0bc] marker:text-[#8ab0ff]/80"
                      >
                        {bullet}
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Luminous Citation Pill */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#8ab0ff]/35 bg-[#8ab0ff]/10 px-3 py-1 font-mono text-[11px] font-medium text-[#8ab0ff] shadow-[0_0_16px_-6px_rgba(138,176,255,0.5)]">
                    <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{tab.citation}</span>
                  </span>
                </div>
              </div>

              {/* Interactive bottom follow-up prompt link */}
              <Link
                href={`/learn/${tab.courseSlug}?prompt=${encodeURIComponent(tab.starterPrompt)}`}
                className="group flex items-center justify-between rounded-[9px] border border-white/[0.1] bg-[#161b22]/90 px-3.5 py-2.5 text-[13.5px] text-[#a6b0bc] transition-colors duration-[140ms] hover:border-[#8ab0ff]/50 hover:bg-[#1a212c] hover:text-[#e6edf3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff]"
              >
                <span className="flex items-center gap-1 truncate">
                  <span className="truncate">Ask a follow-up in {tab.courseCode}</span>
                  <span
                    className="animate-caret inline-block h-3.5 w-[1.5px] shrink-0 bg-[#8ab0ff]"
                    aria-hidden="true"
                  />
                </span>
                <span className="ml-2 shrink-0 rounded-full bg-[#e6edf3] px-3 py-1 text-[12px] font-semibold text-[#0d1117] transition-colors duration-[140ms] group-hover:bg-white">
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
            aria-valuenow={splitRatio}
            aria-valuemin={32}
            aria-valuemax={68}
            tabIndex={0}
            onDoubleClick={() => {
              draggingRef.current = false;
              setDragging(false);
              setSplitRatio(48);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft") {
                event.preventDefault();
                setSplitRatio((r) => Math.max(32, r - 4));
              } else if (event.key === "ArrowRight") {
                event.preventDefault();
                setSplitRatio((r) => Math.min(68, r + 4));
              } else if (event.key === "Home") {
                event.preventDefault();
                setSplitRatio(32);
              } else if (event.key === "End") {
                event.preventDefault();
                setSplitRatio(68);
              } else if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setSplitRatio(48);
              }
            }}
            onPointerDown={(event) => {
              // Ignore the second press of a double-click, and do not move the
              // handle until the pointer actually drags. Updating on press shifts
              // the handle out from under the second click, so reset never fires.
              if (event.detail > 1) return;
              event.currentTarget.setPointerCapture?.(event.pointerId);
              draggingRef.current = true;
              setDragging(true);
            }}
            onPointerMove={(event) => {
              if (!draggingRef.current) return;
              updateRatioFromPointer(event.clientX);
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
            {dragging ? (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-3 z-20 whitespace-nowrap rounded-full border border-[#8ab0ff]/45 bg-[#0d1117]/95 px-2.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[#e6edf3] shadow-[0_8px_20px_rgba(0,0,0,0.65)]"
              >
                {splitRatio}% · {100 - splitRatio}%
              </span>
            ) : null}
            <span
              className={cn(
                "w-1 rounded-full transition-all duration-[140ms]",
                dragging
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
          <div className="@container flex min-w-0 flex-1 flex-col rounded-[11px] border border-white/[0.08] bg-[#10151d]/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] lg:min-h-[504px]">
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
              <span className="font-mono text-[11px] uppercase tracking-[0.05em] text-[#a6b0bc]">
                Interactive preview
              </span>
            </div>

            <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
              {activeTab === "wacc" ? (
                <div className="flex flex-col gap-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <div>
                      <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#a6b0bc]">
                        ValuationCalculator · wacc
                      </p>
                      <h3 className="mt-1 font-display text-[20px] font-semibold tracking-[-0.02em] text-[#e6edf3]">
                        Cost of Capital &amp; Implied Value
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setKe(9.2);
                        setKd(5.4);
                        setDebtWeight(25);
                        setTaxRate(25);
                      }}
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
                        {waccDisplay}%
                      </p>
                    </div>
                    <div className="min-w-0 rounded-[9px] border border-[#8ab0ff]/20 bg-[#161b22]/90 p-3 @[380px]:p-3.5">
                      <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#a6b0bc]">
                        Implied Firm Value
                      </p>
                      <p className="mt-1 font-display text-[clamp(20px,6.8cqi,30px)] font-semibold leading-none tracking-[-0.03em] text-[#8ab0ff] tabular-nums">
                        {impliedEv !== null ? (
                          `$${Math.round(impliedEv).toLocaleString("en-US")}M`
                        ) : (
                          <span className="text-[18px] text-[#a6b0bc]">WACC ≤ g</span>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Live Capital Structure Visual Bar */}
                  <div className="rounded-[9px] border border-white/[0.08] bg-[#161b22]/75 px-3.5 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
                      <span className="inline-flex items-center gap-1.5 text-[#8ab0ff]">
                        <span className="h-2 w-2 rounded-full bg-[#8ab0ff]" aria-hidden="true" />
                        Equity E/V ({equityWeight}%)
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[#b080f6]">
                        Debt D/V ({debtWeight}%)
                        <span className="h-2 w-2 rounded-full bg-[#b080f6]" aria-hidden="true" />
                      </span>
                    </div>
                    <div
                      className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-white/[0.07]"
                      aria-hidden="true"
                    >
                      <div
                        style={{ width: `${equityWeight}%` }}
                        className="h-full bg-[#8ab0ff] transition-[width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
                      />
                      <div
                        style={{ width: `${debtWeight}%` }}
                        className="h-full bg-[#b080f6] transition-[width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
                      />
                    </div>
                  </div>

                  {/* Interactive sliders */}
                  <div className="grid gap-3.5 @[360px]:grid-cols-2">
                    <label className="flex flex-col gap-1.5">
                      <span className="flex items-center justify-between text-[12.5px]">
                        <span className="text-[#a6b0bc]">Cost of Equity (Ke)</span>
                        <span className="font-mono font-medium tabular-nums text-[#e6edf3]">
                          {ke.toFixed(1)}%
                        </span>
                      </span>
                      <input
                        type="range"
                        aria-label="Cost of Equity"
                        aria-valuetext={`${ke.toFixed(1)}%`}
                        min={5}
                        max={15}
                        step={0.2}
                        value={ke}
                        onChange={(e) => setKe(Number(e.target.value))}
                        className="h-1.5 w-full cursor-pointer rounded-full bg-white/35 accent-[#8ab0ff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff] focus-visible:ring-offset-2 focus-visible:ring-offset-[#10151d]"
                      />
                    </label>

                    <label className="flex flex-col gap-1.5">
                      <span className="flex items-center justify-between text-[12.5px]">
                        <span className="text-[#a6b0bc]">Pre-tax Debt (Kd)</span>
                        <span className="font-mono font-medium tabular-nums text-[#e6edf3]">
                          {kd.toFixed(1)}%
                        </span>
                      </span>
                      <input
                        type="range"
                        aria-label="Pre-tax Cost of Debt"
                        aria-valuetext={`${kd.toFixed(1)}%`}
                        min={2}
                        max={10}
                        step={0.2}
                        value={kd}
                        onChange={(e) => setKd(Number(e.target.value))}
                        className="h-1.5 w-full cursor-pointer rounded-full bg-white/35 accent-[#8ab0ff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff] focus-visible:ring-offset-2 focus-visible:ring-offset-[#10151d]"
                      />
                    </label>

                    <label className="flex flex-col gap-1.5">
                      <span className="flex items-center justify-between text-[12.5px]">
                        <span className="text-[#a6b0bc]">Debt Weight (D/V)</span>
                        <span className="font-mono font-medium tabular-nums text-[#e6edf3]">
                          {debtWeight}%
                        </span>
                      </span>
                      <input
                        type="range"
                        aria-label="Debt Weight"
                        aria-valuetext={`${debtWeight}%`}
                        min={0}
                        max={70}
                        step={5}
                        value={debtWeight}
                        onChange={(e) => setDebtWeight(Number(e.target.value))}
                        className="h-1.5 w-full cursor-pointer rounded-full bg-white/35 accent-[#8ab0ff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff] focus-visible:ring-offset-2 focus-visible:ring-offset-[#10151d]"
                      />
                    </label>

                    <label className="flex flex-col gap-1.5">
                      <span className="flex items-center justify-between text-[12.5px]">
                        <span className="text-[#a6b0bc]">Marginal Tax Rate</span>
                        <span className="font-mono font-medium tabular-nums text-[#e6edf3]">
                          {taxRate}%
                        </span>
                      </span>
                      <input
                        type="range"
                        aria-label="Marginal Tax Rate"
                        aria-valuetext={`${taxRate}%`}
                        min={0}
                        max={40}
                        step={1}
                        value={taxRate}
                        onChange={(e) => setTaxRate(Number(e.target.value))}
                        className="h-1.5 w-full cursor-pointer rounded-full bg-white/35 accent-[#8ab0ff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff] focus-visible:ring-offset-2 focus-visible:ring-offset-[#10151d]"
                      />
                    </label>
                  </div>

                  <p className="font-mono text-[11px] text-[#a6b0bc]">
                    Assumes next-year FCFF = $120M, perpetual growth g = 2.5% (WACC − g ={" "}
                    {spreadDisplay}). After-tax Kd = {afterTaxKd.toFixed(2)}%.
                  </p>
                </div>
              ) : null}

              {activeTab === "lifecycle" ? (
                <div className="flex flex-col gap-4">
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#a6b0bc]">
                      CorporateLifeCycleMap · interactive
                    </p>
                    <h3 className="mt-1 font-display text-[20px] font-semibold tracking-[-0.02em] text-[#e6edf3]">
                      Financing &amp; Value Levers by Stage
                    </h3>
                  </div>

                  {/* 5-dot visual lifecycle arc & progress rail */}
                  <div
                    aria-hidden="true"
                    className="rounded-[9px] border border-white/[0.08] bg-[#161b22]/80 px-3.5 py-3"
                  >
                    <div className="flex items-center justify-between font-mono text-[10.5px] tabular-nums">
                      <span className="uppercase tracking-[0.08em] text-[#a6b0bc]">
                        Corporate trajectory
                      </span>
                      <span className="font-medium text-[#c49dff]">
                        0{stageIndex + 1} / 05 · {stage.label}
                      </span>
                    </div>

                    <svg
                      viewBox="0 0 320 46"
                      fill="none"
                      className="mt-2 h-11 w-full overflow-visible"
                    >
                      <defs>
                        <linearGradient id={lifecycleGradId} x1="0" y1="0" x2="1" y2="0">
                          <stop offset="0%" stopColor="#8ab0ff" />
                          <stop offset="100%" stopColor="#b080f6" />
                        </linearGradient>
                      </defs>

                      {/* Baseline reference */}
                      <line
                        x1="12"
                        y1="42"
                        x2="308"
                        y2="42"
                        stroke="rgba(255,255,255,0.08)"
                        strokeWidth="1"
                      />

                      {/* Subtle full trajectory arc */}
                      <path
                        d={LIFECYCLE_ARC_FULL_PATH}
                        stroke="rgba(255,255,255,0.14)"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />

                      {/* Completed gradient arc up to active stage */}
                      {LIFECYCLE_ARC_SEGMENTS.slice(0, stageIndex).map((segment, idx) => (
                        <path
                          key={idx}
                          d={segment}
                          stroke={`url(#${lifecycleGradId})`}
                          strokeWidth="2.5"
                          strokeLinecap="round"
                        />
                      ))}

                      {/* Vertical drop guide for selected stage */}
                      <line
                        x1={activeArcPoint.x}
                        y1={activeArcPoint.y + 6}
                        x2={activeArcPoint.x}
                        y2="42"
                        stroke="rgba(176,128,246,0.45)"
                        strokeWidth="1"
                        strokeDasharray="2 2"
                      />

                      {/* 5 stage nodes along the lifecycle curve */}
                      {LIFECYCLE_ARC_POINTS.map((pt, idx) => {
                        const isActive = idx === stageIndex;
                        const isPassed = idx < stageIndex;
                        return (
                          <g key={idx}>
                            {isActive ? (
                              <>
                                <circle cx={pt.x} cy={pt.y} r="9" fill="rgba(176,128,246,0.22)" />
                                <circle cx={pt.x} cy={pt.y} r="5.2" fill="#b080f6" />
                                <circle cx={pt.x} cy={pt.y} r="2.1" fill="#e6edf3" />
                              </>
                            ) : isPassed ? (
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r="3.6"
                                fill="#8ab0ff"
                                stroke="#10151d"
                                strokeWidth="1.25"
                              />
                            ) : (
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r="3.5"
                                fill="#10151d"
                                stroke="rgba(255,255,255,0.32)"
                                strokeWidth="1.5"
                              />
                            )}
                          </g>
                        );
                      })}
                    </svg>

                    <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-[#a6b0bc]">
                      <span>Start-Up</span>
                      <span>Maturity Peak</span>
                      <span>Decline</span>
                    </div>
                  </div>

                  {/* Interactive 5-stage selector group */}
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Life cycle stages">
                    {LIFE_CYCLE_STAGES.map((item, idx) => {
                      const active = item.id === stageId;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setStageId(item.id)}
                          className={cn(
                            "inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-medium transition-colors duration-[140ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b080f6] sm:min-h-0",
                            active
                              ? "border-[#b080f6]/70 bg-[#b080f6]/18 text-[#e6edf3] shadow-[0_0_16px_-6px_rgba(176,128,246,0.7)]"
                              : "border-white/[0.1] bg-[#161b22]/85 text-[#a6b0bc] hover:border-white/[0.24] hover:text-[#e6edf3]",
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              "font-mono text-[10.5px]",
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

                  {/* Stage levers */}
                  <div className="grid gap-2.5">
                    <div className="rounded-[9px] border border-white/[0.08] bg-[#161b22]/90 p-3.5">
                      <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#a6b0bc]">
                        Financing Mix
                      </p>
                      <p className="mt-1 text-[14.5px] font-medium text-[#e6edf3]">
                        {stage.financing}
                      </p>
                    </div>
                    <div className="rounded-[9px] border border-white/[0.08] bg-[#161b22]/90 p-3.5">
                      <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#a6b0bc]">
                        Dividend &amp; Reinvestment
                      </p>
                      <p className="mt-1 text-[14.5px] font-medium text-[#e6edf3]">
                        {stage.payout}
                      </p>
                    </div>
                    <div className="rounded-[9px] border border-[#8ab0ff]/30 bg-[#8ab0ff]/10 p-3.5">
                      <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#8ab0ff]">
                        Dominant Valuation Lever
                      </p>
                      <p className="mt-1 text-[14.5px] font-medium text-[#e6edf3]">
                        {stage.driver}
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}

              {activeTab === "quiz" ? (
                <div className="flex flex-col gap-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <div>
                      <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#a6b0bc]">
                        ConceptQuizCard · CF-201
                      </p>
                      <h3 className="mt-1 font-display text-[19px] font-semibold leading-snug tracking-[-0.015em] text-[#e6edf3]">
                        Which capital weights should be used when computing a firm&apos;s WACC?
                      </h3>
                    </div>
                    {selectedOption ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedOption(null);
                          firstQuizOptionRef.current?.focus();
                        }}
                        className="min-h-[36px] shrink-0 rounded-full border border-white/[0.14] bg-white/[0.06] px-3 py-1 font-mono text-[11px] text-[#e6edf3] transition-colors duration-[140ms] hover:border-white/[0.28] hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff] sm:min-h-0"
                      >
                        Try again
                      </button>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-2.5">
                    {QUIZ_OPTIONS.map((opt, optIdx) => {
                      const picked = selectedOption === opt.id;
                      const graded = selectedOption !== null;
                      return (
                        <button
                          key={opt.id}
                          ref={optIdx === 0 ? firstQuizOptionRef : undefined}
                          type="button"
                          aria-disabled={graded}
                          onClick={() => {
                            if (!graded) setSelectedOption(opt.id);
                          }}
                          className={cn(
                            "flex items-start gap-3 rounded-[9px] border p-3.5 text-left text-[13.5px] transition-colors duration-[140ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8ab0ff]",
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

                  <div
                    role="status"
                    aria-live="polite"
                    className={cn(
                      selectedOption
                        ? "rounded-[9px] border border-l-2 px-3.5 py-3 text-[13px] leading-relaxed text-[#d6dee7]"
                        : undefined,
                      selectedOption === "b" &&
                        "border-white/[0.08] border-l-[#3dd68c] bg-[#3dd68c]/10",
                      selectedOption &&
                        selectedOption !== "b" &&
                        "border-white/[0.08] border-l-[#ff6369] bg-[#ff6369]/10",
                    )}
                  >
                    {selectedOption ? (
                      <>
                        <span
                          className={cn(
                            "font-semibold",
                            selectedOption === "b" ? "text-[#3dd68c]" : "text-[#ff858a]",
                          )}
                        >
                          {selectedOption === "b" ? "Correct. " : "Not quite. "}
                        </span>
                        Cost of capital represents the current cost of raising funds today, so debt
                        and equity weights must reflect current market values rather than historical
                        book accounting numbers.
                      </>
                    ) : (
                      <p className="font-mono text-[11.5px] text-[#a6b0bc]">
                        Click an option above to see instant grading and course explanation.
                      </p>
                    )}
                  </div>
                </div>
              ) : null}

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3">
                <span className="hidden font-mono text-[11px] text-[#a6b0bc] lg:inline">
                  Drag center divider · Double-click to reset
                </span>
                <Link
                  href={`/learn/${tab.courseSlug}`}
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
          className="rex-glass-dock inline-flex items-center gap-1.5 bg-[#0d1117]/84 px-2.5 py-2 dark:bg-[#0d1117]/58"
        >
          {DEMO_TABS.map((item, idx) => {
            const active = item.id === activeTab;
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
                  setActiveTab(item.id);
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
              </button>
            );
          })}

          <span aria-hidden="true" className="mx-1 h-7 w-px bg-white/15" />

          <Link
            ref={(el) => {
              dockItemRefs.current[DEMO_TABS.length] = el;
            }}
            href={`/learn/${tab.courseSlug}`}
            tabIndex={dockFocusIndex === DEMO_TABS.length ? 0 : -1}
            onFocus={() => setDockFocusIndex(DEMO_TABS.length)}
            onKeyDown={(e) => handleDockKeyDown(e, DEMO_TABS.length)}
            aria-label={`Launch ${tab.label} in full Studio`}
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
