"use client";

import Link from "next/link";
import { ArrowUpRight, Check, GripVertical, Sparkles } from "lucide-react";
import { useRef, useState } from "react";
import { cn } from "@/components/workspace/cn";

type DemoTabId = "wacc" | "lifecycle" | "quiz";

type DemoTab = {
  id: DemoTabId;
  label: string;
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
 * Interactive 1240px Swiss app mockup of Diversified's resizable 2-pane Lesson Studio.
 * Visitors can switch lessons, drag the center split divider, slide WACC inputs,
 * explore life-cycle stages, and grade a live quiz right on the landing page.
 */
export function HeroStudioPreview() {
  const [activeTab, setActiveTab] = useState<DemoTabId>("wacc");
  const [splitRatio, setSplitRatio] = useState(48);
  const [dragging, setDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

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
  const stage =
    LIFE_CYCLE_STAGES.find((item) => item.id === stageId) ?? LIFE_CYCLE_STAGES[3];

  const equityWeight = 100 - debtWeight;
  const afterTaxKd = kd * (1 - taxRate / 100);
  const wacc = (equityWeight / 100) * ke + (debtWeight / 100) * afterTaxKd;
  const terminalGrowth = 2.5;
  const baseFcff = 120; // $M
  const impliedEv = wacc > terminalGrowth ? (baseFcff * 100) / (wacc - terminalGrowth) : 0;

  function updateRatioFromPointer(clientX: number) {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const raw = ((clientX - rect.left) / rect.width) * 100;
    setSplitRatio(Math.round(Math.min(68, Math.max(32, raw))));
  }

  return (
    <section
      aria-label="Interactive Diversified Studio preview"
      className="mt-12 overflow-hidden rounded-[12px] bg-[var(--frame)] shadow-[var(--shadow-frame)] lg:mt-[76px]"
    >
      {/* Top Studio Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] bg-[var(--paper)] px-4 py-3 sm:px-5">
        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-1.5 sm:flex" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--dim)]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--dim)]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--dim)]" />
          </div>

          <div
            role="tablist"
            aria-label="Preview lessons"
            className="flex flex-wrap items-center gap-1.5"
          >
            {DEMO_TABS.map((item) => {
              const selected = item.id === activeTab;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(item.id)}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-[7px] border px-3 text-[13px] font-medium transition-colors duration-[140ms]",
                    selected
                      ? "border-[var(--ink)] bg-[var(--fill)] text-[var(--on-fill)]"
                      : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--ink)] hover:text-[var(--ink)]",
                  )}
                >
                  <span className="font-mono text-[11px] opacity-70">{item.courseCode}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span
            className="hidden font-mono text-[11.5px] tabular-nums text-[var(--muted)] lg:inline-flex"
            aria-label="Current preview split ratio"
          >
            Split {splitRatio}% · {100 - splitRatio}%
          </span>
          <Link
            href={`/learn/${tab.courseSlug}`}
            className="inline-flex h-8 items-center gap-1 rounded-[7px] border border-[var(--line)] bg-[var(--paper)] px-3 text-[12.5px] font-semibold text-[var(--ink)] transition-colors duration-[140ms] hover:border-[var(--ink)]"
          >
            <span>Open in Studio</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Framed 2-Pane Split Preview */}
      <div
        ref={containerRef}
        className="flex flex-col gap-2 bg-[var(--wash)] p-2.5 lg:flex-row lg:gap-0 lg:p-3"
      >
        {/* LEFT PANE: RAG Tutor */}
        <div
          style={{ flexBasis: `${splitRatio}%` }}
          className="flex min-w-0 flex-col rounded-[10px] border border-[var(--line)] bg-[var(--paper)] lg:min-h-[470px] lg:shrink-0 lg:grow-0"
        >
          <div className="flex items-center justify-between border-b border-[var(--rule)] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[var(--logo-blue)]" aria-hidden="true" />
              <span className="font-mono text-[11.5px] font-medium uppercase tracking-[0.06em] text-[var(--ink)]">
                RAG Tutor
              </span>
            </div>
            <span className="font-mono text-[11px] text-[var(--muted)]">{tab.chunkCount}</span>
          </div>

          <div className="flex flex-1 flex-col justify-between gap-5 p-4 sm:p-5">
            <div className="flex flex-col gap-4">
              {/* User question */}
              <div className="rounded-[8px] border border-[var(--rule)] bg-[var(--wash)] px-3.5 py-2.5">
                <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--muted)]">
                  Question
                </p>
                <p className="mt-1 font-display text-[17px] font-semibold leading-snug tracking-[-0.015em] text-[var(--ink)]">
                  {tab.question}
                </p>
              </div>

              {/* Completed phase chips */}
              <div className="flex flex-wrap items-center gap-1.5" aria-hidden="true">
                {PHASES.map((phase) => (
                  <span
                    key={phase}
                    className="inline-flex items-center gap-1 rounded-[5px] border border-[var(--rule)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--muted)]"
                  >
                    <Check className="h-2.5 w-2.5 text-[var(--blue)]" />
                    {phase}
                  </span>
                ))}
              </div>

              {/* Grounded Tutor Answer */}
              <div className="space-y-2.5 text-[14px] leading-[1.55] text-[var(--ink-2)]">
                <p className="font-medium text-[var(--ink)]">{tab.answerLead}</p>
                <ul className="space-y-1.5 pl-4">
                  {tab.answerBullets.map((bullet) => (
                    <li key={bullet} className="list-disc text-[13.5px] text-[var(--muted)]">
                      {bullet}
                    </li>
                  ))}
                </ul>
              </div>

              {/* Citation chip */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--blue)]/30 bg-[var(--blue-wash)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--blue)]">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  {tab.citation}
                </span>
              </div>
            </div>

            {/* Pinned mock composer */}
            <Link
              href={`/learn/${tab.courseSlug}?prompt=${encodeURIComponent(tab.starterPrompt)}`}
              className="group flex items-center justify-between rounded-[8px] border border-[var(--line)] bg-[var(--paper)] px-3.5 py-2.5 text-[13.5px] text-[var(--muted)] transition-colors duration-[140ms] hover:border-[var(--ink)] hover:text-[var(--ink)]"
            >
              <span className="flex items-center gap-1 truncate">
                <span>Ask a follow-up in {tab.courseCode}</span>
                <span
                  className="animate-caret inline-block h-3.5 w-[1.5px] bg-[var(--blue)]"
                  aria-hidden="true"
                />
              </span>
              <span className="ml-2 shrink-0 rounded-[6px] bg-[var(--fill)] px-2.5 py-1 text-[12px] font-semibold text-[var(--on-fill)] transition-colors group-hover:bg-[var(--fill-hover)]">
                Try live
              </span>
            </Link>
          </div>
        </div>

        {/* INTERACTIVE SPLIT HANDLE (Desktop) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize preview panes"
          aria-valuenow={splitRatio}
          aria-valuemin={32}
          aria-valuemax={68}
          tabIndex={0}
          onDoubleClick={() => setSplitRatio(48)}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") {
              event.preventDefault();
              setSplitRatio((r) => Math.max(32, r - 4));
            } else if (event.key === "ArrowRight") {
              event.preventDefault();
              setSplitRatio((r) => Math.min(68, r + 4));
            } else if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              setSplitRatio(48);
            }
          }}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            setDragging(true);
            updateRatioFromPointer(event.clientX);
          }}
          onPointerMove={(event) => {
            if (!dragging) return;
            updateRatioFromPointer(event.clientX);
          }}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)}
          className="group relative hidden w-3 shrink-0 cursor-col-resize select-none items-center justify-center lg:flex"
          title="Drag to resize panes · Double-click to reset"
        >
          <span
            className={cn(
              "h-12 w-1 rounded-full transition-colors duration-[140ms]",
              dragging
                ? "bg-[var(--blue)]"
                : "bg-[var(--line)] group-hover:bg-[var(--ink)]",
            )}
          />
          <GripVertical
            className="pointer-events-none absolute h-3.5 w-3.5 text-[var(--faint)] opacity-0 transition-opacity group-hover:opacity-100"
            aria-hidden="true"
          />
        </div>

        {/* RIGHT PANE: Interactive A2UI Widget Preview */}
        <div className="flex min-w-0 flex-1 flex-col rounded-[10px] border border-[var(--line)] bg-[var(--paper)] lg:min-h-[470px]">
          <div className="flex items-center justify-between border-b border-[var(--rule)] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[var(--logo-orange)]" aria-hidden="true" />
              <span className="font-mono text-[11.5px] font-medium uppercase tracking-[0.06em] text-[var(--ink)]">
                A2UI Widget Stage
              </span>
            </div>
            <span className="font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--muted)]">
              Interactive preview
            </span>
          </div>

          <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
            {activeTab === "wacc" ? (
              <div className="flex flex-col gap-5">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                      ValuationCalculator · wacc
                    </p>
                    <h3 className="mt-1 font-display text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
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
                    className="rounded-[6px] border border-[var(--line)] px-2.5 py-1 font-mono text-[11px] text-[var(--ink-2)] transition-colors hover:border-[var(--ink)] hover:text-[var(--ink)]"
                  >
                    Reset
                  </button>
                </div>

                {/* Live computed outputs */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-[8px] border border-[var(--rule)] bg-[var(--wash)] p-3.5">
                    <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                      Computed WACC
                    </p>
                    <p
                      data-testid="preview-wacc-value"
                      className="mt-1 font-display text-[30px] font-semibold leading-none tracking-[-0.03em] text-[var(--ink)] tabular-nums"
                    >
                      {wacc.toFixed(2)}%
                    </p>
                  </div>
                  <div className="rounded-[8px] border border-[var(--rule)] bg-[var(--wash)] p-3.5">
                    <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                      Implied Firm Value
                    </p>
                    <p className="mt-1 font-display text-[30px] font-semibold leading-none tracking-[-0.03em] text-[var(--blue)] tabular-nums">
                      ${Math.round(impliedEv).toLocaleString()}M
                    </p>
                  </div>
                </div>

                {/* Interactive sliders */}
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <label className="flex flex-col gap-1.5">
                    <span className="flex items-center justify-between text-[12.5px]">
                      <span className="text-[var(--ink-2)]">Cost of Equity (Ke)</span>
                      <span className="font-mono font-medium tabular-nums text-[var(--ink)]">
                        {ke.toFixed(1)}%
                      </span>
                    </span>
                    <input
                      type="range"
                      aria-label="Cost of Equity"
                      min={5}
                      max={15}
                      step={0.2}
                      value={ke}
                      onChange={(e) => setKe(Number(e.target.value))}
                      className="h-1.5 w-full cursor-pointer accent-[var(--ink)]"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="flex items-center justify-between text-[12.5px]">
                      <span className="text-[var(--ink-2)]">Pre-tax Debt (Kd)</span>
                      <span className="font-mono font-medium tabular-nums text-[var(--ink)]">
                        {kd.toFixed(1)}%
                      </span>
                    </span>
                    <input
                      type="range"
                      aria-label="Pre-tax Cost of Debt"
                      min={2}
                      max={10}
                      step={0.2}
                      value={kd}
                      onChange={(e) => setKd(Number(e.target.value))}
                      className="h-1.5 w-full cursor-pointer accent-[var(--ink)]"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="flex items-center justify-between text-[12.5px]">
                      <span className="text-[var(--ink-2)]">Debt Weight (D/V)</span>
                      <span className="font-mono font-medium tabular-nums text-[var(--ink)]">
                        {debtWeight}%
                      </span>
                    </span>
                    <input
                      type="range"
                      aria-label="Debt Weight"
                      min={0}
                      max={70}
                      step={5}
                      value={debtWeight}
                      onChange={(e) => setDebtWeight(Number(e.target.value))}
                      className="h-1.5 w-full cursor-pointer accent-[var(--ink)]"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="flex items-center justify-between text-[12.5px]">
                      <span className="text-[var(--ink-2)]">Marginal Tax Rate</span>
                      <span className="font-mono font-medium tabular-nums text-[var(--ink)]">
                        {taxRate}%
                      </span>
                    </span>
                    <input
                      type="range"
                      aria-label="Marginal Tax Rate"
                      min={0}
                      max={40}
                      step={1}
                      value={taxRate}
                      onChange={(e) => setTaxRate(Number(e.target.value))}
                      className="h-1.5 w-full cursor-pointer accent-[var(--ink)]"
                    />
                  </label>
                </div>

                <p className="font-mono text-[11px] text-[var(--muted)]">
                  Assumes next-year FCFF = $120M, perpetual growth g = 2.5%. After-tax Kd ={" "}
                  {afterTaxKd.toFixed(2)}%.
                </p>
              </div>
            ) : null}

            {activeTab === "lifecycle" ? (
              <div className="flex flex-col gap-5">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                    CorporateLifeCycleMap · interactive
                  </p>
                  <h3 className="mt-1 font-display text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                    Financing &amp; Value Levers by Stage
                  </h3>
                </div>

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
                          "inline-flex items-center gap-1.5 rounded-[7px] border px-2.5 py-1.5 text-[12.5px] font-medium transition-colors duration-[140ms]",
                          active
                            ? "border-[var(--ink)] bg-[var(--fill)] text-[var(--on-fill)]"
                            : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--ink)]",
                        )}
                      >
                        <span className="font-mono text-[10.5px] opacity-70">0{idx + 1}</span>
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="grid gap-3">
                  <div className="rounded-[8px] border border-[var(--rule)] bg-[var(--wash)] p-3.5">
                    <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                      Financing Mix
                    </p>
                    <p className="mt-1 text-[14.5px] font-medium text-[var(--ink)]">
                      {stage.financing}
                    </p>
                  </div>
                  <div className="rounded-[8px] border border-[var(--rule)] bg-[var(--wash)] p-3.5">
                    <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                      Dividend &amp; Reinvestment
                    </p>
                    <p className="mt-1 text-[14.5px] font-medium text-[var(--ink)]">
                      {stage.payout}
                    </p>
                  </div>
                  <div className="rounded-[8px] border border-[var(--blue)]/30 bg-[var(--blue-wash)] p-3.5">
                    <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--blue)]">
                      Dominant Valuation Lever
                    </p>
                    <p className="mt-1 text-[14.5px] font-medium text-[var(--ink)]">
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
                    <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                      ConceptQuizCard · CF-201
                    </p>
                    <h3 className="mt-1 font-display text-[19px] font-semibold leading-snug tracking-[-0.015em] text-[var(--ink)]">
                      Which capital weights should be used when computing a firm&apos;s WACC?
                    </h3>
                  </div>
                  {selectedOption ? (
                    <button
                      type="button"
                      onClick={() => setSelectedOption(null)}
                      className="shrink-0 rounded-[6px] border border-[var(--line)] px-2.5 py-1 font-mono text-[11px] text-[var(--ink-2)] hover:border-[var(--ink)]"
                    >
                      Try again
                    </button>
                  ) : null}
                </div>

                <div className="flex flex-col gap-2">
                  {QUIZ_OPTIONS.map((opt) => {
                    const picked = selectedOption === opt.id;
                    const graded = selectedOption !== null;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={graded}
                        onClick={() => setSelectedOption(opt.id)}
                        className={cn(
                          "flex items-start gap-3 rounded-[8px] border p-3 text-left text-[13.5px] transition-colors duration-[140ms]",
                          !graded &&
                            "border-[var(--line)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--ink)]",
                          graded &&
                            opt.correct &&
                            "border-[var(--positive)] bg-[var(--positive)]/10 text-[var(--ink)]",
                          graded &&
                            picked &&
                            !opt.correct &&
                            "border-[var(--danger)] bg-[var(--danger)]/10 text-[var(--ink)]",
                          graded &&
                            !picked &&
                            !opt.correct &&
                            "border-[var(--rule)] bg-[var(--wash)] text-[var(--muted)] opacity-65",
                        )}
                      >
                        <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border border-[var(--line)] font-mono text-[11px] uppercase">
                          {opt.id}
                        </span>
                        <span className="leading-snug">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>

                {selectedOption ? (
                  <div className="rounded-[8px] border-l-2 border-[var(--blue)] bg-[var(--blue-wash)] px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--ink-2)]">
                    <span className="font-semibold text-[var(--ink)]">
                      {selectedOption === "b" ? "Correct. " : "Not quite. "}
                    </span>
                    Cost of capital represents the current cost of raising funds today, so debt and
                    equity weights must reflect current market values rather than historical book
                    accounting numbers.
                  </div>
                ) : (
                  <p className="font-mono text-[11.5px] text-[var(--muted)]">
                    Click an option above to see instant grading and course explanation.
                  </p>
                )}
              </div>
            ) : null}

            <div className="mt-5 flex items-center justify-between border-t border-[var(--rule)] pt-3">
              <span className="font-mono text-[11px] text-[var(--muted)]">
                Drag center divider · Double-click to reset
              </span>
              <Link
                href={`/learn/${tab.courseSlug}`}
                className="text-[13px] font-medium text-[var(--blue)] hover:text-[var(--blue-deep)] hover:underline"
              >
                Launch full lesson →
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
