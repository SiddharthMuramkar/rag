import Link from "next/link";
import { useId } from "react";
import {
  ArrowRight,
  Award,
  Lightbulb,
  SlidersHorizontal,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { VisionPill } from "@/components/brand/BrandMark";

interface LoopStage {
  step: string;
  label: string;
  title: string;
  body: string;
  primitive: string;
  icon: LucideIcon;
  tone: {
    bg: string;
    border: string;
    ink: string;
    dot: string;
  };
}

const LOOP_STAGES: readonly LoopStage[] = [
  {
    step: "01",
    label: "01 · Auto-Welcome",
    title: "Context on arrival",
    body: "Open a lesson and the tutor greets you immediately with context and your first interactive model.",
    primitive: "Auto-mounted step 1",
    icon: Sparkles,
    tone: {
      bg: "bg-[var(--fin-equity-bg)]",
      border: "border-[var(--fin-equity-border)]",
      ink: "text-[var(--fin-equity-ink)]",
      dot: "bg-[var(--fin-equity)]",
    },
  },
  {
    step: "02",
    label: "02 · Experiment Live",
    title: "Touch every variable",
    body: "Drag sliders, click matrix cells, and share your exact scenario numbers straight back to the tutor.",
    primitive: "Live widget telemetry",
    icon: SlidersHorizontal,
    tone: {
      bg: "bg-[var(--fin-structure-bg)]",
      border: "border-[var(--fin-structure-border)]",
      ink: "text-[var(--fin-structure-ink)]",
      dot: "bg-[var(--fin-structure)]",
    },
  },
  {
    step: "03",
    label: "03 · Break Confusion",
    title: "Swap math for intuition",
    body: 'Stuck on a formula? Click "I don\'t understand" to swap dense math for a visual intuition map.',
    primitive: "AdaptiveWidgetDirective",
    icon: Lightbulb,
    tone: {
      bg: "bg-[var(--fin-growth-bg)]",
      border: "border-[var(--fin-growth-border)]",
      ink: "text-[var(--fin-growth-ink)]",
      dot: "bg-[var(--fin-growth)]",
    },
  },
  {
    step: "04",
    label: "04 · Pass & Unlock",
    title: "Prove mastery to advance",
    body: "Score >= 75% on the real Damodaran Mastery Test to unlock the next lesson (or review missed steps).",
    primitive: "559 real exam items",
    icon: Award,
    tone: {
      bg: "bg-[var(--fin-cash-bg)]",
      border: "border-[var(--fin-cash-border)]",
      ink: "text-[var(--fin-cash-ink)]",
      dot: "bg-[var(--fin-cash)]",
    },
  },
];

export function GoldenLoopStrip() {
  const headingId = useId();

  return (
    <section
      aria-labelledby={headingId}
      className="rex-pane px-[var(--pane-inset)] py-[clamp(2.25rem,4.2vw,3.75rem)]"
    >
      <div className="mx-auto w-full max-w-[1240px]">
        {/* Header Row */}
        <div className="flex flex-col items-start justify-between gap-5 lg:flex-row lg:items-end">
          <div className="max-w-[44rem]">
            <VisionPill href="/how-it-works">The Golden Learner Loop</VisionPill>
            <h2
              id={headingId}
              className="mt-4 font-display text-[clamp(26px,3.2vw,40px)] font-semibold leading-[1.08] tracking-[-0.03em] text-[var(--ink)]"
            >
              Four steps from blank screen to verified mastery.
            </h2>
          </div>

          <Link
            href="/how-it-works"
            className="group inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-4 py-2.5 text-[13.5px] font-medium text-[var(--ink-2)] transition-[border-color,background-color,color] duration-150 hover:border-[var(--line)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)]"
          >
            <span>See how the adaptive loop works</span>
            <ArrowRight
              className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
              strokeWidth={2}
              aria-hidden="true"
            />
          </Link>
        </div>

        {/* 4-Stage Rail + Cards */}
        <div className="relative mt-9">
          {/* Desktop subtle horizontal connecting rail */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-[10%] right-[10%] top-[22px] hidden h-px bg-[linear-gradient(90deg,var(--fin-equity-border),var(--fin-structure-border)_35%,var(--fin-growth-border)_68%,var(--fin-cash-border))] lg:block"
          />

          <ol className="relative grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {LOOP_STAGES.map(({ step, label, title, body, primitive, icon: Icon, tone }) => (
              <li key={step} className="flex flex-col gap-3">
                {/* Node on the rail */}
                <div className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className={`relative z-10 inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full border ${tone.border} ${tone.bg} ${tone.ink} shadow-[0_0_0_4px_var(--pane)]`}
                  >
                    <Icon className="h-[18px] w-[18px]" strokeWidth={1.85} />
                  </span>
                  <span className={`font-mono text-[12px] font-semibold tracking-[0.01em] ${tone.ink}`}>
                    {label}
                  </span>
                </div>

                {/* Card surface */}
                <div className="flex flex-1 flex-col justify-between gap-4 rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-5">
                  <div>
                    <h3 className="font-display text-[17.5px] font-semibold leading-[1.25] tracking-[-0.018em] text-[var(--ink)]">
                      {title}
                    </h3>
                    <p className="mt-2 text-[14px] leading-[1.55] text-[var(--ink-2)]">{body}</p>
                  </div>

                  <div className="flex items-center gap-2 border-t border-[var(--rule)] pt-3">
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${tone.dot}`}
                    />
                    <span className="font-mono text-[11px] text-[var(--muted)]">{primitive}</span>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
