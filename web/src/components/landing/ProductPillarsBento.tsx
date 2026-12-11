"use client";

import Link from "next/link";
import { useId, useState } from "react";
import {
  Activity,
  ArrowRight,
  BookOpen,
  Calculator,
  Cpu,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { DiversifiedBarsIcon, VisionPill } from "@/components/brand/BrandMark";
import { cn } from "@/components/workspace/cn";
import { CALCULATOR_PRESET_NAMES, WIDGET_NAMES } from "@/lib/a2ui/schemas";
import { COURSE_MODULES, getTotalUnitCount } from "@/lib/curriculum/curriculum";

type CapabilityId = "grounding" | "adaptive" | "pedagogy";
type MicroWidgetId = "wacc" | "rule72" | "fattails";

interface CapabilitySpec {
  id: CapabilityId;
  label: string;
  className: string;
  signal: string;
  summary: string;
  tone: {
    bg: string;
    border: string;
    ink: string;
  };
}

const CAPABILITIES: readonly CapabilitySpec[] = [
  {
    id: "grounding",
    label: "Grounding Guardrail",
    className: "GroundingGuardrailCapability",
    signal: "Clean prose · Honest refusals",
    summary:
      "Anchors every claim to retrieved Damodaran chunks, moves citations to sources-surface, and cleanly refuses live trade or stock tips.",
    tone: {
      bg: "bg-[var(--fin-cash-bg)]",
      border: "border-[var(--fin-cash-border)]",
      ink: "text-[var(--fin-cash-ink)]",
    },
  },
  {
    id: "adaptive",
    label: "Adaptive Confusion-Breaker",
    className: "AdaptiveConfusionCapability",
    signal: "Detects \"I don't understand\" -> visual swap",
    summary:
      "Recognizes confusion signals in real time and emits an AdaptiveWidgetDirective to swap dense math for a beginner ConceptBreakdownMap.",
    tone: {
      bg: "bg-[var(--fin-growth-bg)]",
      border: "border-[var(--fin-growth-border)]",
      ink: "text-[var(--fin-growth-ink)]",
    },
  },
  {
    id: "pedagogy",
    label: "Pedagogy Hooks",
    className: "PedagogyHooksCapability",
    signal: "Action-tailored hooks · Logfire pedagogy.* spans",
    summary:
      "Injects action-tailored beginner pedagogy instructions per turn (welcome, widget reaction, remediation) and records safe Logfire pedagogy.* span telemetry without logging PII.",
    tone: {
      bg: "bg-[var(--fin-equity-bg)]",
      border: "border-[var(--fin-equity-border)]",
      ink: "text-[var(--fin-equity-ink)]",
    },
  },
];

const CORPUS_METRICS = [
  { value: "10,503", label: "Chunks" },
  { value: "2,772", label: "Slides" },
  { value: "559", label: "Exams" },
] as const;

const MICRO_WIDGETS: readonly { id: MicroWidgetId; label: string }[] = [
  { id: "wacc", label: "WACC" },
  { id: "rule72", label: "Rule of 72" },
  { id: "fattails", label: "Fat Tails" },
];

const WACC_DEBT_WEIGHTS = [15, 25, 40] as const;
const RULE72_RATES = [6, 8, 12] as const;

const WACC_KE = 9.2; // %
const WACC_KD_PRE = 5.4; // %
const WACC_TAX = 0.25;

function computeMicroWacc(debtPct: number): number {
  const wd = debtPct / 100;
  const we = 1 - wd;
  const kdAfterTax = WACC_KD_PRE * (1 - WACC_TAX);
  return we * WACC_KE + wd * kdAfterTax;
}

function buildRule72Points(ratePct: number): {
  linePath: string;
  areaPath: string;
  doubleX: number;
  doubleY: number;
  finalValue: number;
} {
  const r = ratePct / 100;
  const years = 20;
  const start = 10_000;
  const maxVal = start * Math.pow(1.12, years); // shared y-scale across 6%/8%/12%
  const width = 220;
  const height = 64;
  const padX = 6;
  const padY = 6;

  const coords: Array<{ x: number; y: number }> = [];
  for (let yr = 0; yr <= years; yr += 2) {
    const val = start * Math.pow(1 + r, yr);
    const x = padX + (yr / years) * (width - padX * 2);
    const y = height - padY - ((val - start) / (maxVal - start)) * (height - padY * 2);
    coords.push({ x, y });
  }

  const linePath = coords
    .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(" ");
  const last = coords[coords.length - 1];
  const first = coords[0];
  const areaPath = `${linePath} L ${last.x.toFixed(1)} ${(height - padY).toFixed(1)} L ${first.x.toFixed(1)} ${(height - padY).toFixed(1)} Z`;

  const doubleYr = Math.min(years, 72 / ratePct);
  const doubleX = padX + (doubleYr / years) * (width - padX * 2);
  const doubleY = height - padY - ((start * 2 - start) / (maxVal - start)) * (height - padY * 2);
  const finalValue = Math.round(start * Math.pow(1 + r, years));

  return { linePath, areaPath, doubleX, doubleY, finalValue };
}

export function ProductPillarsBento() {
  const headingId = useId();
  const uid = useId().replace(/:/g, "");
  const rule72FillId = `bento-rule72-fill-${uid}`;
  const fatTailFillId = `bento-fattail-fill-${uid}`;

  const [selectedCourseSlug, setSelectedCourseSlug] = useState<string>(COURSE_MODULES[0].slug);
  const [selectedCapabilityId, setSelectedCapabilityId] = useState<CapabilityId>("grounding");
  const [selectedWidgetId, setSelectedWidgetId] = useState<MicroWidgetId>("wacc");
  const [waccDebtWeight, setWaccDebtWeight] = useState<number>(25);
  const [rule72Rate, setRule72Rate] = useState<number>(8);

  const totalCourses = COURSE_MODULES.length;
  const totalUnits = getTotalUnitCount();
  const totalSteps = COURSE_MODULES.reduce(
    (sum, course) => sum + course.units.reduce((unitSum, unit) => unitSum + unit.steps.length, 0),
    0,
  );
  const widgetCount = WIDGET_NAMES.length;
  const calcPresetCount = CALCULATOR_PRESET_NAMES.length;

  const selectedCourse =
    COURSE_MODULES.find((course) => course.slug === selectedCourseSlug) ?? COURSE_MODULES[0];
  const selectedCapability =
    CAPABILITIES.find((item) => item.id === selectedCapabilityId) ?? CAPABILITIES[0];

  const liveWacc = computeMicroWacc(waccDebtWeight);
  const rule72Chart = buildRule72Points(rule72Rate);
  const rule72Years = 72 / rule72Rate;

  return (
    <section
      aria-labelledby={headingId}
      className="rex-pane px-[var(--pane-inset)] py-[clamp(2.25rem,4.5vw,3.75rem)]"
    >
      <div className="mx-auto w-full max-w-[1240px]">
        {/* Header Row */}
        <div className="flex flex-col items-start justify-between gap-5 lg:flex-row lg:items-end">
          <div className="max-w-[44rem]">
            <VisionPill>Explore the Platform</VisionPill>
            <h2
              id={headingId}
              className="mt-4 font-display text-[clamp(26px,3.2vw,40px)] font-semibold leading-[1.08] tracking-[-0.03em] text-[var(--ink)]"
            >
              Inspect the syllabus, engine, and labs in depth.
            </h2>
          </div>

          <Link
            href="/learn"
            className="group inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-4 py-2.5 text-[13.5px] font-medium text-[var(--ink)] transition-[border-color,background-color] duration-150 hover:border-[var(--line)] hover:bg-[var(--fill-soft-hover)]"
          >
            <DiversifiedBarsIcon size={15} />
            <span>Open Lesson Studio</span>
            <ArrowRight
              className="h-3.5 w-3.5 text-[var(--muted)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--ink)] motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
              strokeWidth={2}
              aria-hidden="true"
            />
          </Link>
        </div>

        {/* 3-Card Interactive Editorial Bento */}
        <div className="mt-8 grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* ── CARD 1: THE 7-CLASS CURRICULUM (/curriculum) ──────────────── */}
          <article className="flex flex-col justify-between gap-5 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5 sm:p-6">
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--fin-equity-border)] bg-[var(--fin-equity-bg)] text-[var(--fin-equity-ink)]">
                  <BookOpen className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[var(--muted)]">
                  {totalCourses} Classes · {totalUnits} Lessons · {totalSteps} Steps · ~22 hrs
                </span>
              </div>

              <div>
                <h3 className="font-display text-[21px] font-semibold leading-[1.18] tracking-[-0.022em] text-[var(--ink)]">
                  The {totalCourses}-Class Curriculum
                </h3>
                <p className="mt-1.5 text-[14px] leading-[1.52] text-[var(--ink-2)]">
                  One sequential syllabus from financial statements to valuing companies across
                  every corporate life-cycle stage.
                </p>
              </div>

              {/* Interactive 01->07 Progression Ribbon */}
              <div
                role="group"
                aria-label="Preview curriculum courses"
                className="flex flex-wrap gap-1.5"
              >
                {COURSE_MODULES.map((course) => {
                  const active = course.slug === selectedCourse.slug;
                  return (
                    <button
                      key={course.slug}
                      type="button"
                      aria-pressed={active}
                      onMouseEnter={() => setSelectedCourseSlug(course.slug)}
                      onClick={() => setSelectedCourseSlug(course.slug)}
                      className={cn(
                        "cursor-pointer rounded-full border px-2.5 py-1 font-mono text-[11px] tabular-nums transition-colors duration-150",
                        active
                          ? "border-[var(--fill)] bg-[var(--fill)] font-medium text-[var(--on-fill)]"
                          : "border-[var(--rule)] bg-[var(--fill-soft)] text-[var(--ink-2)] hover:border-[var(--line)] hover:text-[var(--ink)]",
                      )}
                    >
                      0{course.order} {course.code}
                    </button>
                  );
                })}
              </div>

              {/* Selected Course Preview Card */}
              <div className="rounded-[12px] border border-[var(--rule)] bg-[var(--wash)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="font-semibold text-[var(--fin-equity-ink)]">
                    0{selectedCourse.order} · {selectedCourse.code}
                  </span>
                  <span className="tabular-nums text-[var(--muted)]">
                    {selectedCourse.units.length} lessons · {selectedCourse.estimatedHours}
                  </span>
                </div>
                <p className="mt-1.5 font-display text-[16px] font-semibold leading-[1.25] text-[var(--ink)]">
                  {selectedCourse.title}
                </p>
                <p className="mt-1 text-[13px] leading-[1.5] text-[var(--ink-2)]">
                  {selectedCourse.tagline}
                </p>
              </div>
            </div>

            <Link
              href="/curriculum"
              className="group inline-flex items-center justify-between gap-2 border-t border-[var(--rule)] pt-4 text-[14px] font-medium text-[var(--ink)] transition-colors hover:text-[var(--fin-equity-ink)]"
            >
              <span>Explore the full syllabus</span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
                strokeWidth={2}
                aria-hidden="true"
              />
            </Link>
          </article>

          {/* ── CARD 2: HOW THE ADAPTIVE ENGINE WORKS (/how-it-works) ─────── */}
          <article className="flex flex-col justify-between gap-5 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5 sm:p-6">
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--fin-growth-border)] bg-[var(--fin-growth-bg)] text-[var(--fin-growth-ink)]">
                  <Cpu className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <span className="font-mono text-[11px] text-[var(--muted)]">
                  Pydantic AI 2.80 · 3 Capabilities
                </span>
              </div>

              <div>
                <h3 className="font-display text-[21px] font-semibold leading-[1.18] tracking-[-0.022em] text-[var(--ink)]">
                  How the Adaptive Engine Works
                </h3>
                <p className="mt-1.5 text-[14px] leading-[1.52] text-[var(--ink-2)]">
                  Hybrid retrieval, strict grounding guardrails, and confusion detection built on
                  Professor Damodaran&apos;s indexed archive.
                </p>
              </div>

              {/* Corpus Proof Metrics */}
              <dl className="grid grid-cols-3 gap-2">
                {CORPUS_METRICS.map((metric) => (
                  <div
                    key={metric.label}
                    className="rounded-[10px] border border-[var(--rule)] bg-[var(--wash)] px-2.5 py-2"
                  >
                    <dt className="font-mono text-[10.5px] uppercase tracking-[0.04em] text-[var(--muted)]">
                      {metric.label}
                    </dt>
                    <dd className="mt-0.5 font-mono text-[14px] font-semibold tabular-nums text-[var(--ink)]">
                      {metric.value}
                    </dd>
                  </div>
                ))}
              </dl>

              {/* 3 Pydantic AI Capability Pills */}
              <div
                role="group"
                aria-label="Preview Pydantic AI capabilities"
                className="flex flex-wrap gap-1.5"
              >
                {CAPABILITIES.map((cap) => {
                  const active = cap.id === selectedCapability.id;
                  return (
                    <button
                      key={cap.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedCapabilityId(cap.id)}
                      className={cn(
                        "cursor-pointer rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors duration-150",
                        active
                          ? "border-[var(--fill)] bg-[var(--fill)] text-[var(--on-fill)]"
                          : "border-[var(--rule)] bg-[var(--fill-soft)] text-[var(--ink-2)] hover:border-[var(--line)] hover:text-[var(--ink)]",
                      )}
                    >
                      {cap.label}
                    </button>
                  );
                })}
              </div>

              {/* Selected Capability Inspector */}
              <div className="rounded-[12px] border border-[var(--rule)] bg-[var(--wash)] p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-medium",
                      selectedCapability.tone.bg,
                      selectedCapability.tone.border,
                      selectedCapability.tone.ink,
                    )}
                  >
                    {selectedCapability.id === "grounding" ? (
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    ) : selectedCapability.id === "adaptive" ? (
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Activity className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{selectedCapability.className}</span>
                  </span>
                </div>
                <p className="mt-2 font-mono text-[11px] text-[var(--muted)]">
                  {selectedCapability.signal}
                </p>
                <p className="mt-1.5 text-[13px] leading-[1.5] text-[var(--ink-2)]">
                  {selectedCapability.summary}
                </p>
              </div>
            </div>

            <Link
              href="/how-it-works"
              className="group inline-flex items-center justify-between gap-2 border-t border-[var(--rule)] pt-4 text-[14px] font-medium text-[var(--ink)] transition-colors hover:text-[var(--fin-growth-ink)]"
            >
              <span>Inspect the architecture</span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
                strokeWidth={2}
                aria-hidden="true"
              />
            </Link>
          </article>

          {/* ── CARD 3: 17 LIVE A2UI FINANCIAL WIDGETS (/widgets) ─────────── */}
          <article className="flex flex-col justify-between gap-5 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5 sm:p-6">
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]">
                  <Calculator className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[var(--muted)]">
                  {widgetCount} Pure-SVG Labs · {calcPresetCount} Calculators
                </span>
              </div>

              <div>
                <h3 className="font-display text-[21px] font-semibold leading-[1.18] tracking-[-0.022em] text-[var(--ink)]">
                  {widgetCount} Live A2UI Financial Widgets
                </h3>
                <p className="mt-1.5 text-[14px] leading-[1.52] text-[var(--ink-2)]">
                  Real interactive calculators, sensitivity matrices, distributions, and statement
                  bridges — zero static screenshots.
                </p>
              </div>

              {/* 3-Pill Micro-Widget Switcher */}
              <div
                role="group"
                aria-label="Preview live A2UI widgets"
                className="inline-flex w-fit flex-wrap items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] p-1"
              >
                {MICRO_WIDGETS.map((widget) => {
                  const active = widget.id === selectedWidgetId;
                  return (
                    <button
                      key={widget.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedWidgetId(widget.id)}
                      className={cn(
                        "cursor-pointer rounded-full px-3 py-1 font-mono text-[11.5px] transition-colors duration-150",
                        active
                          ? "bg-[var(--fill)] font-medium text-[var(--on-fill)] shadow-xs"
                          : "text-[var(--ink-2)] hover:text-[var(--ink)]",
                      )}
                    >
                      {widget.label}
                    </button>
                  );
                })}
              </div>

              {/* Micro-Interactive Live SVG Stage */}
              <div className="rounded-[12px] border border-[var(--rule)] bg-[var(--wash)] p-4">
                {selectedWidgetId === "wacc" ? (
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <div>
                        <span className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--muted)]">
                          Live WACC
                        </span>
                        <p
                          data-testid="bento-wacc-value"
                          className="font-mono text-[22px] font-semibold leading-[1.1] tabular-nums text-[var(--ink)]"
                        >
                          {liveWacc.toFixed(2)}%
                        </p>
                      </div>
                      <div
                        role="group"
                        aria-label="WACC debt weight presets"
                        className="flex flex-wrap items-center gap-1"
                      >
                        {WACC_DEBT_WEIGHTS.map((weight) => (
                          <button
                            key={weight}
                            type="button"
                            aria-pressed={waccDebtWeight === weight}
                            onClick={() => setWaccDebtWeight(weight)}
                            className={cn(
                              "cursor-pointer rounded-full border px-2 py-0.5 font-mono text-[10.5px] tabular-nums transition-colors",
                              waccDebtWeight === weight
                                ? "border-[var(--fin-equity-border)] bg-[var(--fin-equity-bg)] font-medium text-[var(--fin-equity-ink)]"
                                : "border-[var(--rule)] bg-[var(--paper)] text-[var(--muted)] hover:text-[var(--ink)]",
                            )}
                          >
                            {weight}% D
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Pure-SVG Capital Structure Bar */}
                    <svg
                      viewBox="0 0 220 26"
                      role="img"
                      aria-label={`Capital mix: ${100 - waccDebtWeight}% equity and ${waccDebtWeight}% debt`}
                      className="h-[26px] w-full overflow-visible"
                    >
                      <rect
                        x="0"
                        y="6"
                        width={((100 - waccDebtWeight) / 100) * 220}
                        height="14"
                        rx="5"
                        fill="var(--fin-equity)"
                        className="fin-geometry"
                      />
                      <rect
                        x={((100 - waccDebtWeight) / 100) * 220 + 2}
                        y="6"
                        width={Math.max(0, (waccDebtWeight / 100) * 220 - 2)}
                        height="14"
                        rx="5"
                        fill="var(--fin-debt)"
                        className="fin-geometry"
                      />
                    </svg>

                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums text-[var(--muted)]">
                      <span>Equity {100 - waccDebtWeight}% (Ke {WACC_KE.toFixed(1)}%)</span>
                      <span>Debt {waccDebtWeight}% (After-tax 4.05%)</span>
                    </div>
                  </div>
                ) : selectedWidgetId === "rule72" ? (
                  <div className="flex flex-col gap-2.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <div>
                        <span className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--muted)]">
                          Doubling time (72 / r)
                        </span>
                        <p
                          data-testid="bento-rule72-value"
                          className="font-mono text-[22px] font-semibold leading-[1.1] tabular-nums text-[var(--ink)]"
                        >
                          {rule72Years.toFixed(1)} yrs
                        </p>
                      </div>
                      <div
                        role="group"
                        aria-label="Rule of 72 annual return rates"
                        className="flex flex-wrap items-center gap-1"
                      >
                        {RULE72_RATES.map((rate) => (
                          <button
                            key={rate}
                            type="button"
                            aria-pressed={rule72Rate === rate}
                            onClick={() => setRule72Rate(rate)}
                            className={cn(
                              "cursor-pointer rounded-full border px-2 py-0.5 font-mono text-[10.5px] tabular-nums transition-colors",
                              rule72Rate === rate
                                ? "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] font-medium text-[var(--fin-cash-ink)]"
                                : "border-[var(--rule)] bg-[var(--paper)] text-[var(--muted)] hover:text-[var(--ink)]",
                            )}
                          >
                            {rate}%
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Pure-SVG Compounding Sparkline */}
                    <svg
                      viewBox="0 0 220 64"
                      role="img"
                      aria-label={`Compounding growth curve at ${rule72Rate}% annual return`}
                      className="h-[64px] w-full overflow-visible"
                    >
                      <defs>
                        <linearGradient id={rule72FillId} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--fin-cash)" stopOpacity="0.28" />
                          <stop offset="100%" stopColor="var(--fin-cash)" stopOpacity="0" />
                        </linearGradient>
                      </defs>
                      <path d={rule72Chart.areaPath} fill={`url(#${rule72FillId})`} />
                      <path
                        d={rule72Chart.linePath}
                        fill="none"
                        stroke="var(--fin-cash)"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                      />
                      <circle
                        cx={rule72Chart.doubleX}
                        cy={rule72Chart.doubleY}
                        r="4"
                        fill="var(--fin-cash)"
                        className="fin-geometry"
                      />
                    </svg>

                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums text-[var(--muted)]">
                      <span>$10k in 20 yrs</span>
                      <span className="font-medium text-[var(--fin-cash-ink)]">
                        ${rule72Chart.finalValue.toLocaleString("en-US")}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <div>
                        <span className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--muted)]">
                          4σ Crash Frequency
                        </span>
                        <p
                          data-testid="bento-fattails-value"
                          className="font-mono text-[22px] font-semibold leading-[1.1] tabular-nums text-[var(--fin-risk-ink)]"
                        >
                          ~110× likelier
                        </p>
                      </div>
                      <span className="rounded-full border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--fin-risk-ink)]">
                        STAT-102 · Kurtosis
                      </span>
                    </div>

                    {/* Pure-SVG Normal vs Fat-Tail Distribution Sparkline */}
                    <svg
                      viewBox="0 0 220 64"
                      role="img"
                      aria-label="Normal distribution compared against fat-tailed equity return distribution"
                      className="h-[64px] w-full overflow-visible"
                    >
                      <defs>
                        <linearGradient id={fatTailFillId} x1="0" y1="0" x2="1" y2="0">
                          <stop offset="0%" stopColor="var(--fin-risk)" stopOpacity="0.32" />
                          <stop offset="28%" stopColor="var(--fin-risk)" stopOpacity="0.04" />
                          <stop offset="72%" stopColor="var(--fin-risk)" stopOpacity="0.04" />
                          <stop offset="100%" stopColor="var(--fin-risk)" stopOpacity="0.32" />
                        </linearGradient>
                      </defs>
                      {/* Shaded fat-tail zone */}
                      <path
                        d="M 6 58 C 28 53, 52 46, 74 34 C 90 25, 100 10, 110 10 C 120 10, 130 25, 146 34 C 168 46, 192 53, 214 58 L 214 58 L 6 58 Z"
                        fill={`url(#${fatTailFillId})`}
                      />
                      {/* Dashed Normal curve */}
                      <path
                        d="M 6 58 C 46 58, 72 50, 92 22 C 100 12, 105 8, 110 8 C 115 8, 120 12, 128 22 C 148 50, 174 58, 214 58"
                        fill="none"
                        stroke="var(--muted)"
                        strokeWidth="1.5"
                        strokeDasharray="3 3"
                      />
                      {/* Solid Fat-tail curve */}
                      <path
                        d="M 6 54 C 30 51, 56 44, 76 32 C 92 23, 101 13, 110 13 C 119 13, 128 23, 144 32 C 164 44, 190 51, 214 54"
                        fill="none"
                        stroke="var(--fin-risk)"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                      />
                    </svg>

                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono text-[11px] text-[var(--muted)]">
                      <span>Dashed: Normal</span>
                      <span className="text-[var(--fin-risk-ink)]">Solid: Equity Fat Tails</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <Link
              href="/widgets"
              className="group inline-flex items-center justify-between gap-2 border-t border-[var(--rule)] pt-4 text-[14px] font-medium text-[var(--ink)] transition-colors hover:text-[var(--fin-cash-ink)]"
            >
              <span>Launch all {widgetCount} interactive labs</span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
                strokeWidth={2}
                aria-hidden="true"
              />
            </Link>
          </article>
        </div>

        {/* 4th Banner Strip: Direct Studio Launch */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3.5">
            <span
              aria-hidden="true"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[var(--rule)] bg-[var(--fill-soft)]"
            >
              <DiversifiedBarsIcon size={17} />
            </span>
            <div>
              <p className="text-[14.5px] font-semibold leading-[1.3] text-[var(--ink)]">
                Ready for Course 01: {COURSE_MODULES[0].title}?
              </p>
              <p className="text-[13px] leading-[1.45] text-[var(--muted)]">
                Enter the split-pane Lesson Studio with cloud progress sync and Unlock All mode
                ready when you want to jump ahead.
              </p>
            </div>
          </div>

          <Link
            href="/learn"
            className="group inline-flex items-center gap-2 rounded-full bg-[var(--fill)] px-4 py-2 text-[13.5px] font-medium text-[var(--on-fill)] transition-colors duration-150 hover:bg-[var(--fill-hover)]"
          >
            <span>Enter Studio</span>
            <ArrowRight
              className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
              strokeWidth={2}
              aria-hidden="true"
            />
          </Link>
        </div>
      </div>
    </section>
  );
}
