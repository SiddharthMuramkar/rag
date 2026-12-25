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
import { ACTIONS } from "@/copy/glass/lesson";
import { COURSE_STATS, HOW_IT_WORKS_HREF } from "@/lib/curriculum/courseCatalog";

export interface GoldenLoopStripProps {
  /** Optional section id (e.g. "how-it-works") for in-page anchor navigation. */
  id?: string;
}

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
    body: `Every ${COURSE_STATS.stepsPerLesson}-step lesson opens with a plain-English question and an everyday business example — never a wall of intimidating math.`,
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
    body: `Adjust everyday numbers inside ${COURSE_STATS.pictures} interactive pictures across ${COURSE_STATS.pictureKinds} kinds and watch cash flow, compounding, and business value respond.`,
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
    body: `Feel stuck? Tap "${ACTIONS.confused}" and your guided tutor swaps dense formulas for a warm analogy and visual breakdown.`,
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
    title: "Pass Prof. Damodaran's practice checks",
    body: `Finish every lesson with a 5-question short test (${COURSE_STATS.tests} tests, ${COURSE_STATS.questions} questions — ${COURSE_STATS.professorQuestions} Prof. Damodaran's own) or jump back to review.`,
    icon: Award,
    tone: {
      bg: "bg-fin-cash-bg",
      border: "border-fin-cash-border",
      ink: "text-fin-cash-ink",
    },
  },
];

export function GoldenLoopStrip({ id }: GoldenLoopStripProps = {}) {
  const headingId = useId();

  return (
    <section
      id={id}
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
            href={HOW_IT_WORKS_HREF}
            className="lg-btn-glass group h-[38px] max-[899px]:h-11 gap-2 px-4 text-[13.5px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)] after:content-[''] after:absolute after:-inset-y-[4px] after:inset-x-0"
          >
            <span>See inside a guided lesson</span>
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
            className="pointer-events-none absolute left-[22px] right-[calc(25%-22px)] top-[22px] hidden h-px bg-[linear-gradient(90deg,var(--fin-equity-border),var(--fin-structure-border)_35%,var(--fin-growth-border)_68%,var(--fin-cash-border))] lg:block"
          />

          <ol className="relative grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {LEARNING_STEPS.map(({ step, label, title, body, icon: Icon, tone }) => (
              <li key={step} className="flex flex-col gap-3">
                <div className="relative z-10 inline-flex w-fit items-center gap-2.5 bg-[var(--pane)] pr-3.5">
                  <span
                    aria-hidden="true"
                    className={`inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full border ${tone.border} ${tone.bg} ${tone.ink}`}
                  >
                    <Icon className="h-[18px] w-[18px]" strokeWidth={1.85} />
                  </span>
                  <span className={`text-[13px] font-semibold ${tone.ink}`}>{label}</span>
                </div>

                <div className="flex flex-1 flex-col rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5 shadow-[inset_0_1px_0_rgb(255_255_255/0.8)] dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]">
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
