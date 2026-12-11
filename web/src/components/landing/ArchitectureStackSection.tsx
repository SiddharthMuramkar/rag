"use client";

import Link from "next/link";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import {
  ArrowUpRight,
  BookOpenCheck,
  Calculator,
  Check,
  CloudCheck,
  Cpu,
  Database,
  Layers,
  ShieldCheck,
  X,
  type LucideIcon,
} from "lucide-react";
import { StudioPillLink, VisionPill } from "@/components/brand/BrandMark";
import { cn } from "@/components/workspace/cn";
import { CALCULATOR_PRESET_NAMES, WIDGET_NAMES } from "@/lib/a2ui/schemas";
import { COURSE_MODULES, getTotalUnitCount } from "@/lib/curriculum/curriculum";

type StackLayerId = "corpus" | "engine" | "studio";

type LayerComponentSpec = {
  name: string;
  role: string;
  detail: string;
};

type StackLayerSpec = {
  id: StackLayerId;
  index: string;
  label: string;
  heading: string;
  badgeLine: string;
  accent: string;
  icon: LucideIcon;
  summary: string;
  highlights: readonly { label: string; value: string }[];
  components: readonly LayerComponentSpec[];
};

const TOTAL_COURSES = COURSE_MODULES.length;
const TOTAL_LESSONS = getTotalUnitCount();
const TOTAL_STEPS = COURSE_MODULES.reduce(
  (sum, course) => sum + course.units.reduce((unitSum, unit) => unitSum + unit.steps.length, 0),
  0,
);
const WIDGET_COUNT = WIDGET_NAMES.length;
const CALCULATOR_PRESET_COUNT = CALCULATOR_PRESET_NAMES.length;

const STACK_LAYERS: readonly StackLayerSpec[] = [
  {
    id: "corpus",
    index: "01",
    label: "01 · Corpus Archive",
    heading: "01 · Corpus Archive",
    badgeLine: "10,503 Chunks · 2,772 Slide PNGs · 559 Exams · 7 Unified Damodaran Classes",
    accent: "#8ab0ff",
    icon: Database,
    summary:
      "Professor Aswath Damodaran's full public teaching archive — normalized into 7 sequential beginner-to-mastery classes without flattening primary slide decks, transcripts, or keyed exam banks.",
    highlights: [
      { label: "Grounded Chunks", value: "10,503" },
      { label: "Manifest Slide PNGs", value: "2,772" },
      { label: "Damodaran Exams", value: "559" },
      { label: "Unified Curriculum", value: `${TOTAL_COURSES} Classes · ${TOTAL_LESSONS} Lessons` },
    ],
    components: [
      {
        name: "7 Unified Damodaran Classes",
        role: "ACC-101 → CLC-501",
        detail: `${TOTAL_LESSONS} lessons and ${TOTAL_STEPS} concept steps unified via deterministic $in course filters across Accounting, Statistics, Foundations of Finance, Corporate Finance (CF-201), Valuation (VAL-301), Investment Philosophies (INV-401), and The Corporate Life Cycle (CLC-501).`,
      },
      {
        name: "SlideImageIndex Linker",
        role: "2,772 Manifest Slide PNGs",
        detail:
          "Deterministically resolves retrieved slide chunks and page ranges to real rendered lecture slides, enriching SlideDeckViewer with visual context and OCR descriptions.",
      },
      {
        name: "Keyed Post-Class Exam Bank",
        role: "559 Real Exam Questions",
        detail:
          "Official Damodaran post-class tests mapped per lesson session so every Mastery Test grades real financial reasoning rather than generic trivia.",
      },
    ],
  },
  {
    id: "engine",
    index: "02",
    label: "02 · Adaptive AI Engine",
    heading: "02 · Adaptive AI Engine",
    badgeLine:
      "Pydantic AI 2.80 · GroundingGuardrailCapability · PedagogyHooksCapability · AdaptiveConfusionCapability · Hybrid RRF Reranker",
    accent: "#b080f6",
    icon: Cpu,
    summary:
      "Four strictly scoped Pydantic AI 2.80 agents governed by three composable runtime capabilities and a hybrid dense + BM25 + RRF + cross-encoder retrieval stack.",
    highlights: [
      { label: "Agent Framework", value: "Pydantic AI 2.80" },
      { label: "Runtime Capabilities", value: "3 Guards" },
      { label: "Retrieval Fusion", value: "Dense + BM25 + RRF" },
      { label: "Precision Gate", value: "Cross-Encoder Rerank" },
    ],
    components: [
      {
        name: "GroundingGuardrailCapability",
        role: "Citation & Refusal Verification",
        detail:
          "Bounds conversation history, strips inline bracketed citation clutter from tutor prose so citations render cleanly in sources-surface, verifies excerpt bounds, and enforces honest refusals on off-syllabus queries.",
      },
      {
        name: "AdaptiveConfusionCapability",
        role: "Dynamic Visual Simplification",
        detail:
          'Detects "I don\'t understand" clicks, confusion phrases, or remediation turns and deterministically emits AdaptiveWidgetDirective to swap dense math for plain-English ConceptBreakdownMap or visual charts.',
      },
      {
        name: "PedagogyHooksCapability & Hybrid RRF Reranker",
        role: "Beginner Pedagogy Hooks + Logfire Telemetry",
        detail:
          "Injects action-tailored beginner pedagogy hooks (welcome, widget reaction, remediation) and records safe Logfire pedagogy.* spans (never logging PII) alongside reciprocal rank fusion and cross-encoder reranking.",
      },
    ],
  },
  {
    id: "studio",
    index: "03",
    label: "03 · Interactive Studio & Persistence",
    heading: "03 · Interactive Studio & Persistence",
    badgeLine: `Next.js 16 · ${WIDGET_COUNT} Pure-SVG A2UI v1.0 Widgets · WorkOS AuthKit · Neon Postgres / SQLite`,
    accent: "#3dd68c",
    icon: Layers,
    summary:
      "A split-pane Next.js 16 studio where deterministic pure-SVG financial laboratories render live alongside streamed tutor explanations and sync graded mastery across every device.",
    highlights: [
      { label: "Web Runtime", value: "Next.js 16" },
      { label: "A2UI v1.0 Catalog", value: `${WIDGET_COUNT} Pure-SVG Widgets` },
      { label: "Calculator Engines", value: `${CALCULATOR_PRESET_COUNT} Presets (calculators.ts)` },
      { label: "Identity & Sync", value: "WorkOS + Neon Postgres" },
    ],
    components: [
      {
        name: `${WIDGET_COUNT} Pure-SVG A2UI v1.0 Widgets`,
        role: "Zod-Validated · Zero Chart Bloat",
        detail:
          "Custom responsive SVG calculators, sensitivity matrices, corporate life-cycle maps, statement bridges, probability curves, and compounding timelines — WCAG AA audited in both light and dark themes.",
      },
      {
        name: "WorkOS AuthKit + HMAC BFF",
        role: "Passwordless Email + OTP",
        detail:
          "Next.js BFF signs verified learner identities with HMAC-SHA256 before forwarding lesson and mastery requests to FastAPI, keeping progress isolated per account.",
      },
      {
        name: "Neon Postgres / SQLite Progress Store",
        role: "Cloud Mastery + Unlock All Mode",
        detail:
          "Persists step completion, >= 75% Mastery Test unlocks, missed-question remediation links, and the Unlock All / Jump Ahead preference in Neon Postgres (with offline SQLite parity).",
      },
    ],
  },
];

type GuaranteeSpec = {
  title: string;
  icon: LucideIcon;
  accentVar: string;
  bgVar: string;
  borderVar: string;
  whatItIs: string;
  whatItIsnt: string;
};

const GUARANTEES: readonly GuaranteeSpec[] = [
  {
    title: "Zero Hallucinated Advice",
    icon: ShieldCheck,
    accentVar: "var(--fin-risk-ink)",
    bgVar: "var(--fin-risk-bg)",
    borderVar: "var(--fin-risk-border)",
    whatItIs:
      "Strict retrieval threshold plus off-syllabus honest refusal enforced by GroundingGuardrailCapability.",
    whatItIsnt:
      "Not a generic hallucinating chatbot, stock picker, or options tip sheet.",
  },
  {
    title: "Deterministic Pure-SVG Math",
    icon: Calculator,
    accentVar: "var(--fin-equity-ink)",
    bgVar: "var(--fin-equity-bg)",
    borderVar: "var(--fin-equity-border)",
    whatItIs:
      "Every calculator, curve, and sensitivity matrix executes deterministic TypeScript math in calculators.ts.",
    whatItIsnt:
      "Never LLM mental arithmetic or opaque third-party charting blobs.",
  },
  {
    title: "Primary-Source Traceability",
    icon: BookOpenCheck,
    accentVar: "var(--fin-growth-ink)",
    bgVar: "var(--fin-growth-bg)",
    borderVar: "var(--fin-growth-border)",
    whatItIs:
      "Every grounded reply attaches real Damodaran lecture slides, transcript timestamps, and exam references inside sources-surface.",
    whatItIsnt:
      "Not unattributed summaries or passive walls of disconnected links.",
  },
  {
    title: "Persistent Cloud Mastery",
    icon: CloudCheck,
    accentVar: "var(--fin-cash-ink)",
    bgVar: "var(--fin-cash-bg)",
    borderVar: "var(--fin-cash-border)",
    whatItIs:
      "WorkOS AuthKit authentication and Neon Postgres mastery tracking (>= 75% unlock + targeted remediation) across every device.",
    whatItIsnt:
      "Not ephemeral chat history that forgets what you already mastered.",
  },
];

const IS_VS_ISNT_ROWS = [
  {
    isItem: "Structured 7-class interactive finance course from Accounting to Corporate Life Cycle",
    isntItem: "Not a passive video dump or disconnected formula lookup table",
  },
  {
    isItem: "Adaptive tutor that slows down and swaps visual widgets the moment you feel stuck",
    isntItem: "Not a one-size-fits-all chatbot repeating dense algebra",
  },
  {
    isItem: "Grounded in Professor Damodaran's 10,503 chunks, 2,772 slides, and 559 real exams",
    isntItem: "Not live stock price predictions or personalized investment advice",
  },
] as const;

export function ArchitectureStackSection() {
  const baseId = useId();
  const [activeLayerId, setActiveLayerId] = useState<StackLayerId>("corpus");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const activeLayer =
    STACK_LAYERS.find((layer) => layer.id === activeLayerId) ?? STACK_LAYERS[0];

  function handleLayerKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const total = STACK_LAYERS.length;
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
      setActiveLayerId(STACK_LAYERS[nextIndex].id);
      tabRefs.current[nextIndex]?.focus();
    }
  }

  return (
    <section
      aria-label="System architecture stack and engineering guarantees"
      className="rex-pane px-[var(--pane-inset)] py-[clamp(3rem,5.5vw,4.75rem)]"
    >
      <div className="mx-auto w-full max-w-[1240px]">
        {/* Editorial Header */}
        <div className="max-w-[48rem]">
          <div className="flex flex-wrap items-center gap-2.5">
            <VisionPill>Full-Stack Architecture</VisionPill>
            <span className="inline-flex h-[24px] items-center rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-2.5 font-mono text-[11px] leading-none tracking-[0.02em] text-[var(--muted)]">
              3 production layers · 4 engineering guarantees
            </span>
          </div>

          <div className="rex-lead-in mt-5 font-display text-[clamp(1.45rem,2.4vw,2.1rem)] font-normal leading-[1.24] tracking-[-0.025em]">
            <h2 className="rex-lead-head">
              Three transparent layers from archive to interactive mastery.
            </h2>
            <p>
              Inspect every component powering Diversified v2 — from unified corpus indexing and
              Pydantic AI 2.80 capabilities to deterministic pure-SVG widgets and cloud-synced
              mastery.
            </p>
          </div>
        </div>

        {/* Interactive 3-Layer Stack Explorer */}
        <div className="mt-9 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(280px,380px)_minmax(0,1fr)] lg:items-start lg:gap-8">
          {/* Left: Vertical 3-Layer Selector + Sibling Product Boundary Card */}
          <div className="flex flex-col gap-3">
            <div
              role="tablist"
              aria-label="Architecture stack layers"
              aria-orientation="vertical"
              className="flex flex-col gap-3"
            >
              {STACK_LAYERS.map((layer, index) => {
                const isSelected = layer.id === activeLayer.id;
                const Icon = layer.icon;
                return (
                  <button
                    key={layer.id}
                    ref={(node) => {
                      tabRefs.current[index] = node;
                    }}
                    id={`${baseId}-layer-tab-${layer.id}`}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    aria-controls={`${baseId}-layer-panel-${layer.id}`}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => setActiveLayerId(layer.id)}
                    onKeyDown={(e) => handleLayerKeyDown(e, index)}
                    className={cn(
                      "group relative flex w-full cursor-pointer flex-col gap-2 overflow-hidden rounded-[13px] border p-4 text-left transition-[background-color,border-color,transform,box-shadow] duration-200 motion-reduce:transition-none motion-reduce:transform-none",
                      isSelected
                        ? "border-[var(--ink)] bg-[var(--paper)] shadow-sm"
                        : "border-[var(--rule)] bg-[var(--paper)]/70 hover:border-[var(--line)] hover:bg-[var(--paper)]",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-3 left-0 w-[3.5px] rounded-r-full transition-opacity"
                      style={{
                        backgroundColor: layer.accent,
                        opacity: isSelected ? 1 : 0.4,
                      }}
                    />
                    <div className="flex items-center justify-between gap-2 pl-2">
                      <span className="inline-flex items-center gap-2 font-display text-[15.5px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
                        <Icon className="h-4 w-4 shrink-0 text-[var(--ink-2)]" aria-hidden="true" />
                        <span>{layer.label}</span>
                      </span>
                      <span className="font-mono text-[11px] text-[var(--muted)]">
                        Layer {layer.index}
                      </span>
                    </div>
                    <p className="pl-2 font-mono text-[11.5px] leading-[1.5] text-[var(--muted)]">
                      {layer.badgeLine}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Honest Scope Snapshot: What It Is vs. What It Isn't */}
            <div className="mt-1 rounded-[13px] border border-[var(--rule)] bg-[var(--paper)] p-4">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
                Honest product boundary
              </p>
              <ul className="mt-3 space-y-2.5 text-[12.5px] leading-[1.45]">
                {IS_VS_ISNT_ROWS.map((row) => (
                  <li key={row.isItem} className="space-y-1">
                    <div className="flex items-start gap-2 text-[var(--ink)]">
                      <Check
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--positive)]"
                        aria-hidden="true"
                      />
                      <span>{row.isItem}</span>
                    </div>
                    <div className="flex items-start gap-2 text-[var(--muted)]">
                      <X
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--danger)]"
                        aria-hidden="true"
                      />
                      <span>{row.isntItem}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Right: Active Layer Inspector (keep all 3 tabpanels mounted for clean aria-controls) */}
          <div className="min-w-0">
            {STACK_LAYERS.map((layer) => {
              const isSelected = layer.id === activeLayer.id;
              return (
                <div
                  key={layer.id}
                  id={`${baseId}-layer-panel-${layer.id}`}
                  role="tabpanel"
                  aria-labelledby={`${baseId}-layer-tab-${layer.id}`}
                  hidden={!isSelected}
                  className={cn(
                    "rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5 sm:p-6",
                    isSelected ? "flex flex-col gap-5" : "hidden",
                  )}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 font-mono text-[11.5px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: layer.accent }}
                        />
                        <span>Production Layer {layer.index}</span>
                      </span>
                      <span className="rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--ink-2)]">
                        Verified in CI
                      </span>
                    </div>

                    <h3 className="mt-2 font-display text-[22px] font-semibold tracking-[-0.025em] text-[var(--ink)]">
                      {layer.heading}
                    </h3>
                    <p className="mt-1.5 text-[14.5px] leading-[1.55] text-[var(--ink-2)]">
                      {layer.summary}
                    </p>
                  </div>

                  {/* Layer Key Metrics */}
                  <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {layer.highlights.map((metric) => (
                      <div
                        key={metric.label}
                        className="rounded-[10px] border border-[var(--rule)] bg-[var(--wash)] px-3 py-2.5"
                      >
                        <dt className="font-mono text-[10.5px] uppercase tracking-[0.05em] text-[var(--muted)]">
                          {metric.label}
                        </dt>
                        <dd className="mt-1 font-mono text-[13.5px] font-semibold tabular-nums text-[var(--ink)]">
                          {metric.value}
                        </dd>
                      </div>
                    ))}
                  </dl>

                  {/* Component Breakdown Cards */}
                  <div className="flex flex-col gap-3">
                    {layer.components.map((component) => (
                      <article
                        key={component.name}
                        className="rounded-[11px] border border-[var(--rule)] bg-[var(--pane)] p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="font-display text-[15.5px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
                            {component.name}
                          </h4>
                          <span className="rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--muted)]">
                            {component.role}
                          </span>
                        </div>
                        <p className="mt-1.5 text-[13.5px] leading-[1.55] text-[var(--ink-2)]">
                          {component.detail}
                        </p>
                      </article>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Engineering & Pedagogy Guarantees Grid (4 Cards) */}
        <div className="mt-12 border-t border-[var(--rule)] pt-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono text-[11.5px] uppercase tracking-[0.08em] text-[var(--muted)]">
                Engineering &amp; Pedagogy Guarantees
              </p>
              <h3 className="mt-1.5 font-display text-[clamp(1.3rem,2vw,1.7rem)] font-semibold tracking-[-0.025em] text-[var(--ink)]">
                Built for intuition you can trust — and verify.
              </h3>
            </div>
            <Link
              href="/curriculum"
              className="inline-flex items-center gap-1 font-mono text-[12px] font-medium text-[var(--ink)] underline decoration-[var(--rule)] underline-offset-4 transition-colors hover:decoration-[var(--ink)]"
            >
              <span>Inspect the 7-class syllabus</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {GUARANTEES.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.title}
                  className="flex flex-col justify-between gap-4 rounded-[13px] border border-[var(--rule)] bg-[var(--paper)] p-5"
                >
                  <div>
                    <span
                      className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border"
                      style={{
                        color: item.accentVar,
                        backgroundColor: item.bgVar,
                        borderColor: item.borderVar,
                      }}
                    >
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>

                    <h4 className="mt-3.5 font-display text-[16.5px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
                      {item.title}
                    </h4>

                    <p className="mt-2 text-[13.5px] leading-[1.52] text-[var(--ink-2)]">
                      {item.whatItIs}
                    </p>
                  </div>

                  <p className="border-t border-[var(--rule)] pt-3 text-[12.5px] leading-[1.45] text-[var(--muted)]">
                    {item.whatItIsnt}
                  </p>
                </article>
              );
            })}
          </div>
        </div>

        {/* Closing Action Strip */}
        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] px-5 py-5 sm:px-6">
          <div>
            <p className="font-display text-[17px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
              Ready to experience the adaptive studio yourself?
            </p>
            <p className="mt-0.5 text-[13.5px] text-[var(--muted)]">
              Start at Course 01 (Accounting) or toggle Unlock All / Jump Ahead inside any class.
            </p>
          </div>
          <div className="rex-cta-group">
            <StudioPillLink href="/learn" variant="primary" showBars>
              Open Lesson Studio
            </StudioPillLink>
            <StudioPillLink href="/widgets" variant="secondary">
              Explore {WIDGET_COUNT} live widgets
            </StudioPillLink>
          </div>
        </div>
      </div>
    </section>
  );
}
