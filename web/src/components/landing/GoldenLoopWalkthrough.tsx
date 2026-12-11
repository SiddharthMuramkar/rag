"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import {
  Activity,
  Award,
  CheckCircle2,
  HelpCircle,
  Radio,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  type LucideIcon,
} from "lucide-react";
import { VisionPill } from "@/components/brand/BrandMark";
import { cn } from "@/components/workspace/cn";

type LoopStepId =
  | "auto-welcome"
  | "live-streaming"
  | "interactive-experiment"
  | "confusion-breaker"
  | "graded-mastery";

type SseEventType =
  | "phase"
  | "answer_delta"
  | "sources"
  | "adaptive_widget"
  | "a2ui"
  | "done";

const ALL_SSE_EVENTS: readonly {
  id: SseEventType;
  label: string;
  accent: string;
}[] = [
  { id: "phase", label: "phase", accent: "#8ab0ff" },
  { id: "answer_delta", label: "answer_delta", accent: "#b080f6" },
  { id: "sources", label: "sources", accent: "#3dd68c" },
  { id: "adaptive_widget", label: "adaptive_widget", accent: "#e070b4" },
  { id: "a2ui", label: "a2ui", accent: "#ff8b5d" },
  { id: "done", label: "done", accent: "#3dd68c" },
];

type WireFramePreview = {
  event: SseEventType;
  payload: string;
};

type LoopStepSpec = {
  id: LoopStepId;
  code: string;
  title: string;
  heading: string;
  summary: string;
  endpoint: string;
  triggerTag: string;
  accent: string;
  icon: LucideIcon;
  activeEvents: readonly SseEventType[];
  learnerView: string;
  backendGuarantee: string;
  frames: readonly WireFramePreview[];
};

const LOOP_STEPS: readonly LoopStepSpec[] = [
  {
    id: "auto-welcome",
    code: "01",
    title: "Auto-Welcome",
    heading: "01 · Auto-Welcome",
    summary:
      "Opening any lesson immediately triggers a contextual welcome (welcome_lesson) with your learning objective and the initial A2UI lab pre-loaded on the right pane.",
    endpoint: "POST /api/course/lessons/{lesson_id}/turn · action=welcome_lesson",
    triggerTag: "welcome_lesson",
    accent: "#8ab0ff",
    icon: Sparkles,
    activeEvents: ["phase", "a2ui"],
    learnerView:
      "Warm greeting for Corporate Finance Lesson 4, a 2-bullet objective roadmap, and the WACC calculator mounted with zero manual start wall.",
    backendGuarantee:
      "PedagogyHooksCapability tailors beginner instructions per lesson step while a2ui_widget_composer_agent validates the initial Zod surface.",
    frames: [
      {
        event: "phase",
        payload: `{
  "phase": "composing_ui",
  "action": "welcome_lesson",
  "course_slug": "corporate-finance",
  "lesson_id": "cf-04-cost-of-debt-and-wacc",
  "step_id": "cf-04-cost-of-debt-and-wacc--s3"
}`,
      },
      {
        event: "a2ui",
        payload: `{
  "surfaceId": "widgets-surface",
  "protocol": "1.0",
  "component": "ValuationCalculator",
  "props": { "preset": "wacc", "debtWeight": 0.25, "costOfEquity": 9.8, "costOfDebt": 5.4, "taxRate": 0.25 }
}`,
      },
    ],
  },
  {
    id: "live-streaming",
    code: "02",
    title: "Live Streaming & KaTeX",
    heading: "02 · Live Streaming & KaTeX",
    summary:
      "The SSE stream emits phase milestones, incremental answer_delta tokens, and publication-grade KaTeX equations with zero inline citation clutter — while retrieved chunks land in sources and verified slide cards render in sources-surface.",
    endpoint: "POST /api/course/lessons/{lesson_id}/turn · text/event-stream",
    triggerTag: "answer_delta + KaTeX",
    accent: "#b080f6",
    icon: Radio,
    activeEvents: ["phase", "answer_delta", "sources", "a2ui"],
    learnerView:
      "Smooth word-by-word explanation with crisp KaTeX math and separated slide provenance cards underneath the prose.",
    backendGuarantee:
      "GroundingGuardrailCapability strips accidental bracketed citations and validates every used excerpt index against retrieved Damodaran chunks.",
    frames: [
      {
        event: "phase",
        payload: `{ "phase": "generating", "model": "deepseek-ai/DeepSeek-V4.1-Flash", "excerpts": 4 }`,
      },
      {
        event: "answer_delta",
        payload: `{
  "delta": "Weight equity and debt by current market values:\\n$$\\\\text{WACC} = \\\\frac{E}{D+E}K_e + \\\\frac{D}{D+E}K_d(1-t)$$"
}`,
      },
      {
        event: "sources",
        payload: `{
  "used_indices": [0, 1],
  "chunks": [
    { "course": "VAL-301", "label": "Valuation · Session 04 · Slide 18", "rerank_score": 0.98 },
    { "course": "CF-201", "label": "Corporate Finance · Session 05 · Slide 24", "rerank_score": 0.95 }
  ]
}`,
      },
      {
        event: "a2ui",
        payload: `{
  "surfaceId": "sources-surface",
  "messages": [
    { "component": "SourceCitationCard", "used_indices": [0, 1] }
  ]
}`,
      },
    ],
  },
  {
    id: "interactive-experiment",
    code: "03",
    title: "Interactive Experiment",
    heading: "03 · Interactive Experiment",
    summary:
      "Manipulate sliders, sensitivity matrices, or SVG curves on the right pane, then click \"Share with Tutor ->\" to dispatch a widget_interaction turn (A2UI report_widget_interaction) with exact widget_state deltas.",
    endpoint: "POST /api/course/lessons/{lesson_id}/turn · action=widget_interaction (A2UI: report_widget_interaction)",
    triggerTag: "widget_interaction",
    accent: "#ff8b5d",
    icon: SlidersHorizontal,
    activeEvents: ["phase", "answer_delta", "a2ui"],
    learnerView:
      "Deterministic TypeScript calculators update WACC and Implied EV instantly; clicking Share with Tutor triggers a reaction to your exact before/after numbers.",
    backendGuarantee:
      "Every slider and sensitivity grid runs deterministic calculators.ts math — never LLM mental arithmetic — and feeds exact deltas to the tutor.",
    frames: [
      {
        event: "phase",
        payload: `{
  "phase": "generating",
  "action": "widget_interaction",
  "a2ui_action": "report_widget_interaction",
  "widget_state": { "widget": "ValuationCalculator", "debtWeight": { "before": 0.25, "after": 0.40 }, "waccDeltaBps": -38 }
}`,
      },
      {
        event: "answer_delta",
        payload: `{
  "delta": "Raising market debt weight from 25% to 40% lowered WACC by 38 bps because the after-tax debt shield outweighs distress costs at this tier."
}`,
      },
      {
        event: "a2ui",
        payload: `{
  "surfaceId": "widgets-surface",
  "interaction_logged": true,
  "ready_to_advance": true
}`,
      },
    ],
  },
  {
    id: "confusion-breaker",
    code: "04",
    title: "Confusion-Breaker Swap",
    heading: "04 · Confusion-Breaker Swap",
    summary:
      "Click \"I don't understand\" to send a still_confused turn (A2UI request_simpler_widget): AdaptiveConfusionCapability detects confusion, simplifies prose with an everyday analogy, and swaps the widget stage via adaptive_widget.",
    endpoint: "POST /api/course/lessons/{lesson_id}/turn · action=still_confused (A2UI: request_simpler_widget)",
    triggerTag: "still_confused",
    accent: "#e070b4",
    icon: HelpCircle,
    activeEvents: ["adaptive_widget", "answer_delta", "a2ui"],
    learnerView:
      "Dense algebraic controls yield to a plain-English coffee-shop analogy and an interactive ConceptBreakdownMap highlighting inputs, drivers, and pitfalls.",
    backendGuarantee:
      "AdaptiveConfusionCapability deterministically enforces AdaptiveWidgetDirective so a confused learner always receives a simpler visual widget.",
    frames: [
      {
        event: "adaptive_widget",
        payload: `{
  "triggered": true,
  "action": "still_confused",
  "a2ui_action": "request_simpler_widget",
  "trigger": "explicit_button",
  "previous_widget": "ValuationCalculator",
  "widget": "ConceptBreakdownMap",
  "simplification_angle": "analogy_map",
  "focus_concept": "Market-Value WACC Weights",
  "reason": "Replaces multi-slider math with a plain-English visual flow."
}`,
      },
      {
        event: "a2ui",
        payload: `{
  "surfaceId": "widgets-surface",
  "component": "ConceptBreakdownMap",
  "nodes": ["Today's Market Price", "Blended Financing Rate", "Book Value Pitfall"]
}`,
      },
    ],
  },
  {
    id: "graded-mastery",
    code: "05",
    title: "Graded Mastery & Remediation",
    heading: "05 · Graded Mastery & Remediation",
    summary:
      "Complete the real Damodaran LessonAssessmentCard; scoring >= 75% unlocks the next lesson and syncs to Neon Postgres, while missed items link straight back to exact concept steps.",
    endpoint: "POST /api/course/assessment/grade · WorkOS + Neon Postgres",
    triggerTag: ">= 75% unlock",
    accent: "#3dd68c",
    icon: Award,
    activeEvents: ["a2ui", "done"],
    learnerView:
      "4–5 keyed post-class MCQs and numeric checks graded immediately, unlocking Lesson 5 (NPV & IRR) or launching targeted step remediation.",
    backendGuarantee:
      "WorkOS AuthKit identity is HMAC-SHA256 verified at the BFF and persisted per user.id in Neon Postgres (with SQLite parity offline).",
    frames: [
      {
        event: "a2ui",
        payload: `{
  "surfaceId": "widgets-surface",
  "component": "LessonAssessmentCard",
  "score": 0.80,
  "pass_threshold": 0.75,
  "passed": true,
  "missed_remediation": [{ "question_id": "q4", "remediation_step_id": "cf-04-cost-of-debt-and-wacc--s2" }]
}`,
      },
      {
        event: "done",
        payload: `{
  "status": "mastered",
  "unlocked_lesson_id": "cf-05-investment-returns-npv-irr",
  "persistence": "neon-postgres",
  "auth": "workos-authkit-hmac"
}`,
      },
    ],
  },
];

function getEventAccent(eventType: SseEventType): string {
  return ALL_SSE_EVENTS.find((ev) => ev.id === eventType)?.accent ?? "#8ab0ff";
}

export function GoldenLoopWalkthrough() {
  const baseId = useId();
  const [activeStepId, setActiveStepId] = useState<LoopStepId>("auto-welcome");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const activeIndex = Math.max(
    0,
    LOOP_STEPS.findIndex((step) => step.id === activeStepId),
  );
  const activeStep = LOOP_STEPS[activeIndex] ?? LOOP_STEPS[0];

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const total = LOOP_STEPS.length;
    let nextIndex: number | null = null;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      nextIndex = (index + 1) % total;
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      nextIndex = (index - 1 + total) % total;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = total - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      setActiveStepId(LOOP_STEPS[nextIndex].id);
      tabRefs.current[nextIndex]?.focus();
    }
  }

  return (
    <section
      aria-label="Golden learner loop walkthrough"
      className="rex-pane px-[var(--pane-inset)] py-[clamp(3rem,5.5vw,4.75rem)]"
    >
      <div className="mx-auto w-full max-w-[1240px]">
        {/* Editorial Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-[48rem]">
            <div className="flex flex-wrap items-center gap-2.5">
              <VisionPill>The Golden Learner Loop</VisionPill>
              <span className="inline-flex h-[24px] items-center rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-2.5 font-mono text-[11px] leading-none tracking-[0.02em] text-[var(--muted)]">
                5 wire stages inside a lesson turn
              </span>
            </div>

            <div className="rex-lead-in mt-5 font-display text-[clamp(1.45rem,2.4vw,2.1rem)] font-normal leading-[1.24] tracking-[-0.025em]">
              <h2 className="rex-lead-head">
                Inside a real Diversified lesson turn.
              </h2>
              <p>
                Not a passive video dump or a disconnected chatbot — every step pairs streamed
                Damodaran pedagogy with interactive pure-SVG labs and real exam mastery gates.
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-3 py-1.5 font-mono text-[11.5px] text-[var(--ink-2)]">
            <Activity className="h-3.5 w-3.5 text-[var(--positive)]" aria-hidden="true" />
            <span>Sample lesson: CF-201 · Lesson 04 (WACC)</span>
          </div>
        </div>

        {/* Interactive 2-Column Walkthrough Grid */}
        <div className="mt-9 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] lg:items-start lg:gap-8">
          {/* LEFT: 5 Clickable Step Tabs */}
          <div
            role="tablist"
            aria-label="Lesson turn walkthrough steps"
            aria-orientation="vertical"
            className="flex flex-col gap-2.5"
          >
            {LOOP_STEPS.map((step, index) => {
              const isSelected = step.id === activeStep.id;
              const Icon = step.icon;
              return (
                <button
                  key={step.id}
                  ref={(node) => {
                    tabRefs.current[index] = node;
                  }}
                  id={`${baseId}-step-tab-${step.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={`${baseId}-wire-panel`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setActiveStepId(step.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, index)}
                  className={cn(
                    "group relative flex w-full cursor-pointer flex-col gap-2 rounded-[12px] border p-4 text-left transition-[background-color,border-color,box-shadow] duration-150 motion-reduce:transition-none",
                    isSelected
                      ? "border-[var(--ink)] bg-[var(--paper)] shadow-sm"
                      : "border-[var(--rule)] bg-[var(--paper)]/70 hover:border-[var(--line)] hover:bg-[var(--paper)]",
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2.5">
                      <span
                        className={cn(
                          "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] border transition-colors",
                          isSelected
                            ? "border-transparent bg-[var(--fill)] text-[var(--on-fill)]"
                            : "border-[var(--rule)] bg-[var(--fill-soft)] text-[var(--ink-2)] group-hover:text-[var(--ink)]",
                        )}
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <span className="font-display text-[15.5px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
                        {step.heading}
                      </span>
                    </span>

                    <span className="inline-flex items-center rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--ink-2)]">
                      {step.triggerTag}
                    </span>
                  </div>

                  <p className="pl-[38px] text-[13.5px] leading-[1.52] text-[var(--ink-2)]">
                    {step.summary}
                  </p>

                  <div className="flex flex-wrap items-center gap-1.5 pl-[38px] pt-0.5">
                    <span className="font-mono text-[10.5px] uppercase tracking-[0.05em] text-[var(--muted)]">
                      SSE frames:
                    </span>
                    {step.activeEvents.map((ev) => (
                      <span
                        key={ev}
                        className={cn(
                          "rounded-[5px] border px-1.5 py-0.5 font-mono text-[10.5px]",
                          isSelected
                            ? "border-[var(--line)] bg-[var(--fill-soft-hover)] font-medium text-[var(--ink)]"
                            : "border-[var(--rule)] bg-[var(--fill-soft)] text-[var(--muted)]",
                        )}
                      >
                        {ev}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>

          {/* RIGHT: Sleek Dark Monospace SSE Wire Event Inspector */}
          <div
            id={`${baseId}-wire-panel`}
            role="tabpanel"
            aria-labelledby={`${baseId}-step-tab-${activeStep.id}`}
            aria-live="polite"
            className="scoped-obsidian flex min-w-0 flex-col overflow-hidden rounded-[14px] border border-white/[0.12] bg-[#0a0d12] text-[#e6edf3] shadow-[0_24px_48px_-24px_rgba(11,13,18,0.45)] lg:sticky lg:top-[72px]"
          >
            {/* Inspector Chrome Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#10141b] px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="rex-live-dot" aria-hidden="true" />
                <Terminal className="h-3.5 w-3.5 shrink-0 text-[#8ab0ff]" aria-hidden="true" />
                <span className="truncate font-mono text-[11.5px] text-[#e6edf3]">
                  SSE Wire Event Inspector
                </span>
              </div>
              <span className="rounded-full border border-white/[0.12] bg-[#0a0d12] px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-[#a4adb8]">
                Step {activeStep.code} / 05
              </span>
            </div>

            {/* Active Endpoint & 6-Event Wire Signal Rail */}
            <div className="border-b border-white/[0.08] bg-[#0d1117] px-4 py-3">
              <p className="font-mono text-[11px] text-[#a4adb8]">{activeStep.endpoint}</p>
              <div
                aria-label="SSE event types highlighted for this step"
                className="mt-2.5 flex flex-wrap items-center gap-1.5"
              >
                {ALL_SSE_EVENTS.map((ev) => {
                  const isLit = activeStep.activeEvents.includes(ev.id);
                  return (
                    <span
                      key={ev.id}
                      data-active={isLit ? "true" : "false"}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] transition-colors duration-150 motion-reduce:transition-none",
                        isLit
                          ? "border-white/25 bg-white/[0.08] font-medium text-[#e6edf3]"
                          : "border-white/[0.07] bg-transparent text-[#7d8590]",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor: isLit ? ev.accent : "#484f58",
                        }}
                      />
                      <span>{ev.label}</span>
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Streamed SSE Frame Previews */}
            <div className="flex flex-col gap-3 p-4">
              {activeStep.frames.map((frame, frameIdx) => {
                const accent = getEventAccent(frame.event);
                return (
                  <div
                    key={`${activeStep.id}-${frame.event}-${frameIdx}`}
                    className="overflow-hidden rounded-[10px] border border-white/[0.09] bg-[#13161b]"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] bg-[#0f1318] px-3 py-1.5 font-mono text-[11px]">
                      <span className="inline-flex items-center gap-2">
                        <span className="text-[#858d96]">event:</span>
                        <span className="font-semibold" style={{ color: accent }}>
                          {frame.event}
                        </span>
                      </span>
                      <span className="text-[10.5px] text-[#a4adb8]">JSON frame</span>
                    </div>
                    <pre className="overflow-x-auto px-3.5 py-2.5 font-mono text-[11.5px] leading-[1.58] text-[#e6edf3]">
                      <code>{`data: ${frame.payload}`}</code>
                    </pre>
                  </div>
                );
              })}
            </div>

            {/* Learner View vs Backend Guarantee Footer */}
            <div className="grid grid-cols-1 gap-3 border-t border-white/[0.08] bg-[#0d1117] p-4 sm:grid-cols-2">
              <div className="rounded-[10px] border border-white/[0.08] bg-[#13161b] p-3">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#8ab0ff]">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  What you see in studio
                </span>
                <p className="mt-1.5 text-[12.5px] leading-[1.5] text-[#c8d1dc]">
                  {activeStep.learnerView}
                </p>
              </div>
              <div className="rounded-[10px] border border-white/[0.08] bg-[#13161b] p-3">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#3dd68c]">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Engineering guarantee
                </span>
                <p className="mt-1.5 text-[12.5px] leading-[1.5] text-[#c8d1dc]">
                  {activeStep.backendGuarantee}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
