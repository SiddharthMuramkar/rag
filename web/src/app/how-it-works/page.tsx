import type { Metadata } from "next";
import { ArchitectureStackSection } from "@/components/landing/ArchitectureStackSection";
import { GoldenLoopWalkthrough } from "@/components/landing/GoldenLoopWalkthrough";
import { PageHeroBand } from "@/components/landing/PageHeroBand";
import { PrimitivesShowcase } from "@/components/landing/PrimitivesShowcase";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";
import { WIDGET_NAMES } from "@/lib/a2ui/schemas";

const WIDGET_COUNT = WIDGET_NAMES.length;

export const metadata: Metadata = {
  title: "How It Works — Adaptive Pedagogy & Grounding · Diversified",
  description: `Explore Diversified v2's Golden Learner Loop, Pydantic AI 2.80 Capabilities, Hybrid RAG grounding across 10,503 Damodaran chunks, 2,772 slide renders, 559 real exams, and ${WIDGET_COUNT} deterministic pure-SVG widgets.`,
};

const HERO_STATS = [
  {
    label: "Grounded Chunks",
    value: "10,503",
    detail: "Unified slides & transcripts across 7 classes",
  },
  {
    label: "Slide Renders",
    value: "2,772",
    detail: "Manifest PNG decks linked by page range",
  },
  {
    label: "Damodaran Exams",
    value: "559",
    detail: "Keyed post-class mastery questions",
  },
  {
    label: "AI Capabilities",
    value: "3",
    detail: "Grounding, pedagogy hooks & confusion-breaker",
  },
] as const;

export default function HowItWorksPage() {
  return (
    <div className="min-h-dvh bg-[var(--paper)] text-[var(--ink)]">
      <SiteHeader />

      <main id="main-content" tabIndex={-1} className="outline-none">
        <div className="rex-pane-stack">
          <PageHeroBand
            crumb="How it works"
            eyebrow="Pydantic AI 2.80 · Hybrid RAG · A2UI v1.0"
            metaBadge="Zero Black-Box Hallucinations"
            title="Grounded teaching,"
            titleAccent="engineered to adapt."
            lead="Diversified turns Professor Aswath Damodaran's 7-class corpus into an interactive studio — pairing hybrid retrieval and Pydantic AI 2.80 guardrails with deterministic pure-SVG calculators and real exam mastery gates."
            stats={HERO_STATS}
            primaryAction={{
              label: "Open Lesson Studio",
              href: "/learn",
              showBars: true,
            }}
            secondaryAction={{
              label: `Test all ${WIDGET_COUNT} live widgets`,
              href: "/widgets",
            }}
          />

          <GoldenLoopWalkthrough />

          <PrimitivesShowcase sectionId="rag-pipeline" />

          <ArchitectureStackSection />
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
