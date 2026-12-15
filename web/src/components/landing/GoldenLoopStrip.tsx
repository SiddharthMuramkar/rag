import Link from "next/link";
import { useId } from "react";
import {
  ArrowRight,
  Award,
  BookOpen,
  Lightbulb,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";

interface LearningStep {
  step: string;
  label: string;
  title: string;
  body: string;
  icon: LucideIcon;
  tone: {
    bg: string;
    border: string;
    ink: string;
  };
}

const LEARNING_STEPS: readonly LearningStep[] = [
  {
    step: "1",
    label: "Step 1",
    title: "Start with a real story",
    body: "Every lesson opens with a plain-English question and an everyday business example — never a wall of intimidating math.",
    icon: BookOpen,
    tone: {
      bg: "bg-fin-equity-bg",
      border: "border-fin-equity-border",
      ink: "text-fin-equity-ink",
    },
  },
  {
    step: "2",
    label: "Step 2",
    title: "Explore hands-on",
    body: "Adjust everyday numbers yourself and watch cash flow, compounding, and business value respond right in front of you.",
    icon: SlidersHorizontal,
    tone: {
      bg: "bg-fin-structure-bg",
      border: "border-fin-structure-border",
      ink: "text-fin-structure-ink",
    },
  },
  {
    step: "3",
    label: "Step 3",
    title: "Slow down anytime",
    body: 'Feel stuck? Tap "I don\'t understand" and your tutor swaps dense formulas for a warm analogy and visual breakdown.',
    icon: Lightbulb,
    tone: {
      bg: "bg-fin-growth-bg",
      border: "border-fin-growth-border",
      ink: "text-fin-growth-ink",
    },
  },
  {
    step: "4",
    label: "Step 4",
    title: "Pass real NYU Stern checks",
    body: "Finish each lesson with real post-class exam questions (75%+ to unlock what's next) — or jump back to anything you missed.",
    icon: Award,
    tone: {
      bg: "bg-fin-cash-bg",
      border: "border-fin-cash-border",
      ink: "text-fin-cash-ink",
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
            <p className="text-[12.5px] font-medium text-[var(--muted)]">
              How Every Lesson Works
            </p>
            <h2
              id={headingId}
              className="mt-2.5 font-display text-[clamp(26px,3.2vw,40px)] font-semibold leading-[1.08] tracking-[-0.03em] text-[var(--ink)]"
            >
              Active learning from minute one. Tested at every step.
            </h2>
          </div>

          <Link
            href="/how-it-works"
            className="lg-btn-glass group h-[38px] gap-2 px-4 text-[13.5px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)]"
          >
            <span>See inside a 25-minute lesson</span>
            <ArrowRight
              className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
              strokeWidth={2}
              aria-hidden="true"
            />
          </Link>
        </div>

        {/* 4 Calm Steps — connector hairline cleanly masked around each icon + label */}
        <div className="relative mt-9">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-[22px] right-[calc(25%-22px)] top-[22px] hidden h-px bg-[linear-gradient(90deg,var(--fin-equity-border),var(--fin-structure-border)_35%,var(--fin-growth-border)_68%,var(--fin-cash-border))] dark:bg-[linear-gradient(90deg,transparent,var(--line-strong),transparent)] lg:block"
          />

          <ol className="relative grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {LEARNING_STEPS.map(({ step, label, title, body, icon: Icon, tone }) => (
              <li key={step} className="flex flex-col gap-3">
                <div className="relative z-10 inline-flex w-fit items-center gap-2.5 bg-[var(--pane)] pr-3.5">
                  <span
                    aria-hidden="true"
                    className={`inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full border ${tone.border} ${tone.bg} ${tone.ink} dark:border-[var(--line)] dark:bg-[var(--pane)] dark:text-[var(--blue)]`}
                  >
                    <Icon className="h-[18px] w-[18px]" strokeWidth={1.85} />
                  </span>
                  <span className={`text-[13px] font-semibold ${tone.ink} dark:text-[var(--blue-deep)]`}>
                    {label}
                  </span>
                </div>

                <div className="flex flex-1 flex-col rounded-[14px] border border-[var(--rule)] bg-[var(--raised)] p-5 shadow-[inset_0_1px_0_rgb(255_255_255/0.8)] dark:shadow-[var(--shadow-card-subtle)]">
                  <h3 className="font-display text-[17.5px] font-semibold leading-[1.25] tracking-[-0.018em] text-[var(--ink)]">
                    {title}
                  </h3>
                  <p className="mt-2 text-[14px] leading-[1.58] text-[var(--ink-2)]">{body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
