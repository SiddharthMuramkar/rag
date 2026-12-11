import type { Metadata } from "next";
import { PageHeroBand, type PageHeroStat } from "@/components/landing/PageHeroBand";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";
import { WidgetPlayground } from "@/components/landing/widgets-gallery/WidgetPlayground";
import { CALCULATOR_PRESET_NAMES, WIDGET_NAMES } from "@/lib/a2ui/schemas";

export const metadata: Metadata = {
  title: `${WIDGET_NAMES.length} Live A2UI Financial Widgets · Diversified`,
  description: `Explore and test all ${WIDGET_NAMES.length} pure-SVG A2UI v1.0 financial laboratories live — including all ${CALCULATOR_PRESET_NAMES.length} ValuationCalculator presets, interactive concept maps, DCF sensitivity grids, and graded Mastery Tests.`,
};

const HERO_STATS: readonly PageHeroStat[] = [
  {
    label: "Pure-SVG Widgets",
    value: `${WIDGET_NAMES.length}`,
    detail: "Real A2UI v1.0 components rendered live",
  },
  {
    label: "Calculator Presets",
    value: `${CALCULATOR_PRESET_NAMES.length}`,
    detail: "WACC, CAPM, DCF TV, IRR, Bonds & Custom",
  },
  {
    label: "LLM Mental Math",
    value: "0",
    detail: "100% deterministic TypeScript engines",
  },
  {
    label: "Light & Dark",
    value: "WCAG AA",
    detail: "4.5:1 text · 3:1 chart strokes",
  },
];

export default function WidgetsPage() {
  return (
    <div className="min-h-dvh bg-[var(--paper)] text-[var(--ink)]">
      <SiteHeader />

      <main id="main-content" tabIndex={-1} className="outline-none">
        <div className="rex-pane-stack">
          <PageHeroBand
            crumb="Widgets"
            eyebrow="A2UI v1.0 · Pure SVG · Zero Black-Box Math"
            metaBadge={`${WIDGET_NAMES.length} Live Interactive Labs`}
            title="Don't just read formulas."
            titleAccent="Drag them live."
            lead="Every calculator, probability curve, statement bridge, and Mastery Test inside Diversified is a real deterministic React and SVG laboratory. Drag any control below and watch how the live studio tutor reacts."
            stats={HERO_STATS}
            primaryAction={{
              label: "Open Lesson Studio",
              href: "/learn",
              showBars: true,
            }}
            secondaryAction={{
              label: "See where each widget appears",
              href: "/curriculum",
            }}
          />

          <WidgetPlayground />
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
