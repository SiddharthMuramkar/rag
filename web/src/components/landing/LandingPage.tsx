import Link from "next/link";
import type { CSSProperties } from "react";
import {
  BookOpen,
  Calculator,
  FileSpreadsheet,
  GitBranch,
  Grid2x2,
  ShieldCheck,
} from "lucide-react";
import {
  ClosingBrandMark,
  DiversifiedAppMark,
  DiversifiedLogo,
  StudioPillLink,
  VisionPill,
} from "@/components/brand/BrandMark";
import { WIDGET_NAMES } from "@/lib/a2ui/schemas";
import { COURSE_MODULES, getTotalUnitCount } from "@/lib/curriculum/curriculum";
import { GoldenLoopStrip } from "./GoldenLoopStrip";
import { HeroStudioPreview } from "./HeroStudioPreview";
import { ProductManifesto } from "./ProductManifesto";
import { ProductPillarsBento } from "./ProductPillarsBento";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

type StaggerStyle = CSSProperties & {
  "--stagger-index": number;
};

function staggerStyle(index: number): StaggerStyle {
  return { "--stagger-index": index };
}

const CAPABILITY_PILL_CLASS =
  "inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-3.5 py-2.5 text-[13px] font-medium leading-none text-[var(--ink-2)] transition-[background-color,color,border-color] duration-150 hover:border-[var(--line)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)] sm:py-2";

export function LandingPage() {
  const totalCourses = COURSE_MODULES.length;
  const totalUnits = getTotalUnitCount();
  const widgetCount = WIDGET_NAMES.length;
  const firstCourse = COURSE_MODULES[0];
  const lastCourse = COURSE_MODULES[COURSE_MODULES.length - 1];

  const capabilityPills = [
    { label: `${totalCourses}-Class Syllabus`, icon: BookOpen, href: "/curriculum" },
    { label: "Adaptive Engine", icon: ShieldCheck, href: "/how-it-works" },
    { label: `${widgetCount} Live Widgets`, icon: Calculator, href: "/widgets" },
    { label: firstCourse.title, icon: FileSpreadsheet, href: "/learn/accounting" },
    { label: "Valuation", icon: Grid2x2, href: "/learn/valuation" },
    { label: "Life Cycle", icon: GitBranch, href: "/learn/corporate-life-cycle" },
  ] as const;

  return (
    <div className="min-h-dvh bg-[var(--paper)] text-[var(--ink)]">
      <SiteHeader />

      <main id="main-content" tabIndex={-1} className="outline-none">
        <div className="rex-pane-stack">
          {/* ── PANE 1A: HERO EDITORIAL PITCH PANE ───────────────────────── */}
          <section
            aria-label="Diversified overview"
            className="rex-pane px-[var(--pane-inset)] py-[clamp(2.5rem,4.5vw,4.25rem)]"
          >
            <div className="mx-auto w-full max-w-[1240px]">
              {/* Top Brand + Eyebrow Row */}
              <div className="flex flex-wrap items-end justify-between gap-4">
                <DiversifiedLogo orientation="vertical" compact />

                <div className="flex flex-wrap items-center gap-2.5">
                  <VisionPill href="/curriculum">
                    {totalCourses} classes · {totalUnits} lessons · one path
                  </VisionPill>
                  <span className="inline-flex h-[24px] items-center rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] px-2.5 font-mono text-[11px] leading-none tracking-[0.02em] text-[var(--muted)]">
                    Pydantic AI + {widgetCount} Live A2UI Labs
                  </span>
                </div>
              </div>

              {/* 12-Col Hero Headline + Pitch Row */}
              <div className="mt-8 grid grid-cols-1 gap-y-7 min-[1101px]:grid-cols-12 min-[1101px]:items-end min-[1101px]:gap-x-6">
                <div className="@container min-w-0 min-[1101px]:col-span-7">
                  <h1
                    className="rex-stagger-in font-display text-[clamp(3.25rem,15cqi,7.5rem)] font-semibold leading-[0.92] tracking-[-0.041em] text-[var(--ink)]"
                    style={staggerStyle(0)}
                  >
                    <span className="block">Master finance,</span>
                    <span className="block">interactively.</span>
                  </h1>
                </div>

                <div className="flex flex-col items-start min-[1101px]:col-span-5">
                  <p
                    className="rex-stagger-in text-[18px] leading-[1.48] tracking-[-0.014em] text-[var(--ink-2)] min-[761px]:text-[20px]"
                    style={staggerStyle(1)}
                  >
                    One patient, sequential path through {totalCourses} Damodaran classes, from{" "}
                    {firstCourse.title} to {lastCourse.title}: a grounded adaptive tutor on the
                    left, {widgetCount} live pure-SVG labs on the right, and graded Mastery Tests
                    that unlock the next lesson.
                  </p>

                  <div className="mt-6 rex-cta-group rex-stagger-in" style={staggerStyle(2)}>
                    <StudioPillLink href="/learn" variant="primary" showBars>
                      Start learning
                    </StudioPillLink>
                    <StudioPillLink href="/curriculum" variant="secondary">
                      Explore the {totalCourses}-class syllabus
                    </StudioPillLink>
                  </div>

                  <div
                    className="rex-stagger-in mt-4 text-[13.5px] leading-[1.4]"
                    style={staggerStyle(3)}
                  >
                    <p className="font-medium text-[var(--ink)]">
                      {totalCourses} classes · {totalUnits} lessons · one path, in order
                    </p>
                    <p className="text-[var(--muted)]">
                      Grounded Damodaran corpus · Adaptive confusion-breaker · Cloud progress synced
                      via WorkOS.
                    </p>
                  </div>
                </div>
              </div>

              {/* Capability Quick-Jump Pill Rail */}
              <div className="mt-8 border-t border-[var(--rule)] pt-6">
                <nav
                  aria-label="Core studio capabilities"
                  className="flex flex-wrap items-center gap-2"
                >
                  {capabilityPills.map(({ label, icon: Icon, href }) => (
                    <Link key={label} href={href} className={CAPABILITY_PILL_CLASS}>
                      <Icon
                        className="h-[15px] w-[15px] shrink-0"
                        strokeWidth={1.6}
                        aria-hidden="true"
                      />
                      <span>{label}</span>
                    </Link>
                  ))}
                </nav>
              </div>
            </div>
          </section>

          {/* ── PANE 1B: ATMOSPHERIC WALLPAPER GLASS STUDIO STAGE PANE ───── */}
          <div className="rex-pane rex-wallpaper-hero px-3 py-6 sm:px-6 sm:py-10 lg:px-[var(--pane-inset)] lg:py-12">
            <HeroStudioPreview />
          </div>

          {/* ── PANE 2: WHAT DIVERSIFIED IS & ISN'T + HONESTY GUARDRAIL ──── */}
          <ProductManifesto />

          {/* ── PANE 3: 4-STAGE GOLDEN LEARNER LOOP ──────────────────────── */}
          <GoldenLoopStrip />

          {/* ── PANE 4: 3-CARD INTERACTIVE PLATFORM PILLARS BENTO ────────── */}
          <ProductPillarsBento />

          {/* ── PANE 5: OBSIDIAN DARK-SCOPED CLOSING LAUNCH PANE ─────────── */}
          <section
            aria-label="Start learning call to action"
            className="rex-pane scoped-obsidian px-[var(--pane-inset)] py-[clamp(3.75rem,7vw,6.25rem)]"
          >
            {/* Subtle top iridescent ambient hairline and radial glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,rgba(138,176,255,0.45)_26%,rgba(176,128,246,0.48)_52%,rgba(224,112,180,0.4)_76%,transparent)]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[280px]"
              style={{
                background:
                  "radial-gradient(60% 100% at 50% 0%, rgba(138, 176, 255, 0.14) 0%, rgba(176, 128, 246, 0.09) 42%, rgba(224, 112, 180, 0.04) 68%, transparent 100%)",
              }}
            />

            <div className="relative mx-auto flex w-full max-w-[1240px] flex-col items-start justify-between gap-12 lg:flex-row lg:items-center">
              <div className="max-w-[780px]">
                <DiversifiedAppMark size={52} className="mb-6 lg:hidden" />

                <VisionPill href="/learn">Zero setup · Cloud-synced mastery</VisionPill>

                <h2 className="mt-5 font-display text-[clamp(42px,6.8vw,96px)] font-semibold leading-[0.95] tracking-[-0.04em]">
                  <span className="block text-[#ececea]">Stop skimming slides.</span>
                  <span className="block bg-[linear-gradient(135deg,#8ab0ff,#b080f6_52%,#e070b4)] bg-clip-text text-transparent forced-colors:bg-none forced-colors:text-[CanvasText]">
                    Start modeling finance.
                  </span>
                </h2>

                <div className="mt-8 rex-cta-group">
                  <StudioPillLink href="/widgets" variant="secondary">
                    Explore all {widgetCount} widgets
                  </StudioPillLink>
                  <StudioPillLink href="/learn" variant="primary" mirror showBars>
                    Start Course 1: {firstCourse.title}
                  </StudioPillLink>
                </div>
              </div>

              <ClosingBrandMark className="hidden lg:block" />
            </div>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
